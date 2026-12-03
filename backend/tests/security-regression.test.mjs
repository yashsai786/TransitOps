import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Configure short isolated rate-limit windows BEFORE importing app/rateLimitMiddleware
process.env.RATE_LIMIT_LOGIN_WINDOW_MS = '1200';
process.env.RATE_LIMIT_LOGIN_MAX = '10';
process.env.RATE_LIMIT_PROVISION_WINDOW_MS = '1200';
process.env.RATE_LIMIT_PROVISION_MAX = '5';

const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/User.js');
const { default: Role } = await import('../src/models/Role.js');
const { default: RevokedToken } = await import('../src/models/RevokedToken.js');
const { default: Vehicle } = await import('../src/models/Vehicle.js');
const { default: FuelLog } = await import('../src/models/FuelLog.js');
const { default: Expense } = await import('../src/models/Expense.js');
const { ROLES } = await import('../src/config/roles.js');

let server;
let API_BASE;
const TEST_RUN_ID = `sec-reg-${Date.now()}`;
const TEST_PASSWORD = 'TestPassword123!';

const createdUserIds = [];
const createdVehicleIds = [];
const createdFuelIds = [];
const createdExpenseIds = [];
let testFmUser;
let testFmEmail;

test.before(async () => {
  assert.ok(process.env.MONGO_URI, 'MONGO_URI must be configured in backend/.env');
  await mongoose.connect(process.env.MONGO_URI);

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  API_BASE = `http://127.0.0.1:${port}/api`;

  const roleDoc = await Role.findOne({ name: ROLES.FLEET_MANAGER });
  assert.ok(roleDoc, 'fleet_manager role must exist');

  testFmEmail = `${TEST_RUN_ID}-fm@transitops-test.local`;
  testFmUser = await User.create({
    name: 'Security Regression User',
    email: testFmEmail,
    passwordHash: await bcrypt.hash(TEST_PASSWORD, 10),
    role: roleDoc._id,
    isActive: true
  });
  createdUserIds.push(testFmUser._id);
});

test.after(async () => {
  if (createdFuelIds.length) await FuelLog.deleteMany({ _id: { $in: createdFuelIds } });
  if (createdExpenseIds.length) await Expense.deleteMany({ _id: { $in: createdExpenseIds } });
  if (createdVehicleIds.length) await Vehicle.deleteMany({ _id: { $in: createdVehicleIds } });
  if (createdUserIds.length) {
    await RevokedToken.deleteMany({ user: { $in: createdUserIds } });
    await User.deleteMany({ _id: { $in: createdUserIds } });
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
});

test('BUG-001 & BUG-009: Login & Register Strict Type/Length Validation', async () => {
  const malformedPayloads = [
    { email: { $ne: '' }, password: '123' },
    { email: testFmEmail, password: { $ne: '' } },
    { email: ['a@b.com'], password: TEST_PASSWORD },
    { email: 12345, password: TEST_PASSWORD },
    { email: testFmEmail, password: true },
    { email: null, password: null },
    {},
    { email: '', password: '' },
    { email: '   ', password: TEST_PASSWORD },
    { email: 'not-an-email', password: TEST_PASSWORD }
  ];

  for (const payload of malformedPayloads) {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    assert.equal(res.status, 400, `Expected 400 for payload ${JSON.stringify(payload)}, got ${res.status}`);
    const body = await res.json();
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  }

  // Register enforces >= 8 chars password (BUG-009)
  const shortPwRes = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Short PW', email: `${TEST_RUN_ID}-short@test.local`, password: '1234567' })
  });
  assert.equal(shortPwRes.status, 400);
  assert.equal((await shortPwRes.json()).error.code, 'VALIDATION_ERROR');
});

test('BUG-002: Disallowed CORS origin returns 403 CORS_FORBIDDEN', async () => {
  const badRes = await fetch(`${API_BASE}/health`, {
    headers: { Origin: 'https://evil-origin.example.com' }
  });
  assert.equal(badRes.status, 403);
  const badJson = await badRes.json();
  assert.equal(badJson.error.code, 'CORS_FORBIDDEN');

  const okRes = await fetch(`${API_BASE}/health`, {
    headers: { Origin: 'http://localhost:5173' }
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');
});

test('BUG-003: Malformed JSON returns 400 INVALID_JSON & oversized payload returns 413', async () => {
  const badJsonRes = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad json'
  });
  assert.equal(badJsonRes.status, 400);
  const badJsonBody = await badJsonRes.json();
  assert.equal(badJsonBody.error.code, 'INVALID_JSON');
  assert.equal(badJsonBody.error.message, 'Malformed JSON request body.');

  const hugePayload = JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(120 * 1024) });
  const largeRes = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: hugePayload
  });
  assert.equal(largeRes.status, 413);
  assert.equal((await largeRes.json()).error.code, 'PAYLOAD_TOO_LARGE');
});

