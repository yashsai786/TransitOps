import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Avoid hitting IP rate limits across repeated local test runs when using isolated in-process server
if (!process.env.TEST_API_BASE) {
  process.env.RATE_LIMIT_LOGIN_MAX = '100';
  process.env.RATE_LIMIT_REGISTER_MAX = '100';
  process.env.RATE_LIMIT_PROVISION_MAX = '100';
}

const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/User.js');
const { default: Role } = await import('../src/models/Role.js');
const { default: Vehicle } = await import('../src/models/Vehicle.js');
const { default: Driver } = await import('../src/models/Driver.js');
const { default: Trip } = await import('../src/models/Trip.js');
const { default: MaintenanceLog } = await import('../src/models/MaintenanceLog.js');
const { default: FuelLog } = await import('../src/models/FuelLog.js');
const { default: Expense } = await import('../src/models/Expense.js');
const { ROLES, ROLE_DEFINITIONS } = await import('../src/config/roles.js');

let server;
let API_BASE = process.env.TEST_API_BASE || '';
const TEST_RUN_ID = `api-full-${Date.now()}`;
const TEST_PASSWORD = 'TestPassword123!';

const tokens = {};
const createdUserIds = [];
const createdIds = {
  vehicles: [],
  drivers: [],
  trips: [],
  maintenance: [],
  fuel: [],
  expenses: []
};

async function apiRequest(endpoint, { method = 'GET', token = null, body = undefined, headers: extraHeaders = {} } = {}) {
  const headers = { 'Content-Type': 'application/json', ...extraHeaders };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }

  return { status: response.status, headers: response.headers, data: json, raw: text };
}

test.before(async () => {
  assert.ok(process.env.MONGO_URI, 'MONGO_URI must be configured in backend/.env');
  await mongoose.connect(process.env.MONGO_URI);

  if (!API_BASE) {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    API_BASE = `http://127.0.0.1:${port}/api`;
  }

  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 10);

  for (const roleKey of Object.values(ROLES)) {
    const def = ROLE_DEFINITIONS[roleKey];
    let roleDoc = await Role.findOne({ name: def.name });
    if (!roleDoc) {
      roleDoc = await Role.create({
        name: def.name,
        description: def.description,
        permissions: def.permissions
      });
    } else {
      // Ensure DB role matches repo ROLE_DEFINITIONS exactly
      await Role.updateOne({ _id: roleDoc._id }, { $set: { permissions: def.permissions } });
      roleDoc = await Role.findById(roleDoc._id);
    }

    const email = `${TEST_RUN_ID}-${roleKey}@transitops-test.local`;
    const userDoc = await User.create({
      name: `API Test ${roleKey}`,
      email,
      passwordHash,
      role: roleDoc._id,
      isActive: true
    });
    createdUserIds.push(userDoc._id);

    const loginRes = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password: TEST_PASSWORD }
    });
    assert.equal(loginRes.status, 200, `Login failed for ${roleKey}: ${JSON.stringify(loginRes.data)}`);
    tokens[roleKey] = loginRes.data.data.token;
  }
});

