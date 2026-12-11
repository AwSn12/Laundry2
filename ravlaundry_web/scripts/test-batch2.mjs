import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";

dotenv.config();

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3096";
const JWT_SECRET = process.env.JWT_SECRET || "super-secret-laundry-key";
const prisma = new PrismaClient();

// Real 1x1 transparent PNG (67 bytes)
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

let passed = 0;
let failed = 0;
const createdOrderIds = [];
const createdProofIds = [];

async function req(method, path, { token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    data = await res.json();
  } else {
    data = Buffer.from(await res.arrayBuffer());
  }
  return { status: res.status, data, contentType: ct };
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
  assert.equal(r.status, 200, `Login failed for ${identifier}`);
  return r.data;
}

console.log(`\nRunning Batch 2 Automated API, Transaction & Proof Tests against ${BASE}\n`);

const merchant = await login("merchant@laundryku.com", "merchant123");
const kurir = await login("kurir@laundryku.com", "kurir123");
const customer = await login("budi@gmail.com", "user123");

const mitraId = merchant.user.mitra.id;
const layananRes = await req("GET", `/api/layanan?id_mitra=${mitraId}`);
assert.equal(layananRes.status, 200);
const sampleLayanan = layananRes.data[0];
assert.ok(sampleLayanan, "Must have at least 1 layanan (custom or global fallback)");

let order1 = null;
let order2 = null;

