import assert from "node:assert/strict";
import crypto from "node:crypto";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";

dotenv.config();

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3095";
const SERVER_KEY = (process.env.MIDTRANS_SERVER_KEY || "").trim();
const prisma = new PrismaClient();

let passed = 0;
let failed = 0;
const createdOrderIds = [];
const createdPayoutIds = [];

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

function signMidtrans(orderId, statusCode, grossAmount) {
  return crypto
    .createHash("sha512")
    .update(`${orderId}${statusCode}${grossAmount}${SERVER_KEY}`)
    .digest("hex");
}

async function login(identifier, password) {
  const r = await req("POST", "/api/auth/login", { body: { identifier, password } });
  assert.equal(r.status, 200, `Login failed for ${identifier}`);
  return r.data;
}

console.log(`\nRunning Batch 3 Midtrans Sandbox & Finance Tests against ${BASE}\n`);

const admin = await login("admin@laundryku.com", "admin123");
const merchant = await login("merchant@laundryku.com", "merchant123");
const kurir = await login("kurir@laundryku.com", "kurir123");
const customer = await login("budi@gmail.com", "user123");

const mitraId = merchant.user.mitra.id;
const layananRes = await req("GET", `/api/layanan?id_mitra=${mitraId}`);
const sampleLayanan = layananRes.data[0];

// Snapshot wallets before test so we can restore exact state in cleanup
const snapMerchantW = await prisma.wallet.findUnique({ where: { owner_type_owner_id: { owner_type: "MERCHANT", owner_id: mitraId } } });
const snapCourierW = await prisma.wallet.findUnique({ where: { owner_type_owner_id: { owner_type: "COURIER", owner_id: kurir.user.id } } });
const snapPlatformW = await prisma.wallet.findUnique({ where: { owner_type_owner_id: { owner_type: "PLATFORM", owner_id: 0 } } });

let digitalOrder = null;
let expiredOrder = null;
let deniedOrder = null;
let codOrder = null;
let snapData = null;