test.after(async () => {
  if (createdIds.expenses.length) {
    await Expense.deleteMany({ _id: { $in: createdIds.expenses } });
  }
  if (createdIds.fuel.length) {
    await FuelLog.deleteMany({ _id: { $in: createdIds.fuel } });
  }
  if (createdIds.maintenance.length) {
    await MaintenanceLog.deleteMany({ _id: { $in: createdIds.maintenance } });
  }
  if (createdIds.trips.length) {
    await Trip.deleteMany({ _id: { $in: createdIds.trips } });
  }
  if (createdIds.drivers.length) {
    await Driver.deleteMany({ _id: { $in: createdIds.drivers } });
  }
  if (createdIds.vehicles.length) {
    await Vehicle.deleteMany({ _id: { $in: createdIds.vehicles } });
  }
  if (createdUserIds.length) {
    await User.deleteMany({ _id: { $in: createdUserIds } });
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
});

test('1. Base API, Health & 404 Handling', async (t) => {
  await t.test('GET /api returns API metadata and endpoints map', async () => {
    const res = await apiRequest('');
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.ok(res.data.endpoints.vehicles);
    assert.ok(res.data.endpoints.reports);
  });

  await t.test('GET /api/health returns operational status and DB connected=true', async () => {
    const res = await apiRequest('/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.data.database.connected, true);
  });

  await t.test('Unknown route returns 404', async () => {
    const res = await apiRequest('/does-not-exist-xyz');
    assert.equal(res.status, 404);
    assert.equal(res.data.success, false);
  });
});

test('2. Auth API, Validation & Role Demonstration Routes', async (t) => {
  await t.test('Protected endpoints reject missing/invalid token with 401', async () => {
    const endpoints = ['/vehicles', '/drivers', '/trips', '/maintenance', '/fuel', '/expenses', '/dashboard/overview', '/reports/fuel-efficiency'];
    for (const ep of endpoints) {
      assert.equal((await apiRequest(ep)).status, 401, `Expected 401 for ${ep}`);
      assert.equal((await apiRequest(ep, { token: 'invalid.jwt.token' })).status, 401);
    }
  });

  await t.test('POST /auth/register validates input, defaults to dispatcher, rejects duplicates', async () => {
    const badRes = await apiRequest('/auth/register', {
      method: 'POST',
      body: { name: 'Bad', email: 'not-an-email', password: '123' }
    });
    assert.equal(badRes.status, 400);

    const regEmail = `${TEST_RUN_ID}-reg@transitops-test.local`;
    const okRes = await apiRequest('/auth/register', {
      method: 'POST',
      body: { name: 'Registered Dispatcher', email: regEmail, password: TEST_PASSWORD }
    });
    assert.equal(okRes.status, 201);
    assert.equal(okRes.data.data.user.role, 'dispatcher');
    createdUserIds.push(okRes.data.data.user.id);

    const dupRes = await apiRequest('/auth/register', {
      method: 'POST',
      body: { name: 'Registered Dispatcher', email: regEmail, password: TEST_PASSWORD }
    });
    assert.equal(dupRes.status, 409);
  });

  await t.test('POST /auth/login rejects wrong password with 401', async () => {
    const email = `${TEST_RUN_ID}-${ROLES.DISPATCHER}@transitops-test.local`;
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password: 'WrongPassword!' }
    });
    assert.equal(res.status, 401);
  });

  await t.test('GET /auth/me, /permissions, /roles, /manager-only, /dispatcher-access', async () => {
    for (const roleKey of Object.values(ROLES)) {
      const me = await apiRequest('/auth/me', { token: tokens[roleKey] });
      assert.equal(me.status, 200);
      assert.equal(me.data.data.user.role, roleKey);

      const perms = await apiRequest('/auth/permissions', { token: tokens[roleKey] });
      assert.equal(perms.status, 200);
      assert.deepEqual([...perms.data.data.permissions].sort(), [...ROLE_DEFINITIONS[roleKey].permissions].sort());
    }

    assert.equal((await apiRequest('/auth/roles', { token: tokens[ROLES.FLEET_MANAGER] })).status, 200);
    assert.equal((await apiRequest('/auth/manager-only', { token: tokens[ROLES.FLEET_MANAGER] })).status, 200);
    assert.equal((await apiRequest('/auth/manager-only', { token: tokens[ROLES.DISPATCHER] })).status, 403);

    assert.equal((await apiRequest('/auth/dispatcher-access', { token: tokens[ROLES.DISPATCHER] })).status, 200);
    assert.equal((await apiRequest('/auth/dispatcher-access', { token: tokens[ROLES.SAFETY_OFFICER] })).status, 403);
  });
});