test('BUG-004: Auth endpoints emit RateLimit headers, enforce 429, and recover after window', async () => {
  // Wait for 1200ms login rate-limit window from BUG-001's 10 failed requests to reset
  await new Promise((r) => setTimeout(r, 1300));

  // Test rate-limit headers on /auth/login after window recovery
  const loginRes = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testFmEmail, password: TEST_PASSWORD })
  });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.headers.get('ratelimit-limit') || loginRes.headers.get('ratelimit'));

  // Test 429 threshold on /auth/provision-admin (max 5/hr)
  let got429 = false;
  for (let i = 0; i < 7; i++) {
    const res = await fetch(`${API_BASE}/auth/provision-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'a@b.com', password: 'Password123!' })
    });
    if (res.status === 429) {
      got429 = true;
      const body = await res.json();
      assert.equal(body.error.code, 'RATE_LIMIT_EXCEEDED');
      assert.ok(res.headers.get('retry-after'));
      break;
    }
  }
  assert.ok(got429, 'Expected 429 RATE_LIMIT_EXCEEDED after exceeding provision-admin threshold');
});

test('BUG-005: Helmet security headers present and X-Powered-By removed', async () => {
  const res = await fetch(`${API_BASE}/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
});

test('BUG-006: Per-session JWT revocation on logout', async () => {
  // Sign in two independent sessions
  const s1 = await (await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testFmEmail, password: TEST_PASSWORD })
  })).json();
  const s2 = await (await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testFmEmail, password: TEST_PASSWORD })
  })).json();

  const token1 = s1.data.token;
  const token2 = s2.data.token;

  // Unauthenticated logout rejected
  assert.equal((await fetch(`${API_BASE}/auth/logout`, { method: 'POST' })).status, 401);

  // Logout session 1
  const outRes = await fetch(`${API_BASE}/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` }
  });
  assert.equal(outRes.status, 200);

  // Replaying token1 is rejected with 401 TOKEN_REVOKED
  const replay1 = await fetch(`${API_BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${token1}` }
  });
  assert.equal(replay1.status, 401);
  assert.equal((await replay1.json()).error.code, 'TOKEN_REVOKED');

  // Session 2 remains valid!
  const me2 = await fetch(`${API_BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${token2}` }
  });
  assert.equal(me2.status, 200);

  // Legacy token without jti is rejected with 401 TOKEN_INVALIDATED
  const legacyToken = jwt.sign(
    { id: String(testFmUser._id), email: testFmEmail, role: ROLES.FLEET_MANAGER },
    process.env.JWT_SECRET.trim(),
    { expiresIn: '1h' }
  );
  const legacyRes = await fetch(`${API_BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${legacyToken}` }
  });
  assert.equal(legacyRes.status, 401);
  assert.equal((await legacyRes.json()).error.code, 'TOKEN_INVALIDATED');
});

test('BUG-007: Timezone-safe YYYY-MM-DD date validation on Fuel & Expense', async () => {
  const loginData = await (await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testFmEmail, password: TEST_PASSWORD })
  })).json();
  const token = loginData.data.token;

  const vRes = await (await fetch(`${API_BASE}/vehicles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      registrationNumber: `TZ-${Date.now().toString().slice(-6)}`,
      model: 'TZ Truck',
      type: 'Truck',
      maxLoadCapacity: 5000,
      odometer: 100,
      acquisitionCost: 1000000
    })
  })).json();
  const vehicleId = vRes.data.vehicle._id;
  createdVehicleIds.push(vehicleId);

  const utcPlus14Today = new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const futureDate = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

  const okFuel = await fetch(`${API_BASE}/fuel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ vehicle: vehicleId, liters: 10, cost: 1000, date: utcPlus14Today })
  });
  assert.equal(okFuel.status, 201);
  createdFuelIds.push((await okFuel.json()).data.fuelLog._id);

  const badFuel = await fetch(`${API_BASE}/fuel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ vehicle: vehicleId, liters: 10, cost: 1000, date: futureDate })
  });
  assert.equal(badFuel.status, 400);
  assert.equal((await badFuel.json()).error.code, 'FUTURE_DATE_NOT_ALLOWED');

  const okExp = await fetch(`${API_BASE}/expenses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ vehicle: vehicleId, category: 'Toll', amount: 100, description: 'TZ toll', date: utcPlus14Today })
  });
  assert.equal(okExp.status, 201);
  createdExpenseIds.push((await okExp.json()).data.expense._id);
});
