import nodemailer from 'nodemailer';

const primaryEmail = (process.env.PRIMARY_SITE_EMAIL || 'pwogramhaiti@gmail.com').trim().toLowerCase();
const recoveryEmail = (process.env.RECOVERY_EMAIL || 'realsketchy7@gmail.com').trim().toLowerCase();

function smtpConfig() {
  const host = String(process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = String(process.env.SMTP_USER || '').trim();
  const password = String(process.env.SMTP_PASSWORD || '');
  const from = String(process.env.SMTP_FROM || user || primaryEmail).trim();
  if (!host || !port || !user || !password || !from) return null;
  return { host, port, user, password, from };
}

function recipients() {
  return [...new Set([primaryEmail, recoveryEmail].filter((value) => value.includes('@')))];
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

export function smtpConfigured() {
  return Boolean(smtpConfig());
}

export async function sendNotification({ to, subject, text }) {
  const config = smtpConfig();
  const destination = Array.isArray(to) ? to.filter(isEmail) : [to].filter(isEmail);
  if (!config || !destination.length) return { sent: false, skipped: true };
  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      auth: { user: config.user, pass: config.password },
    });
    await transporter.sendMail({ from: config.from, to: destination.join(', '), subject, text });
    return { sent: true };
  } catch (error) {
    console.error('[mailer] notification failed:', error?.code || error?.message || 'smtp_error');
    return { sent: false, skipped: false };
  }
}

export function notifyAdmins(subject, text) {
  return sendNotification({ to: recipients(), subject, text });
}

export function notifyPromoter(email, subject, text) {
  return sendNotification({ to: email, subject, text });
}

export function notificationText({ titleFr, titleKre, eventNameFr, eventNameKre, detailsFr, detailsKre }) {
  return [
    'PwoGram',
    '',
    titleFr,
    eventNameFr ? `Événement : ${eventNameFr}` : '',
    detailsFr,
    '',
    titleKre,
    eventNameKre ? `Evènman : ${eventNameKre}` : '',
    detailsKre,
  ].filter(Boolean).join('\n');
}
