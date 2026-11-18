import { randomUUID } from 'node:crypto';
import { query, ready } from './db.js';
import { currentUser, fail, readBody, requireSameOrigin, requireUser, sendJson } from './auth.js';
import { departments } from '../src/data.js';

const actions = new Set(['view', 'whatsapp', 'instagram', 'share', 'schedule']);
const clickTypes = new Set(['vue', 'whatsapp', 'instagram', 'pataje', 'google', 'apple', 'outlook']);
const tiers = { gold: { label: 'Gwo evènman', capacity: 3, days: 0 }, red: { label: 'Sponsorisé', capacity: null, days: 15 }, blue: { label: 'Sponsorisé', capacity: null, days: 22 }, standard: { label: 'Gratis', capacity: null, days: 0 } };
function nowSQL() { return new Date().toISOString().slice(0, 19).replace('T', ' '); }
function safeText(value, max) { return String(value || '').trim().slice(0, max); }
function normalizePhone(value) { const raw = safeText(value, 40); if (!raw) return null; const digits = raw.replace(/\D/g, ''); if (digits.length === 8) return `+509${digits}`; if (digits.length === 11 && digits.startsWith('509')) return `+${digits}`; return null; }
function normalizeInstagram(value) { const raw = safeText(value, 255).replace(/^@/, ''); if (!raw) return null; const match = raw.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]+)\/?(?:\?.*)?$/i) || raw.match(/^([A-Za-z0-9._]+)$/); return match ? `https://www.instagram.com/${match[1]}/` : null; }
function validPlace(departmentId, cityId) { const department = departments.find((item) => item.id === departmentId); return Boolean(department && department.cities.some((item) => item.id === cityId)); }
function decodeEvent(row) { return { ...row, categories: JSON.parse(row.categories_json || '[]'), online: Boolean(row.online) }; }
async function runAutomations() {
  await query("UPDATE events SET paid_status = 'expired' WHERE tier_expires_at IS NOT NULL AND tier_expires_at <= NOW() AND paid_status = 'confirmed'");
  await query("UPDATE events SET status = 'rejected' WHERE event_date < CURDATE() AND status = 'approved'");
}

async function track(req, res) {
  const body = await readBody(req); const eventId = safeText(body.eventId, 80); const action = safeText(body.action, 20); if (!eventId || !actions.has(action)) return fail(res, 400, 'invalid_metric');
  await query('INSERT INTO metrics (event_id, action, referrer, created_at) VALUES (?, ?, ?, ?)', [eventId, action, safeText(body.referrer, 512) || null, nowSQL()]); return sendJson(res, 201, { ok: true });
}

async function trackClick(req, res) { const body = await readBody(req); const eventId = safeText(body.eventId, 80); const type = safeText(body.type, 20); if (!eventId || !clickTypes.has(type)) return fail(res, 400, 'invalid_click'); await query('INSERT INTO clics (event_id, type, created_at) VALUES (?, ?, ?)', [eventId, type, nowSQL()]); return sendJson(res, 201, { ok: true }); }

async function promoterDashboard(req, res) {
  const user = await requireUser(req, res, ['promoter', 'admin']); if (!user) return;
  const [eventRows] = await query('SELECT * FROM events WHERE owner_id = ? ORDER BY event_date ASC, event_time ASC', [user.id]);
  const events = [];
  for (const row of eventRows) {
    const [metrics] = await query('SELECT action, COUNT(*) AS count FROM metrics WHERE event_id = ? GROUP BY action', [row.id]);
    const counts = Object.fromEntries(metrics.map((item) => [item.action, Number(item.count)]));
    const [daily] = await query("SELECT DATE(created_at) AS day, COUNT(*) AS count FROM metrics WHERE event_id = ? AND action = 'view' GROUP BY DATE(created_at) ORDER BY day DESC LIMIT 14", [row.id]);
    events.push({ ...decodeEvent(row), stats: { views: counts.view || 0, whatsapp: counts.whatsapp || 0, instagram: counts.instagram || 0, share: counts.share || 0, schedule: counts.schedule || 0, daily: daily.reverse() } });
  }
  return sendJson(res, 200, { ok: true, user, events, rules: { tiers, noPersonalData: true } });
}