test('3. Vehicles API: CRUD, Validation & RBAC', async (t) => {
  const regNo = `APIV-${Date.now().toString().slice(-6)}`;
  let vehicleId;

  await t.test('Validation errors: invalid type, negative capacity, invalid ObjectId', async () => {
    const badType = await apiRequest('/vehicles', {
      method: 'POST',
      token: tokens[ROLES.FLEET_MANAGER],
      body: { registrationNumber: regNo, model: 'X', type: 'Spaceship', maxLoadCapacity: 1000, odometer: 0, acquisitionCost: 1000 }
    });
    assert.equal(badType.status, 400);

    const badCap = await apiRequest('/vehicles', {
      method: 'POST',
      token: tokens[ROLES.FLEET_MANAGER],
      body: { registrationNumber: regNo, model: 'X', type: 'Truck', maxLoadCapacity: -5, odometer: 0, acquisitionCost: 1000 }
    });
    assert.equal(badCap.status, 400);

    assert.equal((await apiRequest('/vehicles/not-an-id', { token: tokens[ROLES.FLEET_MANAGER] })).status, 400);
  });

  await t.test('CRUD + Retire + Duplicate 409 + RBAC', async () => {
    const payload = { registrationNumber: regNo, model: 'Volvo FH16', type: 'Truck', maxLoadCapacity: 20000, odometer: 1000, acquisitionCost: 4500000 };

    for (const r of [ROLES.DISPATCHER, ROLES.SAFETY_OFFICER, ROLES.FINANCIAL_ANALYST]) {
      assert.equal((await apiRequest('/vehicles', { method: 'POST', token: tokens[r], body: payload })).status, 403);
    }

    const createRes = await apiRequest('/vehicles', { method: 'POST', token: tokens[ROLES.FLEET_MANAGER], body: payload });
    assert.equal(createRes.status, 201);
    vehicleId = createRes.data.data.vehicle._id;
    createdIds.vehicles.push(vehicleId);

    const dupRes = await apiRequest('/vehicles', { method: 'POST', token: tokens[ROLES.FLEET_MANAGER], body: payload });
    assert.equal(dupRes.status, 409);

    for (const r of [ROLES.FLEET_MANAGER, ROLES.DISPATCHER, ROLES.SAFETY_OFFICER, ROLES.FINANCIAL_ANALYST]) {
      assert.equal((await apiRequest(`/vehicles/${vehicleId}`, { token: tokens[r] })).status, 200);
    }

    const updRes = await apiRequest(`/vehicles/${vehicleId}`, {
      method: 'PUT',
      token: tokens[ROLES.FLEET_MANAGER],
      body: { ...payload, model: 'Volvo FH16 Updated', odometer: 1250 }
    });
    assert.equal(updRes.status, 200);
    assert.equal(updRes.data.data.vehicle.model, 'Volvo FH16 Updated');

    const retRes = await apiRequest(`/vehicles/${vehicleId}/retire`, { method: 'PATCH', token: tokens[ROLES.FLEET_MANAGER] });
    assert.equal(retRes.status, 200);
    assert.equal(retRes.data.data.vehicle.status, 'Retired');

    assert.equal((await apiRequest(`/vehicles/${vehicleId}`, { method: 'DELETE', token: tokens[ROLES.DISPATCHER] })).status, 403);
    assert.equal((await apiRequest(`/vehicles/${vehicleId}`, { method: 'DELETE', token: tokens[ROLES.FLEET_MANAGER] })).status, 200);
    assert.equal((await apiRequest(`/vehicles/${vehicleId}`, { token: tokens[ROLES.FLEET_MANAGER] })).status, 404);
  });
});

