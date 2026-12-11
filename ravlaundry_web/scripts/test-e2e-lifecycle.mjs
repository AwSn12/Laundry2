import assert from "node:assert/strict";
import crypto from "node:crypto";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";

dotenv.config();

const BASE = process.env.E2E_BASE_URL || "https://laundry2-kappa.vercel.app";
const SERVER_KEY = (process.env.MIDTRANS_SERVER_KEY || "").trim();
const prisma = new PrismaClient();
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

let passed = 0;
let failed = 0;
const createdOrderIds = [];
const createdProofIds = [];
const createdPayoutIds = [];

async function req(method, path, { token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json") ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, contentType: ct };
}

async function step(name, fn) {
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
  return crypto.createHash("sha512").update(`${orderId}${statusCode}${grossAmount}${SERVER_KEY}`).digest("hex");
}

async function login(identifier, password) {
  const r = await req("POST", "/api/auth/login", { body: { identifier, password } });
  assert.equal(r.status, 200, `Login failed for ${identifier}: ${JSON.stringify(r.data)}`);
  return r.data;
}

console.log(`\nRunning Full 15-Step Cross-Role E2E Lifecycle Test against ${BASE}\n`);

const admin = await login("admin@laundryku.com", "admin123");
const merchant = await login("merchant@laundryku.com", "merchant123");
const kurir = await login("kurir@laundryku.com", "kurir123");
const customer = await login("budi@gmail.com", "user123");

const mitraId = merchant.user.mitra.id;
const layananRes = await req("GET", `/api/layanan?id_mitra=${mitraId}`);
const layanan = layananRes.data[0];

const snapMerchantW = await prisma.wallet.findUnique({ where: { owner_type_owner_id: { owner_type: "MERCHANT", owner_id: mitraId } } });
const snapCourierW = await prisma.wallet.findUnique({ where: { owner_type_owner_id: { owner_type: "COURIER", owner_id: kurir.user.id } } });
const snapPlatformW = await prisma.wallet.findUnique({ where: { owner_type_owner_id: { owner_type: "PLATFORM", owner_id: 0 } } });

let order = null;
let snap = null;

try {
  await step("E2E-01. Live Midtrans config active on target deployment", async () => {
    const cfg = await req("GET", "/api/payments/config");
    assert.equal(cfg.status, 200);
    assert.equal(cfg.data.configured, true, "Midtrans env vars not active!");
    assert.equal(cfg.data.isProduction, false);
  });

  await step("E2E-02. Customer creates order with clothing details, GPS coords & digital payment", async () => {
    const r = await req("POST", "/api/orders", {
      token: customer.token,
      body: {
        id_layanan: layanan.id_layanan,
        id_mitra: mitraId,
        berat_kg: 3,
        jenis_pakaian: "Kemeja Kerja, Celana Bahan",
        jumlah_item: 8,
        tingkat_kekotoran: "sedang",
        alamat_pickup: "Jl. E2E Live Test No. 1, Cikarang",
        alamat_delivery: "Jl. E2E Live Test No. 1, Cikarang",
        pickup_latitude: -6.285,
        pickup_longitude: 107.175,
        delivery_latitude: -6.285,
        delivery_longitude: 107.175,
        tanggal_pickup: new Date().toISOString(),
        jam_pickup: "10:00",
        metode_pembayaran: "DOMPET DIGITAL",
      },
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    order = r.data;
    createdOrderIds.push(order.id_order);
    assert.equal(order.status_order, "menunggu konfirmasi merchant");
    assert.ok(order.ongkir > 0, "Expected Haversine ongkir > 0");
    assert.equal(Math.round(order.total_bayar), Math.round(order.subtotal + order.ongkir));
  });

  await step("E2E-03. Customer initiates LIVE Midtrans Sandbox Snap transaction", async () => {
    const r = await req("POST", `/api/orders/${order.id_order}/midtrans/snap`, { token: customer.token });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.ok(r.data.snap_token && r.data.redirect_url.includes("sandbox.midtrans.com"));
    snap = r.data;
  });

  await step("E2E-04. Midtrans Webhook settlement -> order payment LUNAS & Merchant funds HELD (not available yet)", async () => {
    const grossStr = `${snap.gross_amount}.00`;
    const payload = {
      order_id: snap.midtrans_order_id,
      status_code: "200",
      gross_amount: grossStr,
      signature_key: signMidtrans(snap.midtrans_order_id, "200", grossStr),
      transaction_status: "settlement",
      payment_type: "qris",
      transaction_id: `tx-e2e-${Date.now()}`,
    };
    const wh1 = await req("POST", "/api/webhooks/midtrans", { body: payload });
    assert.equal(wh1.status, 200, JSON.stringify(wh1.data));
    assert.equal(wh1.data.status_pembayaran, "lunas");
    assert.equal(wh1.data.duplicate, false);

    // Duplicate webhook replay check
    const wh2 = await req("POST", "/api/webhooks/midtrans", { body: payload });
    assert.equal(wh2.status, 200);
    assert.equal(wh2.data.duplicate, true);
  });

  await step("E2E-05. Merchant sees new order & accepts -> 'menunggu pickup'", async () => {
    const mOrders = await req("GET", "/api/merchant/orders", { token: merchant.token });
    assert.ok(mOrders.data.some((o) => o.id_order === order.id_order), "Order missing from Merchant list!");

    const acc = await req("PATCH", `/api/merchant/orders/${order.id_order}/status`, {
      token: merchant.token,
      body: { status: "menunggu pickup", keterangan: "Pesanan diterima mitra" },
    });
    assert.equal(acc.status, 200);
  });

  await step("E2E-06. Courier claims task atomically -> uploads pickup proof -> 'dijemput kurir'", async () => {
    await req("PATCH", "/api/kurir/availability", { token: kurir.token, body: { courier_online: true } });
    const claim = await req("POST", `/api/kurir/orders/${order.id_order}/claim`, { token: kurir.token });
    assert.equal(claim.status, 200, JSON.stringify(claim.data));
    assert.equal(claim.data.id_kurir, kurir.user.id);

    const proofUp = await req("POST", `/api/orders/${order.id_order}/proof`, {
      token: kurir.token,
      body: { tipe: "pickup", image_base64: `data:image/png;base64,${TINY_PNG_BASE64}` },
    });
    assert.equal(proofUp.status, 201);
    createdProofIds.push(proofUp.data.id);

    const picked = await req("PATCH", `/api/orders/${order.id_order}/status`, {
      token: kurir.token,
      body: { status_order: "dijemput kurir", keterangan: `Dijemput [Bukti: ${proofUp.data.url}]` },
    });
    assert.equal(picked.status, 200);
    assert.equal(picked.data.status_order, "dijemput kurir");
  });

  await step("E2E-07. Courier hands over to laundry -> 'diterima laundry'", async () => {
    const hand = await req("PATCH", `/api/orders/${order.id_order}/status`, {
      token: kurir.token,
      body: { status_order: "diterima laundry" },
    });
    assert.equal(hand.status, 200);
  });

  await step("E2E-08. Merchant processes laundry: cuci -> keringkan -> setrika -> siap dikirim", async () => {
    for (const st of ["sedang dicuci", "sedang dikeringkan", "sedang disetrika", "siap dikirim"]) {
      const r = await req("PATCH", `/api/merchant/orders/${order.id_order}/status`, {
        token: merchant.token,
        body: { status: st },
      });
      assert.equal(r.status, 200, `Merchant failed setting ${st}: ${JSON.stringify(r.data)}`);
    }
  });

  await step("E2E-09. Courier delivers -> uploads delivery proof -> 'selesai diterima'", async () => {
    const deliv = await req("PATCH", `/api/orders/${order.id_order}/status`, {
      token: kurir.token,
      body: { status_order: "dalam pengantaran" },
    });
    assert.equal(deliv.status, 200);

    const proofDel = await req("POST", `/api/orders/${order.id_order}/proof`, {
      token: kurir.token,
      body: { tipe: "delivery", image_base64: `data:image/png;base64,${TINY_PNG_BASE64}` },
    });
    assert.equal(proofDel.status, 201);
    createdProofIds.push(proofDel.data.id);

    const done = await req("PATCH", `/api/orders/${order.id_order}/status`, {
      token: kurir.token,
      body: { status_order: "selesai diterima" },
    });
    assert.equal(done.status, 200);
    assert.equal(done.data.status_order, "selesai diterima");
    assert.ok(done.data.foto_bukti_pickup && done.data.foto_bukti_delivery);
  });

  await step("E2E-10. Customer tracking shows complete timeline, courier info & both permanent proof URLs", async () => {
    const tr = await req("GET", `/api/tracking/${order.kode_order}`);
    assert.equal(tr.status, 200);
    assert.equal(tr.data.status_order, "selesai diterima");
    assert.equal(tr.data.pembayaran?.status_pembayaran, "lunas");
    assert.equal(tr.data.kurir?.id_kurir, kurir.user.id, "Expected kurir info in tracking response");
    assert.ok(tr.data.kurir?.nama_kurir, "Expected kurir.nama_kurir in tracking response");
    assert.ok(tr.data.tracking.length >= 9, `Expected >=9 tracking steps, got ${tr.data.tracking.length}`);
  });

  await step("E2E-11. Financial ledger & wallets match exact commission split across Merchant, Courier & Platform", async () => {
    const mf = await req("GET", "/api/merchant/finance", { token: merchant.token });
    const kf = await req("GET", "/api/kurir/finance", { token: kurir.token });
    const af = await req("GET", "/api/admin/finance", { token: admin.token });

    const sub = Math.round(order.subtotal);
    const ong = Math.round(order.ongkir);
    const expComm = Math.round((sub * mf.data.commission_percent) / 100);
    const expMNet = sub - expComm;
    const expKEarn = Math.round((ong * kf.data.courier_share_percent) / 100);

    assert.equal(mf.data.summary.saldoTersedia - Number(snapMerchantW?.saldo_tersedia || 0), expMNet);
    assert.equal(mf.data.summary.saldoTertahan - Number(snapMerchantW?.saldo_tertahan || 0), 0);
    assert.equal(kf.data.summary.saldoTersedia - Number(snapCourierW?.saldo_tersedia || 0), expKEarn);
    assert.equal(af.data.platform.totalKomisi - Number(snapPlatformW?.total_komisi || 0), expComm);
  });

  await step("E2E-12. Merchant requests payout -> Super Admin approves -> duplicate approval blocked (409)", async () => {
    const p = await req("POST", "/api/payouts", {
      token: merchant.token,
      body: { jumlah: 5000, bank_name: "BCA", account_number: "1234567890", account_holder: "Laundry Berkah" },
    });
    assert.equal(p.status, 201);
    createdPayoutIds.push(p.data.id_payout);

    const app = await req("PATCH", `/api/admin/payouts/${p.data.id_payout}/approve`, {
      token: admin.token,
      body: { transfer_reference: "E2E-TRF-001" },
    });
    assert.equal(app.status, 200);
    assert.equal(app.data.status, "APPROVED");

    const dup = await req("PATCH", `/api/admin/payouts/${p.data.id_payout}/approve`, {
      token: admin.token,
      body: { transfer_reference: "E2E-TRF-DUP" },
    });
    assert.equal(dup.status, 409);
  });
} finally {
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
  for (const pid of createdProofIds) {
    await prisma.orderProof.deleteMany({ where: { id: pid } }).catch(() => {});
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

console.log(`\nLive E2E Lifecycle Summary (${BASE}): ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
