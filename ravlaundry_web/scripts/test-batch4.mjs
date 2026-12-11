import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
const prisma = new PrismaClient();

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    console.log(`  PASS: ${msg}`);
    passed++;
  } else {
    console.error(`  FAIL: ${msg}`);
    failed++;
  }
}

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
  });
  const ct = res.headers.get("content-type") || "";
  const body = ct.includes("application/json") ? await res.json().catch(() => null) : await res.text();
  return { status: res.status, headers: res.headers, body };
}

async function login(identifier, password) {
  const r = await req("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password }),
  });
  if (r.status !== 200 || !r.body?.token) {
    throw new Error(`Login failed for ${identifier}: HTTP ${r.status}`);
  }
  return r.body;
}

async function main() {
  console.log(`\n=== BATCH 4 INTEGRATION TEST (${BASE}) ===\n`);

  const ts = Date.now();
  const promoCode = `B4TEST${String(ts).slice(-5)}`;
  let createdPromoId = null;
  let createdOrderId = null;
  let createdReviewId = null;

  try {
    const cust = await login("budi@gmail.com", "user123");
    const merch = await login("merchant@laundryku.com", "merchant123");
    const kurir = await login("kurir@laundryku.com", "kurir123");
    const admin = await login("admin@laundryku.com", "admin123");

    const hCust = { Authorization: `Bearer ${cust.token}` };
    const hMerch = { Authorization: `Bearer ${merch.token}` };
    const hKurir = { Authorization: `Bearer ${kurir.token}` };
    const hAdmin = { Authorization: `Bearer ${admin.token}` };

    // ── 1. PROMO MANAGEMENT (CRUD + RBAC + VALIDATION) ────────────────────
    console.log("[1] Promo Management CRUD & Validation");
    const custCreatePromo = await req("/api/admin/promos", {
      method: "POST",
      headers: hCust,
      body: JSON.stringify({ kode_promo: "NOAUTH", deskripsi: "x", tipe_diskon: "nominal", diskon: 1000 }),
    });
    assert(custCreatePromo.status === 403, `Customer blocked from creating promo (403, got ${custCreatePromo.status})`);

    const start = new Date(Date.now() - 3600_000).toISOString();
    const end = new Date(Date.now() + 7 * 86400_000).toISOString();
    const createPromo = await req("/api/admin/promos", {
      method: "POST",
      headers: hAdmin,
      body: JSON.stringify({
        kode_promo: promoCode,
        deskripsi: "Promo test Batch 4",
        tipe_diskon: "nominal",
        diskon: 5000,
        min_transaksi: 25000,
        max_penggunaan: 1,
        tanggal_mulai: start,
        tanggal_berakhir: end,
        status_promo: true,
      }),
    });
    assert(createPromo.status === 201 && createPromo.body?.id_promo, `Super Admin created promo ${promoCode} (201)`);
    createdPromoId = createPromo.body?.id_promo;

    const checkTooLow = await req(`/api/promo/check?kode=${promoCode}&subtotal=10000&jarak=1`, { headers: hCust });
    assert(checkTooLow.status === 400, `Promo rejected when subtotal < min_transaksi (400, got ${checkTooLow.status})`);

    const checkValid = await req(`/api/promo/check?kode=${promoCode}&subtotal=30000&jarak=1`, { headers: hCust });
    assert(
      checkValid.status === 200 && Number(checkValid.body?.diskon_diterapkan) === 5000,
      `Promo valid for subtotal 30000 with diskon 5000 (got ${checkValid.status})`
    );

    // Find a layanan (merchant-owned or global) and get merchant mitra id
    const merchStatsRes = await req("/api/merchant/stats", { headers: hMerch });
    assert(merchStatsRes.status === 200 && merchStatsRes.body?.mitra?.id, "Merchant stats returns mitra profile");
    const targetMitraId = merchStatsRes.body?.mitra?.id;

    const allLayananRes = await req("/api/layanan");
    assert(allLayananRes.status === 200 && allLayananRes.body.length > 0, "Global layanan list available");
    const targetLayanan = allLayananRes.body[0];
    const kgNeeded = Math.max(5, Math.ceil(30000 / Math.max(1000, Number(targetLayanan.harga_per_kg))));

    // Create Order using promo
    const createOrder = await req("/api/orders", {
      method: "POST",
      headers: hCust,
      body: JSON.stringify({
        id_layanan: targetLayanan.id_layanan,
        id_mitra: targetMitraId,
        berat_kg: kgNeeded,
        jenis_pakaian: "Kemeja & Kaos",
        jumlah_item: 8,
        tingkat_kekotoran: "sedang",
        alamat_pickup: "Jl. Test Batch 4 No. 10, Cikarang",
        alamat_delivery: "Jl. Test Batch 4 No. 10, Cikarang",
        pickup_latitude: -6.285,
        pickup_longitude: 107.17,
        delivery_latitude: -6.285,
        delivery_longitude: 107.17,
        tanggal_pickup: new Date().toISOString().slice(0, 10),
        jam_pickup: "10:00",
        metode_pembayaran: "BAYAR DI TEMPAT",
        kode_promo: promoCode,
      }),
    });
    assert(
      createOrder.status === 200 && createOrder.body?.id_order && Number(createOrder.body?.diskon) === 5000,
      `Order created with promo ${promoCode} applied (diskon=5000, id=${createOrder.body?.id_order})`
    );
    createdOrderId = createOrder.body?.id_order;

    // Quota should now be exhausted (1/1)
    const checkQuota = await req(`/api/promo/check?kode=${promoCode}&subtotal=35000&jarak=1`, { headers: hCust });
    assert(checkQuota.status === 400, `Promo rejected after max_penggunaan reached (400, got ${checkQuota.status})`);

    // PUT /api/admin/promos/:id rejects invalid persen > 100
    const badUpdatePromo = await req(`/api/admin/promos/${createdPromoId}`, {
      method: "PUT",
      headers: hAdmin,
      body: JSON.stringify({ tipe_diskon: "persen", diskon: 150 }),
    });
    assert(badUpdatePromo.status === 400, `PUT promo rejects invalid percent > 100 (400, got ${badUpdatePromo.status})`);

    // Atomic promo quota race condition check (reset quota to 2, fire 2 concurrent orders)
    await req(`/api/admin/promos/${createdPromoId}`, {
      method: "PUT",
      headers: hAdmin,
      body: JSON.stringify({ max_penggunaan: 2 }),
    });
    const racePayload = JSON.stringify({
      id_layanan: targetLayanan.id_layanan,
      id_mitra: targetMitraId,
      berat_kg: kgNeeded,
      alamat_pickup: "Jl. Race Test Batch 4",
      alamat_delivery: "Jl. Race Test Batch 4",
      pickup_latitude: -6.285,
      pickup_longitude: 107.17,
      delivery_latitude: -6.285,
      delivery_longitude: 107.17,
      tanggal_pickup: new Date().toISOString().slice(0, 10),
      jam_pickup: "11:00",
      metode_pembayaran: "BAYAR DI TEMPAT",
      kode_promo: promoCode,
    });
    const [race1, race2] = await Promise.all([
      req("/api/orders", { method: "POST", headers: hCust, body: racePayload }),
      req("/api/orders", { method: "POST", headers: hCust, body: racePayload }),
    ]);
    const raceStatuses = [race1.status, race2.status].sort();
    const raceOrderIds = [race1.body?.id_order, race2.body?.id_order].filter(Boolean);
    assert(
      raceStatuses[0] === 200 && raceStatuses[1] === 409,
      `Atomic promo quota prevents race condition (expected [200,409], got ${JSON.stringify(raceStatuses)})`
    );
    // Clean up the 1 winning race order immediately
    for (const rid of raceOrderIds) {
      await prisma.notifikasi.deleteMany({ where: { id_order: rid } }).catch(() => {});
      await prisma.tracking.deleteMany({ where: { id_order: rid } }).catch(() => {});
      await prisma.pembayaran.deleteMany({ where: { id_order: rid } }).catch(() => {});
      await prisma.order.delete({ where: { id_order: rid } }).catch(() => {});
    }

    // ── 2. NOTIFICATIONS & RBAC & IDEMPOTENCY ─────────────────────────────
    console.log("\n[2] Notifications, Ownership RBAC & Idempotency");
    const merchNotifs = await req("/api/notifications", { headers: hMerch });
    assert(merchNotifs.status === 200 && Array.isArray(merchNotifs.body?.notifications), "Merchant fetches notifications (200)");
    const newOrderNotif = (merchNotifs.body?.notifications || []).find((n) => n.id_order === createdOrderId && n.tipe === "NEW_ORDER");
    assert(Boolean(newOrderNotif), "Merchant received NEW_ORDER notification");

    if (newOrderNotif) {
      const crossRead = await req(`/api/notifications/${newOrderNotif.id_notifikasi}/read`, {
        method: "PATCH",
        headers: hCust,
      });
      assert(crossRead.status === 403, `Customer blocked from reading Merchant notification (403, got ${crossRead.status})`);

      const ownRead = await req(`/api/notifications/${newOrderNotif.id_notifikasi}/read`, {
        method: "PATCH",
        headers: hMerch,
      });
      assert(ownRead.status === 200 && ownRead.body?.status_baca === true, "Merchant marked own notification read (200)");
    }

    const readAll = await req("/api/notifications/read-all", { method: "PATCH", headers: hCust });
    assert(readAll.status === 200, "Customer marked all notifications read (200)");

    // ── 3. ORDER LIFECYCLE + RATING & REVIEW + MODERATION ─────────────────
    console.log("\n[3] Rating & Review Rules + Moderation");
    const earlyReview = await req(`/api/orders/${createdOrderId}/review`, {
      method: "POST",
      headers: hCust,
      body: JSON.stringify({ rating: 5, komentar: "Terlalu cepat" }),
    });
    assert(earlyReview.status === 400, `Review blocked before order completed (400, got ${earlyReview.status})`);

    // Merchant accepts -> menunggu pickup
    const mAccept = await req(`/api/merchant/orders/${createdOrderId}/status`, {
      method: "PATCH",
      headers: hMerch,
      body: JSON.stringify({ status: "menunggu pickup" }),
    });
    assert(mAccept.status === 200, `Merchant accepted order -> menunggu pickup (200, got ${mAccept.status})`);

    // Check courier received task notification
    const kurirNotifs = await req("/api/notifications", { headers: hKurir });
    const courierTaskNotif = (kurirNotifs.body?.notifications || []).find(
      (n) => n.id_order === createdOrderId && n.tipe === "COURIER_TASK"
    );
    assert(Boolean(courierTaskNotif), "Courier received COURIER_TASK notification");

    // Progress to selesai diterima
    await req(`/api/orders/${createdOrderId}/status`, { method: "PATCH", headers: hKurir, body: JSON.stringify({ status_order: "dijemput kurir" }) });
    await req(`/api/orders/${createdOrderId}/status`, { method: "PATCH", headers: hKurir, body: JSON.stringify({ status_order: "diterima laundry" }) });
    await req(`/api/merchant/orders/${createdOrderId}/status`, { method: "PATCH", headers: hMerch, body: JSON.stringify({ status: "sedang dicuci" }) });
    await req(`/api/merchant/orders/${createdOrderId}/status`, { method: "PATCH", headers: hMerch, body: JSON.stringify({ status: "siap dikirim" }) });
    await req(`/api/orders/${createdOrderId}/status`, { method: "PATCH", headers: hKurir, body: JSON.stringify({ status_order: "dalam pengantaran" }) });
    const doneRes = await req(`/api/orders/${createdOrderId}/status`, {
      method: "PATCH",
      headers: hKurir,
      body: JSON.stringify({ status_order: "selesai diterima" }),
    });
    assert(doneRes.status === 200, `Order completed -> selesai diterima (200, got ${doneRes.status})`);

    // Customer submits review
    const revRes = await req(`/api/orders/${createdOrderId}/review`, {
      method: "POST",
      headers: hCust,
      body: JSON.stringify({ rating: 5, komentar: "Sangat bersih dan wangi! (Batch 4 test)" }),
    });
    assert(revRes.status === 201 && revRes.body?.id_ulasan, `Customer submitted 5-star review (201, got ${revRes.status})`);
    createdReviewId = revRes.body?.id_ulasan;

    // Duplicate review rejected
    const dupRev = await req(`/api/orders/${createdOrderId}/review`, {
      method: "POST",
      headers: hCust,
      body: JSON.stringify({ rating: 4, komentar: "Double review" }),
    });
    assert(dupRev.status === 409, `Duplicate review blocked (409, got ${dupRev.status})`);

    // Merchant views own reviews (read-only)
    const merchRevs = await req("/api/merchant/reviews", { headers: hMerch });
    assert(
      merchRevs.status === 200 && merchRevs.body?.totalReviews >= 1 && merchRevs.body?.averageRating > 0,
      `Merchant sees read-only reviews (avg=${merchRevs.body?.averageRating}, total=${merchRevs.body?.totalReviews})`
    );

    // Merchant cannot moderate
    const merchMod = await req(`/api/admin/reviews/${createdReviewId}/moderate`, {
      method: "PATCH",
      headers: hMerch,
      body: JSON.stringify({ is_hidden: true }),
    });
    assert(merchMod.status === 403, `Merchant blocked from moderating review (403, got ${merchMod.status})`);

    // Super Admin moderates review
    const adminMod = await req(`/api/admin/reviews/${createdReviewId}/moderate`, {
      method: "PATCH",
      headers: hAdmin,
      body: JSON.stringify({ is_hidden: true }),
    });
    assert(adminMod.status === 200 && adminMod.body?.is_hidden === true, "Super Admin hid review via moderation (200)");

    const pubRevs = await req(`/api/laundry-mitra/${targetMitraId}/reviews`);
    const stillVisible = (pubRevs.body?.reviews || []).some((r) => r.id_ulasan === createdReviewId);
    assert(pubRevs.status === 200 && !stillVisible, "Hidden review excluded from public mitra reviews");

    // ── 4. REPORTS & CSV EXPORT (RBAC) ────────────────────────────────────
    console.log("\n[4] Reports & CSV Export RBAC");
    const custRep = await req("/api/reports/summary", { headers: hCust });
    assert(custRep.status === 403, `Customer blocked from reports summary (403, got ${custRep.status})`);

    const adminRep = await req("/api/reports/summary", { headers: hAdmin });
    assert(adminRep.status === 200 && adminRep.body?.scope === "GLOBAL", "Super Admin gets GLOBAL report summary (200)");

    const merchRep = await req("/api/reports/summary", { headers: hMerch });
    assert(merchRep.status === 200 && String(merchRep.body?.scope).startsWith("MERCHANT:"), "Merchant gets scoped report summary (200)");

    const kurirRep = await req("/api/reports/summary", { headers: hKurir });
    assert(kurirRep.status === 200 && String(kurirRep.body?.scope).startsWith("COURIER:"), "Courier gets scoped report summary (200)");

    const adminCsv = await req("/api/reports/export", { headers: hAdmin });
    assert(
      adminCsv.status === 200 &&
        String(adminCsv.headers.get("content-type") || "").includes("text/csv") &&
        typeof adminCsv.body === "string" &&
        adminCsv.body.includes("Kode Order,Tanggal"),
      "Super Admin CSV export returns valid text/csv with headers"
    );

    const merchCsv = await req("/api/reports/export", { headers: hMerch });
    assert(merchCsv.status === 200 && typeof merchCsv.body === "string" && merchCsv.body.includes("Kode Order"), "Merchant CSV export succeeds (200)");

    const badDateRep = await req("/api/reports/summary?from=invalid-date", { headers: hAdmin });
    assert(badDateRep.status === 400, `Report rejects invalid date format (400, got ${badDateRep.status})`);

    const reversedDateRep = await req("/api/reports/summary?from=2026-12-31&to=2026-01-01", { headers: hAdmin });
    assert(reversedDateRep.status === 400, `Report rejects from > to range (400, got ${reversedDateRep.status})`);
  } finally {
    console.log("\n[Cleanup] Removing synthetic Batch 4 test records...");
    if (createdReviewId) {
      await prisma.ulasan.delete({ where: { id_ulasan: createdReviewId } }).catch(() => {});
    }
    if (createdOrderId) {
      await prisma.notifikasi.deleteMany({ where: { id_order: createdOrderId } }).catch(() => {});
      await prisma.tracking.deleteMany({ where: { id_order: createdOrderId } }).catch(() => {});
      await prisma.pembayaran.deleteMany({ where: { id_order: createdOrderId } }).catch(() => {});
      await prisma.order.delete({ where: { id_order: createdOrderId } }).catch(() => {});
    }
    if (createdPromoId) {
      await prisma.promo.delete({ where: { id_promo: createdPromoId } }).catch(() => {});
    }
    await prisma.$disconnect();
  }

  console.log(`\n=== BATCH 4 RESULT: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