test('4. Drivers API: CRUD, Validation, Compliance & RBAC', async (t) => {
  const licNo = `APID-${Date.now().toString().slice(-6)}`;
  let driverId;

  await t.test('Validation errors: invalid category, safetyScore out of range', async () => {
    const badCat = await apiRequest('/drivers', {
      method: 'POST',
      token: tokens[ROLES.FLEET_MANAGER],
      body: { name: 'Bad Cat', licenseNumber: licNo, licenseCategory: 'Rocket', licenseExpiryDate: '2029-12-31', contactNumber: '+91 9876543210', safetyScore: 90 }
    });
    assert.equal(badCat.status, 400);

    const badScore = await apiRequest('/drivers', {
      method: 'POST',
      token: tokens[ROLES.FLEET_MANAGER],
      body: { name: 'Bad Score', licenseNumber: licNo, licenseCategory: 'Commercial Heavy', licenseExpiryDate: '2029-12-31', contactNumber: '+91 9876543210', safetyScore: 150 }
    });
    assert.equal(badScore.status, 400);
  });

  await t.test('CRUD + Status Update + RBAC', async () => {
    const payload = { name: 'API Driver', licenseNumber: licNo, licenseCategory: 'Commercial Heavy', licenseExpiryDate: '2029-12-31', contactNumber: '+91 9876543210', safetyScore: 94 };

    for (const r of [ROLES.DISPATCHER, ROLES.SAFETY_OFFICER, ROLES.FINANCIAL_ANALYST]) {
      assert.equal((await apiRequest('/drivers', { method: 'POST', token: tokens[r], body: payload })).status, 403);
    }

    const createRes = await apiRequest('/drivers', { method: 'POST', token: tokens[ROLES.FLEET_MANAGER], body: payload });
    assert.equal(createRes.status, 201);
    driverId = createRes.data.data.driver._id;
    createdIds.drivers.push(driverId);

    assert.equal((await apiRequest('/drivers', { method: 'POST', token: tokens[ROLES.FLEET_MANAGER], body: payload })).status, 409);

    for (const r of [ROLES.FLEET_MANAGER, ROLES.DISPATCHER, ROLES.SAFETY_OFFICER]) {
      const getRes = await apiRequest(`/drivers/${driverId}`, { token: tokens[r] });
      assert.equal(getRes.status, 200);
      assert.equal(getRes.data.data.driver.licenseCompliance, 'Valid');
      if (r === ROLES.FLEET_MANAGER) {
        assert.ok(getRes.data.data.driver.contactNumber);
        assert.equal(getRes.data.data.driver.safetyScore, 94);
      } else if (r === ROLES.SAFETY_OFFICER) {
        assert.equal(getRes.data.data.driver.contactNumber, undefined);
        assert.equal(getRes.data.data.driver.safetyScore, 94);
      } else if (r === ROLES.DISPATCHER) {
        assert.equal(getRes.data.data.driver.contactNumber, undefined);
        assert.equal(getRes.data.data.driver.safetyScore, undefined);
      }
    }
    assert.equal((await apiRequest(`/drivers/${driverId}`, { token: tokens[ROLES.FINANCIAL_ANALYST] })).status, 403);

    const statusRes = await apiRequest(`/drivers/${driverId}/status`, {
      method: 'PATCH',
      token: tokens[ROLES.FLEET_MANAGER],
      body: { status: 'Off Duty' }
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.data.driver.status, 'Off Duty');

    assert.equal((await apiRequest(`/drivers/${driverId}`, { method: 'DELETE', token: tokens[ROLES.FLEET_MANAGER] })).status, 200);
  });
});

test('5. Trips API: Lifecycle, Capacity/License Guards & RBAC', async (t) => {
  const vRes = await apiRequest('/vehicles', {
    method: 'POST',
    token: tokens[ROLES.FLEET_MANAGER],
    body: { registrationNumber: `ATRP-${Date.now().toString().slice(-6)}`, model: 'Trip Truck', type: 'Truck', maxLoadCapacity: 5000, odometer: 10000, acquisitionCost: 1500000 }
  });
  assert.equal(vRes.status, 201);
  const vehicleId = vRes.data.data.vehicle._id;
  createdIds.vehicles.push(vehicleId);

  const dRes = await apiRequest('/drivers', {
    method: 'POST',
    token: tokens[ROLES.FLEET_MANAGER],
    body: { name: 'Trip Driver', licenseNumber: `ATDL-${Date.now().toString().slice(-6)}`, licenseCategory: 'Commercial Heavy', licenseExpiryDate: '2029-12-31', contactNumber: '+91 9876501234', safetyScore: 95 }
  });
  assert.equal(dRes.status, 201);
  const driverId = dRes.data.data.driver._id;
  createdIds.drivers.push(driverId);

  const expDRes = await apiRequest('/drivers', {
    method: 'POST',
    token: tokens[ROLES.FLEET_MANAGER],
    body: { name: 'Expired Driver', licenseNumber: `EXPD-${Date.now().toString().slice(-6)}`, licenseCategory: 'Commercial Heavy', licenseExpiryDate: '2020-01-01', contactNumber: '+91 9876509999', safetyScore: 80 }
  });
  assert.equal(expDRes.status, 201);
  const expDriverId = expDRes.data.data.driver._id;
  createdIds.drivers.push(expDriverId);

  await t.test('Rejects cargoWeight > vehicle.maxLoadCapacity and expired driver license', async () => {
    const overWeight = await apiRequest('/trips', {
      method: 'POST',
      token: tokens[ROLES.DISPATCHER],
      body: { source: 'Mumbai', destination: 'Pune', cargoWeight: 9999, plannedDistance: 150, vehicle: vehicleId, driver: driverId }
    });
    assert.ok([400, 409].includes(overWeight.status), `Expected 400/409 for overweight cargo, got ${overWeight.status}`);

    const expLic = await apiRequest('/trips', {
      method: 'POST',
      token: tokens[ROLES.DISPATCHER],
      body: { source: 'Mumbai', destination: 'Pune', cargoWeight: 1000, plannedDistance: 150, vehicle: vehicleId, driver: expDriverId }
    });
    assert.ok([400, 409].includes(expLic.status), `Expected 400/409 for expired license, got ${expLic.status}`);
  });

  await t.test('Full lifecycle: Draft -> Dispatched -> Completed updates vehicle odometer & releases resources', async () => {
    const createRes = await apiRequest('/trips', {
      method: 'POST',
      token: tokens[ROLES.DISPATCHER],
      body: { source: 'Mumbai', destination: 'Pune', cargoWeight: 2500, plannedDistance: 150, vehicle: vehicleId, driver: driverId }
    });
    assert.equal(createRes.status, 201);
    const tripId = createRes.data.data.trip._id;
    createdIds.trips.push(tripId);

    const dispRes = await apiRequest(`/trips/${tripId}/dispatch`, { method: 'PATCH', token: tokens[ROLES.DISPATCHER] });
    assert.equal(dispRes.status, 200);
    assert.equal(dispRes.data.data.trip.status, 'Dispatched');

    // Vehicle & driver should now be On Trip
    const vMid = await apiRequest(`/vehicles/${vehicleId}`, { token: tokens[ROLES.FLEET_MANAGER] });
    assert.equal(vMid.data.data.vehicle.status, 'On Trip');
    const dMid = await apiRequest(`/drivers/${driverId}`, { token: tokens[ROLES.FLEET_MANAGER] });
    assert.equal(dMid.data.data.driver.status, 'On Trip');

    // Cannot delete a Dispatched trip
    assert.equal((await apiRequest(`/trips/${tripId}`, { method: 'DELETE', token: tokens[ROLES.FLEET_MANAGER] })).status, 409);

    // Complete trip
    const compRes = await apiRequest(`/trips/${tripId}/complete`, {
      method: 'PATCH',
      token: tokens[ROLES.DISPATCHER],
      body: { finalOdometer: 10160, fuelConsumed: 32 }
    });
    assert.equal(compRes.status, 200);
    assert.equal(compRes.data.data.trip.status, 'Completed');
    assert.equal(compRes.data.data.trip.actualDistance, 160);

    // Vehicle odometer updated & status back to Available
    const vEnd = await apiRequest(`/vehicles/${vehicleId}`, { token: tokens[ROLES.FLEET_MANAGER] });
    assert.equal(vEnd.data.data.vehicle.status, 'Available');
    assert.equal(vEnd.data.data.vehicle.odometer, 10160);
    const dEnd = await apiRequest(`/drivers/${driverId}`, { token: tokens[ROLES.FLEET_MANAGER] });
    assert.equal(dEnd.data.data.driver.status, 'Available');
  });
});

test('6. Maintenance API: Lifecycle, Vehicle Status & Expense Auto-Sync', async (t) => {
  const vRes = await apiRequest('/vehicles', {
    method: 'POST',
    token: tokens[ROLES.FLEET_MANAGER],
    body: { registrationNumber: `AMNT-${Date.now().toString().slice(-6)}`, model: 'Maint Van', type: 'Van', maxLoadCapacity: 3000, odometer: 5000, acquisitionCost: 800000 }
  });
  assert.equal(vRes.status, 201);
  const vehicleId = vRes.data.data.vehicle._id;
  createdIds.vehicles.push(vehicleId);
  const today = new Date().toISOString().slice(0, 10);

  const createRes = await apiRequest('/maintenance', {
    method: 'POST',
    token: tokens[ROLES.FLEET_MANAGER],
    body: { vehicle: vehicleId, maintenanceType: 'Oil Change', description: 'Synthetic oil replacement', startDate: today, cost: 3500 }
  });
  assert.equal(createRes.status, 201);
  const maintId = createRes.data.data.maintenanceLog._id;
  createdIds.maintenance.push(maintId);

  const startRes = await apiRequest(`/maintenance/${maintId}/start`, { method: 'PATCH', token: tokens[ROLES.FLEET_MANAGER] });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.data.data.maintenanceLog.status, 'In Progress');
  assert.equal((await apiRequest(`/vehicles/${vehicleId}`, { token: tokens[ROLES.FLEET_MANAGER] })).data.data.vehicle.status, 'In Shop');

  const compRes = await apiRequest(`/maintenance/${maintId}/complete`, {
    method: 'PATCH',
    token: tokens[ROLES.FLEET_MANAGER],
    body: { cost: 3800, description: 'Oil + filter replaced' }
  });
  assert.equal(compRes.status, 200);
  assert.equal(compRes.data.data.maintenanceLog.status, 'Completed');
  assert.equal((await apiRequest(`/vehicles/${vehicleId}`, { token: tokens[ROLES.FLEET_MANAGER] })).data.data.vehicle.status, 'Available');

  // Verify Maintenance Expense was auto-synchronized
  const expList = await apiRequest(`/expenses?vehicleId=${vehicleId}&sourceType=Maintenance`, { token: tokens[ROLES.FINANCIAL_ANALYST] });
  assert.equal(expList.status, 200);
  assert.ok(expList.data.data.expenses.length >= 1, 'Expected auto-synced Maintenance expense');
  for (const e of expList.data.data.expenses) {
    createdIds.expenses.push(e._id);
  }
});

