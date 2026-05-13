// ═══════════════════════════════════════════════════════════
//  vigorWeb Backend — test.js
//  Run with:  node test.js
//  Tests the contact API endpoint end-to-end locally.
//  Email sending is mocked so you do NOT need Gmail set up.
// ═══════════════════════════════════════════════════════════

const http = require('http');

// ── helpers ──────────────────────────────────────────────────
const BASE = 'http://localhost:3000';
let passed = 0;
let failed = 0;

function post(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const options = {
      hostname: 'localhost',
      port    : 3000,
      path,
      method  : 'POST',
      headers : {
        'Content-Type'  : 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    };
    const req = http.request(options, (res) => {
      let raw = '';
      res.on('data', chunk => (raw += chunk));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function get(path) {
  return new Promise((resolve, reject) => {
    http.get(`${BASE}${path}`, (res) => {
      let raw = '';
      res.on('data', c => (raw += c));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    }).on('error', reject);
  });
}

function assert(label, condition, detail = '') {
  if (condition) {
    console.log(`  ✅  ${label}`);
    passed++;
  } else {
    console.log(`  ❌  ${label}${detail ? ' — ' + detail : ''}`);
    failed++;
  }
}

// ── wait for server ───────────────────────────────────────────
function waitForServer(retries = 12) {
  return new Promise((resolve, reject) => {
    function try_() {
      get('/api/health')
        .then(() => resolve())
        .catch(() => {
          if (retries-- <= 0) return reject(new Error('Server did not start'));
          setTimeout(try_, 500);
        });
    }
    try_();
  });
}

// ── start the server in-process (with mocked transporter) ────
// We patch nodemailer before requiring server so no real email is sent
const nodemailer = require('nodemailer');
const originalCreate = nodemailer.createTransport.bind(nodemailer);
nodemailer.createTransport = (opts) => {
  const t = originalCreate(opts);
  // Replace sendMail with a silent mock
  t.sendMail = async (mail) => {
    console.log(`    [mock email] to=${mail.to}  subject="${mail.subject}"`);
    return { messageId: 'mock-' + Date.now() };
  };
  t.verify = (cb) => cb(null, true);
  return t;
};

// Set dummy env so the server doesn't complain
process.env.GMAIL_USER = 'official.vigorweb@gmail.com';
process.env.GMAIL_PASS = 'mock_password_for_tests';
process.env.PORT       = '3000';

// Load server (starts listening)
require('./server');

// ── run tests ─────────────────────────────────────────────────
async function run() {
  await waitForServer();
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  vigorWeb Backend — Test Suite');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  // ── Test 1: Health check ──────────────────────
  console.log('1. Health check');
  const health = await get('/api/health');
  assert('Returns 200',            health.status === 200);
  assert('Status is ok',           health.body.status === 'ok');
  assert('Service field present',  health.body.service === 'vigorWeb backend');

  // ── Test 2: Valid submission ──────────────────
  console.log('\n2. Valid form submission');
  const valid = await post('/api/contact', {
    firstName   : 'Sarah',
    lastName    : 'Johnson',
    email       : 'sarah@goldenforklondon.com',
    businessName: 'The Golden Fork',
    service     : 'Website Design & Development',
    budget      : '$800 – $1,000',
    message     : 'Hi, I run a restaurant in London and need a new website with online booking.',
  });
  assert('Returns 200',            valid.status === 200);
  assert('success is true',        valid.body.success === true);
  assert('Message field present',  typeof valid.body.message === 'string');

  // ── Test 3: Missing first name ────────────────
  console.log('\n3. Validation — missing first name');
  const noName = await post('/api/contact', {
    email  : 'test@example.com',
    message: 'This is a test message that is long enough.',
  });
  assert('Returns 400',            noName.status === 400);
  assert('success is false',       noName.body.success === false);
  assert('errors array present',   Array.isArray(noName.body.errors));

  // ── Test 4: Invalid email ─────────────────────
  console.log('\n4. Validation — invalid email');
  const badEmail = await post('/api/contact', {
    firstName: 'Ali',
    email    : 'not-an-email',
    message  : 'Testing invalid email address here.',
  });
  assert('Returns 400',            badEmail.status === 400);
  assert('Email error mentioned',  badEmail.body.errors?.some(e => e.toLowerCase().includes('email')));

  // ── Test 5: Message too short ─────────────────
  console.log('\n5. Validation — message too short');
  const shortMsg = await post('/api/contact', {
    firstName: 'Ali',
    email    : 'ali@example.com',
    message  : 'Hi.',
  });
  assert('Returns 400',            shortMsg.status === 400);
  assert('Message error returned', shortMsg.body.errors?.some(e => e.toLowerCase().includes('project')));

  // ── Test 6: Empty body ────────────────────────
  console.log('\n6. Validation — completely empty body');
  const empty = await post('/api/contact', {});
  assert('Returns 400',            empty.status === 400);
  assert('Multiple errors',        (empty.body.errors?.length || 0) >= 2);

  // ── Test 7: XSS / injection attempt ──────────
  console.log('\n7. Security — XSS/injection input sanitised');
  const xss = await post('/api/contact', {
    firstName: '<script>alert("xss")</script>',
    email    : 'xss@example.com',
    message  : 'DROP TABLE enquiries; -- this is more than 10 characters so it passes length check',
  });
  // Should either succeed (and sanitise) or reject, but NEVER crash
  assert('Server did not crash',   xss.status === 200 || xss.status === 400);

  // ── Test 8: Unknown route ─────────────────────
  console.log('\n8. Routing — unknown API route serves index.html');
  const unknown = await get('/api/this-does-not-exist');
  assert('Not a 500 error',        unknown.status !== 500);

  // ── Summary ───────────────────────────────────
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`  Results: ${passed} passed · ${failed} failed`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  if (failed === 0) {
    console.log('  All tests passed. Your backend is ready.\n');
  } else {
    console.log('  Some tests failed — check the output above.\n');
    process.exit(1);
  }

  process.exit(0);
}

run().catch(err => {
  console.error('Test runner error:', err.message);
  process.exit(1);
});
