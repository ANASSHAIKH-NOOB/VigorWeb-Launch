// ═══════════════════════════════════════════════════════════
//  vigorWeb Backend  —  server.js
//  Stack : Node.js · Express · Nodemailer (Gmail)
//  No database — every enquiry is emailed instantly.
// ═══════════════════════════════════════════════════════════

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const nodemailer = require('nodemailer');
const validator = require('validator');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// ── GMAIL TRANSPORTER ────────────────────────────────────────
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_PASS },
  connectionTimeout: 6000,
  greetingTimeout: 6000,
  socketTimeout: 8000,
  pool: true,
  maxConnections: 3,
});

// Log Gmail status on startup (non-blocking)
transporter.verify((err) => {
  if (err) console.error('Gmail NOT connected:', err.message, '— check GMAIL_USER/GMAIL_PASS in Railway Variables');
  else console.log('Gmail connected and ready');
});

// ── MIDDLEWARE ───────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: false, // disabled so the HTML page loads properly
}));
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || '*' }));
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Rate limit — max 8 form submissions per IP per 15 minutes
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: { success: false, error: 'Too many submissions. Please wait a few minutes.' },
});

// ── HELPERS ──────────────────────────────────────────────────
function clean(str, max = 300) {
  if (typeof str !== 'string') return '';
  return str.trim().slice(0, max);
}

function formatDate() {
  return new Date().toLocaleString('en-GB', {
    timeZone: 'Asia/Karachi',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }) + ' PKT';
}

// ── EMAIL TEMPLATES ──────────────────────────────────────────

// The notification email YOU receive
function buildNotificationEmail(d) {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#F2EFE9;font-family:'Segoe UI',Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#FAF8F5;border-radius:16px;overflow:hidden;border:1px solid #E4DED5">

  <!-- Header -->
  <tr>
    <td style="background:#1A1815;padding:24px 32px;display:flex;align-items:center">
      <table><tr>
        <td style="background:#E8722A;border-radius:6px;width:32px;height:32px;text-align:center;vertical-align:middle">
          <span style="color:#fff;font-weight:700;font-size:16px;line-height:32px">V</span>
        </td>
        <td style="padding-left:10px">
          <span style="color:#fff;font-weight:700;font-size:18px;letter-spacing:-.5px">vigor</span><span style="color:#1E50D4;font-weight:700;font-size:18px">Web</span>
        </td>
      </tr></table>
    </td>
  </tr>

  <!-- Title bar -->
  <tr>
    <td style="background:#1E50D4;padding:14px 32px">
      <p style="margin:0;color:#fff;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase">New Website Enquiry</p>
    </td>
  </tr>

  <!-- Body -->
  <tr><td style="padding:32px">
    <h2 style="margin:0 0 24px;font-size:22px;color:#1A1815;font-weight:700">
      ${d.firstName} ${d.lastName} wants to work with you
    </h2>

    <table width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-collapse:collapse">
      ${row('Name', `${d.firstName} ${d.lastName}`)}
      ${row('Email', `<a href="mailto:${d.email}" style="color:#1E50D4">${d.email}</a>`)}
      ${row('Business', d.businessName || '—')}
      ${row('Service', d.service || '—')}
      ${row('Budget', d.budget || '—')}
      ${row('Message', d.message.replace(/\n/g, '<br>'), true)}
      ${row('Submitted', d.date)}
    </table>

    <!-- CTA -->
    <table style="margin-top:28px"><tr>
      <td style="background:#1A1815;border-radius:100px">
        <a href="mailto:${d.email}?subject=Re: Your vigorWeb enquiry"
           style="display:block;padding:13px 28px;color:#fff;text-decoration:none;font-size:14px;font-weight:600">
          Reply to ${d.firstName} &rarr;
        </a>
      </td>
    </tr></table>

  </td></tr>

  <!-- Footer -->
  <tr>
    <td style="padding:20px 32px;border-top:1px solid #E4DED5;background:#F2EFE9">
      <p style="margin:0;font-size:12px;color:#7A736C">
        vigorWeb &middot; official.vigorweb@gmail.com<br>
        This notification was generated automatically from your website contact form.
      </p>
    </td>
  </tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

function row(label, value, noBottom = false) {
  return `
  <tr>
    <td style="padding:11px 0;border-bottom:${noBottom ? 'none' : '1px solid #E4DED5'};color:#7A736C;width:120px;vertical-align:top">${label}</td>
    <td style="padding:11px 0;border-bottom:${noBottom ? 'none' : '1px solid #E4DED5'};color:#1A1815;font-weight:500">${value}</td>
  </tr>`;
}

// The auto-reply email the CLIENT receives
function buildAutoReply(d) {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#F2EFE9;font-family:'Segoe UI',Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px">
<tr><td align="center">
<table width="580" cellpadding="0" cellspacing="0" style="background:#FAF8F5;border-radius:16px;overflow:hidden;border:1px solid #E4DED5">

  <tr>
    <td style="background:#1A1815;padding:24px 32px">
      <table><tr>
        <td style="background:#E8722A;border-radius:6px;width:32px;height:32px;text-align:center;vertical-align:middle">
          <span style="color:#fff;font-weight:700;font-size:16px;line-height:32px">V</span>
        </td>
        <td style="padding-left:10px">
          <span style="color:#fff;font-weight:700;font-size:18px">vigor</span><span style="color:#1E50D4;font-weight:700;font-size:18px">Web</span>
        </td>
      </tr></table>
    </td>
  </tr>

  <tr><td style="padding:36px 32px">

    <h2 style="margin:0 0 12px;font-size:22px;color:#1A1815;font-weight:700">
      Hi ${d.firstName}, we got your message!
    </h2>

    <p style="font-size:15px;color:#3D3A36;line-height:1.7;margin:0 0 20px">
      Thanks for reaching out to vigorWeb. We have received your enquiry and will get back to you <strong>within a few hours</strong> — usually much sooner.
    </p>

    <div style="background:#F2EFE9;border-radius:10px;padding:20px;margin-bottom:24px;font-size:14px;color:#3D3A36;line-height:1.8;border:1px solid #E4DED5">
      <strong>What you enquired about:</strong><br>
      Service: ${d.service || 'Not specified'}<br>
      Budget:  ${d.budget || 'Not specified'}<br>
      Business: ${d.businessName || 'Not specified'}
    </div>

    <p style="font-size:15px;color:#3D3A36;line-height:1.7;margin:0 0 28px">
      While you wait, feel free to reply to this email if you have any extra details to share. We read every message personally — no bots on our end (well, unless you hire us to build you one).
    </p>

    <p style="font-size:15px;color:#3D3A36;margin:0">
      Talk soon,<br>
      <strong>The vigorWeb Team</strong>
    </p>

  </td></tr>

  <tr>
    <td style="padding:20px 32px;border-top:1px solid #E4DED5;background:#F2EFE9">
      <p style="margin:0;font-size:12px;color:#7A736C">
        official.vigorweb@gmail.com<br>
        vigorWeb &middot; Websites, AI &amp; Automation for Local Businesses<br>
        US &middot; UK &middot; AUS &middot; UAE
      </p>
    </td>
  </tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

// ── ROUTES ───────────────────────────────────────────────────

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'vigorWeb backend',
    email: process.env.GMAIL_USER || 'not configured',
    timestamp: new Date().toISOString(),
  });
});