async function createEvent(req, res) {
  const user = await requireUser(req, res, ['promoter', 'admin']); if (!user) return;
  const body = await readBody(req); const id = `${Date.now()}-${randomUUID().slice(0, 8)}`; const categories = Array.isArray(body.categories) ? body.categories.slice(0, 3).map((item) => safeText(item, 40)) : [];
  const nameKre = safeText(body.nameKre, 180); const nameFr = safeText(body.nameFr, 180); const allDay = Boolean(body.allDay); const online = Boolean(body.online); const department = safeText(body.department, 80); const city = safeText(body.city, 120); if (!nameKre || !nameFr || !body.date || (!body.time && !allDay)) return fail(res, 400, 'missing_event_fields'); if (!online && !validPlace(department, city)) return fail(res, 400, 'missing_place'); const whatsapp = normalizePhone(body.whatsappPhone); const instagram = normalizeInstagram(body.instagram); if (body.whatsappPhone && !whatsapp) return fail(res, 400, 'invalid_whatsapp'); if (body.instagram && !instagram) return fail(res, 400, 'invalid_instagram');
  await query(`INSERT INTO events (id, owner_id, name_kre, name_fr, description_kre, description_fr, event_date, event_time, end_time, all_day, department, city, zone, price_kre, price_fr, whatsapp_phone, instagram_url, categories_json, online, status, requested_tier, paid_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 'unpaid', ?)`, [id, user.id, nameKre, nameFr, safeText(body.descriptionKre, 2000), safeText(body.descriptionFr, 2000), body.date, allDay ? null : safeText(body.time, 20), allDay ? null : safeText(body.endTime, 20) || null, allDay ? 1 : 0, online ? null : department, online ? null : city, online ? null : safeText(body.zone, 120) || null, safeText(body.priceKre, 80) || 'Gratis', safeText(body.priceFr, 80) || 'Gratuit', whatsapp, instagram, JSON.stringify(categories), online ? 1 : 0, ['gold', 'red', 'blue'].includes(body.tier) ? body.tier : 'standard', nowSQL()]); return sendJson(res, 201, { ok: true, id, status: 'pending', whatsapp, instagram });
}

async function adminOverview(req, res) {
  const user = await requireUser(req, res, ['admin']); if (!user) return;
  const [[pending]] = await query("SELECT COUNT(*) AS count FROM events WHERE status = 'pending'");
  const [[paid]] = await query("SELECT COUNT(*) AS count FROM events WHERE paid_status = 'confirmed' AND (tier_expires_at IS NULL OR tier_expires_at > NOW())");
  const [[visits]] = await query("SELECT COUNT(*) AS count FROM metrics WHERE action = 'view' AND created_at >= CURDATE()");
  const [[reports]] = await query("SELECT COUNT(*) AS count FROM reports WHERE status = 'open'");
  const [events] = await query("SELECT e.id, e.name_kre, e.name_fr, e.description_kre, e.description_fr, e.event_date, e.event_time, e.department, e.city, e.zone, e.price_kre, e.price_fr, e.requested_tier, e.paid_status, e.tier_expires_at, e.status, e.created_at, u.email AS owner_email FROM events e LEFT JOIN users u ON u.id = e.owner_id WHERE e.status IN ('pending','approved') ORDER BY e.event_date ASC, e.created_at ASC LIMIT 50");
  const [reportRows] = await query("SELECT * FROM reports WHERE status = 'open' ORDER BY created_at DESC LIMIT 50");
  const [settings] = await query('SELECT setting_key, enabled FROM automation_settings ORDER BY setting_key');
  return sendJson(res, 200, { ok: true, summary: { pending: Number(pending.count), paid: Number(paid.count), visitsToday: Number(visits.count), reports: Number(reports.count) }, events, reports: reportRows, settings: Object.fromEntries(settings.map((row) => [row.setting_key, Boolean(row.enabled)])), tiers });
}

