import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { query, ready } from './db.js';

const PRIMARY_SITE_EMAIL = (process.env.PRIMARY_SITE_EMAIL || 'pwogramhaiti@gmail.com').trim().toLowerCase();
const RECOVERY_EMAIL = (process.env.RECOVERY_EMAIL || 'realsketchy7@gmail.com').trim().toLowerCase();
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || RECOVERY_EMAIL).trim().toLowerCase();
const PROMOTER_TRIAL_DAYS = 30;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const MAX_BODY_BYTES = 32 * 1024;
const crossSite = Boolean(process.env.MANUS_PROJECT_ID || process.env.PUBLIC_ORIGIN || process.env.NODE_ENV === 'production');

function nowISO() { return new Date().toISOString().slice(0, 19).replace('T', ' '); }
function hashToken(token) { return scryptSync(token, 'pwogram-session-v1', 32).toString('hex'); }
function hashPassword(password) { const salt = randomBytes(16).toString('hex'); const derived = scryptSync(password, salt, 64).toString('hex'); return `scrypt$${salt}$${derived}`; }
function verifyPassword(password, stored) { const [, salt, expectedHex] = String(stored).split('$'); if (!salt || !expectedHex) return false; const actual = scryptSync(password, salt, 64); const expected = Buffer.from(expectedHex, 'hex'); return actual.length === expected.length && timingSafeEqual(actual, expected); }
function parseCookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map((part) => part.trim()).filter(Boolean).map((part) => { const index = part.indexOf('='); return index < 0 ? [part, ''] : [part.slice(0, index), decodeURIComponent(part.slice(index + 1))]; })); }
function cookieValue(token, maxAge) { return `pwogram_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=${crossSite ? 'None' : 'Lax'}; Max-Age=${maxAge}${crossSite ? '; Secure' : ''}`; }
export function sendJson(res, status, body, extraHeaders = {}) { const payload = JSON.stringify(body); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders }); res.end(payload); }
export function fail(res, status, code) { return sendJson(res, status, { ok: false, code }); }
export function validIdentifier(value) { return value.length <= 254 && (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || /^\+?[0-9][0-9\s().-]{7,24}$/.test(value)); }
export function readBody(req) { return new Promise((resolveBody, reject) => { let raw = ''; let size = 0; req.on('data', (chunk) => { size += chunk.length; if (size > MAX_BODY_BYTES) { reject(Object.assign(new Error('body_too_large'), { code: 'body_too_large' })); req.destroy(); return; } raw += chunk; }); req.on('end', () => { try { resolveBody(raw ? JSON.parse(raw) : {}); } catch { reject(Object.assign(new Error('invalid_json'), { code: 'invalid_json' })); } }); req.on('error', reject); }); }
async function publicUser(userId) { const [rows] = await query('SELECT u.id, u.email, COALESCE(r.role, \'user\') AS role FROM users u LEFT JOIN roles r ON r.user_id = u.id WHERE u.id = ?', [userId]); return rows[0] || null; }
async function createSession(userId, res) { const token = randomBytes(32).toString('base64url'); const expiresAt = Date.now() + SESSION_TTL_MS; await query('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()]); await query('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', [hashToken(token), userId, expiresAt, nowISO()]); res.setHeader('Set-Cookie', cookieValue(token, Math.floor(SESSION_TTL_MS / 1000))); }
export async function currentUser(req) { const token = parseCookies(req).pwogram_session; if (!token) return null; const [rows] = await query('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?', [hashToken(token), Date.now()]); return rows[0] ? publicUser(rows[0].user_id) : null; }
export async function requireUser(req, res, roles = []) { const user = await currentUser(req); if (!user) { fail(res, 401, 'auth_required'); return null; } if (roles.length && !roles.includes(user.role)) { fail(res, 403, 'forbidden'); return null; } return user; }
export function requireSameOrigin(req, res) { const site = req.headers['sec-fetch-site']; if (site && !['same-origin', 'same-site', 'none'].includes(site)) { fail(res, 403, 'cross_site_request'); return false; } return true; }

export async function handleAuthRequest(req, res, next) {
  if (!req.url?.startsWith('/api/auth')) return next?.();
  if (!requireSameOrigin(req, res)) return true;
  await ready;
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/api/auth/me') return sendJson(res, 200, { ok: true, user: await currentUser(req) });
    if (req.method === 'POST' && url.pathname === '/api/auth/register') {
      const body = await readBody(req); const email = String(body.email || '').trim().toLowerCase(); const password = String(body.password || ''); const accountType = ['user', 'promoter'].includes(body.accountType) ? body.accountType : 'user';
      if (!validIdentifier(email)) return fail(res, 400, 'invalid_email');
      if (password.length < 8 || password.length > 128) return fail(res, 400, 'invalid_password');
      const [existing] = await query('SELECT id FROM users WHERE email = ?', [email]); if (existing.length) return fail(res, 409, 'email_in_use');
      const id = randomUUID(); const now = nowISO();
      await query('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)', [id, email, hashPassword(password), now]);
      const role = email === ADMIN_EMAIL ? 'admin' : accountType;
      await query('INSERT INTO roles (user_id, role, created_at) VALUES (?, ?, ?)', [id, role, now]);
      if (role === 'promoter') {
        await query("INSERT INTO promoter_trials (promoter_id, starts_at, ends_at, status, created_at) VALUES (?, ?, DATE_ADD(?, INTERVAL ? DAY), 'active', ?)", [id, now, now, PROMOTER_TRIAL_DAYS, now]);
      }
      await createSession(id, res); return sendJson(res, 201, { ok: true, user: await publicUser(id) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      const body = await readBody(req); const email = String(body.email || '').trim().toLowerCase(); const password = String(body.password || ''); const [rows] = await query('SELECT id, password_hash FROM users WHERE email = ?', [email]);
      if (!rows[0] || !verifyPassword(password, rows[0].password_hash)) return fail(res, 401, 'invalid_credentials');
      await createSession(rows[0].id, res); return sendJson(res, 200, { ok: true, user: await publicUser(rows[0].id) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/logout') { const token = parseCookies(req).pwogram_session; if (token) await query('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]); res.setHeader('Set-Cookie', cookieValue('', 0)); return sendJson(res, 200, { ok: true }); }
    return fail(res, 404, 'not_found');
  } catch (error) {
    if (error?.code === 'body_too_large') return fail(res, 413, 'body_too_large');
    if (error?.code === 'invalid_json') return fail(res, 400, 'invalid_json');
    console.error('[auth]', error); return fail(res, 500, 'server_error');
  }
}

export async function grantAdminRole(email = ADMIN_EMAIL) { const normalized = String(email).trim().toLowerCase(); const [users] = await query('SELECT id FROM users WHERE email = ?', [normalized]); if (!users[0]) return { ok: false, code: 'user_not_found', email: normalized }; await query('INSERT INTO roles (user_id, role, created_at) VALUES (?, \'admin\', ?) ON DUPLICATE KEY UPDATE role = \'admin\'', [users[0].id, nowISO()]); return { ok: true, email: normalized, role: 'admin' }; }
export { ADMIN_EMAIL, PRIMARY_SITE_EMAIL, RECOVERY_EMAIL, PROMOTER_TRIAL_DAYS };
