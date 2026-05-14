// ═══════════════════════════════════════════════════════════
//  vigorWeb Backend  —  server.js
//  Email: Resend API (HTTPS — works on Railway, no SMTP ports)
//  Fix:   trust proxy 1 (fixes express-rate-limit on Railway)
// ═══════════════════════════════════════════════════════════

const express   = require('express');
const cors      = require('cors');
const helmet    = require('helmet');
const rateLimit = require('express-rate-limit');
const validator = require('validator');
const path      = require('path');
require('dotenv').config();

const app  = express();
const PORT = process.env.PORT || 3000;

// ── TRUST PROXY (required on Railway) ────────────────────
app.set('trust proxy', 1);

// ── RESEND — sends email via HTTPS, not SMTP ──────────────
// No extra npm package needed — uses Node 18 built-in fetch
async function sendEmail({ to, subject, html }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) { console.error('RESEND_API_KEY not set'); return; }

  const from = process.env.FROM_EMAIL || 'vigorWeb <onboarding@resend.dev>';

  const resp = await fetch('https://api.resend.com/emails', {
    method  : 'POST',
    headers : { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    body    : JSON.stringify({ from, to, subject, html }),
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.message || `Resend HTTP ${resp.status}`);
  return data;
}

// ── MIDDLEWARE ────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || '*' }));
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const limiter = rateLimit({
  windowMs        : 15 * 60 * 1000,
  max             : 8,
  standardHeaders : true,
  legacyHeaders   : false,
  message         : { success: false, error: 'Too many submissions. Please wait a few minutes.' },
});

// ── HELPERS ───────────────────────────────────────────────
const clean = (str, max = 300) => typeof str === 'string' ? str.trim().slice(0, max) : '';

const formatDate = () => new Date().toLocaleString('en-GB', {
  timeZone:'Asia/Karachi', day:'2-digit', month:'short',
  year:'numeric', hour:'2-digit', minute:'2-digit',
}) + ' PKT';

// ── EMAIL TEMPLATES ───────────────────────────────────────
function buildNotification(d) {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#F2EFE9;font-family:Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#FAF8F5;border-radius:16px;overflow:hidden;border:1px solid #E4DED5">
  <tr><td style="background:#1A1815;padding:20px 32px">
    <span style="background:#E8722A;border-radius:6px;padding:4px 10px;color:#fff;font-weight:700;font-size:15px">V</span>
    <span style="color:#fff;font-weight:700;font-size:17px;margin-left:8px">vigor</span><span style="color:#4F8EF7;font-weight:700;font-size:17px">Web</span>
  </td></tr>
  <tr><td style="background:#1E50D4;padding:12px 32px">
    <p style="margin:0;color:#fff;font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase">New Website Enquiry</p>
  </td></tr>
  <tr><td style="padding:32px">
    <h2 style="margin:0 0 24px;font-size:20px;color:#1A1815">${d.firstName} ${d.lastName} wants to work with you</h2>
    <table width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-collapse:collapse">
      <tr><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#7A736C;width:130px">Name</td><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#1A1815;font-weight:500">${d.firstName} ${d.lastName}</td></tr>
      <tr><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#7A736C">Email</td><td style="padding:10px 0;border-bottom:1px solid #E4DED5"><a href="mailto:${d.email}" style="color:#1E50D4">${d.email}</a></td></tr>
      <tr><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#7A736C">Business</td><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#1A1815">${d.businessName||'—'}</td></tr>
      <tr><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#7A736C">Service</td><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#1A1815">${d.service||'—'}</td></tr>
      <tr><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#7A736C">Budget</td><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#1A1815">${d.budget||'—'}</td></tr>
      <tr><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#7A736C">Date</td><td style="padding:10px 0;border-bottom:1px solid #E4DED5;color:#1A1815">${d.date}</td></tr>
      <tr><td style="padding:10px 0;color:#7A736C;vertical-align:top">Message</td><td style="padding:10px 0;color:#1A1815;line-height:1.6">${d.message.replace(/\n/g,'<br>')}</td></tr>
    </table>
    <table style="margin-top:28px"><tr><td style="background:#1A1815;border-radius:100px">
      <a href="mailto:${d.email}?subject=Re: Your vigorWeb enquiry" style="display:block;padding:12px 26px;color:#fff;text-decoration:none;font-size:14px;font-weight:600">Reply to ${d.firstName} &rarr;</a>
    </td></tr></table>
  </td></tr>
  <tr><td style="padding:18px 32px;border-top:1px solid #E4DED5;background:#F2EFE9">
    <p style="margin:0;font-size:11px;color:#7A736C">vigorWeb &middot; official.vigorweb@gmail.com &middot; auto-generated from contact form</p>
  </td></tr>
</table></td></tr></table></body></html>`;
}

function buildAutoReply(d) {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#F2EFE9;font-family:Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px">
<tr><td align="center">
<table width="580" cellpadding="0" cellspacing="0" style="background:#FAF8F5;border-radius:16px;overflow:hidden;border:1px solid #E4DED5">
  <tr><td style="background:#1A1815;padding:20px 32px">
    <span style="background:#E8722A;border-radius:6px;padding:4px 10px;color:#fff;font-weight:700;font-size:15px">V</span>
    <span style="color:#fff;font-weight:700;font-size:17px;margin-left:8px">vigor</span><span style="color:#4F8EF7;font-weight:700;font-size:17px">Web</span>
  </td></tr>
  <tr><td style="padding:32px">
    <h2 style="margin:0 0 12px;font-size:20px;color:#1A1815">Hi ${d.firstName}, we got your message!</h2>
    <p style="font-size:15px;color:#3D3A36;line-height:1.7;margin:0 0 20px">Thanks for reaching out to vigorWeb. We have received your enquiry and will be in touch <strong>within a few hours</strong>.</p>
    <div style="background:#F2EFE9;border-radius:10px;padding:20px;margin-bottom:24px;font-size:14px;color:#3D3A36;line-height:1.8;border:1px solid #E4DED5">
      <strong>Your enquiry summary:</strong><br>
      Service: ${d.service||'Not specified'}<br>
      Budget: ${d.budget||'Not specified'}<br>
      Business: ${d.businessName||'Not specified'}
    </div>
    <p style="font-size:15px;color:#3D3A36;line-height:1.7;margin:0 0 24px">Feel free to reply to this email with any extra details. We read every message personally.</p>
    <p style="font-size:15px;color:#3D3A36;margin:0">Talk soon,<br><strong>The vigorWeb Team</strong></p>
  </td></tr>
  <tr><td style="padding:18px 32px;border-top:1px solid #E4DED5;background:#F2EFE9">
    <p style="margin:0;font-size:11px;color:#7A736C">official.vigorweb@gmail.com &middot; vigorWeb &middot; US · UK · AUS · UAE</p>
  </td></tr>
</table></td></tr></table></body></html>`;
}

// ── ROUTES ────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status    : 'ok',
    service   : 'vigorWeb backend',
    emailMode : 'resend-api',
    resend    : process.env.RESEND_API_KEY ? 'configured ✅' : 'MISSING ❌ — add RESEND_API_KEY in Railway Variables',
    timestamp : new Date().toISOString(),
  });
});