async function adminEventAction(req, res, id) { if (!requireSameOrigin(req, res)) return; if (!await requireUser(req, res, ['admin'])) return; const body = await readBody(req); const status = ['approved', 'rejected'].includes(body.status) ? body.status : null; if (!status) return fail(res, 400, 'invalid_status'); const [[event]] = await query('SELECT id FROM events WHERE id = ?', [id]); if (!event) return fail(res, 404, 'event_not_found'); await query('UPDATE events SET status = ? WHERE id = ?', [status, id]); return sendJson(res, 200, { ok: true, status }); }
async function adminReportAction(req, res, id) { if (!requireSameOrigin(req, res)) return; if (!await requireUser(req, res, ['admin'])) return; const body = await readBody(req); const status = ['removed', 'resolved', 'open'].includes(body.status) ? body.status : null; if (!status) return fail(res, 400, 'invalid_status'); const [[report]] = await query('SELECT id FROM reports WHERE id = ?', [id]); if (!report) return fail(res, 404, 'report_not_found'); await query('UPDATE reports SET status = ? WHERE id = ?', [status, id]); return sendJson(res, 200, { ok: true, status }); }
async function adminAutomation(req, res) { if (!requireSameOrigin(req, res)) return; if (!await requireUser(req, res, ['admin'])) return; const body = await readBody(req); const key = safeText(body.key, 80); if (!key) return fail(res, 400, 'invalid_setting'); await query('INSERT INTO automation_settings (setting_key, enabled, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE enabled = VALUES(enabled), updated_at = VALUES(updated_at)', [key, body.enabled ? 1 : 0, nowSQL()]); return sendJson(res, 200, { ok: true }); }
async function adminPayment(req, res) { if (!requireSameOrigin(req, res)) return; if (!await requireUser(req, res, ['admin'])) return; const body = await readBody(req); const eventId = safeText(body.eventId, 80); const tier = ['gold', 'red', 'blue'].includes(body.tier) ? body.tier : null; if (!eventId) return fail(res, 400, 'event_required'); if (!tier) return fail(res, 400, 'paid_tier_required'); const [[event]] = await query('SELECT id, status, event_date FROM events WHERE id = ?', [eventId]); if (!event) return fail(res, 404, 'event_not_found'); if (event.status === 'rejected') return fail(res, 409, 'event_rejected'); if (tier === 'gold') { const [[activeGold]] = await query("SELECT COUNT(*) AS count FROM events WHERE requested_tier = 'gold' AND paid_status = 'confirmed' AND tier_expires_at > NOW() AND id <> ?", [eventId]); if (Number(activeGold.count) >= tiers.gold.capacity) return fail(res, 409, 'gold_capacity_reached'); } const expires = tier === 'gold' ? `${event.event_date} 23:59:59` : new Date(Date.now() + tiers[tier].days * 86400000).toISOString().slice(0, 19).replace('T', ' '); await query('UPDATE events SET paid_status = \'confirmed\', requested_tier = ?, tier_expires_at = ? WHERE id = ?', [tier, expires, eventId]); return sendJson(res, 200, { ok: true, expiresAt: expires }); }

export async function handleApiRequest(req, res, next) {
  if (!req.url?.startsWith('/api/')) return next?.();
  await ready;
  try {
    await runAutomations();
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/api/analytics') return track(req, res);
    if (req.method === 'POST' && url.pathname === '/api/clics') return trackClick(req, res);
    if (req.method === 'GET' && url.pathname === '/api/promoter/dashboard') return promoterDashboard(req, res);
    if (req.method === 'POST' && url.pathname === '/api/events') return createEvent(req, res);
    if (req.method === 'GET' && url.pathname === '/api/admin/overview') return adminOverview(req, res);
    const eventMatch = url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/status$/); if (eventMatch && req.method === 'POST') return adminEventAction(req, res, eventMatch[1]);
    const reportMatch = url.pathname.match(/^\/api\/admin\/reports\/([^/]+)\/status$/); if (reportMatch && req.method === 'POST') return adminReportAction(req, res, reportMatch[1]);
    if (req.method === 'POST' && url.pathname === '/api/admin/automation') return adminAutomation(req, res);
    if (req.method === 'POST' && url.pathname === '/api/admin/payments/confirm') return adminPayment(req, res);
    return fail(res, 404, 'not_found');
  } catch (error) { console.error('[api]', error); return fail(res, 500, 'server_error'); }
}
