import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";

dotenv.config();

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3097";
const JWT_SECRET = process.env.JWT_SECRET || "super-secret-laundry-key";

let passed = 0;
let failed = 0;

async function req(method, path, { token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}\n        ${err.message}`);
  }
}

async function login(identifier, password) {
  const r = await req("POST", "/api/auth/login", { body: { identifier, password } });
  assert.equal(r.status, 200, `Login failed for ${identifier}: ${JSON.stringify(r.data)}`);
  return r.data;
}

console.log(`\nRunning Batch 1 Automated API & Security Tests against ${BASE}\n`);

const admin = await login("admin@laundryku.com", "admin123");
const merchant = await login("merchant@laundryku.com", "merchant123");
const kurir = await login("kurir@laundryku.com", "kurir123");
const customer = await login("budi@gmail.com", "user123");

await test("1. Unauthenticated requests rejected with 401", async () => {
  for (const path of ["/api/auth/me", "/api/addresses", "/api/admin/settings", "/api/admin/audit-logs", "/api/orders"]) {
    const r = await req("GET", path);
    assert.equal(r.status, 401, `${path} expected 401, got ${r.status}`);
  }
});

await test("2. Role normalization returns role_key for all 4 seed roles", async () => {
  assert.equal(admin.user.role_key, "super_admin");
  assert.equal(merchant.user.role_key, "merchant");
  assert.equal(kurir.user.role_key, "courier");
  assert.equal(customer.user.role_key, "customer");
});

await test("3. Legacy JWT (without roleKey field) remains 100% compatible", async () => {
  const legacyAdminToken = jwt.sign({ userId: admin.user.id, role: "ADMIN" }, JWT_SECRET, { expiresIn: "1h" });
  const legacyUserToken = jwt.sign({ userId: customer.user.id, role: "USER" }, JWT_SECRET, { expiresIn: "1h" });

  const r1 = await req("GET", "/api/admin/settings", { token: legacyAdminToken });
  assert.equal(r1.status, 200, `Legacy ADMIN token failed: ${r1.status}`);
  const r2 = await req("GET", "/api/auth/me", { token: legacyUserToken });
  assert.equal(r2.status, 200, `Legacy USER token failed: ${r2.status}`);
  assert.equal(r2.data.role_key, "customer");
});

await test("4. GET /api/auth/me & PUT /api/auth/profile scoped to self & no password leaked", async () => {
  const me = await req("GET", "/api/auth/me", { token: customer.token });
  assert.equal(me.status, 200);
  assert.equal("password" in me.data, false, "Password leaked in /api/auth/me!");

  const origNama = me.data.nama;
  const upd = await req("PUT", "/api/auth/profile", {
    token: customer.token,
    body: { nama: origNama },
  });
  assert.equal(upd.status, 200);
  assert.equal("password" in upd.data, false, "Password leaked in PUT /api/auth/profile!");
});

await test("5. PUT /api/auth/password rejects wrong current password (401) & short password (400)", async () => {
  const wrong = await req("PUT", "/api/auth/password", {
    token: customer.token,
    body: { current_password: "wrongpassword", new_password: "newpassword123" },
  });
  assert.equal(wrong.status, 401);

  const shortPw = await req("PUT", "/api/auth/password", {
    token: customer.token,
    body: { current_password: "user123", new_password: "123" },
  });
  assert.equal(shortPw.status, 400);
});

await test("6. Multi-Address CRUD & cross-account IDOR protection (403)", async () => {
  const created = await req("POST", "/api/addresses", {
    token: customer.token,
    body: { label: "Test Lab", alamat_lengkap: "Jl. Uji Coba No. 1", latitude: -6.2, longitude: 107.1, is_default: false },
  });
  assert.equal(created.status, 201);
  const idAlamat = created.data.id_alamat;

  const list = await req("GET", "/api/addresses", { token: customer.token });
  assert.equal(list.status, 200);
  assert.ok(list.data.some((a) => a.id_alamat === idAlamat));

  // Cross-account PUT & DELETE by merchant must be 403
  const crossPut = await req("PUT", `/api/addresses/${idAlamat}`, {
    token: merchant.token,
    body: { label: "Hacked" },
  });
  assert.equal(crossPut.status, 403, `Expected 403 on cross-account PUT, got ${crossPut.status}`);

  const crossDel = await req("DELETE", `/api/addresses/${idAlamat}`, { token: merchant.token });
  assert.equal(crossDel.status, 403, `Expected 403 on cross-account DELETE, got ${crossDel.status}`);

  // Owner PUT & DELETE succeeds
  const ownPut = await req("PUT", `/api/addresses/${idAlamat}`, {
    token: customer.token,
    body: { label: "Test Lab Updated" },
  });
  assert.equal(ownPut.status, 200);

  const ownDel = await req("DELETE", `/api/addresses/${idAlamat}`, { token: customer.token });
  assert.equal(ownDel.status, 200);
});

await test("7. Public vs Internal System Settings separation & Super Admin guard", async () => {
  const pub = await req("GET", "/api/settings");
  assert.equal(pub.status, 200);
  assert.ok(pub.data.delivery_fee_per_km, "delivery_fee_per_km missing in public settings");
  assert.equal(pub.data.platform_commission_percent, undefined, "INTERNAL platform_commission_percent leaked to public /api/settings!");
  assert.equal(pub.data.courier_commission_percent, undefined, "INTERNAL courier_commission_percent leaked to public /api/settings!");

  // Non-super-admin blocked from /api/admin/settings GET & PUT
  for (const [label, tok] of [["customer", customer.token], ["merchant", merchant.token], ["kurir", kurir.token]]) {
    const g = await req("GET", "/api/admin/settings", { token: tok });
    assert.equal(g.status, 403, `${label} should get 403 on GET /api/admin/settings`);
    const p = await req("PUT", "/api/admin/settings", { token: tok, body: { delivery_fee_per_km: "9999" } });
    assert.equal(p.status, 403, `${label} should get 403 on PUT /api/admin/settings`);
  }

  // Super Admin can read internal settings & validation rejects invalid range
  const admGet = await req("GET", "/api/admin/settings", { token: admin.token });
  assert.equal(admGet.status, 200);
  assert.equal(admGet.data.platform_commission_percent?.scope, "internal");
  assert.equal(admGet.data.delivery_fee_per_km?.scope, "public");

  const badVal = await req("PUT", "/api/admin/settings", {
    token: admin.token,
    body: { platform_commission_percent: "150" },
  });
  assert.equal(badVal.status, 400, "Commission > 100 should return 400");
});

await test("8. Admin user/kurir lists sanitize password hashes & block non-Super Admin", async () => {
  const uRes = await req("GET", "/api/admin/users", { token: admin.token });
  assert.equal(uRes.status, 200);
  for (const u of uRes.data) assert.equal("password" in u, false, "Password leaked in /api/admin/users");

  const kRes = await req("GET", "/api/admin/kurirs", { token: admin.token });
  assert.equal(kRes.status, 200);
  for (const k of kRes.data) assert.equal("password" in k, false, "Password leaked in /api/admin/kurirs");

  const mBlocked = await req("GET", "/api/admin/users", { token: merchant.token });
  assert.equal(mBlocked.status, 403);
});

await test("9. Audit logs protected by Super Admin & contain no sensitive auth data", async () => {
  const blocked = await req("GET", "/api/admin/audit-logs", { token: merchant.token });
  assert.equal(blocked.status, 403);

  const logs = await req("GET", "/api/admin/audit-logs?limit=20", { token: admin.token });
  assert.equal(logs.status, 200);
  assert.ok(logs.data.length > 0, "Expected at least 1 audit log");
  for (const row of logs.data) {
    const detail = String(row.detail || "");
    assert.equal(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(detail), false, "JWT leaked in audit log!");
    assert.equal(/password\s*[:=]/i.test(detail), false, "Password leaked in audit log!");
  }
});

await test("10. RBAC order status matrix & payment authorization", async () => {
  const ordersRes = await req("GET", "/api/admin/orders", { token: admin.token });
  assert.equal(ordersRes.status, 200);
  assert.ok(ordersRes.data.length > 0, "Need at least 1 order in DB for RBAC check");

  const order = ordersRes.data[0];
  const oid = order.id_order;

  // Status RBAC: unauthorized role actions rejected (403 or 400 if terminal)
  const rAdminWash = await req("PATCH", `/api/orders/${oid}/status`, { token: admin.token, body: { status_order: "sedang dicuci" } });
  assert.ok([400, 403].includes(rAdminWash.status), `Admin wash got ${rAdminWash.status}`);

  const rKurirWash = await req("PATCH", `/api/orders/${oid}/status`, { token: kurir.token, body: { status_order: "sedang dicuci" } });
  assert.ok([400, 403].includes(rKurirWash.status), `Kurir wash got ${rKurirWash.status}`);

  const rUserWash = await req("PATCH", `/api/orders/${oid}/status`, { token: customer.token, body: { status_order: "sedang dicuci" } });
  assert.ok([400, 403].includes(rUserWash.status), `User wash got ${rUserWash.status}`);

  // Payment authorization: merchant & kurir cannot mutate payment
  const rMerchantPay = await req("PATCH", `/api/orders/${oid}/payment`, { token: merchant.token, body: { status_pembayaran: "lunas" } });
  assert.equal(rMerchantPay.status, 403);

  const rKurirPay = await req("PATCH", `/api/orders/${oid}/payment`, { token: kurir.token, body: { status_pembayaran: "lunas" } });
  assert.equal(rKurirPay.status, 403);
});

console.log(`\nBatch 1 Test Summary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