app.post('/api/contact', limiter, async (req, res) => {
  const { firstName, lastName, email, businessName, service, budget, message } = req.body;

  const errors = [];
  if (!firstName || clean(firstName).length < 2) errors.push('Please enter your first name.');
  if (!email || !validator.isEmail(String(email).trim())) errors.push('Please enter a valid email address.');
  if (!message || clean(message).length < 10) errors.push('Please describe your project (at least 10 characters).');
  if (errors.length) return res.status(400).json({ success: false, errors });

  const d = {
    firstName    : clean(firstName),
    lastName     : clean(lastName     || ''),
    email        : clean(email).toLowerCase(),
    businessName : clean(businessName || ''),
    service      : clean(service      || ''),
    budget       : clean(budget       || ''),
    message      : clean(message, 3000),
    date         : formatDate(),
  };

  // Respond instantly — never make the user wait
  res.status(200).json({ success: true, message: 'Enquiry received!' });

  // Send both emails in background via Resend HTTPS API
  const notifyTo = process.env.NOTIFY_EMAIL || 'official.vigorweb@gmail.com';

  Promise.all([
    sendEmail({ to: notifyTo,  subject: `New enquiry — ${d.businessName || d.firstName} (${d.service || 'General'})`, html: buildNotification(d) }),
    sendEmail({ to: d.email,   subject: `We received your message, ${d.firstName}!`, html: buildAutoReply(d) }),
  ])
  .then(() => console.log(`✅ Emails sent — ${d.email}`))
  .catch(err  => console.error(`❌ Email error — ${err.message}`));
});

app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`vigorWeb running on port ${PORT}`);
  console.log(`Resend: ${process.env.RESEND_API_KEY ? '✅ configured' : '❌ RESEND_API_KEY missing'}`);
});

module.exports = app;