test('7. Fuel & Expenses APIs: Validation, Module Ownership & CORS', async (t) => {
  const vRes = await apiRequest('/vehicles', {
    method: 'POST',
    token: tokens[ROLES.FLEET_MANAGER],
    body: { registrationNumber: `AFIN-${Date.now().toString().slice(-6)}`, model: 'Fin Truck', type: 'Truck', maxLoadCapacity: 10000, odometer: 1000, acquisitionCost: 1200000 }
  });
  assert.equal(vRes.status, 201);
  const vehicleId = vRes.data.data.vehicle._id;
  createdIds.vehicles.push(vehicleId);
  const today = new Date().toISOString().slice(0, 10);

  await t.test('CORS preflight allows Idempotency-Key & exposes Content-Disposition', async () => {
    const pre = await fetch(`${API_BASE}/fuel`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, Authorization, Idempotency-Key'
      }
    });
    assert.ok([200, 204].includes(pre.status));
    const allowed = (pre.headers.get('access-control-allow-headers') || '').toLowerCase();
    assert.ok(allowed.includes('idempotency-key'), `Expected Idempotency-Key in ${allowed}`);
  });

  await t.test('Fuel validation rejects future dates and non-positive liters; CRUD works', async () => {
    const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    assert.equal(
      (await apiRequest('/fuel', { method: 'POST', token: tokens[ROLES.FINANCIAL_ANALYST], body: { vehicle: vehicleId, liters: 20, cost: 2000, date: future } })).status,
      400
    );
    assert.equal(
      (await apiRequest('/fuel', { method: 'POST', token: tokens[ROLES.FINANCIAL_ANALYST], body: { vehicle: vehicleId, liters: 0, cost: 2000, date: today } })).status,
      400
    );

    const ok = await apiRequest('/fuel', {
      method: 'POST',
      token: tokens[ROLES.FINANCIAL_ANALYST],
      headers: { 'Idempotency-Key': `idem-${Date.now()}` },
      body: { vehicle: vehicleId, trip: null, liters: 45, cost: 4275, date: today }
    });
    assert.equal(ok.status, 201);
    const fuelId = ok.data.data.fuelLog._id;
    createdIds.fuel.push(fuelId);

    assert.equal((await apiRequest(`/fuel/${fuelId}`, { method: 'DELETE', token: tokens[ROLES.FINANCIAL_ANALYST] })).status, 200);
  });

  await t.test('Expense rejects Fuel/Maintenance categories and allows manual categories', async () => {
    const fuelCat = await apiRequest('/expenses', {
      method: 'POST',
      token: tokens[ROLES.FINANCIAL_ANALYST],
      body: { vehicle: vehicleId, category: 'Fuel', amount: 1000, description: 'Invalid fuel exp', date: today }
    });
    assert.equal(fuelCat.status, 400);
    assert.equal(fuelCat.data.error.code, 'CATEGORY_OWNED_BY_FUEL_MODULE');

    const maintCat = await apiRequest('/expenses', {
      method: 'POST',
      token: tokens[ROLES.FINANCIAL_ANALYST],
      body: { vehicle: vehicleId, category: 'Maintenance', amount: 1000, description: 'Invalid maint exp', date: today }
    });
    assert.equal(maintCat.status, 400);
    assert.equal(maintCat.data.error.code, 'CATEGORY_OWNED_BY_MAINTENANCE_MODULE');

    const ok = await apiRequest('/expenses', {
      method: 'POST',
      token: tokens[ROLES.FINANCIAL_ANALYST],
      body: { vehicle: vehicleId, category: 'Toll', amount: 250, description: 'Highway toll', date: today }
    });
    assert.equal(ok.status, 201);
    const expId = ok.data.data.expense._id;
    createdIds.expenses.push(expId);

    assert.equal((await apiRequest(`/expenses/${expId}`, { method: 'DELETE', token: tokens[ROLES.FINANCIAL_ANALYST] })).status, 200);
  });
});