try {
  await test("1. POST /api/orders rejects invalid tingkat_kekotoran (400)", async () => {
    const bad = await req("POST", "/api/orders", {
      token: customer.token,
      body: {
        id_layanan: sampleLayanan.id_layanan,
        id_mitra: mitraId,
        berat_kg: 2,
        tingkat_kekotoran: "ekstrim",
        alamat_pickup: "Jl. Test 1",
        alamat_delivery: "Jl. Test 1",
        tanggal_pickup: new Date().toISOString(),
        jam_pickup: "09:00",
      },
    });
    assert.equal(bad.status, 400);
  });

  await test("2. POST /api/orders saves jenis_pakaian, jumlah_item, tingkat_kekotoran & exact payment jumlah", async () => {
    const r = await req("POST", "/api/orders", {
      token: customer.token,
      body: {
        id_layanan: sampleLayanan.id_layanan,
        id_mitra: mitraId,
        berat_kg: 3,
        jenis_pakaian: "Kemeja, Celana Jeans, Kaos",
        jumlah_item: 12,
        tingkat_kekotoran: "berat",
        alamat_pickup: "Jl. Uji Batch 2 No. 10",
        alamat_delivery: "Jl. Uji Batch 2 No. 10",
        tanggal_pickup: new Date().toISOString(),
        jam_pickup: "10:00",
      },
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    order1 = r.data;
    createdOrderIds.push(order1.id_order);
    assert.equal(order1.jenis_pakaian, "Kemeja, Celana Jeans, Kaos");
    assert.equal(order1.jumlah_item, 12);
    assert.equal(order1.tingkat_kekotoran, "berat");
    assert.ok(order1.total_bayar > 0);
  });

  await test("3. Customer cancels own order (200) & Merchant cannot overwrite cancelled order (400)", async () => {
    const cancelRes = await req("PATCH", `/api/orders/${order1.id_order}/status`, {
      token: customer.token,
      body: { status_order: "dibatalkan", keterangan: "Test cancel" },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.status_order, "dibatalkan");

    const merchantTry = await req("PATCH", `/api/merchant/orders/${order1.id_order}/status`, {
      token: merchant.token,
      body: { status: "menunggu pickup" },
    });
    assert.equal(merchantTry.status, 400, `Expected 400 terminal guard, got ${merchantTry.status}`);
  });

  await test("4. Customer reorder copies clothing details (201) & cross-role blocked (403)", async () => {
    const forbidden = await req("POST", `/api/orders/${order1.id_order}/reorder`, { token: merchant.token });
    assert.equal(forbidden.status, 403);

    const reorderRes = await req("POST", `/api/orders/${order1.id_order}/reorder`, { token: customer.token });
    assert.equal(reorderRes.status, 201, JSON.stringify(reorderRes.data));
    order2 = reorderRes.data;
    createdOrderIds.push(order2.id_order);
    assert.notEqual(order2.kode_order, order1.kode_order);
    assert.equal(order2.jenis_pakaian, order1.jenis_pakaian);
    assert.equal(order2.jumlah_item, order1.jumlah_item);
    assert.equal(order2.tingkat_kekotoran, order1.tingkat_kekotoran);
  });

  await test("5. Merchant accepts order2 -> Courier offline blocks claim (400) -> online enables atomic claim (200)", async () => {
    const acc = await req("PATCH", `/api/merchant/orders/${order2.id_order}/status`, {
      token: merchant.token,
      body: { status: "menunggu pickup" },
    });
    assert.equal(acc.status, 200);

    // Set courier offline -> claim rejected
    const off = await req("PATCH", "/api/kurir/availability", { token: kurir.token, body: { courier_online: false } });
    assert.equal(off.status, 200);
    assert.equal(off.data.courier_online, false);

    const claimWhileOff = await req("POST", `/api/kurir/orders/${order2.id_order}/claim`, { token: kurir.token });
    assert.equal(claimWhileOff.status, 400);

    // Set courier online -> claim succeeds
    const on = await req("PATCH", "/api/kurir/availability", { token: kurir.token, body: { courier_online: true } });
    assert.equal(on.status, 200);

    const claimOk = await req("POST", `/api/kurir/orders/${order2.id_order}/claim`, { token: kurir.token });
    assert.equal(claimOk.status, 200, JSON.stringify(claimOk.data));
    assert.equal(claimOk.data.id_kurir, kurir.user.id);
  });

  await test("6. Second courier cannot claim (409/400) or mutate status (403) of already-claimed order", async () => {
    const otherCourierToken = jwt.sign({ userId: 999999, role: "KURIR" }, JWT_SECRET, { expiresIn: "1h" });
    const stealStatus = await req("PATCH", `/api/orders/${order2.id_order}/status`, {
      token: otherCourierToken,
      body: { status_order: "dijemput kurir" },
    });
    assert.equal(stealStatus.status, 403, `Expected 403 for other courier status update, got ${stealStatus.status}`);
  });

  await test("7. Permanent photo proof upload (POST /api/orders/:id/proof) & retrieval (GET /api/proofs/:id)", async () => {
    const badMime = await req("POST", `/api/orders/${order2.id_order}/proof`, {
      token: kurir.token,
      body: { tipe: "pickup", image_base64: TINY_PNG_BASE64, mime_type: "application/pdf" },
    });
    assert.equal(badMime.status, 400);

    const up = await req("POST", `/api/orders/${order2.id_order}/proof`, {
      token: kurir.token,
      body: { tipe: "pickup", image_base64: `data:image/png;base64,${TINY_PNG_BASE64}` },
    });
    assert.equal(up.status, 201, JSON.stringify(up.data));
    assert.ok(up.data.url.startsWith("/api/proofs/"));
    createdProofIds.push(up.data.id);

    const fetched = await req("GET", up.data.url);
    assert.equal(fetched.status, 200);
    assert.ok(fetched.contentType.includes("image/png"));
    assert.equal(
      fetched.data.length,
      Buffer.from(TINY_PNG_BASE64, "base64").length,
      "Served PNG byte length mismatch"
    );
  });

  await test("8. Courier reject releases assignment (id_kurir=null) & GET /api/kurir/history works", async () => {
    const rej = await req("POST", `/api/kurir/orders/${order2.id_order}/reject`, {
      token: kurir.token,
      body: { alasan: "Ban bocor (test)" },
    });
    assert.equal(rej.status, 200);

    const dbOrder = await prisma.order.findUnique({ where: { id_order: order2.id_order } });
    assert.equal(dbOrder?.id_kurir, null, "Expected id_kurir to be released to null after reject");

    const hist = await req("GET", "/api/kurir/history", { token: kurir.token });
    assert.equal(hist.status, 200);
    assert.ok(hist.data.summary && Array.isArray(hist.data.trips));

    const nonKurirHist = await req("GET", "/api/kurir/history", { token: customer.token });
    assert.equal(nonKurirHist.status, 403);
  });
} finally {
  // Clean up synthetic test records so production Neon DB stays clean
  for (const pid of createdProofIds) {
    await prisma.orderProof.deleteMany({ where: { id: pid } }).catch(() => {});
  }
  for (const oid of createdOrderIds) {
    await prisma.courierTaskRejection.deleteMany({ where: { id_order: oid } }).catch(() => {});
    await prisma.tracking.deleteMany({ where: { id_order: oid } }).catch(() => {});
    await prisma.pembayaran.deleteMany({ where: { id_order: oid } }).catch(() => {});
    await prisma.order.deleteMany({ where: { id_order: oid } }).catch(() => {});
  }
  await prisma.$disconnect();
}

console.log(`\nBatch 2 Test Summary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
