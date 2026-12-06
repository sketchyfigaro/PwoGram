import { randomUUID } from 'node:crypto';
import Busboy from 'busboy';
import { query, ready, withTransaction } from './db.js';
import { currentUser, fail, readBody, requireSameOrigin, requireUser, sendJson } from './auth.js';
import { notificationText, notifyAdmins, notifyPromoter } from './mailer.js';
import { departments } from '../src/data.js';

const actions = new Set(['view', 'whatsapp', 'instagram', 'share', 'schedule']);
const clickTypes = new Set(['vue', 'whatsapp', 'instagram', 'pataje', 'google', 'apple', 'outlook']);
const reportCategories = new Set(['incorrect_info', 'unsafe', 'spam', 'other']);
const tiers = { gold: { label: 'Gwo evènman', capacity: 3, days: 0 }, red: { label: 'Sponsorisé', capacity: null, days: 15 }, blue: { label: 'Sponsorisé', capacity: null, days: 22 }, standard: { label: 'Gratis', capacity: null, days: 0 } };
function nowSQL() { return new Date().toISOString().slice(0, 19).replace('T', ' '); }
function safeText(value, max) { return String(value || '').trim().slice(0, max); }
function publicationSource(value) { return value === 'pwogram' ? 'pwogram' : 'organizer'; }
function normalizePhone(value) { const raw = safeText(value, 40); if (!raw) return null; const digits = raw.replace(/\D/g, ''); if (digits.length === 8) return `+509${digits}`; if (digits.length === 11 && digits.startsWith('509')) return `+${digits}`; return null; }
function normalizeInstagram(value) { const raw = safeText(value, 255).replace(/^@/, ''); if (!raw) return null; const match = raw.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]+)\/?(?:\?.*)?$/i) || raw.match(/^([A-Za-z0-9._]+)$/); return match ? `https://www.instagram.com/${match[1]}/` : null; }
function validPlace(departmentId, cityId) { const department = departments.find((item) => item.id === departmentId); return Boolean(department && department.cities.some((item) => item.id === cityId)); }
const MAX_POSTER_BYTES = 8 * 1024 * 1024;
function decodeEvent(row) { const { poster_blob: _posterBlob, ...safeRow } = row; return { ...safeRow, categories: JSON.parse(row.categories_json || '[]'), online: Boolean(row.online) }; }
function detectPosterMime(buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  return null;
}