try {
  await test("1. GET /api/payments/config exposes Client Key only & NEVER Server Key", async () => {
    const r = await req("GET", "/api/payments/config");
    assert.equal(r.status, 200);
    assert.equal(r.data.configured, true);
    assert.equal(r.data.isProduction, false);
    assert.ok(r.data.clientKey && r.data.clientKey.length > 5);
    assert.equal("serverKey" in r.data, false, "Server Key leaked!");
  });

  await test("2. COD order rejected by Midtrans Snap endpoint (400)", async () => {
    const c = await req("POST", "/api/orders", {
      token: customer.token,
      body: {
        id_layanan: sampleLayanan.id_layanan,
        id_mitra: mitraId,
        berat_kg: 2,
        alamat_pickup: "Jl. COD Test",
        alamat_delivery: "Jl. COD Test",
        tanggal_pickup: new Date().toISOString(),
        jam_pickup: "09:00",
        metode_pembayaran: "BAYAR DI TEMPAT",
      },
    });
    assert.equal(c.status, 200);
    codOrder = c.data;
    createdOrderIds.push(codOrder.id_order);

    const snapCod = await req("POST", `/api/orders/${codOrder.id_order}/midtrans/snap`, { token: customer.token });
    assert.equal(snapCod.status, 400);
  });

  await test("3. LIVE Midtrans Sandbox Snap transaction creation (201 + real Sandbox redirect_url)", async () => {
    const o = await req("POST", "/api/orders", {
      token: customer.token,
      body: {
        id_layanan: sampleLayanan.id_layanan,
        id_mitra: mitraId,
        berat_kg: 2,
        pickup_latitude: -6.29,
        pickup_longitude: 107.17,
        alamat_pickup: "Jl. Midtrans Sandbox Test",
        alamat_delivery: "Jl. Midtrans Sandbox Test",
        tanggal_pickup: new Date().toISOString(),
        jam_pickup: "10:00",
        metode_pembayaran: "DOMPET DIGITAL",
      },
    });
    assert.equal(o.status, 200);
    digitalOrder = o.data;
    createdOrderIds.push(digitalOrder.id_order);

    const snap = await req("POST", `/api/orders/${digitalOrder.id_order}/midtrans/snap`, { token: customer.token });
    assert.equal(snap.status, 201, `Midtrans Sandbox Snap failed: ${JSON.stringify(snap.data)}`);
    assert.ok(snap.data.snap_token && snap.data.snap_token.length > 10, "Missing snap_token");
    assert.ok(snap.data.redirect_url.includes("sandbox.midtrans.com"), `Expected sandbox redirect_url, got ${snap.data.redirect_url}`);
    assert.equal(snap.data.gross_amount, Math.round(digitalOrder.total_bayar));
    snapData = snap.data;
  });

  await test("4. Webhook rejects invalid signature (401) & tampered gross_amount (400)", async () => {
    const grossStr = `${snapData.gross_amount}.00`;
    const badSig = await req("POST", "/api/webhooks/midtrans", {
      body: {
        order_id: snapData.midtrans_order_id,
        status_code: "200",
        gross_amount: grossStr,
        signature_key: "deadbeef00000000",
        transaction_status: "settlement",
        transaction_id: "tx-bad-sig",
      },
    });
    assert.equal(badSig.status, 401);

    const tamperedAmount = `${snapData.gross_amount + 5000}.00`;
    const badAmt = await req("POST", "/api/webhooks/midtrans", {
      body: {
        order_id: snapData.midtrans_order_id,
        status_code: "200",
        gross_amount: tamperedAmount,
        signature_key: signMidtrans(snapData.midtrans_order_id, "200", tamperedAmount),
        transaction_status: "settlement",
        transaction_id: "tx-bad-amt",
      },
    });
    assert.equal(badAmt.status, 400);
  });

  await test("5. Valid webhook pending -> settlement -> duplicate idempotency (no double credit)", async () => {
    const grossStr = `${snapData.gross_amount}.00`;

    // Pending
    const pend = await req("POST", "/api/webhooks/midtrans", {
      body: {
        order_id: snapData.midtrans_order_id,
        status_code: "201",
        gross_amount: grossStr,
        signature_key: signMidtrans(snapData.midtrans_order_id, "201", grossStr),
        transaction_status: "pending",
        payment_type: "qris",
        transaction_id: "tx-pend-1",
      },
    });
    assert.equal(pend.status, 200);
    assert.equal(pend.data.status_pembayaran, "pending");

    // Settlement
    const settlePayload = {
      order_id: snapData.midtrans_order_id,
      status_code: "200",
      gross_amount: grossStr,
      signature_key: signMidtrans(snapData.midtrans_order_id, "200", grossStr),
      transaction_status: "settlement",
      payment_type: "qris",
      transaction_id: "tx-settle-1",
    };
    const set1 = await req("POST", "/api/webhooks/midtrans", { body: settlePayload });
    assert.equal(set1.status, 200);
    assert.equal(set1.data.status_pembayaran, "lunas");
    assert.equal(set1.data.duplicate, false);

    // Replay duplicate webhook
    const set2 = await req("POST", "/api/webhooks/midtrans", { body: settlePayload });
    assert.equal(set2.status, 200);
    assert.equal(set2.data.duplicate, true);

    // Verify Merchant funds are in saldo_tertahan (NOT yet saldo_tersedia before completion!)
    const mf = await req("GET", "/api/merchant/finance", { token: merchant.token });
    assert.equal(mf.status, 200);
    const expectedNet = Math.round(digitalOrder.subtotal) - Math.round((Math.round(digitalOrder.subtotal) * mf.data.commission_percent) / 100);
    const heldDelta = mf.data.summary.saldoTertahan - Number(snapMerchantW?.saldo_tertahan || 0);
    assert.equal(heldDelta, expectedNet, `Expected merchant held delta ${expectedNet}, got ${heldDelta}`);
  });

  await test("6. Expired & Denied webhooks produce ZERO wallet revenue", async () => {
    for (const [txStatus, expectedStatus] of [["expire", "expired"], ["deny", "gagal"]]) {
      const o = await req("POST", "/api/orders", {
        token: customer.token,
        body: {
          id_layanan: sampleLayanan.id_layanan,
          id_mitra: mitraId,
          berat_kg: 1,
          alamat_pickup: `Jl. ${txStatus}`,
          alamat_delivery: `Jl. ${txStatus}`,
          tanggal_pickup: new Date().toISOString(),
          jam_pickup: "11:00",
          metode_pembayaran: "TRANSFER BANK",
        },
      });
      const ord = o.data;
      createdOrderIds.push(ord.id_order);
      if (txStatus === "expire") expiredOrder = ord;
      else deniedOrder = ord;

      const mtId = `RAV-SIM-${ord.kode_order}-${txStatus}`;
      await prisma.pembayaran.update({
        where: { id_order: ord.id_order },
        data: { provider: "MIDTRANS", midtrans_order_id: mtId, gross_amount: Math.round(ord.total_bayar), status_pembayaran: "pending" },
      });

      const grossStr = `${Math.round(ord.total_bayar)}.00`;
      const wh = await req("POST", "/api/webhooks/midtrans", {
        body: {
          order_id: mtId,
          status_code: "202",
          gross_amount: grossStr,
          signature_key: signMidtrans(mtId, "202", grossStr),
          transaction_status: txStatus,
          transaction_id: `tx-${txStatus}-${ord.id_order}`,
        },
      });
      assert.equal(wh.status, 200);
      assert.equal(wh.data.status_pembayaran, expectedStatus);

      const led = await prisma.ledgerEntry.findMany({ where: { id_order: ord.id_order } });
      assert.equal(led.length, 0, `${txStatus} order must NOT create any ledger revenue!`);
    }
  });

  await test("7. Order completion releases Merchant net, Platform commission & Courier share accurately", async () => {
    // Assign courier & mark order selesai diterima
    await prisma.order.update({ where: { id_order: digitalOrder.id_order }, data: { id_kurir: kurir.user.id, status_order: "dalam pengantaran" } });
    const done = await req("PATCH", `/api/orders/${digitalOrder.id_order}/status`, {
      token: kurir.token,
      body: { status_order: "selesai diterima", keterangan: "Test selesai" },
    });
    assert.equal(done.status, 200);

    const mf = await req("GET", "/api/merchant/finance", { token: merchant.token });
    const kf = await req("GET", "/api/kurir/finance", { token: kurir.token });
    const af = await req("GET", "/api/admin/finance", { token: admin.token });

    const sub = Math.round(digitalOrder.subtotal);
    const ong = Math.round(digitalOrder.ongkir);
    const expComm = Math.round((sub * mf.data.commission_percent) / 100);
    const expMerchantNet = sub - expComm;
    const expCourierEarn = Math.round((ong * kf.data.courier_share_percent) / 100);

    assert.equal(mf.data.summary.saldoTersedia - Number(snapMerchantW?.saldo_tersedia || 0), expMerchantNet);
    assert.equal(mf.data.summary.saldoTertahan - Number(snapMerchantW?.saldo_tertahan || 0), 0);
    assert.equal(kf.data.summary.saldoTersedia - Number(snapCourierW?.saldo_tersedia || 0), expCourierEarn);
    assert.equal(af.data.platform.totalKomisi - Number(snapPlatformW?.total_komisi || 0), expComm);
  });

  await test("8. Payout negative balance guard (400), approve (200), duplicate guard (409), & reject refund (200)", async () => {
    // Negative balance guard: request 999,999,999
    const tooBig = await req("POST", "/api/payouts", {
      token: merchant.token,
      body: { jumlah: 999999999, bank_name: "BCA", account_number: "123456", account_holder: "Test" },
    });
    assert.equal(tooBig.status, 400);

    // Valid payout #1 (approve)
    const p1 = await req("POST", "/api/payouts", {
      token: merchant.token,
      body: { jumlah: 5000, bank_name: "BCA", account_number: "1234567890", account_holder: "Laundry Berkah" },
    });
    assert.equal(p1.status, 201);
    createdPayoutIds.push(p1.data.id_payout);

    const app1 = await req("PATCH", `/api/admin/payouts/${p1.data.id_payout}/approve`, {
      token: admin.token,
      body: { transfer_reference: "TRF-TEST-001" },
    });
    assert.equal(app1.status, 200);
    assert.equal(app1.data.status, "APPROVED");
    assert.equal(app1.data.transfer_reference, "TRF-TEST-001");

    // Duplicate approve must fail 409
    const dupApp = await req("PATCH", `/api/admin/payouts/${p1.data.id_payout}/approve`, {
      token: admin.token,
      body: { transfer_reference: "TRF-DUP" },
    });
    assert.equal(dupApp.status, 409);

    // Valid payout #2 (reject -> balance restored)
    const beforeRej = (await req("GET", "/api/merchant/finance", { token: merchant.token })).data.summary.saldoTersedia;
    const p2 = await req("POST", "/api/payouts", {
      token: merchant.token,
      body: { jumlah: 3000, bank_name: "Mandiri", account_number: "998877", account_holder: "Laundry Berkah" },
    });
    assert.equal(p2.status, 201);
    createdPayoutIds.push(p2.data.id_payout);

    const rej2 = await req("PATCH", `/api/admin/payouts/${p2.data.id_payout}/reject`, {
      token: admin.token,
      body: { catatan_admin: "Rekening tidak cocok" },
    });
    assert.equal(rej2.status, 200);
    assert.equal(rej2.data.status, "REJECTED");

    const afterRej = (await req("GET", "/api/merchant/finance", { token: merchant.token })).data.summary.saldoTersedia;
    assert.equal(afterRej, beforeRej, "Rejected payout must restore saldo_tersedia!");
  });

  await test("9. Cross-role RBAC protection on finance & payout endpoints (403)", async () => {
    assert.equal((await req("GET", "/api/merchant/finance", { token: customer.token })).status, 403);
    assert.equal((await req("GET", "/api/kurir/finance", { token: merchant.token })).status, 403);
    assert.equal((await req("GET", "/api/admin/finance", { token: merchant.token })).status, 403);
    assert.equal((await req("POST", "/api/payouts", { token: customer.token, body: { jumlah: 1000, bank_name: "X", account_number: "1", account_holder: "A" } })).status, 403);
  });
} finally {
  // Clean up synthetic test records & restore wallet snapshots so Neon DB remains untouched
  for (const pid of createdPayoutIds) {
    await prisma.ledgerEntry.deleteMany({ where: { id_payout: pid } }).catch(() => {});
    await prisma.payoutRequest.deleteMany({ where: { id_payout: pid } }).catch(() => {});
  }
  for (const oid of createdOrderIds) {
    await prisma.paymentEvent.deleteMany({ where: { id_order: oid } }).catch(() => {});
    await prisma.ledgerEntry.deleteMany({ where: { id_order: oid } }).catch(() => {});
    await prisma.tracking.deleteMany({ where: { id_order: oid } }).catch(() => {});
    await prisma.pembayaran.deleteMany({ where: { id_order: oid } }).catch(() => {});
    await prisma.order.deleteMany({ where: { id_order: oid } }).catch(() => {});
  }

  async function restoreWallet(ownerType, ownerId, snap) {
    if (snap) {
      await prisma.wallet.update({
        where: { owner_type_owner_id: { owner_type: ownerType, owner_id: ownerId } },
        data: {
          saldo_tersedia: snap.saldo_tersedia,
          saldo_tertahan: snap.saldo_tertahan,
          total_pendapatan: snap.total_pendapatan,
          total_komisi: snap.total_komisi,
          total_dicairkan: snap.total_dicairkan,
        },
      }).catch(() => {});
    } else {
      await prisma.wallet.deleteMany({ where: { owner_type: ownerType, owner_id: ownerId } }).catch(() => {});
    }
  }
  await restoreWallet("MERCHANT", mitraId, snapMerchantW);
  await restoreWallet("COURIER", kurir.user.id, snapCourierW);
  await restoreWallet("PLATFORM", 0, snapPlatformW);
  await prisma.$disconnect();
}

console.log(`\nBatch 3 Test Summary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