// ── POST /api/contact ─────────────────────────────
app.post('/api/contact', limiter, async (req, res) => {
  const { firstName, lastName, email, businessName, service, budget, message } = req.body;

  // Validation
  const errors = [];
  if (!firstName || clean(firstName).length < 2)
    errors.push('Please enter your first name.');
  if (!email || !validator.isEmail(String(email).trim()))
    errors.push('Please enter a valid email address.');
  if (!message || clean(message).length < 10)
    errors.push('Please describe your project (at least 10 characters).');

  if (errors.length)
    return res.status(400).json({ success: false, errors });

  const d = {
    firstName: clean(firstName),
    lastName: clean(lastName || ''),
    email: clean(email).toLowerCase(),
    businessName: clean(businessName || ''),
    service: clean(service || ''),
    budget: clean(budget || ''),
    message: clean(message, 3000),
    date: formatDate(),
  };

  // Respond to the user immediately — do not wait for email
  res.status(200).json({ success: true, message: 'Enquiry received!' });

  // Send both emails in background, in parallel — 12 s timeout each
  const withTimeout = (promise, ms) =>
    Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

  Promise.all([
    withTimeout(transporter.sendMail({
      from: `"vigorWeb Form" <${process.env.GMAIL_USER}>`,
      to: 'official.vigorweb@gmail.com',
      subject: `New enquiry — ${d.businessName || d.firstName} (${d.service || 'General'})`,
      html: buildNotificationEmail(d),
    }), 12000),
    withTimeout(transporter.sendMail({
      from: `"vigorWeb" <${process.env.GMAIL_USER}>`,
      to: d.email,
      subject: `We received your message, ${d.firstName}!`,
      html: buildAutoReply(d),
    }), 12000),
  ]).then(() => {
    console.log(`Emails sent — ${d.email}`);
  }).catch(err => {
    console.error('Background email error:', err.message);
  });
});

// SPA fallback — serve index.html for any unmatched route
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── START ────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\nvigorWeb backend running → http://localhost:${PORT}`);
  console.log(`Health check           → http://localhost:${PORT}/api/health\n`);
});

module.exports = app;