test('8. Dashboard & Reports APIs (including CSV Export)', async (t) => {
  await t.test('Dashboard endpoints return 200 for all 4 roles', async () => {
    for (const ep of ['/dashboard/overview', '/dashboard/activity', '/dashboard/alerts', '/dashboard/charts']) {
      for (const role of Object.values(ROLES)) {
        const res = await apiRequest(ep, { token: tokens[role] });
        assert.equal(res.status, 200, `Expected 200 for ${role} on ${ep}`);
        assert.equal(res.data.success, true);
      }
    }
  });

  await t.test('Reports endpoints & CSV export work for fleet_manager & financial_analyst; 403 for others', async () => {
    const reportEps = ['/reports/fuel-efficiency', '/reports/operating-costs', '/reports/vehicle-performance'];
    for (const ep of reportEps) {
      for (const role of [ROLES.FLEET_MANAGER, ROLES.FINANCIAL_ANALYST]) {
        const res = await apiRequest(ep, { token: tokens[role] });
        assert.equal(res.status, 200, `Expected 200 for ${role} on ${ep}, got ${res.status}: ${JSON.stringify(res.data)}`);
      }
      for (const role of [ROLES.DISPATCHER, ROLES.SAFETY_OFFICER]) {
        assert.equal((await apiRequest(ep, { token: tokens[role] })).status, 403);
      }
    }

    for (const reportType of ['fuel-efficiency', 'operating-costs', 'vehicle-performance']) {
      const csvRes = await apiRequest(`/reports/export?reportType=${reportType}`, {
        token: tokens[ROLES.FLEET_MANAGER],
        headers: { Origin: 'http://localhost:5173' }
      });
      assert.equal(csvRes.status, 200, `Export failed for ${reportType}`);
      assert.ok((csvRes.headers.get('content-type') || '').includes('text/csv'));
      assert.ok((csvRes.headers.get('content-disposition') || '').includes('.csv'));
      assert.ok((csvRes.headers.get('access-control-expose-headers') || '').toLowerCase().includes('content-disposition'));
    }
  });
});