function hasSpam(value) {
  const text = String(value || '');
  const links = text.match(/https?:\/\//gi) || [];
  return /<\/?script\b|javascript:|data:text\/html|<iframe\b/i.test(text) || links.length > 3 || /(.)\1{14,}/u.test(text);
}

function automationSettings(rows) {
  return Object.fromEntries(rows.map((row) => [row.setting_key, Boolean(row.enabled)]));
}

function readMultipart(req) {
  return new Promise((resolve, reject) => {
    let parser;
    try { parser = Busboy({ headers: req.headers, limits: { fields: 80, files: 2, fileSize: MAX_POSTER_BYTES } }); } catch { reject(Object.assign(new Error('invalid_multipart'), { code: 'invalid_multipart' })); return; }
    const fields = {};
    const files = {};
    let rejectedFile = false;
    parser.on('field', (name, value) => { fields[name] = value; });
    parser.on('file', (name, stream, info) => {
      if (!['posterFile', 'paymentProofFile'].includes(name)) { stream.resume(); return; }
      const chunks = [];
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('limit', () => { rejectedFile = true; });
      stream.on('end', () => { files[name] = { filename: safeText(info.filename, 255), mimeType: info.mimeType, buffer: Buffer.concat(chunks) }; });
    });
    parser.on('error', (error) => reject(error));
    parser.on('close', () => {
      if (rejectedFile) { reject(Object.assign(new Error('file_too_large'), { code: 'file_too_large' })); return; }
      resolve({ fields, files });
    });
    req.pipe(parser);
  });
}
function publicEvent(row) {
  const posterType = row.poster_mime === 'application/pdf' ? 'pdf' : 'image';
  const poster = row.poster_mime ? { url: `/api/events/${encodeURIComponent(row.id)}/poster`, type: posterType, uploaded: true, name: row.poster_name, alt: { kre: `Afich ${row.name_kre}`, fr: `Affiche ${row.name_fr}` } } : null;
  return { id: row.id, name: { kre: row.name_kre, fr: row.name_fr }, description: { kre: row.description_kre, fr: row.description_fr }, date: row.event_date, time: row.event_time || '', endTime: row.end_time || '', allDay: Boolean(row.all_day), department: row.department || '', city: row.city || '', zone: row.zone || '', price: { kre: row.price_kre, fr: row.price_fr }, whatsapp: row.whatsapp_phone || '', instagram: row.instagram_url || '', categories: JSON.parse(row.categories_json || '[]'), online: Boolean(row.online), poster, publicationSource: publicationSource(row.publication_source), organizer: { name: row.organizer_name || '', contact: row.organizer_contact || '', email: row.organizer_email || '' } };
}
export async function runAutomations() {
  const [[lock]] = await query("SELECT GET_LOCK('pwogram_automation_v1', 0) AS acquired");
  if (!Number(lock?.acquired)) return;
  try {
    const [settingRows] = await query('SELECT setting_key, enabled FROM automation_settings');
    const settings = automationSettings(settingRows);
    if (settings.expire_placements) await query("UPDATE events SET paid_status = 'expired' WHERE tier_expires_at IS NOT NULL AND tier_expires_at <= NOW() AND paid_status = 'confirmed'");
    if (settings.remove_past_events) await query("UPDATE events SET status = 'rejected' WHERE event_date < CURDATE() AND status = 'approved'");
    await query("UPDATE promoter_trials SET status = 'expired' WHERE status = 'active' AND ends_at <= NOW()");

    if (settings.send_reminders) {
      const [trialRows] = await query("SELECT pt.promoter_id, u.email, GREATEST(0, DATEDIFF(pt.ends_at, NOW())) AS days_remaining FROM promoter_trials pt JOIN users u ON u.id = pt.promoter_id WHERE pt.status = 'active' AND DATEDIFF(pt.ends_at, NOW()) IN (7, 3, 1)");
      for (const trial of trialRows) {
        const dueKey = `trial-${Number(trial.days_remaining)}`;
        const [inserted] = await query('INSERT IGNORE INTO automation_notifications (kind, entity_id, due_key, created_at) VALUES (?, ?, ?, ?)', ['trial_reminder', trial.promoter_id, dueKey, nowSQL()]);
        if (inserted.affectedRows) void notifyPromoter(trial.email, 'PwoGram — rappel de votre essai gratuit / Rapèl sou esè gratis ou a', notificationText({
          titleFr: `Votre essai gratuit expire dans ${Number(trial.days_remaining)} jour(s).`,
          titleKre: `Esè gratis ou a ap fini nan ${Number(trial.days_remaining)} jou.`,
          detailsFr: 'Connectez-vous à votre espace promoteur pour suivre vos événements et vos demandes.',
          detailsKre: 'Konekte nan espas pwomotè ou a pou suiv evènman ak demann ou yo.',
        }));
      }

      const [placementRows] = await query("SELECT e.id, e.name_fr, e.name_kre, e.tier_expires_at, u.email FROM events e JOIN users u ON u.id = e.owner_id WHERE e.paid_status = 'confirmed' AND e.tier_expires_at > NOW() AND e.tier_expires_at <= DATE_ADD(NOW(), INTERVAL 1 DAY)");
      for (const event of placementRows) {
        const dueKey = String(event.tier_expires_at);
        const [inserted] = await query('INSERT IGNORE INTO automation_notifications (kind, entity_id, due_key, created_at) VALUES (?, ?, ?, ?)', ['placement_reminder', event.id, dueKey, nowSQL()]);
        if (inserted.affectedRows) void notifyPromoter(event.email, 'PwoGram — expiration prochaine / Plas ou a pral fini', notificationText({
          titleFr: 'Votre placement payant expire dans moins de 24 heures.',
          titleKre: 'Plas peye ou a ap fini nan mwens pase 24 èdtan.',
          eventNameFr: event.name_fr,
          eventNameKre: event.name_kre,
          detailsFr: 'Consultez votre tableau promoteur pour connaître la date d’expiration.',
          detailsKre: 'Gade tablo pwomotè ou a pou wè dat plas la ap fini.',
        }));
      }
    }
  } finally {
    await query("SELECT RELEASE_LOCK('pwogram_automation_v1')");
  }
}

function trialNotice(trial) {
  if (!trial) return null;
  if (trial.status === 'expired') return 'expired';
  const days = Number(trial.days_remaining);
  if (days <= 1) return '1';
  if (days <= 3) return '3';
  if (days <= 7) return '7';
  return null;
}

async function track(req, res) {
  const body = await readBody(req); const eventId = safeText(body.eventId, 80); const action = safeText(body.action, 20); if (!eventId || !actions.has(action)) return fail(res, 400, 'invalid_metric');
  await query('INSERT INTO metrics (event_id, action, referrer, created_at) VALUES (?, ?, ?, ?)', [eventId, action, safeText(body.referrer, 512) || null, nowSQL()]); return sendJson(res, 201, { ok: true });
}

async function trackClick(req, res) { const body = await readBody(req); const eventId = safeText(body.eventId, 80); const type = safeText(body.type, 20); if (!eventId || !clickTypes.has(type)) return fail(res, 400, 'invalid_click'); await query('INSERT INTO clics (event_id, type, created_at) VALUES (?, ?, ?)', [eventId, type, nowSQL()]); return sendJson(res, 201, { ok: true }); }

async function createPublicReport(req, res) {
  if (!requireSameOrigin(req, res)) return;
  const body = await readBody(req);
  const eventId = safeText(body.eventId, 80);
  const category = reportCategories.has(body.category) ? body.category : 'other';
  const note = safeText(body.note, 500);
  if (!eventId || note.length < 5) return fail(res, 400, 'invalid_report');
  const [[event]] = await query("SELECT id, name_fr, name_kre FROM events WHERE id = ? AND status = 'approved' AND event_date >= CURDATE()", [eventId]);
  if (!event) return fail(res, 404, 'event_not_found');
  const reportId = randomUUID();
  await query('INSERT INTO reports (id, event_id, category, note, status, created_at) VALUES (?, ?, ?, ?, \'open\', ?)', [reportId, eventId, category, note, nowSQL()]);
  void notifyAdmins('PwoGram — nouveau signalement / Nouvo siy alman', notificationText({
    titleFr: `Un nouveau signalement concerne l’événement « ${event.name_fr} ».`,
    titleKre: `Gen yon nouvo siy alman sou evènman « ${event.name_kre} ».`,
    detailsFr: `Catégorie : ${category}. Note : ${note}`,
    detailsKre: `Kategori : ${category}. Nòt : ${note}`,
  }));
  return sendJson(res, 201, { ok: true, id: reportId, status: 'open' });
}

async function publicEvents(req, res) { const [rows] = await query("SELECT id, name_kre, name_fr, description_kre, description_fr, event_date, event_time, end_time, all_day, department, city, zone, price_kre, price_fr, whatsapp_phone, instagram_url, categories_json, online, poster_mime, poster_name, publication_source, organizer_name, organizer_contact, organizer_email FROM events WHERE status = 'approved' AND event_date >= CURDATE() ORDER BY event_date ASC, event_time ASC, created_at ASC"); return sendJson(res, 200, { ok: true, events: rows.map(publicEvent) }); }
async function servePoster(req, res, id) { const [[row]] = await query('SELECT poster_blob, poster_mime, poster_name, poster_size FROM events WHERE id = ? AND status = \'approved\'', [id]); if (!row?.poster_blob || !row.poster_mime) { res.writeHead(404); res.end('Poster not found'); return; } res.writeHead(200, { 'Content-Type': row.poster_mime, 'Content-Length': row.poster_size || row.poster_blob.length, 'Content-Disposition': `inline; filename="${String(row.poster_name || 'poster').replace(/[^A-Za-z0-9._-]/g, '_')}"`, 'Cache-Control': 'public, max-age=3600' }); res.end(row.poster_blob); }
async function adminServePoster(req, res, id) { if (!await requireUser(req, res, ['admin'])) return; const [[row]] = await query('SELECT poster_blob, poster_mime, poster_name, poster_size FROM events WHERE id = ?', [id]); if (!row?.poster_blob || !row.poster_mime) { res.writeHead(404); res.end('Poster not found'); return; } res.writeHead(200, { 'Content-Type': row.poster_mime, 'Content-Length': row.poster_size || row.poster_blob.length, 'Content-Disposition': `inline; filename="${String(row.poster_name || 'poster').replace(/[^A-Za-z0-9._-]/g, '_')}"`, 'Cache-Control': 'no-store' }); res.end(row.poster_blob); }
async function adminServePaymentProof(req, res, id) { if (!await requireUser(req, res, ['admin'])) return; const [[row]] = await query('SELECT proof_blob, proof_mime, proof_name, proof_size FROM payment_proofs WHERE id = ?', [id]); if (!row?.proof_blob) { res.writeHead(404); res.end('Payment proof not found'); return; } res.writeHead(200, { 'Content-Type': row.proof_mime, 'Content-Length': row.proof_size || row.proof_blob.length, 'Content-Disposition': `inline; filename="${String(row.proof_name || 'payment-proof').replace(/[^A-Za-z0-9._-]/g, '_')}"`, 'Cache-Control': 'no-store' }); res.end(row.proof_blob); }

async function promoterDashboard(req, res) {
  const user = await requireUser(req, res, ['promoter', 'admin']); if (!user) return;
  const [eventRows] = await query('SELECT * FROM events WHERE owner_id = ? ORDER BY event_date ASC, event_time ASC', [user.id]);
  const [[trialRow]] = await query('SELECT promoter_id, starts_at, ends_at, status, GREATEST(0, DATEDIFF(ends_at, NOW())) AS days_remaining FROM promoter_trials WHERE promoter_id = ?', [user.id]);
  const trial = trialRow ? { ...trialRow, days_remaining: Number(trialRow.days_remaining), notice: trialNotice(trialRow), all_features_accessible: true } : null;
  const events = [];
  for (const row of eventRows) {
    const [metrics] = await query('SELECT action, COUNT(*) AS count FROM metrics WHERE event_id = ? GROUP BY action', [row.id]);
    const counts = Object.fromEntries(metrics.map((item) => [item.action, Number(item.count)]));
    const [daily] = await query("SELECT DATE(created_at) AS day, COUNT(*) AS count FROM metrics WHERE event_id = ? AND action = 'view' GROUP BY DATE(created_at) ORDER BY day DESC LIMIT 14", [row.id]);
    events.push({ ...decodeEvent(row), stats: { views: counts.view || 0, whatsapp: counts.whatsapp || 0, instagram: counts.instagram || 0, share: counts.share || 0, schedule: counts.schedule || 0, daily: daily.reverse() } });
  }
  return sendJson(res, 200, { ok: true, user, events, trial, rules: { tiers, noPersonalData: true, paidOptionsAccessibleDuringTrial: true } });
}

async function createEvent(req, res) {
  const user = await requireUser(req, res, ['promoter', 'admin']); if (!user) return;
  const { fields: body, files } = await readMultipart(req); const poster = files.posterFile; const paymentProof = files.paymentProofFile; const id = `${Date.now()}-${randomUUID().slice(0, 8)}`; let categories = [];
  try { categories = JSON.parse(body.categories || '[]'); } catch { categories = []; }
  categories = Array.isArray(categories) ? categories.slice(0, 3).map((item) => safeText(item, 40)) : [];
  const nameKre = safeText(body.nameKre, 180); const nameFr = safeText(body.nameFr, 180); const allDay = body.allDay === 'true'; const online = body.online === 'true'; const department = safeText(body.department, 80); const city = safeText(body.city, 120); if (!nameKre || !nameFr || !body.date || (!body.time && !allDay)) return fail(res, 400, 'missing_event_fields'); if (!online && !validPlace(department, city)) return fail(res, 400, 'missing_place'); const whatsapp = normalizePhone(body.whatsappPhone); const instagram = normalizeInstagram(body.instagram); if (body.whatsappPhone && !whatsapp) return fail(res, 400, 'invalid_whatsapp'); if (body.instagram && !instagram) return fail(res, 400, 'invalid_instagram'); if (hasSpam(nameKre) || hasSpam(nameFr) || hasSpam(body.descriptionKre) || hasSpam(body.descriptionFr)) return fail(res, 400, 'spam_detected');
  let posterData = { buffer: null, mime: null, name: null, size: null }; if (poster?.buffer?.length) { const detectedMime = detectPosterMime(poster.buffer); if (!detectedMime) return fail(res, 400, 'invalid_file_format'); posterData = { buffer: poster.buffer, mime: detectedMime, name: poster.filename || 'poster', size: poster.buffer.length }; }
  const paidTier = ['gold', 'red', 'blue'].includes(body.tier); let paymentData = null;
  if (paidTier) {
    const method = ['moncash', 'natcash'].includes(body.paymentMethod) ? body.paymentMethod : null;
    const amount = safeText(body.declaredPaidAmount, 80); const reference = safeText(body.transactionReference, 160);
    if (!method || !amount || !reference || !paymentProof?.buffer?.length) return fail(res, 400, 'payment_proof_required');
    const detectedMime = detectPosterMime(paymentProof.buffer); if (!detectedMime) return fail(res, 400, 'invalid_file_format');
    paymentData = { buffer: paymentProof.buffer, mime: detectedMime, name: paymentProof.filename || 'payment-proof', size: paymentProof.buffer.length, method, amount, reference };
  }
  await withTransaction(async (connection) => {
    await connection.execute(`INSERT INTO events (id, owner_id, name_kre, name_fr, description_kre, description_fr, event_date, event_time, end_time, all_day, department, city, zone, price_kre, price_fr, whatsapp_phone, instagram_url, categories_json, online, poster_blob, poster_mime, poster_name, poster_size, poster_uploaded_at, publication_source, organizer_name, organizer_contact, organizer_email, status, requested_tier, paid_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'organizer', ?, ?, ?, 'pending', ?, ?, ?)`, [id, user.id, nameKre, nameFr, safeText(body.descriptionKre, 2000), safeText(body.descriptionFr, 2000), body.date, allDay ? null : safeText(body.time, 20), allDay ? null : safeText(body.endTime, 20) || null, allDay ? 1 : 0, online ? null : department, online ? null : city, online ? null : safeText(body.zone, 120) || null, safeText(body.priceKre, 80) || 'Gratis', safeText(body.priceFr, 80) || 'Gratuit', whatsapp, instagram, JSON.stringify(categories), online ? 1 : 0, posterData.buffer, posterData.mime, posterData.name, posterData.size, posterData.buffer ? nowSQL() : null, safeText(body.organizerName, 180) || null, whatsapp, user.email, paidTier ? body.tier : 'standard', paidTier ? 'pending' : 'unpaid', nowSQL()]);
    if (paymentData) await connection.execute('INSERT INTO payment_proofs (id, event_id, promoter_id, amount_declared, payment_method, transaction_reference, proof_blob, proof_mime, proof_name, proof_size, status, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, \'pending_verification\', ?)', [randomUUID(), id, user.id, paymentData.amount, paymentData.method, paymentData.reference, paymentData.buffer, paymentData.mime, paymentData.name, paymentData.size, nowSQL()]);
  });
  void notifyAdmins('PwoGram — nouvelle soumission / Nouvo soumèt', notificationText({
    titleFr: 'Un promoteur a soumis un nouvel événement à valider.',
    titleKre: 'Yon pwomotè soumèt yon nouvo evènman pou validasyon.',
    eventNameFr: nameFr,
    eventNameKre: nameKre,
    detailsFr: `Statut : en attente. Formule : ${body.tier || 'standard'}. Promoteur : ${user.email}`,
    detailsKre: `Estati : ann atant. Fòmil : ${body.tier || 'standard'}. Pwomotè : ${user.email}`,
  }));
  return sendJson(res, 201, { ok: true, id, status: 'pending', whatsapp, instagram, poster: Boolean(posterData.buffer), paymentProof: Boolean(paymentData) });
}

async function createAdminEvent(req, res) {
  const admin = await requireUser(req, res, ['admin']); if (!admin) return;
  const body = await readBody(req);
  const nameKre = safeText(body.nameKre, 180); const nameFr = safeText(body.nameFr, 180);
  const descriptionKre = safeText(body.descriptionKre, 2000); const descriptionFr = safeText(body.descriptionFr, 2000);
  const allDay = body.allDay === true || body.allDay === 'true'; const online = body.online === true || body.online === 'true';
  const department = safeText(body.department, 80); const city = safeText(body.city, 120);
  if (!nameKre || !nameFr || !descriptionKre || !descriptionFr || !body.date || (!body.time && !allDay)) return fail(res, 400, 'missing_event_fields');
  if (!online && !validPlace(department, city)) return fail(res, 400, 'missing_place');
  const categories = Array.isArray(body.categories) ? body.categories.slice(0, 3).map((item) => safeText(item, 40)) : [];
  const id = `pwogram-${Date.now()}-${randomUUID().slice(0, 8)}`;
  await query(`INSERT INTO events (id, owner_id, name_kre, name_fr, description_kre, description_fr, event_date, event_time, end_time, all_day, department, city, zone, price_kre, price_fr, whatsapp_phone, instagram_url, categories_json, online, publication_source, organizer_name, organizer_contact, organizer_email, status, requested_tier, paid_status, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', 'standard', 'unpaid', ?)`, [id, nameKre, nameFr, descriptionKre, descriptionFr, body.date, allDay ? null : safeText(body.time, 20), allDay ? null : safeText(body.endTime, 20) || null, allDay ? 1 : 0, online ? null : department, online ? null : city, online ? null : safeText(body.zone, 120) || null, safeText(body.priceKre, 80) || 'Gratis', safeText(body.priceFr, 80) || 'Gratuit', normalizePhone(body.organizerContact), normalizeInstagram(body.instagram), JSON.stringify(categories), online ? 1 : 0, publicationSource(body.publicationSource), safeText(body.organizerName, 180) || null, safeText(body.organizerContact, 255) || null, safeText(body.organizerEmail, 254) || null, nowSQL()]);
  return sendJson(res, 201, { ok: true, id, status: 'approved', publicationSource: publicationSource(body.publicationSource) });
}

async function adminOverview(req, res) {
  const user = await requireUser(req, res, ['admin']); if (!user) return;
  const [[pending]] = await query("SELECT COUNT(*) AS count FROM events WHERE status = 'pending'");
  const [[paid]] = await query("SELECT COUNT(*) AS count FROM events WHERE paid_status = 'confirmed' AND (tier_expires_at IS NULL OR tier_expires_at > NOW())");
  const [[visits]] = await query("SELECT COUNT(*) AS count FROM metrics WHERE action = 'view' AND created_at >= CURDATE()");
  const [[reports]] = await query("SELECT COUNT(*) AS count FROM reports WHERE status = 'open'");
  const [events] = await query("SELECT e.id, e.name_kre, e.name_fr, e.description_kre, e.description_fr, e.event_date, e.event_time, e.department, e.city, e.zone, e.price_kre, e.price_fr, e.requested_tier, e.paid_status, e.tier_expires_at, e.status, e.poster_mime, e.poster_name, e.publication_source, e.organizer_name, e.organizer_contact, e.organizer_email, e.created_at, u.email AS owner_email, pp.id AS payment_proof_id, pp.status AS payment_proof_status, pp.amount_declared, pp.payment_method, pp.transaction_reference FROM events e LEFT JOIN users u ON u.id = e.owner_id LEFT JOIN (SELECT event_id, MAX(submitted_at) AS submitted_at FROM payment_proofs GROUP BY event_id) latest_pp ON latest_pp.event_id = e.id LEFT JOIN payment_proofs pp ON pp.event_id = latest_pp.event_id AND pp.submitted_at = latest_pp.submitted_at WHERE e.status IN ('pending','approved','rejected') ORDER BY CASE e.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, e.event_date ASC, e.created_at ASC LIMIT 50");
  const [reportRows] = await query("SELECT * FROM reports WHERE status = 'open' ORDER BY created_at DESC LIMIT 50");
  const [settings] = await query('SELECT setting_key, enabled FROM automation_settings ORDER BY setting_key');
  const [trialRows] = await query("SELECT pt.promoter_id, u.email, pt.starts_at, pt.ends_at, pt.status, GREATEST(0, DATEDIFF(pt.ends_at, NOW())) AS days_remaining FROM promoter_trials pt JOIN users u ON u.id = pt.promoter_id ORDER BY pt.status ASC, pt.ends_at ASC");
  const trials = trialRows.map((trial) => ({ ...trial, days_remaining: Number(trial.days_remaining), notice: trialNotice(trial), all_features_accessible: true }));
  return sendJson(res, 200, { ok: true, summary: { pending: Number(pending.count), paid: Number(paid.count), visitsToday: Number(visits.count), reports: Number(reports.count) }, events, reports: reportRows, trials, settings: Object.fromEntries(settings.map((row) => [row.setting_key, Boolean(row.enabled)])), tiers });
}

async function adminEventAction(req, res, id) { if (!requireSameOrigin(req, res)) return; const admin = await requireUser(req, res, ['admin']); if (!admin) return; const body = await readBody(req); const status = ['approved', 'rejected'].includes(body.status) ? body.status : null; if (!status) return fail(res, 400, 'invalid_status'); const [[event]] = await query('SELECT e.id, e.name_fr, e.name_kre, u.email AS owner_email FROM events e LEFT JOIN users u ON u.id = e.owner_id WHERE e.id = ?', [id]); if (!event) return fail(res, 404, 'event_not_found'); await query('UPDATE events SET status = ? WHERE id = ?', [status, id]); if (event.owner_email) void notifyPromoter(event.owner_email, `PwoGram — statut de votre événement / Estati evènman ou a : ${status}`, notificationText({ titleFr: status === 'approved' ? 'Votre événement a été approuvé.' : 'Votre événement a été refusé.', titleKre: status === 'approved' ? 'Yo apwouve evènman ou a.' : 'Yo refize evènman ou a.', eventNameFr: event.name_fr, eventNameKre: event.name_kre, detailsFr: status === 'approved' ? 'Il est maintenant éligible à la publication selon les règles de PwoGram.' : 'Consultez votre espace promoteur pour suivre la demande.', detailsKre: status === 'approved' ? 'Kounye a li kapab parèt sou PwoGram selon règ yo.' : 'Gade espas pwomotè ou a pou suiv demann lan.' })); return sendJson(res, 200, { ok: true, status }); }
async function adminOriginAction(req, res, id) { if (!requireSameOrigin(req, res)) return; if (!await requireUser(req, res, ['admin'])) return; const body = await readBody(req); const source = publicationSource(body.publicationSource); const contact = safeText(body.organizerContact, 255); const normalizedContact = contact ? normalizePhone(contact) : null; if (contact && !normalizedContact) return fail(res, 400, 'invalid_whatsapp'); const [[event]] = await query('SELECT id FROM events WHERE id = ?', [id]); if (!event) return fail(res, 404, 'event_not_found'); await query('UPDATE events SET publication_source = ?, organizer_name = ?, organizer_contact = ?, organizer_email = ? WHERE id = ?', [source, safeText(body.organizerName, 180) || null, normalizedContact || contact || null, safeText(body.organizerEmail, 254) || null, id]); return sendJson(res, 200, { ok: true, publicationSource: source }); }
async function adminReportAction(req, res, id) { if (!requireSameOrigin(req, res)) return; if (!await requireUser(req, res, ['admin'])) return; const body = await readBody(req); const status = ['removed', 'resolved', 'open'].includes(body.status) ? body.status : null; if (!status) return fail(res, 400, 'invalid_status'); const [[report]] = await query('SELECT id FROM reports WHERE id = ?', [id]); if (!report) return fail(res, 404, 'report_not_found'); await query('UPDATE reports SET status = ? WHERE id = ?', [status, id]); return sendJson(res, 200, { ok: true, status }); }
async function adminAutomation(req, res) { if (!requireSameOrigin(req, res)) return; if (!await requireUser(req, res, ['admin'])) return; const body = await readBody(req); const key = safeText(body.key, 80); if (!key) return fail(res, 400, 'invalid_setting'); await query('INSERT INTO automation_settings (setting_key, enabled, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE enabled = VALUES(enabled), updated_at = VALUES(updated_at)', [key, body.enabled ? 1 : 0, nowSQL()]); return sendJson(res, 200, { ok: true }); }
async function adminPayment(req, res) { if (!requireSameOrigin(req, res)) return; const user = await requireUser(req, res, ['admin']); if (!user) return; const body = await readBody(req); const eventId = safeText(body.eventId, 80); const tier = ['gold', 'red', 'blue'].includes(body.tier) ? body.tier : null; if (!eventId) return fail(res, 400, 'event_required'); if (!tier) return fail(res, 400, 'paid_tier_required'); const [[event]] = await query('SELECT id, status, event_date, name_fr, name_kre, u.email AS owner_email FROM events e LEFT JOIN users u ON u.id = e.owner_id WHERE e.id = ?', [eventId]); if (!event) return fail(res, 404, 'event_not_found'); if (event.status === 'rejected') return fail(res, 409, 'event_rejected'); if (tier === 'gold') { const [[activeGold]] = await query("SELECT COUNT(*) AS count FROM events WHERE requested_tier = 'gold' AND paid_status = 'confirmed' AND tier_expires_at > NOW() AND id <> ?", [eventId]); if (Number(activeGold.count) >= tiers.gold.capacity) return fail(res, 409, 'gold_capacity_reached'); } const expires = tier === 'gold' ? `${event.event_date} 23:59:59` : new Date(Date.now() + tiers[tier].days * 86400000).toISOString().slice(0, 19).replace('T', ' '); await query('UPDATE events SET paid_status = \'confirmed\', requested_tier = ?, tier_expires_at = ? WHERE id = ?', [tier, expires, eventId]); await query("UPDATE payment_proofs SET status = 'confirmed', reviewed_at = ?, reviewed_by = ? WHERE event_id = ? AND status = 'pending_verification'", [nowSQL(), user.id, eventId]); if (event.owner_email) void notifyPromoter(event.owner_email, 'PwoGram — paiement confirmé / Peman konfime', notificationText({ titleFr: 'Votre paiement a été confirmé.', titleKre: 'Yo konfime peman ou a.', eventNameFr: event.name_fr, eventNameKre: event.name_kre, detailsFr: `Le placement ${tier} est actif jusqu’au ${expires}.`, detailsKre: `Plas ${tier} la aktif jouk ${expires}.` })); return sendJson(res, 200, { ok: true, expiresAt: expires }); }

export async function handleApiRequest(req, res, next) {
  if (!req.url?.startsWith('/api/')) return next?.();
  await ready;
  try {
    await runAutomations();
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/api/analytics') return track(req, res);
    if (req.method === 'POST' && url.pathname === '/api/clics') return trackClick(req, res);
    if (req.method === 'POST' && url.pathname === '/api/reports') return createPublicReport(req, res);
    if (req.method === 'GET' && url.pathname === '/api/events/public') return publicEvents(req, res);
    const posterMatch = url.pathname.match(/^\/api\/events\/([^/]+)\/poster$/); if (posterMatch && req.method === 'GET') return servePoster(req, res, posterMatch[1]);
    const adminPosterMatch = url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/poster$/); if (adminPosterMatch && req.method === 'GET') return adminServePoster(req, res, adminPosterMatch[1]);
    const paymentProofMatch = url.pathname.match(/^\/api\/admin\/payment-proofs\/([^/]+)$/); if (paymentProofMatch && req.method === 'GET') return adminServePaymentProof(req, res, paymentProofMatch[1]);
    if (req.method === 'GET' && url.pathname === '/api/promoter/dashboard') return promoterDashboard(req, res);
    if (req.method === 'POST' && url.pathname === '/api/events') return createEvent(req, res);
    if (req.method === 'POST' && url.pathname === '/api/admin/events') return createAdminEvent(req, res);
    if (req.method === 'GET' && url.pathname === '/api/admin/overview') return adminOverview(req, res);
    const eventMatch = url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/status$/); if (eventMatch && req.method === 'POST') return adminEventAction(req, res, eventMatch[1]);
    const originMatch = url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/origin$/); if (originMatch && req.method === 'POST') return adminOriginAction(req, res, originMatch[1]);
    const reportMatch = url.pathname.match(/^\/api\/admin\/reports\/([^/]+)\/status$/); if (reportMatch && req.method === 'POST') return adminReportAction(req, res, reportMatch[1]);
    if (req.method === 'POST' && url.pathname === '/api/admin/automation') return adminAutomation(req, res);
    if (req.method === 'POST' && url.pathname === '/api/admin/payments/confirm') return adminPayment(req, res);
    return fail(res, 404, 'not_found');
  } catch (error) {
    if (error?.code === 'file_too_large') return fail(res, 413, 'file_too_large');
    if (error?.code === 'invalid_multipart' || error?.code === 'Unexpected end of form') return fail(res, 400, 'invalid_file_format');
    console.error('[api]', error); return fail(res, 500, 'server_error');
  }
}
