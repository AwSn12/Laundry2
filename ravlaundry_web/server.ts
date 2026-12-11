import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import {
  normalizeRole,
  isSuperAdmin,
  isMerchant,
  isCourier,
  isCustomer,
  requireRoles,
  sanitizeUser,
  MERCHANT_ALLOWED_STATUSES,
  KURIR_ALLOWED_STATUSES,
  SUPER_ADMIN_ALLOWED_STATUSES,
  CUSTOMER_CANCELLABLE_FROM,
  TERMINAL_ORDER_STATUSES,
} from "./lib/rbac.js";
import { logAudit, getClientIp } from "./lib/audit.js";
import {
  getMidtransConfig,
  isMidtransConfigured,
  verifyMidtransSignature,
  mapMidtransStatus,
  createSnapTransaction,
  fetchMidtransStatus,
} from "./lib/midtrans.js";
import {
  getCommissionConfig,
  computeOrderSplit,
  recordPaymentSettlement,
  releaseOrderEarningsOnCompletion,
  recordPaymentRefund,
  createPayoutRequest,
  processPayoutDecision,
} from "./lib/finance.js";
import {
  sendNotification,
  notifyAvailableCouriers,
  notifySuperAdmins,
} from "./lib/notifications.js";
import { FAQ_ITEMS, FAQ_CATEGORIES, matchFaq } from "./lib/faq.js";
import {
  AI_MAX_MESSAGE_LENGTH,
  AiError,
  askGemini,
  checkAiRateLimit,
  diagnoseGemini,
  isGeminiConfigured,
  looksLikeInjection,
  sanitizeHistory,
} from "./lib/ai.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || "super-secret-laundry-key";

const DEFAULT_SYSTEM_SETTINGS: Record<string, { value: string; description: string; scope: "public" | "internal" }> = {
  delivery_fee_per_km: {
    value: "5000",
    description: "Tarif ongkos kirim per kilometer (Rp)",
    scope: "public",
  },
  min_order_kg: {
    value: "1",
    description: "Berat minimal pesanan laundry (Kg)",
    scope: "public",
  },
  platform_commission_percent: {
    value: "10",
    description: "Persentase komisi platform dari transaksi laundry (%)",
    scope: "internal",
  },
  courier_commission_percent: {
    value: "80",
    description: "Persentase ongkir yang menjadi pendapatan kurir (%)",
    scope: "internal",
  },
};

const PUBLIC_SETTING_KEYS = new Set(
  Object.entries(DEFAULT_SYSTEM_SETTINGS)
    .filter(([, meta]) => meta.scope === "public")
    .map(([key]) => key)
);

async function getDeliveryFeePerKm(): Promise<number> {
  try {
    const setting = await (prisma as any).systemSetting.findUnique({
      where: { key: "delivery_fee_per_km" },
    });
    const parsed = setting ? Number(setting.value) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 5000;
  } catch {
    return 5000;
  }
}

// ─── Helper: generate kode order ────────────────────────────────────────────
function generateKodeOrder(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// ─── Helper: format order ────────────────────────────────────────────────────
function formatOrder(order: any) {
  return {
    id_order: order.id_order,
    id_user: order.id_user,
    id_layanan: order.id_layanan,
    id_kurir: order.id_kurir,
    id_mitra: order.id_mitra,
    kode_order: order.kode_order,
    berat_kg: Number(order.berat_kg),
    jenis_pakaian: order.jenis_pakaian ?? null,
    jumlah_item: order.jumlah_item ?? null,
    tingkat_kekotoran: order.tingkat_kekotoran ?? null,
    subtotal: Number(order.subtotal),
    ongkir: Number(order.ongkir),
    kode_promo: order.kode_promo ?? null,
    diskon: Number(order.diskon || 0),
    total_bayar: Number(order.total_bayar),
    alamat_pickup: order.alamat_pickup,
    alamat_delivery: order.alamat_delivery,
    pickup_latitude: order.pickup_latitude,
    pickup_longitude: order.pickup_longitude,
    delivery_latitude: order.delivery_latitude,
    delivery_longitude: order.delivery_longitude,
    tanggal_pickup: order.tanggal_pickup,
    jam_pickup: order.jam_pickup,
    catatan: order.catatan,
    metode_pembayaran: order.metode_pembayaran,
    status_order: order.status_order,
    foto_bukti_pickup: order.foto_bukti_pickup ?? null,
    foto_bukti_delivery: order.foto_bukti_delivery ?? null,
    has_review: Array.isArray(order.ulasan) ? order.ulasan.length > 0 : false,
    review_rating: Array.isArray(order.ulasan) && order.ulasan.length > 0 ? order.ulasan[0].rating : null,
    created_at: order.created_at,
    user: order.user
      ? {
          id: order.user.id_user,
          nama: order.user.nama,
          email: order.user.email,
          no_telp: order.user.no_telp,
          alamat: order.user.alamat,
        }
      : null,
    layanan: order.layanan
      ? {
          id_layanan: order.layanan.id_layanan,
          nama_layanan: order.layanan.nama_layanan,
          deskripsi: order.layanan.deskripsi,
          harga_per_kg: Number(order.layanan.harga_per_kg),
          estimasi_hari: order.layanan.estimasi_hari,
          foto_layanan: order.layanan.foto_layanan,
        }
      : null,
    mitra: order.mitra
      ? {
          id: order.mitra.id,
          nama_laundry: order.mitra.nama_laundry,
          latitude: order.mitra.latitude,
          longitude: order.mitra.longitude,
          alamat: order.mitra.alamat,
        }
      : null,
    tracking: (order.tracking || []).map((t: any) => ({
      id_tracking: t.id_tracking,
      id_order: t.id_order,
      status_tracking: t.status_tracking,
      waktu_update: t.waktu_update,
      keterangan: t.keterangan,
    })),
    pembayaran: order.pembayaran
      ? {
          metode_pembayaran: order.pembayaran.metode_pembayaran,
          provider: order.pembayaran.provider ?? "MANUAL",
          status_pembayaran: order.pembayaran.status_pembayaran,
          jumlah: Number(order.pembayaran.jumlah),
          gross_amount: Number(order.pembayaran.gross_amount || order.pembayaran.jumlah || 0),
          midtrans_order_id: order.pembayaran.midtrans_order_id ?? null,
          midtrans_transaction_id: order.pembayaran.midtrans_transaction_id ?? null,
          redirect_url: order.pembayaran.redirect_url ?? null,
          payment_type: order.pembayaran.payment_type ?? null,
          transaction_status: order.pembayaran.transaction_status ?? null,
          bukti_transfer: order.pembayaran.bukti_transfer ?? null,
          tanggal_bayar: order.pembayaran.tanggal_bayar ?? null,
          settled_at: order.pembayaran.settled_at ?? null,
        }
      : null,
  };
}

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;

  app.use(express.json({ limit: "6mb" }));

  // ─── CORS ───────────────────────────────────────────────────────────────
  app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    if (req.method === "OPTIONS") return res.sendStatus(200);
    next();
  });

  // ─── Auth Middleware ─────────────────────────────────────────────────────
  const authenticateToken = (req: any, res: any, next: any) => {
    const authHeader = req.headers["authorization"];
    const token = authHeader && authHeader.split(" ")[1];
    if (!token) return res.status(401).json({ error: "Access denied. Token tidak ditemukan." });
    jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
      if (err) return res.status(403).json({ error: "Token tidak valid atau sudah kedaluwarsa." });
      req.user = {
        ...user,
        roleKey: normalizeRole(user.role),
      };
      next();
    });
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // AUTH ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  // POST /api/auth/register
  const registerHandler = async (req: any, res: any) => {
    try {
      const { nama, email, no_telp, alamat, username, password } = req.body;
      if (!nama || !email || !username || !password) {
        return res.status(400).json({ error: "Nama, email, username, dan password wajib diisi." });
      }
      const existing = await prisma.user.findFirst({
        where: { OR: [{ email }, { username }] },
      });
      if (existing) {
        return res.status(400).json({ error: "Email atau username sudah terdaftar." });
      }
      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await prisma.user.create({
        data: {
          nama,
          email,
          no_telp: no_telp || "",
          alamat: alamat || "",
          username,
          password: hashedPassword,
          role: "USER",
        },
      });
      res.json({ message: "Registrasi berhasil!", userId: user.id_user });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  };

  app.post("/api/auth/register", registerHandler);
  app.post("/api/register", registerHandler);

  // POST /api/merchant/register
  app.post("/api/merchant/register", async (req: any, res: any) => {
    try {
      const { nama, email, no_telp, alamat, username, password, nama_laundry, latitude, longitude } = req.body;
      if (!nama || !email || !username || !password || !nama_laundry) {
        return res.status(400).json({ error: "Data wajib tidak lengkap." });
      }
      const existing = await prisma.user.findFirst({
        where: { OR: [{ email }, { username }] },
      });
      if (existing) {
        return res.status(400).json({ error: "Email atau username sudah terdaftar." });
      }
      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await prisma.user.create({
        data: {
          nama, email, no_telp: no_telp || "", alamat: alamat || "",
          username, password: hashedPassword, role: "MERCHANT",
        },
      });
      const mitra = await (prisma as any).mitraLaundry.create({
        data: {
          id_user: user.id_user,
          nama_laundry,
          alamat: alamat || "",
          latitude: latitude ? parseFloat(latitude) : 0.0,
          longitude: longitude ? parseFloat(longitude) : 0.0,
          harga_per_kg: 0.0,
          status_verifikasi: false,
          status_aktif: false,
        }
      });

      const defaultLayanan = [
        { nama_layanan: "Cuci Reguler", harga_per_kg: 12000, estimasi_hari: 3, id_mitra: mitra.id },
        { nama_layanan: "Cuci Express", harga_per_kg: 20000, estimasi_hari: 1, id_mitra: mitra.id },
        { nama_layanan: "Setrika Saja", harga_per_kg: 8000, estimasi_hari: 2, id_mitra: mitra.id },
        { nama_layanan: "Cuci + Setrika", harga_per_kg: 15000, estimasi_hari: 3, id_mitra: mitra.id },
        { nama_layanan: "Karpet", harga_per_kg: 15000, estimasi_hari: 4, id_mitra: mitra.id },
        { nama_layanan: "Selimut", harga_per_kg: 25000, estimasi_hari: 3, id_mitra: mitra.id },
      ];
      await (prisma as any).layanan.createMany({ data: defaultLayanan });

      res.json({ message: "Registrasi Merchant berhasil! Menunggu verifikasi admin.", userId: user.id_user });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  // POST /api/auth/login
  const loginHandler = async (req: any, res: any) => {
    try {
      const { identifier, password } = req.body;
      if (!identifier || !password) {
        return res.status(400).json({ error: "Identifier dan password wajib diisi." });
      }
      const user = await prisma.user.findFirst({
        where: {
          OR: [{ email: identifier }, { username: identifier }],
        },
        include: { mitra: true },
      });
      if (!user) return res.status(401).json({ error: "Email/username atau password salah." });
      if ((user as any).status_aktif === false) return res.status(403).json({ error: "Akun Anda dinonaktifkan oleh Admin." });
      const validPassword = await bcrypt.compare(password, user.password);
      if (!validPassword) return res.status(401).json({ error: "Email/username atau password salah." });
      const roleKey = normalizeRole(user.role);
      const token = jwt.sign({ userId: user.id_user, role: user.role, roleKey }, JWT_SECRET, { expiresIn: "7d" });
      await logAudit(prisma, {
        userId: user.id_user,
        role: user.role,
        action: "AUTH_LOGIN",
        entity: "user",
        entityId: user.id_user,
        detail: `Login berhasil (${roleKey})`,
        ipAddress: getClientIp(req),
      });
      res.json({
        token,
        user: { 
          id: user.id_user, 
          nama: user.nama, 
          role: user.role, 
          role_key: roleKey,
          email: user.email, 
          noTelp: user.no_telp, 
          alamat: user.alamat, 
          username: user.username, 
          statusAktif: (user as any).status_aktif,
          mitra: user.mitra 
        },
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  };

  app.post("/api/auth/login", loginHandler);
  app.post("/api/login", loginHandler);

  // GET /api/auth/me — Profil akun aktif (tanpa password)
  app.get("/api/auth/me", authenticateToken, async (req: any, res) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id_user: req.user.userId },
        include: { mitra: true, addresses: { orderBy: [{ is_default: "desc" }, { created_at: "desc" }] } } as any,
      });
      if (!user) return res.status(404).json({ error: "User tidak ditemukan." });
      res.json(sanitizeUser(user));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // PUT /api/auth/profile — Perbarui profil akun sendiri
  app.put("/api/auth/profile", authenticateToken, async (req: any, res) => {
    try {
      const { nama, no_telp, alamat, foto_profil } = req.body;
      const updateData: any = {};
      if (nama !== undefined && String(nama).trim().length > 0) updateData.nama = String(nama).trim();
      if (no_telp !== undefined) updateData.no_telp = String(no_telp).trim();
      if (alamat !== undefined) updateData.alamat = String(alamat).trim();
      if (foto_profil !== undefined) updateData.foto_profil = foto_profil;

      const updated = await prisma.user.update({
        where: { id_user: req.user.userId },
        data: updateData,
        include: { mitra: true },
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "PROFILE_UPDATED",
        entity: "user",
        entityId: req.user.userId,
        detail: "Profil akun diperbarui",
        ipAddress: getClientIp(req),
      });

      res.json(sanitizeUser(updated));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // PUT /api/auth/password — Ubah password akun sendiri
  app.put("/api/auth/password", authenticateToken, async (req: any, res) => {
    try {
      const { current_password, new_password } = req.body;
      if (!current_password || !new_password) {
        return res.status(400).json({ error: "Password lama dan password baru wajib diisi." });
      }
      if (String(new_password).length < 6) {
        return res.status(400).json({ error: "Password baru minimal 6 karakter." });
      }
      const user = await prisma.user.findUnique({ where: { id_user: req.user.userId } });
      if (!user) return res.status(404).json({ error: "User tidak ditemukan." });

      const valid = await bcrypt.compare(current_password, user.password);
      if (!valid) return res.status(401).json({ error: "Password lama tidak sesuai." });

      const hashedPassword = await bcrypt.hash(new_password, 10);
      await prisma.user.update({
        where: { id_user: req.user.userId },
        data: { password: hashedPassword },
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "PASSWORD_CHANGED",
        entity: "user",
        entityId: req.user.userId,
        detail: "Password akun berhasil diubah",
        ipAddress: getClientIp(req),
      });

      res.json({ message: "Password berhasil diperbarui." });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // USER MULTI-ADDRESS ROUTES (CRUD Terisolasi per id_user)
  // ═══════════════════════════════════════════════════════════════════════════

  app.get("/api/addresses", authenticateToken, async (req: any, res) => {
    try {
      const addresses = await (prisma as any).userAddress.findMany({
        where: { id_user: req.user.userId },
        orderBy: [{ is_default: "desc" }, { created_at: "desc" }],
      });
      res.json(addresses);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/addresses", authenticateToken, async (req: any, res) => {
    try {
      const { label, alamat_lengkap, latitude, longitude, catatan, is_default } = req.body;
      if (!alamat_lengkap || String(alamat_lengkap).trim().length === 0) {
        return res.status(400).json({ error: "alamat_lengkap wajib diisi." });
      }
      if (is_default) {
        await (prisma as any).userAddress.updateMany({
          where: { id_user: req.user.userId },
          data: { is_default: false },
        });
      }
      const created = await (prisma as any).userAddress.create({
        data: {
          id_user: req.user.userId,
          label: label || "Rumah",
          alamat_lengkap: String(alamat_lengkap).trim(),
          latitude: latitude !== undefined ? Number(latitude) : 0,
          longitude: longitude !== undefined ? Number(longitude) : 0,
          catatan: catatan || null,
          is_default: Boolean(is_default),
        },
      });
      res.status(201).json(created);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.put("/api/addresses/:id", authenticateToken, async (req: any, res) => {
    try {
      const idAlamat = parseInt(req.params.id);
      if (Number.isNaN(idAlamat)) return res.status(400).json({ error: "ID alamat tidak valid." });
      const existing = await (prisma as any).userAddress.findUnique({ where: { id_alamat: idAlamat } });
      if (!existing) return res.status(404).json({ error: "Alamat tidak ditemukan." });
      if (existing.id_user !== req.user.userId) {
        return res.status(403).json({ error: "Akses ditolak. Alamat ini bukan milik Anda." });
      }

      const { label, alamat_lengkap, latitude, longitude, catatan, is_default } = req.body;
      if (is_default === true) {
        await (prisma as any).userAddress.updateMany({
          where: { id_user: req.user.userId },
          data: { is_default: false },
        });
      }
      const updated = await (prisma as any).userAddress.update({
        where: { id_alamat: idAlamat },
        data: {
          ...(label !== undefined ? { label } : {}),
          ...(alamat_lengkap !== undefined ? { alamat_lengkap } : {}),
          ...(latitude !== undefined ? { latitude: Number(latitude) } : {}),
          ...(longitude !== undefined ? { longitude: Number(longitude) } : {}),
          ...(catatan !== undefined ? { catatan } : {}),
          ...(typeof is_default === "boolean" ? { is_default } : {}),
        },
      });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.delete("/api/addresses/:id", authenticateToken, async (req: any, res) => {
    try {
      const idAlamat = parseInt(req.params.id);
      if (Number.isNaN(idAlamat)) return res.status(400).json({ error: "ID alamat tidak valid." });
      const existing = await (prisma as any).userAddress.findUnique({ where: { id_alamat: idAlamat } });
      if (!existing) return res.status(404).json({ error: "Alamat tidak ditemukan." });
      if (existing.id_user !== req.user.userId) {
        return res.status(403).json({ error: "Akses ditolak. Alamat ini bukan milik Anda." });
      }
      await (prisma as any).userAddress.delete({ where: { id_alamat: idAlamat } });
      res.json({ message: "Alamat berhasil dihapus." });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // LAYANAN ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  // GET /api/layanan
  app.get("/api/layanan", async (req, res) => {
    try {
      const { id_mitra } = req.query;
      const whereClause = id_mitra ? { id_mitra: Number(id_mitra) } : {};
      
      let layanan = await prisma.layanan.findMany({ 
        where: whereClause,
        orderBy: { id_layanan: "asc" } 
      });

      // Fallback ke layanan default global jika mitra belum menambahkan layanan khusus
      if (id_mitra && layanan.length === 0) {
        layanan = await prisma.layanan.findMany({
          where: { id_mitra: null },
          orderBy: { id_layanan: "asc" },
        });
      }
      
      const mapped = layanan.map((l: any) => ({
        id_layanan: l.id_layanan,
        id_mitra: l.id_mitra,
        nama_layanan: l.nama_layanan,
        deskripsi: l.deskripsi,
        harga_per_kg: Number(l.harga_per_kg),
        estimasi_hari: l.estimasi_hari,
        foto_layanan: l.foto_layanan,
      }));
      res.json(mapped);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // ORDER ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  // GET /api/orders
  const getOrdersHandler = async (req: any, res: any) => {
    try {
      const { userId, role } = req.user;
      const includeOpts = {
        user: true,
        layanan: true,
        mitra: true,
        tracking: { orderBy: { waktu_update: "desc" as const } },
        pembayaran: true,
        ulasan: { select: { id_ulasan: true, rating: true } },
      };

      if (isSuperAdmin(role)) {
        const orders = await prisma.order.findMany({
          include: includeOpts,
          orderBy: { created_at: "desc" },
        });
        return res.json(orders.map(formatOrder));
      }

      if (isCourier(role)) {
        const kurirStatuses = [
          "menunggu pickup",
          "dijemput kurir",
          "diterima laundry",
          "sedang dicuci",
          "sedang dikeringkan",
          "sedang disetrika",
          "siap dikirim",
          "dalam pengantaran",
          "selesai",
          "selesai diterima",
          "diantar",
        ];
        const rejections = await (prisma as any).courierTaskRejection.findMany({
          where: { id_kurir: userId },
          select: { id_order: true },
        });
        const rejectedIds = rejections.map((r: any) => r.id_order);

        const orders = await prisma.order.findMany({
          where: {
            status_order: { in: kurirStatuses },
            OR: [
              { id_kurir: userId },
              {
                id_kurir: null,
                status_order: { in: ["menunggu pickup", "siap dikirim"] },
                ...(rejectedIds.length > 0 ? { id_order: { notIn: rejectedIds } } : {}),
              },
            ],
          },
          include: includeOpts,
          orderBy: { created_at: "desc" },
        });
        return res.json(orders.map(formatOrder));
      }

      if (isMerchant(role)) {
        const userMitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: userId } });
        if (!userMitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });
        const orders = await prisma.order.findMany({
          where: { id_mitra: userMitra.id },
          include: includeOpts,
          orderBy: { created_at: "desc" },
        });
        return res.json(orders.map(formatOrder));
      }

      // USER
      const orders = await prisma.order.findMany({
        where: { id_user: userId },
        include: includeOpts,
        orderBy: { created_at: "desc" },
      });
      res.json(orders.map(formatOrder));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  };

  app.get("/api/orders", authenticateToken, getOrdersHandler);

  // GET /api/orders/:id
  app.get("/api/orders/:id", authenticateToken, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { userId, role } = req.user;
      
      const order = await prisma.order.findUnique({
        where: { id_order: parseInt(id) },
        include: {
          user: true,
          layanan: true,
          mitra: true,
          tracking: { orderBy: { waktu_update: "desc" as const } },
          pembayaran: true,
        },
      });

      if (!order) return res.status(404).json({ error: "Order tidak ditemukan." });

      if (isCustomer(role) && order.id_user !== userId) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      if (isMerchant(role)) {
        const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: userId } });
        if (!mitra || order.id_mitra !== mitra.id) {
          return res.status(403).json({ error: "Akses ditolak. Pesanan ini bukan milik mitra Anda." });
        }
      }

      res.json(formatOrder(order));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Fungsi Haversine untuk menghitung jarak antara 2 koordinat (dalam km)
  function getDistanceFromLatLonInKm(lat1: number, lon1: number, lat2: number, lon2: number) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  // GET /api/promo/check — Cek validitas promo
  app.get("/api/promo/check", authenticateToken, async (req: any, res) => {
    try {
      const { kode, subtotal, id_layanan, jarak } = req.query;
      if (!kode) return res.status(400).json({ error: "Kode promo diperlukan." });

      const promo = await (prisma as any).promo.findUnique({
        where: { kode_promo: String(kode).toUpperCase() },
      });

      if (!promo || !promo.status_promo) {
        return res.status(404).json({ error: "Kode promo tidak valid atau kadaluarsa." });
      }

      const now = new Date();
      if (now < promo.tanggal_mulai || now > promo.tanggal_berakhir) {
        return res.status(400).json({ error: "Kode promo sudah kadaluarsa atau belum berlaku." });
      }

      if (promo.max_penggunaan != null && Number(promo.jumlah_digunakan || 0) >= Number(promo.max_penggunaan)) {
        return res.status(400).json({ error: "Kuota penggunaan kode promo sudah habis." });
      }

      const sub = parseFloat(subtotal as string) || 0;
      const minTransaksi = Number(promo.min_transaksi || 0);
      if (minTransaksi > 0 && sub < minTransaksi) {
        return res.status(400).json({
          error: `Minimal transaksi untuk promo ini adalah Rp ${minTransaksi.toLocaleString("id-ID")}.`,
        });
      }

      // Check khusus_pengguna_baru
      if (promo.khusus_pengguna_baru) {
        const user = await prisma.user.findUnique({ where: { id_user: req.user.userId } });
        if (!user) return res.status(404).json({ error: "User tidak ditemukan." });
        const accountAgeDays = (now.getTime() - user.created_at.getTime()) / (1000 * 3600 * 24);
        if (accountAgeDays > 7) {
          return res.status(400).json({ error: "Promo ini khusus untuk pengguna baru (umur akun < 7 hari)." });
        }
      }

      // Check id_layanan_khusus
      if (promo.id_layanan_khusus && id_layanan) {
        if (Number(promo.id_layanan_khusus) !== Number(id_layanan)) {
          return res.status(400).json({ error: "Promo ini tidak berlaku untuk layanan yang dipilih." });
        }
      }

      // Check kategori_jarak for ongkir
      if (promo.tipe_diskon === "ongkir" && promo.kategori_jarak && jarak) {
        const dist = parseFloat(jarak as string);
        if (promo.kategori_jarak === "dekat" && dist > 2) {
          return res.status(400).json({ error: "Kupon ini khusus untuk jarak dekat (<= 2 km)." });
        } else if (promo.kategori_jarak === "menengah" && (dist <= 2 || dist > 5)) {
          return res.status(400).json({ error: "Kupon ini khusus untuk jarak menengah (2 - 5 km)." });
        } else if (promo.kategori_jarak === "jauh" && dist <= 5) {
          return res.status(400).json({ error: "Kupon ini khusus untuk jarak jauh (> 5 km)." });
        }
      }

      // Hitung diskon yang sebenarnya
      let diskonAkhir = 0;
      
      if (promo.tipe_diskon === "persen") {
        diskonAkhir = (promo.diskon / 100) * sub;
        if (promo.max_diskon && diskonAkhir > promo.max_diskon) {
          diskonAkhir = promo.max_diskon;
        }
      } else { // "nominal" atau "ongkir"
        diskonAkhir = promo.diskon;
        // Jika tipe ongkir, pastikan diskon tidak melebihi ongkir (maksimal sebesar ongkir itu sendiri)
        if (promo.tipe_diskon === "ongkir" && jarak) {
           const ongkirAsli = parseFloat(jarak as string) * 5000;
           if (diskonAkhir > ongkirAsli) diskonAkhir = ongkirAsli;
        }
      }

      res.json({
        ...promo,
        diskon_diterapkan: diskonAkhir
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Gagal memverifikasi promo." });
    }
  });

  // POST /api/orders — Buat order baru
  app.post("/api/orders", authenticateToken, async (req: any, res) => {
    try {
      const {
        id_layanan,
        berat_kg,
        jenis_pakaian,
        jumlah_item,
        tingkat_kekotoran,
        alamat_pickup,
        alamat_delivery,
        tanggal_pickup,
        jam_pickup,
        catatan,
        metode_pembayaran,
        id_mitra,
        pickup_latitude,
        pickup_longitude,
        delivery_latitude,
        delivery_longitude,
        kode_promo,
      } = req.body;
      if (!id_layanan || !alamat_pickup || !alamat_delivery || !tanggal_pickup || !jam_pickup) {
        return res.status(400).json({ error: "Data order tidak lengkap." });
      }

      const berat = parseFloat(berat_kg) || 0;
      if (berat <= 0) {
        return res.status(400).json({ error: "Berat cucian harus lebih dari 0 Kg." });
      }

      let parsedJumlahItem: number | null = null;
      if (jumlah_item !== undefined && jumlah_item !== null && String(jumlah_item).trim() !== "") {
        const j = parseInt(String(jumlah_item), 10);
        if (Number.isNaN(j) || j <= 0) {
          return res.status(400).json({ error: "Jumlah item harus berupa angka positif." });
        }
        parsedJumlahItem = j;
      }

      let parsedKekotoran: string | null = null;
      if (tingkat_kekotoran !== undefined && tingkat_kekotoran !== null && String(tingkat_kekotoran).trim() !== "") {
        const k = String(tingkat_kekotoran).trim().toLowerCase();
        if (!["ringan", "sedang", "berat"].includes(k)) {
          return res.status(400).json({ error: "Tingkat kekotoran harus salah satu dari: ringan, sedang, berat." });
        }
        parsedKekotoran = k;
      }

      const layanan = await (prisma as any).layanan.findUnique({ where: { id_layanan: Number(id_layanan) } });
      if (!layanan) {
        return res.status(404).json({ error: "Layanan tidak ditemukan." });
      }

      let ongkir = 0;
      let jarakKm = 0;

      // Hitung Ongkir (dinamis dari system_settings, default Rp 5.000/km)
      const feePerKm = await getDeliveryFeePerKm();
      const idMitra = id_mitra || layanan.id_mitra;
      if (idMitra && pickup_latitude && pickup_longitude) {
        const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id: Number(idMitra) } });
        if (mitra && mitra.latitude && mitra.longitude) {
          jarakKm = getDistanceFromLatLonInKm(
            Number(pickup_latitude), Number(pickup_longitude),
            Number(mitra.latitude), Number(mitra.longitude)
          );
          ongkir = jarakKm * feePerKm;
        }
      }
      
      const subtotal = berat * Number(layanan.harga_per_kg);

      let diskon = 0;
      let appliedPromoId: number | null = null;
      let appliedPromoMaxUsage: number | null = null;
      if (kode_promo) {
        const promo = await (prisma as any).promo.findUnique({ where: { kode_promo: String(kode_promo).toUpperCase() } });
        if (promo && promo.status_promo) {
          const now = new Date();
          let promoValid = true;
          
          if (now < promo.tanggal_mulai || now > promo.tanggal_berakhir) promoValid = false;
          if (promoValid && promo.max_penggunaan != null && Number(promo.jumlah_digunakan || 0) >= Number(promo.max_penggunaan)) {
            promoValid = false;
          }
          if (promoValid && Number(promo.min_transaksi || 0) > 0 && subtotal < Number(promo.min_transaksi)) {
            promoValid = false;
          }
          
          if (promoValid && promo.khusus_pengguna_baru) {
             const user = await prisma.user.findUnique({ where: { id_user: req.user.userId } });
             if (user) {
               const accountAgeDays = (now.getTime() - user.created_at.getTime()) / (1000 * 3600 * 24);
               if (accountAgeDays > 7) promoValid = false;
             } else {
               promoValid = false;
             }
          }
          
          if (promoValid && promo.id_layanan_khusus) {
            if (Number(promo.id_layanan_khusus) !== Number(id_layanan)) promoValid = false;
          }
          
          if (promoValid && promo.tipe_diskon === "ongkir" && promo.kategori_jarak) {
            if (promo.kategori_jarak === "dekat" && jarakKm > 2) promoValid = false;
            else if (promo.kategori_jarak === "menengah" && (jarakKm <= 2 || jarakKm > 5)) promoValid = false;
            else if (promo.kategori_jarak === "jauh" && jarakKm <= 5) promoValid = false;
          }

          if (promoValid) {
            if (promo.tipe_diskon === "persen") {
              diskon = (promo.diskon / 100) * subtotal;
              if (promo.max_diskon && diskon > promo.max_diskon) diskon = promo.max_diskon;
            } else {
              diskon = promo.diskon;
              if (promo.tipe_diskon === "ongkir" && diskon > ongkir) diskon = ongkir;
            }
            if (diskon > 0) {
              appliedPromoId = promo.id_promo;
              appliedPromoMaxUsage = promo.max_penggunaan != null ? Number(promo.max_penggunaan) : null;
            }
          }
        }
      }

      let total_bayar = subtotal + ongkir - diskon;
      if (total_bayar < 0) total_bayar = 0;

      let kode_order = generateKodeOrder();
      let attempts = 0;
      while (attempts < 5) {
        const existing = await prisma.order.findUnique({ where: { kode_order } });
        if (!existing) break;
        kode_order = generateKodeOrder();
        attempts++;
      }

      const metodePay = metode_pembayaran || "BAYAR DI TEMPAT";

      // Atomic transaction: claim promo quota (race-condition safe) + create order, payment & tracking
      const { order, tracking } = await prisma.$transaction(
        async (tx: any) => {
          if (appliedPromoId && diskon > 0) {
            const whereClause: any = { id_promo: appliedPromoId, status_promo: true };
            if (appliedPromoMaxUsage !== null) {
              whereClause.jumlah_digunakan = { lt: appliedPromoMaxUsage };
            }
            const claimed = await tx.promo.updateMany({
              where: whereClause,
              data: { jumlah_digunakan: { increment: 1 } },
            });
            if (claimed.count === 0) {
              const err: any = new Error("Kuota penggunaan kode promo sudah habis atau tidak lagi aktif.");
              err.statusCode = 409;
              throw err;
            }
          }

          const createdOrder = await tx.order.create({
            data: {
              id_user: req.user.userId,
              id_mitra: id_mitra ? Number(id_mitra) : layanan.id_mitra,
              id_layanan: Number(id_layanan),
              kode_order,
              berat_kg: berat,
              jenis_pakaian: jenis_pakaian ? String(jenis_pakaian).trim() : null,
              jumlah_item: parsedJumlahItem,
              tingkat_kekotoran: parsedKekotoran,
              subtotal,
              ongkir,
              kode_promo: diskon > 0 ? String(kode_promo).toUpperCase() : null,
              diskon,
              total_bayar,
              alamat_pickup,
              alamat_delivery,
              pickup_latitude: pickup_latitude ? parseFloat(pickup_latitude) : 0,
              pickup_longitude: pickup_longitude ? parseFloat(pickup_longitude) : 0,
              delivery_latitude: delivery_latitude ? parseFloat(delivery_latitude) : 0,
              delivery_longitude: delivery_longitude ? parseFloat(delivery_longitude) : 0,
              tanggal_pickup: new Date(tanggal_pickup),
              jam_pickup,
              catatan: catatan || null,
              metode_pembayaran: metodePay,
              status_order: "menunggu konfirmasi merchant",
            } as any,
            include: { layanan: true, tracking: true, user: true, pembayaran: true },
          });

          await tx.pembayaran.create({
            data: {
              id_order: createdOrder.id_order,
              metode_pembayaran: metodePay,
              provider: metodePay === "BAYAR DI TEMPAT" ? "COD" : "MIDTRANS",
              jumlah: total_bayar,
              gross_amount: Math.round(total_bayar),
              status_pembayaran: "belum bayar",
            } as any,
          });

          const createdTracking = await tx.tracking.create({
            data: {
              id_order: createdOrder.id_order,
              status_tracking: "Order Dibuat",
              keterangan: "Pesanan Anda telah berhasil dibuat dan sedang menunggu konfirmasi merchant.",
            },
          });

          return { order: createdOrder, tracking: createdTracking };
        },
        { maxWait: 10000, timeout: 25000 }
      );

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "ORDER_CREATED",
        entity: "order",
        entityId: order.id_order,
        detail: `Kode ${order.kode_order}, total Rp ${Math.round(total_bayar)}`,
        ipAddress: getClientIp(req),
      });

      // Notifikasi idempoten untuk Customer & Merchant
      await sendNotification(prisma, {
        userId: req.user.userId,
        judul: `Pesanan #${order.kode_order} Dibuat`,
        pesan: `Pesanan Anda senilai Rp ${Math.round(total_bayar).toLocaleString("id-ID")} telah dibuat dan menunggu konfirmasi mitra.`,
        tipe: "ORDER_CREATED",
        orderId: order.id_order,
        eventKey: `order_created:${order.id_order}:customer`,
      });
      if (order.id_mitra) {
        const mitraOwner = await (prisma as any).mitraLaundry.findUnique({
          where: { id: order.id_mitra },
          select: { id_user: true, nama_laundry: true },
        });
        if (mitraOwner?.id_user) {
          await sendNotification(prisma, {
            userId: mitraOwner.id_user,
            judul: `Pesanan Baru #${order.kode_order}`,
            pesan: `Ada pesanan masuk baru (${berat} Kg) untuk ${mitraOwner.nama_laundry}. Segera konfirmasi pesanan.`,
            tipe: "NEW_ORDER",
            orderId: order.id_order,
            eventKey: `order_created:${order.id_order}:merchant`,
          });
        }
      }

      res.json(formatOrder({ ...order, tracking: [tracking] }));
    } catch (error: any) {
      res.status(error?.statusCode || 500).json({ error: error.message });
    }
  });

  // PATCH /api/orders/:id/status (RBAC ketat per role & kepemilikan)
  const updateOrderStatusHandler = async (req: any, res: any) => {
    try {
      const { id } = req.params;
      const { status_order, keterangan } = req.body;
      const { userId, role } = req.user;

      if (!isSuperAdmin(role) && !isCourier(role) && !isMerchant(role) && !isCustomer(role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      if (!status_order) {
        return res.status(400).json({ error: "status_order wajib diisi." });
      }

      const orderId = parseInt(id);
      if (Number.isNaN(orderId)) return res.status(400).json({ error: "ID pesanan tidak valid." });
      const existingOrder = await prisma.order.findUnique({
        where: { id_order: orderId },
        include: { pembayaran: true },
      });
      if (!existingOrder) {
        return res.status(404).json({ error: "Pesanan tidak ditemukan." });
      }
      if (TERMINAL_ORDER_STATUSES.includes(existingOrder.status_order)) {
        return res.status(400).json({
          error: `Pesanan berstatus final (${existingOrder.status_order}) tidak dapat diubah lagi.`,
        });
      }

      const updateData: any = { status_order };

      if (isCustomer(role)) {
        if (existingOrder.id_user !== userId) {
          return res.status(403).json({ error: "Akses ditolak. Pesanan bukan milik Anda." });
        }
        if (status_order !== "dibatalkan") {
          return res.status(403).json({ error: "Pelanggan hanya dapat membatalkan pesanan." });
        }
        if (!CUSTOMER_CANCELLABLE_FROM.includes(existingOrder.status_order) || existingOrder.id_kurir != null) {
          return res.status(400).json({
            error: "Pesanan tidak dapat dibatalkan karena sudah ditangani kurir atau sedang diproses laundry.",
          });
        }
      } else if (isMerchant(role)) {
        const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: userId } });
        if (!mitra || existingOrder.id_mitra !== mitra.id) {
          return res.status(403).json({ error: "Akses ditolak. Pesanan ini bukan milik mitra laundry Anda." });
        }
        if (!MERCHANT_ALLOWED_STATUSES.includes(status_order)) {
          return res.status(403).json({
            error: "Merchant hanya dapat mengonfirmasi pesanan dan memperbarui tahap proses laundry.",
          });
        }
        if (
          status_order !== "ditolak merchant" &&
          existingOrder.metode_pembayaran !== "BAYAR DI TEMPAT" &&
          existingOrder.pembayaran?.status_pembayaran !== "lunas"
        ) {
          const payStatus = existingOrder.pembayaran?.status_pembayaran || "belum bayar";
          return res.status(400).json({
            error: `Pesanan non-COD belum LUNAS (status: ${payStatus}). Tunggu pelanggan menyelesaikan pembayaran terlebih dahulu.`,
          });
        }
      } else if (isCourier(role)) {
        if (!KURIR_ALLOWED_STATUSES.includes(status_order)) {
          return res.status(403).json({
            error: "Kurir hanya dapat memperbarui status penjemputan dan pengantaran.",
          });
        }
        if (existingOrder.id_kurir != null && existingOrder.id_kurir !== userId) {
          return res.status(403).json({
            error: "Pesanan ini sudah diklaim oleh kurir lain.",
          });
        }
        updateData.id_kurir = userId;
      } else if (isSuperAdmin(role)) {
        if (!SUPER_ADMIN_ALLOWED_STATUSES.includes(status_order)) {
          return res.status(403).json({
            error: "Super Admin hanya dapat melakukan intervensi pembatalan pesanan (dibatalkan), bukan proses operasional harian merchant.",
          });
        }
      } else {
        return res.status(403).json({ error: "Peran tidak dikenali." });
      }

      if (isCourier(role) && existingOrder.id_kurir == null) {
        const claimed = await prisma.$transaction(async (tx) => {
          const resUpd = await tx.order.updateMany({
            where: { id_order: orderId, id_kurir: null },
            data: updateData,
          });
          if (resUpd.count === 0) return false;
          await tx.tracking.create({
            data: {
              id_order: orderId,
              status_tracking: status_order,
              keterangan: keterangan || `Status pesanan diperbarui menjadi: ${status_order}`,
            },
          });
          return true;
        });
        if (!claimed) {
          return res.status(409).json({ error: "Pesanan baru saja diklaim oleh kurir lain." });
        }
      } else {
        await prisma.order.update({
          where: { id_order: orderId },
          data: updateData,
        });

        await prisma.tracking.create({
          data: {
            id_order: orderId,
            status_tracking: status_order,
            keterangan: keterangan || `Status pesanan diperbarui menjadi: ${status_order}`,
          },
        });
      }

      await logAudit(prisma, {
        userId,
        role,
        action: "ORDER_STATUS_UPDATED",
        entity: "order",
        entityId: orderId,
        detail: `${existingOrder.status_order} -> ${status_order}`,
        ipAddress: getClientIp(req),
      });

      const updatedOrder = await prisma.order.findUnique({
        where: { id_order: orderId },
        include: {
          user: true,
          layanan: true,
          mitra: true,
          tracking: { orderBy: { waktu_update: "desc" } },
          pembayaran: true,
        },
      });

      // Trigger keuangan otomatis: rilis saldo saat selesai diterima, atau refund jika dibatalkan setelah lunas
      if (status_order === "selesai diterima") {
        await releaseOrderEarningsOnCompletion(prisma, orderId);
      } else if (status_order === "dibatalkan" && updatedOrder?.pembayaran?.status_pembayaran === "lunas") {
        await recordPaymentRefund(prisma, orderId, "Pesanan dibatalkan setelah pembayaran lunas");
        await prisma.pembayaran.update({
          where: { id_order: orderId },
          data: { status_pembayaran: "refund" },
        });
      }

      const finalOrder = await prisma.order.findUnique({
        where: { id_order: orderId },
        include: {
          user: true,
          layanan: true,
          mitra: true,
          tracking: { orderBy: { waktu_update: "desc" } },
          pembayaran: true,
        },
      });

      // Notifikasi perubahan status pesanan (idempoten per order + status)
      if (finalOrder) {
        await sendNotification(prisma, {
          userId: finalOrder.id_user,
          judul: `Status Pesanan #${finalOrder.kode_order}`,
          pesan: `Pesanan Anda kini berstatus: ${status_order}.`,
          tipe: "ORDER_STATUS",
          orderId: finalOrder.id_order,
          eventKey: `order_status:${finalOrder.id_order}:${status_order}:customer`,
        });

        if (status_order === "menunggu pickup") {
          await notifyAvailableCouriers(prisma, {
            orderId: finalOrder.id_order,
            kodeOrder: finalOrder.kode_order,
            status: status_order,
            judul: `Tugas Pickup Baru #${finalOrder.kode_order}`,
            pesan: `Pesanan siap dijemput di ${finalOrder.alamat_pickup}.`,
          });
        } else if (status_order === "siap dikirim") {
          await notifyAvailableCouriers(prisma, {
            orderId: finalOrder.id_order,
            kodeOrder: finalOrder.kode_order,
            status: status_order,
            judul: `Tugas Pengantaran #${finalOrder.kode_order}`,
            pesan: `Cucian selesai diproses dan siap diantar ke ${finalOrder.alamat_delivery}.`,
          });
        } else if (status_order === "dibatalkan" && finalOrder.mitra?.id_user) {
          await sendNotification(prisma, {
            userId: finalOrder.mitra.id_user,
            judul: `Pesanan #${finalOrder.kode_order} Dibatalkan`,
            pesan: `Pesanan #${finalOrder.kode_order} telah dibatalkan.`,
            tipe: "ORDER_STATUS",
            orderId: finalOrder.id_order,
            eventKey: `order_status:${finalOrder.id_order}:dibatalkan:merchant`,
          });
        }
      }

      res.json(formatOrder(finalOrder));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  };

  app.patch("/api/orders/:id/status", authenticateToken, updateOrderStatusHandler);
  app.put("/api/orders/:id/status", authenticateToken, updateOrderStatusHandler);
  app.patch("/api/admin/orders/:id/status", authenticateToken, updateOrderStatusHandler);

  // POST /api/orders/:id/reorder — Customer pesan ulang berdasarkan pesanan sebelumnya
  app.post("/api/orders/:id/reorder", authenticateToken, requireRoles("customer"), async (req: any, res: any) => {
    try {
      const origOrderId = parseInt(req.params.id);
      if (Number.isNaN(origOrderId)) return res.status(400).json({ error: "ID pesanan tidak valid." });

      const orig = await prisma.order.findUnique({
        where: { id_order: origOrderId },
        include: { layanan: true, mitra: true },
      });
      if (!orig) return res.status(404).json({ error: "Pesanan asal tidak ditemukan." });
      if (orig.id_user !== req.user.userId) {
        return res.status(403).json({ error: "Akses ditolak. Anda hanya dapat memesan ulang pesanan milik sendiri." });
      }
      if (!orig.layanan) return res.status(400).json({ error: "Layanan pada pesanan asal sudah tidak tersedia." });

      const feePerKm = await getDeliveryFeePerKm();
      let ongkir = 0;
      if (orig.mitra && orig.pickup_latitude && orig.pickup_longitude && orig.mitra.latitude && orig.mitra.longitude) {
        const jarakKm = getDistanceFromLatLonInKm(
          Number(orig.pickup_latitude),
          Number(orig.pickup_longitude),
          Number(orig.mitra.latitude),
          Number(orig.mitra.longitude)
        );
        ongkir = jarakKm * feePerKm;
      }

      const berat = Number(orig.berat_kg) > 0 ? Number(orig.berat_kg) : 1;
      const subtotal = berat * Number(orig.layanan.harga_per_kg);
      const total_bayar = subtotal + ongkir;

      let kode_order = generateKodeOrder();
      for (let i = 0; i < 5; i++) {
        const dup = await prisma.order.findUnique({ where: { kode_order } });
        if (!dup) break;
        kode_order = generateKodeOrder();
      }

      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tanggalPickup = req.body?.tanggal_pickup ? new Date(req.body.tanggal_pickup) : tomorrow;
      const jamPickup = req.body?.jam_pickup || orig.jam_pickup || "09:00";

      const newOrder = await prisma.$transaction(async (tx) => {
        const created = await tx.order.create({
          data: {
            id_user: req.user.userId,
            id_mitra: orig.id_mitra,
            id_layanan: orig.id_layanan,
            kode_order,
            berat_kg: berat,
            jenis_pakaian: (orig as any).jenis_pakaian ?? null,
            jumlah_item: (orig as any).jumlah_item ?? null,
            tingkat_kekotoran: (orig as any).tingkat_kekotoran ?? null,
            subtotal,
            ongkir,
            kode_promo: null,
            diskon: 0,
            total_bayar,
            alamat_pickup: orig.alamat_pickup,
            alamat_delivery: orig.alamat_delivery,
            pickup_latitude: orig.pickup_latitude,
            pickup_longitude: orig.pickup_longitude,
            delivery_latitude: orig.delivery_latitude,
            delivery_longitude: orig.delivery_longitude,
            tanggal_pickup: tanggalPickup,
            jam_pickup: jamPickup,
            catatan: req.body?.catatan ?? orig.catatan ?? null,
            metode_pembayaran: req.body?.metode_pembayaran || orig.metode_pembayaran || "BAYAR DI TEMPAT",
            status_order: "menunggu konfirmasi merchant",
          } as any,
          include: { layanan: true, mitra: true, user: true, tracking: true, pembayaran: true },
        });

        await tx.pembayaran.create({
          data: {
            id_order: created.id_order,
            metode_pembayaran: created.metode_pembayaran,
            jumlah: total_bayar,
            status_pembayaran: "belum bayar",
          },
        });

        await tx.tracking.create({
          data: {
            id_order: created.id_order,
            status_tracking: "Order Dibuat (Pesan Ulang)",
            keterangan: `Pesanan ulang dari #${orig.kode_order}. Menunggu konfirmasi merchant.`,
          },
        });

        return tx.order.findUnique({
          where: { id_order: created.id_order },
          include: {
            layanan: true,
            mitra: true,
            user: true,
            pembayaran: true,
            tracking: { orderBy: { waktu_update: "desc" } },
          },
        });
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "ORDER_REORDERED",
        entity: "order",
        entityId: newOrder?.id_order,
        detail: `Reorder dari #${orig.kode_order} -> #${kode_order}`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json(formatOrder(newOrder));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // POST /api/orders/:id/proof — Upload bukti foto pickup/delivery ke penyimpanan permanen (Neon DB)
  app.post("/api/orders/:id/proof", authenticateToken, requireRoles("courier"), async (req: any, res: any) => {
    try {
      const orderId = parseInt(req.params.id);
      if (Number.isNaN(orderId)) return res.status(400).json({ error: "ID pesanan tidak valid." });

      const { tipe, image_base64, mime_type } = req.body || {};
      if (!["pickup", "delivery"].includes(String(tipe))) {
        return res.status(400).json({ error: "tipe bukti wajib diisi ('pickup' atau 'delivery')." });
      }
      if (!image_base64 || typeof image_base64 !== "string") {
        return res.status(400).json({ error: "image_base64 wajib diisi." });
      }

      let detectedMime = mime_type ? String(mime_type).toLowerCase() : "image/jpeg";
      let cleanBase64 = image_base64.trim();
      const dataUrlMatch = cleanBase64.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
      if (dataUrlMatch) {
        detectedMime = dataUrlMatch[1].toLowerCase() === "image/jpg" ? "image/jpeg" : dataUrlMatch[1].toLowerCase();
        cleanBase64 = dataUrlMatch[2];
      }
      if (!["image/jpeg", "image/png", "image/webp"].includes(detectedMime)) {
        return res.status(400).json({ error: "Format foto harus JPEG, PNG, atau WebP." });
      }

      const buf = Buffer.from(cleanBase64, "base64");
      if (buf.length === 0) {
        return res.status(400).json({ error: "Data foto tidak valid atau kosong." });
      }
      if (buf.length > 3 * 1024 * 1024) {
        return res.status(400).json({ error: "Ukuran foto maksimal 3 MB." });
      }

      const order = await prisma.order.findUnique({ where: { id_order: orderId } });
      if (!order) return res.status(404).json({ error: "Pesanan tidak ditemukan." });
      if (order.id_kurir != null && order.id_kurir !== req.user.userId) {
        return res.status(403).json({ error: "Akses ditolak. Pesanan ini ditangani kurir lain." });
      }

      const result = await prisma.$transaction(async (tx) => {
        const proof = await (tx as any).orderProof.create({
          data: {
            id_order: orderId,
            id_kurir: req.user.userId,
            tipe: String(tipe),
            mime_type: detectedMime,
            data_base64: cleanBase64,
            size_bytes: buf.length,
          },
        });
        const proofUrl = `/api/proofs/${proof.id}`;
        await tx.order.update({
          where: { id_order: orderId },
          data: {
            ...(tipe === "pickup" ? { foto_bukti_pickup: proofUrl } : { foto_bukti_delivery: proofUrl }),
            ...(order.id_kurir == null ? { id_kurir: req.user.userId } : {}),
          } as any,
        });
        return { id: proof.id, tipe: String(tipe), url: proofUrl, size_bytes: buf.length };
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "COURIER_PROOF_UPLOADED",
        entity: "order_proof",
        entityId: result.id,
        detail: `order=${orderId} tipe=${tipe} bytes=${result.size_bytes}`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/proofs/:id — Sajikan foto bukti permanen dari DB
  app.get("/api/proofs/:id", async (req, res) => {
    try {
      const proof = await (prisma as any).orderProof.findUnique({
        where: { id: req.params.id },
      });
      if (!proof) return res.status(404).json({ error: "Bukti foto tidak ditemukan." });
      const buf = Buffer.from(proof.data_base64, "base64");
      res.setHeader("Content-Type", proof.mime_type || "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.send(buf);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // PATCH /api/orders/:id/payment — User konfirmasi bayar & Super Admin verifikasi lunas
  app.patch("/api/orders/:id/payment", authenticateToken, async (req: any, res: any) => {
    try {
      const orderId = parseInt(req.params.id);
      if (Number.isNaN(orderId)) return res.status(400).json({ error: "ID pesanan tidak valid." });
      const { userId, role } = req.user;
      const { metode_pembayaran, status_pembayaran, bukti_transfer } = req.body || {};

      const order = await prisma.order.findUnique({
        where: { id_order: orderId },
        include: { pembayaran: true },
      });
      if (!order) {
        return res.status(404).json({ error: "Pesanan tidak ditemukan." });
      }
      if (["dibatalkan", "ditolak merchant"].includes(order.status_order)) {
        return res.status(400).json({ error: "Pembayaran tidak dapat diproses untuk pesanan yang dibatalkan/ditolak." });
      }

      if (isCustomer(role)) {
        if (order.id_user !== userId) {
          return res.status(403).json({ error: "Akses ditolak. Pesanan bukan milik Anda." });
        }
        const metodeFinal = metode_pembayaran || order.metode_pembayaran;
        await prisma.pembayaran.upsert({
          where: { id_order: orderId },
          update: {
            metode_pembayaran: metodeFinal,
            jumlah: Number(order.total_bayar),
            status_pembayaran: "menunggu verifikasi",
            bukti_transfer: bukti_transfer || order.pembayaran?.bukti_transfer || null,
            tanggal_bayar: new Date(),
          },
          create: {
            id_order: orderId,
            metode_pembayaran: metodeFinal,
            jumlah: Number(order.total_bayar),
            status_pembayaran: "menunggu verifikasi",
            bukti_transfer: bukti_transfer || null,
            tanggal_bayar: new Date(),
          },
        });

        await prisma.tracking.create({
          data: {
            id_order: orderId,
            status_tracking: "Pembayaran Dikonfirmasi Pelanggan",
            keterangan: `Pelanggan telah mengonfirmasi pembayaran (${metodeFinal}). Menunggu verifikasi Super Admin.`,
          },
        });
      } else if (isSuperAdmin(role)) {
        const targetStatus = status_pembayaran || "lunas";
        if (!["lunas", "belum bayar", "menunggu verifikasi"].includes(targetStatus)) {
          return res.status(400).json({ error: "Status pembayaran tidak valid." });
        }
        await prisma.pembayaran.upsert({
          where: { id_order: orderId },
          update: {
            jumlah: Number(order.total_bayar),
            status_pembayaran: targetStatus,
            tanggal_bayar: targetStatus === "lunas" ? new Date() : order.pembayaran?.tanggal_bayar || null,
          },
          create: {
            id_order: orderId,
            metode_pembayaran: order.metode_pembayaran,
            jumlah: Number(order.total_bayar),
            status_pembayaran: targetStatus,
            tanggal_bayar: targetStatus === "lunas" ? new Date() : null,
          },
        });

        if (targetStatus === "lunas") {
          await prisma.tracking.create({
            data: {
              id_order: orderId,
              status_tracking: "Pembayaran Lunas",
              keterangan: "Pembayaran telah diverifikasi LUNAS oleh Super Admin.",
            },
          });
        }

        await logAudit(prisma, {
          userId,
          role,
          action: "PAYMENT_VERIFIED",
          entity: "payment",
          entityId: orderId,
          detail: `Status pembayaran diubah ke ${targetStatus}`,
          ipAddress: getClientIp(req),
        });
      } else {
        return res.status(403).json({ error: "Hanya Pelanggan atau Super Admin yang dapat memperbarui pembayaran." });
      }

      if (isSuperAdmin(role) && (status_pembayaran || "lunas") === "lunas") {
        await recordPaymentSettlement(prisma, orderId);
      }

      const updatedOrder = await prisma.order.findUnique({
        where: { id_order: orderId },
        include: {
          user: true,
          layanan: true,
          mitra: true,
          tracking: { orderBy: { waktu_update: "desc" } },
          pembayaran: true,
        },
      });

      res.json(formatOrder(updatedOrder));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // MIDTRANS PAYMENT GATEWAY ROUTES (Snap, Verified Webhook, Status, History)
  // ═══════════════════════════════════════════════════════════════════════════

  // GET /api/payments/config — Hanya Client Key publik (NEVER Server Key)
  app.get("/api/payments/config", (_req, res) => {
    const cfg = getMidtransConfig();
    res.json({
      configured: isMidtransConfigured(),
      clientKey: cfg.clientKey,
      isProduction: cfg.isProduction,
      snapJsUrl: cfg.snapJsUrl,
    });
  });

  // Helper internal: terapkan status transaksi Midtrans secara idempoten
  async function applyMidtransNotification(payload: {
    order_id: string;
    transaction_id?: string;
    transaction_status: string;
    fraud_status?: string;
    payment_type?: string;
    gross_amount?: string | number;
    settlement_time?: string;
  }) {
    const midtransOrderId = String(payload.order_id);
    const payment = await (prisma as any).pembayaran.findFirst({
      where: { midtrans_order_id: midtransOrderId },
      include: { order: true },
    });
    if (!payment || !payment.order) {
      return { found: false as const, error: "Transaksi Midtrans tidak ditemukan." };
    }

    const order = payment.order;
    const expectedGross = Math.round(Number(order.total_bayar));
    const incomingGross = Math.round(Number(payload.gross_amount ?? expectedGross));
    if (Math.abs(incomingGross - expectedGross) > 1) {
      return {
        found: true as const,
        amountMismatch: true as const,
        error: `Nominal transaksi tidak cocok (diharapkan Rp ${expectedGross}, diterima Rp ${incomingGross}).`,
      };
    }

    const eventKey = `${midtransOrderId}:${payload.transaction_status}:${payload.transaction_id || "na"}`;
    const existingEvent = await (prisma as any).paymentEvent.findUnique({
      where: { event_key: eventKey },
    });
    if (existingEvent) {
      return { found: true as const, duplicate: true as const, orderId: order.id_order, mappedStatus: payment.status_pembayaran };
    }

    const mappedStatus = mapMidtransStatus(payload.transaction_status, payload.fraud_status);

    await prisma.$transaction(async (tx: any) => {
      await tx.paymentEvent.create({
        data: {
          id_order: order.id_order,
          midtrans_order_id: midtransOrderId,
          transaction_id: payload.transaction_id || null,
          transaction_status: String(payload.transaction_status),
          payment_type: payload.payment_type || null,
          gross_amount: incomingGross,
          event_key: eventKey,
          raw_summary: `status=${payload.transaction_status} type=${payload.payment_type || "unknown"} fraud=${payload.fraud_status || "na"}`,
        },
      });

      const updatePay: any = {
        provider: "MIDTRANS",
        midtrans_transaction_id: payload.transaction_id || payment.midtrans_transaction_id,
        payment_type: payload.payment_type || payment.payment_type,
        transaction_status: String(payload.transaction_status),
        fraud_status: payload.fraud_status || payment.fraud_status,
        gross_amount: incomingGross,
        jumlah: Number(order.total_bayar),
        status_pembayaran: mappedStatus,
      };

      if (mappedStatus === "lunas") {
        const paidAt = payload.settlement_time ? new Date(payload.settlement_time) : new Date();
        updatePay.settled_at = paidAt;
        updatePay.tanggal_bayar = paidAt;
      } else if (mappedStatus === "expired") {
        updatePay.expired_at = new Date();
      }

      await tx.pembayaran.update({
        where: { id_order: order.id_order },
        data: updatePay,
      });

      if (mappedStatus === "lunas") {
        await tx.tracking.create({
          data: {
            id_order: order.id_order,
            status_tracking: "Pembayaran Lunas (Midtrans)",
            keterangan: `Pembayaran via Midtrans (${payload.payment_type || "digital"}) terverifikasi LUNAS.`,
          },
        });
      } else if (["expired", "gagal", "dibatalkan", "refund"].includes(mappedStatus)) {
        await tx.tracking.create({
          data: {
            id_order: order.id_order,
            status_tracking: `Pembayaran ${mappedStatus.toUpperCase()}`,
            keterangan: `Status pembayaran Midtrans: ${payload.transaction_status}.`,
          },
        });
      }
    });

    if (mappedStatus === "lunas") {
      await recordPaymentSettlement(prisma, order.id_order);
      await sendNotification(prisma, {
        userId: order.id_user,
        judul: `Pembayaran #${order.kode_order} Berhasil`,
        pesan: `Pembayaran sebesar Rp ${incomingGross.toLocaleString("id-ID")} telah terverifikasi LUNAS.`,
        tipe: "PAYMENT_SUCCESS",
        orderId: order.id_order,
        eventKey: `payment:${order.id_order}:lunas`,
      });
    } else if (mappedStatus === "refund") {
      await recordPaymentRefund(prisma, order.id_order, `Midtrans ${payload.transaction_status}`);
      await sendNotification(prisma, {
        userId: order.id_user,
        judul: `Pembayaran #${order.kode_order} Direfund`,
        pesan: `Dana pembayaran untuk pesanan #${order.kode_order} telah diproses refund.`,
        tipe: "PAYMENT_REFUND",
        orderId: order.id_order,
        eventKey: `payment:${order.id_order}:refund`,
      });
    } else if (["expired", "gagal", "dibatalkan"].includes(mappedStatus)) {
      await sendNotification(prisma, {
        userId: order.id_user,
        judul: `Pembayaran #${order.kode_order} ${mappedStatus.toUpperCase()}`,
        pesan: `Transaksi pembayaran Anda berstatus ${mappedStatus}. Silakan lakukan pembayaran ulang jika diperlukan.`,
        tipe: "PAYMENT_FAILED",
        orderId: order.id_order,
        eventKey: `payment:${order.id_order}:${mappedStatus}:${payload.transaction_id || "na"}`,
      });
    }

    return { found: true as const, duplicate: false as const, orderId: order.id_order, mappedStatus };
  }

  // POST /api/orders/:id/midtrans/snap — Buat transaksi Midtrans Snap di backend
  app.post("/api/orders/:id/midtrans/snap", authenticateToken, requireRoles("customer"), async (req: any, res: any) => {
    try {
      const orderId = parseInt(req.params.id);
      if (Number.isNaN(orderId)) return res.status(400).json({ error: "ID pesanan tidak valid." });

      if (!isMidtransConfigured()) {
        return res.status(503).json({ error: "Payment gateway Midtrans belum dikonfigurasi di server." });
      }

      const order = await prisma.order.findUnique({
        where: { id_order: orderId },
        include: { user: true, layanan: true, pembayaran: true },
      });
      if (!order) return res.status(404).json({ error: "Pesanan tidak ditemukan." });
      if (order.id_user !== req.user.userId) {
        return res.status(403).json({ error: "Akses ditolak. Pesanan bukan milik Anda." });
      }
      if (String(order.metode_pembayaran || "").toUpperCase() === "BAYAR DI TEMPAT") {
        return res.status(400).json({ error: "Pesanan COD (Bayar di Tempat) tidak diproses melalui Midtrans." });
      }
      if (["dibatalkan", "ditolak merchant"].includes(order.status_order)) {
        return res.status(400).json({ error: "Pesanan yang dibatalkan/ditolak tidak dapat dibayar." });
      }
      if (order.pembayaran?.status_pembayaran === "lunas") {
        return res.status(400).json({ error: "Pesanan ini sudah lunas." });
      }

      const grossAmount = Math.round(Number(order.total_bayar));
      if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
        return res.status(400).json({ error: "Nominal pembayaran tidak valid." });
      }

      const forceNew = Boolean(req.body?.force_new);
      const curPay: any = order.pembayaran;
      if (
        !forceNew &&
        curPay?.provider === "MIDTRANS" &&
        curPay?.status_pembayaran === "pending" &&
        curPay?.snap_token &&
        curPay?.redirect_url &&
        Math.round(Number(curPay.gross_amount || 0)) === grossAmount
      ) {
        return res.json({
          order_id: order.id_order,
          midtrans_order_id: curPay.midtrans_order_id,
          snap_token: curPay.snap_token,
          redirect_url: curPay.redirect_url,
          gross_amount: grossAmount,
          status_pembayaran: curPay.status_pembayaran,
          reused: true,
        });
      }

      const midtransOrderId = `RAV-${order.kode_order}-${Date.now().toString().slice(-6)}`;
      const snap = await createSnapTransaction({
        midtransOrderId,
        grossAmount,
        customer: {
          first_name: order.user?.nama || "Pelanggan RAVLaundry",
          email: order.user?.email || "customer@ravlaundry.id",
          phone: order.user?.no_telp || undefined,
        },
        itemDetails: [
          {
            id: `ORD-${order.id_order}`,
            price: grossAmount,
            quantity: 1,
            name: `${order.layanan?.nama_layanan || "Layanan Laundry"} (#${order.kode_order})`.slice(0, 50),
          },
        ],
      });

      await (prisma as any).pembayaran.upsert({
        where: { id_order: orderId },
        update: {
          provider: "MIDTRANS",
          metode_pembayaran: order.metode_pembayaran,
          jumlah: Number(order.total_bayar),
          gross_amount: grossAmount,
          midtrans_order_id: midtransOrderId,
          snap_token: snap.token,
          redirect_url: snap.redirect_url,
          status_pembayaran: "pending",
          transaction_status: "pending",
        },
        create: {
          id_order: orderId,
          provider: "MIDTRANS",
          metode_pembayaran: order.metode_pembayaran,
          jumlah: Number(order.total_bayar),
          gross_amount: grossAmount,
          midtrans_order_id: midtransOrderId,
          snap_token: snap.token,
          redirect_url: snap.redirect_url,
          status_pembayaran: "pending",
          transaction_status: "pending",
        },
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "MIDTRANS_SNAP_CREATED",
        entity: "payment",
        entityId: orderId,
        detail: `midtrans_order_id=${midtransOrderId} gross_amount=${grossAmount}`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({
        order_id: order.id_order,
        midtrans_order_id: midtransOrderId,
        snap_token: snap.token,
        redirect_url: snap.redirect_url,
        gross_amount: grossAmount,
        status_pembayaran: "pending",
        reused: false,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // POST /api/webhooks/midtrans — Webhook resmi Midtrans (WAJIB verifikasi SHA512 signature)
  app.post("/api/webhooks/midtrans", async (req: any, res: any) => {
    try {
      const {
        order_id,
        status_code,
        gross_amount,
        signature_key,
        transaction_id,
        transaction_status,
        fraud_status,
        payment_type,
        settlement_time,
      } = req.body || {};

      const validSig = verifyMidtransSignature({
        order_id: String(order_id || ""),
        status_code: String(status_code || ""),
        gross_amount: String(gross_amount || ""),
        signature_key: String(signature_key || ""),
      });

      if (!validSig) {
        await logAudit(prisma, {
          action: "MIDTRANS_WEBHOOK_INVALID_SIGNATURE",
          entity: "payment",
          entityId: order_id || "unknown",
          detail: "Webhook ditolak karena signature tidak valid",
          ipAddress: getClientIp(req),
        });
        return res.status(401).json({ error: "Signature Midtrans tidak valid." });
      }

      const result = await applyMidtransNotification({
        order_id: String(order_id),
        transaction_id: transaction_id ? String(transaction_id) : undefined,
        transaction_status: String(transaction_status || "pending"),
        fraud_status: fraud_status ? String(fraud_status) : undefined,
        payment_type: payment_type ? String(payment_type) : undefined,
        gross_amount,
        settlement_time,
      });

      if (!result.found) {
        return res.status(404).json({ error: result.error });
      }
      if ("amountMismatch" in result && result.amountMismatch) {
        return res.status(400).json({ error: result.error });
      }

      await logAudit(prisma, {
        action: result.duplicate ? "MIDTRANS_WEBHOOK_DUPLICATE" : "MIDTRANS_WEBHOOK_PROCESSED",
        entity: "payment",
        entityId: result.orderId,
        detail: `midtrans_order_id=${order_id} status=${transaction_status} mapped=${result.mappedStatus}`,
        ipAddress: getClientIp(req),
      });

      res.json({
        status: "ok",
        duplicate: Boolean(result.duplicate),
        order_id: result.orderId,
        status_pembayaran: result.mappedStatus,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/orders/:id/payment/status — Cek & sinkronisasi status pembayaran langsung dari Midtrans
  app.get("/api/orders/:id/payment/status", authenticateToken, async (req: any, res: any) => {
    try {
      const orderId = parseInt(req.params.id);
      if (Number.isNaN(orderId)) return res.status(400).json({ error: "ID pesanan tidak valid." });

      const order = await prisma.order.findUnique({
        where: { id_order: orderId },
        include: { pembayaran: true },
      });
      if (!order) return res.status(404).json({ error: "Pesanan tidak ditemukan." });
      if (isCustomer(req.user.role) && order.id_user !== req.user.userId) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      if (!isCustomer(req.user.role) && !isSuperAdmin(req.user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }

      const pay: any = order.pembayaran;
      const shouldSync = String(req.query.sync || "false").toLowerCase() === "true";

      if (shouldSync && pay?.midtrans_order_id && isMidtransConfigured()) {
        try {
          const mt = await fetchMidtransStatus(pay.midtrans_order_id);
          if (mt && mt.transaction_status) {
            await applyMidtransNotification({
              order_id: pay.midtrans_order_id,
              transaction_id: mt.transaction_id,
              transaction_status: mt.transaction_status,
              fraud_status: mt.fraud_status,
              payment_type: mt.payment_type,
              gross_amount: mt.gross_amount,
              settlement_time: mt.settlement_time,
            });
          }
        } catch {
          // Jika transaksi belum dibuka di Midtrans (404), kembalikan status DB terkini
        }
      }

      const freshPay: any = await prisma.pembayaran.findUnique({ where: { id_order: orderId } });
      const events = await (prisma as any).paymentEvent.findMany({
        where: { id_order: orderId },
        orderBy: { created_at: "desc" },
        take: 10,
      });

      res.json({
        id_order: orderId,
        kode_order: order.kode_order,
        total_bayar: Number(order.total_bayar),
        metode_pembayaran: order.metode_pembayaran,
        pembayaran: freshPay
          ? {
              provider: freshPay.provider,
              status_pembayaran: freshPay.status_pembayaran,
              transaction_status: freshPay.transaction_status,
              payment_type: freshPay.payment_type,
              jumlah: Number(freshPay.jumlah),
              gross_amount: Number(freshPay.gross_amount || freshPay.jumlah),
              midtrans_order_id: freshPay.midtrans_order_id,
              midtrans_transaction_id: freshPay.midtrans_transaction_id,
              redirect_url: freshPay.redirect_url,
              settled_at: freshPay.settled_at,
              expired_at: freshPay.expired_at,
            }
          : null,
        events,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/payments/history — Riwayat pembayaran Customer atau Super Admin
  app.get("/api/payments/history", authenticateToken, requireRoles("customer", "super_admin"), async (req: any, res: any) => {
    try {
      const whereOrder = isCustomer(req.user.role) ? { id_user: req.user.userId } : {};
      const orders = await prisma.order.findMany({
        where: whereOrder,
        include: { pembayaran: true, user: true, layanan: true, mitra: true },
        orderBy: { created_at: "desc" },
        take: 100,
      });
      res.json(
        orders.map((o: any) => ({
          id_order: o.id_order,
          kode_order: o.kode_order,
          status_order: o.status_order,
          total_bayar: Number(o.total_bayar),
          metode_pembayaran: o.metode_pembayaran,
          layanan: o.layanan?.nama_layanan || "-",
          mitra: o.mitra?.nama_laundry || "-",
          customer: o.user?.nama || "-",
          pembayaran: o.pembayaran
            ? {
                provider: o.pembayaran.provider,
                status_pembayaran: o.pembayaran.status_pembayaran,
                transaction_status: o.pembayaran.transaction_status,
                payment_type: o.pembayaran.payment_type,
                midtrans_order_id: o.pembayaran.midtrans_order_id,
                settled_at: o.pembayaran.settled_at,
              }
            : null,
          created_at: o.created_at,
        }))
      );
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // FINANCIAL ENGINE, WALLETS, LEDGER & PAYOUT ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  // GET /api/merchant/finance — Ringkasan keuangan, komisi, saldo & riwayat payout Merchant
  app.get("/api/merchant/finance", authenticateToken, requireRoles("merchant"), async (req: any, res: any) => {
    try {
      const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
      if (!mitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });

      const [wallet, ledger, payouts, cfg, orders] = await Promise.all([
        (prisma as any).wallet.findUnique({ where: { owner_type_owner_id: { owner_type: "MERCHANT", owner_id: mitra.id } } }),
        (prisma as any).ledgerEntry.findMany({
          where: { owner_type: "MERCHANT", owner_id: mitra.id },
          orderBy: { created_at: "desc" },
          take: 50,
        }),
        (prisma as any).payoutRequest.findMany({
          where: { owner_type: "MERCHANT", owner_id: mitra.id },
          orderBy: { created_at: "desc" },
          take: 30,
        }),
        getCommissionConfig(prisma),
        prisma.order.findMany({
          where: { id_mitra: mitra.id, status_order: { in: ["selesai", "selesai diterima"] } },
          select: { subtotal: true },
        }),
      ]);

      const totalOmzet = orders.reduce((acc, o) => acc + Number(o.subtotal || 0), 0);

      res.json({
        mitra_id: mitra.id,
        commission_percent: cfg.platformCommissionPercent,
        summary: {
          totalOmzet: Math.round(totalOmzet),
          totalKomisiPlatform: Number(wallet?.total_komisi || 0),
          pendapatanBersih: Number(wallet?.total_pendapatan || 0),
          saldoTersedia: Number(wallet?.saldo_tersedia || 0),
          saldoTertahan: Number(wallet?.saldo_tertahan || 0),
          totalDicairkan: Number(wallet?.total_dicairkan || 0),
        },
        ledger,
        payouts,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/kurir/finance — Ringkasan pendapatan perjalanan, saldo & riwayat payout Courier
  app.get("/api/kurir/finance", authenticateToken, requireRoles("courier"), async (req: any, res: any) => {
    try {
      const [wallet, ledger, payouts, cfg] = await Promise.all([
        (prisma as any).wallet.findUnique({ where: { owner_type_owner_id: { owner_type: "COURIER", owner_id: req.user.userId } } }),
        (prisma as any).ledgerEntry.findMany({
          where: { owner_type: "COURIER", owner_id: req.user.userId },
          orderBy: { created_at: "desc" },
          take: 50,
        }),
        (prisma as any).payoutRequest.findMany({
          where: { owner_type: "COURIER", owner_id: req.user.userId },
          orderBy: { created_at: "desc" },
          take: 30,
        }),
        getCommissionConfig(prisma),
      ]);

      res.json({
        courier_id: req.user.userId,
        courier_share_percent: cfg.courierCommissionPercent,
        summary: {
          totalPendapatan: Number(wallet?.total_pendapatan || 0),
          saldoTersedia: Number(wallet?.saldo_tersedia || 0),
          saldoTertahan: Number(wallet?.saldo_tertahan || 0),
          totalDicairkan: Number(wallet?.total_dicairkan || 0),
        },
        ledger,
        payouts,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // POST /api/payouts — Pengajuan pencairan dana oleh Merchant atau Courier
  app.post("/api/payouts", authenticateToken, requireRoles("merchant", "courier"), async (req: any, res: any) => {
    try {
      const { jumlah, bank_name, account_number, account_holder } = req.body || {};
      if (!jumlah || !bank_name || !account_number || !account_holder) {
        return res.status(400).json({ error: "jumlah, bank_name, account_number, dan account_holder wajib diisi." });
      }

      let ownerType: "MERCHANT" | "COURIER" = "COURIER";
      let ownerId = req.user.userId;

      if (isMerchant(req.user.role)) {
        const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
        if (!mitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });
        ownerType = "MERCHANT";
        ownerId = mitra.id;
      }

      const payout = await createPayoutRequest(prisma, {
        ownerType,
        ownerId,
        userId: req.user.userId,
        jumlah: Number(jumlah),
        bankName: String(bank_name),
        accountNumber: String(account_number),
        accountHolder: String(account_holder),
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "PAYOUT_REQUESTED",
        entity: "payout",
        entityId: payout.id_payout,
        detail: `owner=${ownerType}:${ownerId} jumlah=${payout.jumlah} bank=${payout.bank_name}`,
        ipAddress: getClientIp(req),
      });

      await notifySuperAdmins(prisma, {
        judul: `Pengajuan Pencairan Dana #${payout.id_payout}`,
        pesan: `${ownerType} mengajukan pencairan dana sebesar Rp ${Math.round(Number(payout.jumlah)).toLocaleString("id-ID")} ke ${payout.bank_name}.`,
        tipe: "PAYOUT_REQUEST",
        eventKeyPrefix: `payout_req:${payout.id_payout}`,
      });

      res.status(201).json(payout);
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ error: error.message });
    }
  });

  // GET /api/admin/finance — Dashboard keuangan global, saldo mitra/kurir & pengajuan payout Super Admin
  app.get("/api/admin/finance", authenticateToken, requireRoles("super_admin"), async (_req: any, res: any) => {
    try {
      const [platformWallet, wallets, payouts, ledger, cfg] = await Promise.all([
        (prisma as any).wallet.findUnique({ where: { owner_type_owner_id: { owner_type: "PLATFORM", owner_id: 0 } } }),
        (prisma as any).wallet.findMany({ orderBy: { saldo_tersedia: "desc" } }),
        (prisma as any).payoutRequest.findMany({ orderBy: { created_at: "desc" }, take: 50 }),
        (prisma as any).ledgerEntry.findMany({ orderBy: { created_at: "desc" }, take: 50 }),
        getCommissionConfig(prisma),
      ]);

      res.json({
        commission_config: cfg,
        platform: {
          saldoTersedia: Number(platformWallet?.saldo_tersedia || 0),
          totalPendapatan: Number(platformWallet?.total_pendapatan || 0),
          totalKomisi: Number(platformWallet?.total_komisi || 0),
        },
        wallets,
        payouts,
        ledger,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // PATCH /api/admin/payouts/:id/approve & /reject — Super Admin proses pencairan manual secara atomik
  app.patch("/api/admin/payouts/:id/approve", authenticateToken, requireRoles("super_admin"), async (req: any, res: any) => {
    try {
      const payoutId = parseInt(req.params.id);
      if (Number.isNaN(payoutId)) return res.status(400).json({ error: "ID payout tidak valid." });

      const updated = await processPayoutDecision(prisma, {
        payoutId,
        adminId: req.user.userId,
        decision: "APPROVED",
        transferReference: req.body?.transfer_reference || null,
        catatanAdmin: req.body?.catatan_admin || null,
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "PAYOUT_APPROVED",
        entity: "payout",
        entityId: payoutId,
        detail: `ref=${updated.transfer_reference || "manual"}`,
        ipAddress: getClientIp(req),
      });

      await sendNotification(prisma, {
        userId: updated.id_user,
        judul: `Pencairan Dana #${payoutId} Disetujui`,
        pesan: `Pengajuan pencairan dana Rp ${Math.round(Number(updated.jumlah)).toLocaleString("id-ID")} telah disetujui (${updated.transfer_reference || "Manual"}).`,
        tipe: "PAYOUT_APPROVED",
        eventKey: `payout_approved:${payoutId}`,
      });

      res.json(updated);
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ error: error.message });
    }
  });

  app.patch("/api/admin/payouts/:id/reject", authenticateToken, requireRoles("super_admin"), async (req: any, res: any) => {
    try {
      const payoutId = parseInt(req.params.id);
      if (Number.isNaN(payoutId)) return res.status(400).json({ error: "ID payout tidak valid." });

      const updated = await processPayoutDecision(prisma, {
        payoutId,
        adminId: req.user.userId,
        decision: "REJECTED",
        catatanAdmin: req.body?.catatan_admin || "Ditolak oleh Super Admin",
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "PAYOUT_REJECTED",
        entity: "payout",
        entityId: payoutId,
        detail: updated.catatan_admin || "rejected",
        ipAddress: getClientIp(req),
      });

      await sendNotification(prisma, {
        userId: updated.id_user,
        judul: `Pencairan Dana #${payoutId} Ditolak`,
        pesan: `Pengajuan pencairan dana Rp ${Math.round(Number(updated.jumlah)).toLocaleString("id-ID")} ditolak. Saldo telah dikembalikan. Alasan: ${updated.catatan_admin || "-"}.`,
        tipe: "PAYOUT_REJECTED",
        eventKey: `payout_rejected:${payoutId}`,
      });

      res.json(updated);
    } catch (error: any) {
      res.status(error.statusCode || 500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // ADMIN STATS ROUTES (Unified — tanpa duplikat)
  // ═══════════════════════════════════════════════════════════════════════════

  // GET /api/admin/stats/revenue (backward compat)
  app.get("/api/admin/stats/revenue", authenticateToken, async (req: any, res) => {
    try {
      if (!isSuperAdmin(req.user.role)) {
        return res.status(403).json({ error: "Akses ditolak. Hanya Super Admin." });
      }
      const orders = await prisma.order.findMany({
        where: { status_order: { in: ["selesai", "selesai diterima"] } },
        select: { total_bayar: true, created_at: true },
      });
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const startOfWeek = new Date(today);
      startOfWeek.setDate(today.getDate() - today.getDay());
      const startOfMonth = new Date(today.getFullYear(), now.getMonth(), 1);
      let harian = 0, mingguan = 0, bulanan = 0;
      for (const order of orders) {
        const d = new Date(order.created_at);
        if (d >= today) harian += Number(order.total_bayar);
        if (d >= startOfWeek) mingguan += Number(order.total_bayar);
        if (d >= startOfMonth) bulanan += Number(order.total_bayar);
      }
      res.json({ harian, mingguan, bulanan });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // TRACKING ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  app.get("/api/tracking/:kode", async (req, res) => {
    try {
      const { kode } = req.params;
      const order = await prisma.order.findUnique({
        where: { kode_order: kode },
        include: {
          user: true,
          layanan: true,
          mitra: true,
          tracking: { orderBy: { waktu_update: "desc" } },
          pembayaran: true,
        },
      });
      if (!order) return res.status(404).json({ error: "Order tidak ditemukan." });

      let kurirInfo: { id_kurir: number; nama_kurir: string; no_telp: string } | null = null;
      if (order.id_kurir) {
        const k = await prisma.user.findUnique({
          where: { id_user: order.id_kurir },
          select: { id_user: true, nama: true, no_telp: true },
        });
        if (k) {
          kurirInfo = {
            id_kurir: k.id_user,
            nama_kurir: k.nama,
            no_telp: k.no_telp || "",
          };
        }
      }

      res.json({
        ...formatOrder(order),
        kurir: kurirInfo,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // KURIR AVAILABILITY, CLAIM/REJECT (ATOMIC), HISTORY & LOKASI ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  app.get("/api/kurir/availability", authenticateToken, requireRoles("courier"), async (req: any, res) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id_user: req.user.userId },
        select: { id_user: true, nama: true, courier_online: true } as any,
      });
      if (!user) return res.status(404).json({ error: "Akun kurir tidak ditemukan." });
      res.json({ courier_online: (user as any).courier_online ?? true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.patch("/api/kurir/availability", authenticateToken, requireRoles("courier"), async (req: any, res) => {
    try {
      const { courier_online } = req.body || {};
      if (typeof courier_online !== "boolean") {
        return res.status(400).json({ error: "courier_online wajib berupa boolean (true/false)." });
      }
      await prisma.user.update({
        where: { id_user: req.user.userId },
        data: { courier_online } as any,
      });
      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "COURIER_AVAILABILITY_UPDATED",
        entity: "user",
        entityId: req.user.userId,
        detail: `courier_online=${courier_online}`,
        ipAddress: getClientIp(req),
      });
      res.json({ message: "Status ketersediaan kurir diperbarui.", courier_online });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // POST /api/kurir/orders/:id/claim (alias /accept) — Transaksi atomik anti race-condition
  const claimOrderHandler = async (req: any, res: any) => {
    try {
      const orderId = parseInt(req.params.id);
      if (Number.isNaN(orderId)) return res.status(400).json({ error: "ID pesanan tidak valid." });

      const courier = await prisma.user.findUnique({ where: { id_user: req.user.userId } });
      if (!courier || (courier as any).courier_online === false) {
        return res.status(400).json({ error: "Aktifkan status ONLINE terlebih dahulu sebelum mengambil tugas." });
      }

      const outcome = await prisma.$transaction(async (tx) => {
        const resUpd = await tx.order.updateMany({
          where: {
            id_order: orderId,
            id_kurir: null,
            status_order: { in: ["menunggu pickup", "siap dikirim"] },
          },
          data: { id_kurir: req.user.userId },
        });

        if (resUpd.count === 0) {
          const cur = await tx.order.findUnique({ where: { id_order: orderId } });
          if (!cur) return { ok: false as const, code: 404, error: "Pesanan tidak ditemukan." };
          if (cur.id_kurir === req.user.userId) {
            return { ok: true as const, alreadyMine: true };
          }
          if (cur.id_kurir != null) {
            return { ok: false as const, code: 409, error: "Pesanan sudah diklaim oleh kurir lain." };
          }
          return {
            ok: false as const,
            code: 400,
            error: `Pesanan berstatus '${cur.status_order}' tidak dapat diklaim saat ini.`,
          };
        }

        await tx.tracking.create({
          data: {
            id_order: orderId,
            status_tracking: "Kurir Ditugaskan",
            keterangan: `Kurir ${courier.nama} telah mengambil tugas pesanan ini.`,
          },
        });
        return { ok: true as const, alreadyMine: false };
      });

      if (!outcome.ok) {
        return res.status(outcome.code).json({ error: outcome.error });
      }

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "COURIER_TASK_CLAIMED",
        entity: "order",
        entityId: orderId,
        detail: outcome.alreadyMine ? "already_assigned_to_self" : "claimed_atomically",
        ipAddress: getClientIp(req),
      });

      const updated = await prisma.order.findUnique({
        where: { id_order: orderId },
        include: {
          user: true,
          layanan: true,
          mitra: true,
          pembayaran: true,
          tracking: { orderBy: { waktu_update: "desc" } },
        },
      });

      res.json(formatOrder(updated));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  };

  app.post("/api/kurir/orders/:id/claim", authenticateToken, requireRoles("courier"), claimOrderHandler);
  app.post("/api/kurir/orders/:id/accept", authenticateToken, requireRoles("courier"), claimOrderHandler);

  // POST /api/kurir/orders/:id/reject — Tolak tugas & lepas assignment jika belum dijemput
  app.post("/api/kurir/orders/:id/reject", authenticateToken, requireRoles("courier"), async (req: any, res: any) => {
    try {
      const orderId = parseInt(req.params.id);
      if (Number.isNaN(orderId)) return res.status(400).json({ error: "ID pesanan tidak valid." });
      const alasan = req.body?.alasan ? String(req.body.alasan).trim() : null;

      const order = await prisma.order.findUnique({ where: { id_order: orderId } });
      if (!order) return res.status(404).json({ error: "Pesanan tidak ditemukan." });
      if (order.id_kurir != null && order.id_kurir !== req.user.userId) {
        return res.status(403).json({ error: "Pesanan ini sedang ditangani kurir lain." });
      }
      if (order.id_kurir === req.user.userId && !["menunggu pickup", "siap dikirim"].includes(order.status_order)) {
        return res.status(400).json({ error: "Tugas yang sudah dalam perjalanan tidak dapat ditolak." });
      }

      await prisma.$transaction(async (tx) => {
        if (order.id_kurir === req.user.userId) {
          await tx.order.update({
            where: { id_order: orderId },
            data: { id_kurir: null },
          });
          await tx.tracking.create({
            data: {
              id_order: orderId,
              status_tracking: "Mencari Kurir Lain",
              keterangan: alasan ? `Kurir menolak tugas: ${alasan}` : "Kurir melepas tugas, menunggu kurir lain.",
            },
          });
        }

        await (tx as any).courierTaskRejection.upsert({
          where: { id_order_id_kurir: { id_order: orderId, id_kurir: req.user.userId } },
          update: { alasan },
          create: { id_order: orderId, id_kurir: req.user.userId, alasan },
        });
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "COURIER_TASK_REJECTED",
        entity: "order",
        entityId: orderId,
        detail: alasan || "rejected",
        ipAddress: getClientIp(req),
      });

      res.json({ message: "Tugas berhasil ditolak dan dikembalikan ke antrean kurir lain." });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/kurir/history — Riwayat perjalanan kurir
  app.get("/api/kurir/history", authenticateToken, requireRoles("courier"), async (req: any, res: any) => {
    try {
      const orders = await prisma.order.findMany({
        where: { id_kurir: req.user.userId },
        include: {
          user: true,
          layanan: true,
          mitra: true,
          pembayaran: true,
          tracking: { orderBy: { waktu_update: "desc" } },
        },
        orderBy: { created_at: "desc" },
      });

      const completed = orders.filter((o) => ["selesai", "selesai diterima"].includes(o.status_order));
      const active = orders.filter((o) => !["selesai", "selesai diterima", "dibatalkan", "ditolak merchant"].includes(o.status_order));
      const totalOngkir = completed.reduce((acc, o) => acc + Number(o.ongkir || 0), 0);

      res.json({
        summary: {
          totalTrips: orders.length,
          completedTrips: completed.length,
          activeTrips: active.length,
          totalOngkir,
        },
        trips: orders.map(formatOrder),
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/kurir/lokasi", authenticateToken, async (req: any, res) => {
    try {
      const { role, userId } = req.user;
      if (!isCourier(role) && !isSuperAdmin(role)) {
        return res.status(403).json({ error: "Hanya Kurir yang dapat mengirim lokasi." });
      }
      const { latitude, longitude, id_order } = req.body;
      if (latitude === undefined || longitude === undefined) {
        return res.status(400).json({ error: "latitude dan longitude wajib diisi." });
      }
      const lokasi = await (prisma as any).kurirLokasi.upsert({
        where: { id_kurir: userId },
        update: {
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
          id_order: id_order ? parseInt(id_order) : null,
          updated_at: new Date(),
        },
        create: {
          id_kurir: userId,
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
          id_order: id_order ? parseInt(id_order) : null,
        },
      });
      res.json({ message: "Lokasi berhasil diperbarui.", lokasi });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/kurir/lokasi/:id_kurir", async (req, res) => {
    try {
      const { id_kurir } = req.params;
      const lokasi = await (prisma as any).kurirLokasi.findUnique({
        where: { id_kurir: parseInt(id_kurir) },
      });
      if (!lokasi) return res.status(404).json({ error: "Lokasi kurir belum tersedia." });
      res.json(lokasi);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/kurir/lokasi-by-order/:id_order", async (req, res) => {
    try {
      const { id_order } = req.params;
      const lokasi = await (prisma as any).kurirLokasi.findFirst({
        where: { id_order: parseInt(id_order) },
        orderBy: { updated_at: "desc" },
      });
      if (!lokasi) return res.status(404).json({ error: "Lokasi kurir belum tersedia." });
      res.json(lokasi);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // LBS — MITRA LAUNDRY ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  app.get("/api/laundry-mitra", async (req, res) => {
    try {
      const [mitraList, reviewAgg] = await Promise.all([
        (prisma as any).mitraLaundry.findMany({
          where: { status_verifikasi: true, status_aktif: true },
          orderBy: { id: "asc" },
        }),
        (prisma as any).ulasan.groupBy({
          by: ["id_mitra"],
          where: { is_hidden: false, id_mitra: { not: null } },
          _avg: { rating: true },
          _count: { rating: true },
        }),
      ]);
      const ratingMap = new Map<number, { avg: number; count: number }>();
      for (const r of reviewAgg) {
        if (r.id_mitra != null) {
          ratingMap.set(r.id_mitra, {
            avg: Number((r._avg.rating || 0).toFixed(1)),
            count: r._count.rating || 0,
          });
        }
      }
      const mapped = mitraList.map((m: any) => {
        const stats = ratingMap.get(m.id);
        return {
          id: m.id,
          nama_laundry: m.nama_laundry,
          alamat: m.alamat,
          latitude: Number(m.latitude),
          longitude: Number(m.longitude),
          harga_per_kg: Number(m.harga_per_kg),
          status_aktif: m.status_aktif,
          status_verifikasi: m.status_verifikasi,
          jam_operasional: m.jam_operasional,
          deskripsi: m.deskripsi,
          foto_laundry: m.foto_laundry,
          rating_avg: stats?.avg ?? 0,
          review_count: stats?.count ?? 0,
        };
      });
      res.json(mapped);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/laundry-mitra/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const mitraId = parseInt(id);
      if (Number.isNaN(mitraId)) return res.status(400).json({ error: "ID mitra tidak valid." });
      const [mitra, agg] = await Promise.all([
        (prisma as any).mitraLaundry.findUnique({ where: { id: mitraId } }),
        (prisma as any).ulasan.aggregate({
          where: { id_mitra: mitraId, is_hidden: false },
          _avg: { rating: true },
          _count: { rating: true },
        }),
      ]);
      if (!mitra) return res.status(404).json({ error: "Mitra laundry tidak ditemukan." });
      res.json({
        ...mitra,
        rating_avg: Number((agg._avg.rating || 0).toFixed(1)),
        review_count: agg._count.rating || 0,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // MERCHANT ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  app.get("/api/merchant/layanan", authenticateToken, async (req: any, res) => {
    try {
      if (!isMerchant(req.user.role)) return res.status(403).json({ error: "Akses ditolak." });
      const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
      if (!mitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });

      const layanan = await (prisma as any).layanan.findMany({ where: { id_mitra: mitra.id } });
      res.json(layanan);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/merchant/layanan", authenticateToken, async (req: any, res) => {
    try {
      if (!isMerchant(req.user.role)) return res.status(403).json({ error: "Akses ditolak." });
      const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
      if (!mitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });

      const { nama_layanan, deskripsi, harga_per_kg, estimasi_hari, foto_layanan } = req.body;
      const layanan = await (prisma as any).layanan.create({
        data: {
          id_mitra: mitra.id,
          nama_layanan,
          deskripsi: deskripsi || "",
          harga_per_kg: Number(harga_per_kg),
          estimasi_hari: Number(estimasi_hari || 1),
          foto_layanan,
        }
      });
      res.json(layanan);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.put("/api/merchant/layanan/:id", authenticateToken, async (req: any, res) => {
    try {
      if (!isMerchant(req.user.role)) return res.status(403).json({ error: "Akses ditolak." });
      const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
      if (!mitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });

      const { id } = req.params;
      const existing = await (prisma as any).layanan.findUnique({ where: { id_layanan: Number(id) } });
      if (!existing) return res.status(404).json({ error: "Layanan tidak ditemukan." });
      if (existing.id_mitra !== mitra.id) {
        return res.status(403).json({ error: "Akses ditolak. Layanan ini bukan milik mitra Anda." });
      }

      const { nama_layanan, deskripsi, harga_per_kg, estimasi_hari, foto_layanan } = req.body;
      const layanan = await (prisma as any).layanan.update({
        where: { id_layanan: Number(id) },
        data: {
          nama_layanan,
          deskripsi,
          harga_per_kg: Number(harga_per_kg),
          estimasi_hari: Number(estimasi_hari),
          foto_layanan,
        }
      });
      res.json(layanan);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.delete("/api/merchant/layanan/:id", authenticateToken, async (req: any, res) => {
    try {
      if (!isMerchant(req.user.role)) return res.status(403).json({ error: "Akses ditolak." });
      const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
      if (!mitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });

      const { id } = req.params;
      const existing = await (prisma as any).layanan.findUnique({ where: { id_layanan: Number(id) } });
      if (!existing) return res.status(404).json({ error: "Layanan tidak ditemukan." });
      if (existing.id_mitra !== mitra.id) {
        return res.status(403).json({ error: "Akses ditolak. Layanan ini bukan milik mitra Anda." });
      }

      await (prisma as any).layanan.delete({ where: { id_layanan: Number(id) } });
      res.json({ message: "Layanan berhasil dihapus" });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.put("/api/merchant/profile", authenticateToken, async (req: any, res) => {
    try {
      if (!isMerchant(req.user.role)) return res.status(403).json({ error: "Akses ditolak." });
      const { nama_laundry, alamat, latitude, longitude, jam_operasional, deskripsi, foto_laundry, status_aktif } = req.body;
      const updateData: any = {};
      if (nama_laundry !== undefined) updateData.nama_laundry = nama_laundry;
      if (alamat !== undefined) updateData.alamat = alamat;
      if (latitude !== undefined && !Number.isNaN(Number(latitude))) updateData.latitude = Number(latitude);
      if (longitude !== undefined && !Number.isNaN(Number(longitude))) updateData.longitude = Number(longitude);
      if (jam_operasional !== undefined) updateData.jam_operasional = jam_operasional;
      if (deskripsi !== undefined) updateData.deskripsi = deskripsi;
      if (foto_laundry !== undefined) updateData.foto_laundry = foto_laundry;
      if (typeof status_aktif === "boolean") updateData.status_aktif = status_aktif;

      const updated = await (prisma as any).mitraLaundry.update({
        where: { id_user: req.user.userId },
        data: updateData,
      });
      res.json(updated);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/merchant/stats", authenticateToken, async (req: any, res) => {
    try {
      if (!isMerchant(req.user.role)) return res.status(403).json({ error: "Akses ditolak." });
      const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
      if (!mitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });

      const allOrders = await prisma.order.findMany({
        where: { id_mitra: mitra.id },
        select: { status_order: true, total_bayar: true, created_at: true },
      });

      const totalOrders = allOrders.length;
      const pending = allOrders.filter((o) => o.status_order === "menunggu pickup").length;
      const completed = allOrders.filter((o) => ["selesai", "selesai diterima"].includes(o.status_order)).length;
      const active = totalOrders - pending - completed;

      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const startOfWeek = new Date(today);
      startOfWeek.setDate(today.getDate() - today.getDay());
      const startOfMonth = new Date(today.getFullYear(), now.getMonth(), 1);

      let harian = 0, mingguan = 0, bulanan = 0;
      for (const order of allOrders.filter((o) => ["selesai", "selesai diterima"].includes(o.status_order))) {
        const d = new Date(order.created_at);
        if (d >= today) harian += Number(order.total_bayar);
        if (d >= startOfWeek) mingguan += Number(order.total_bayar);
        if (d >= startOfMonth) bulanan += Number(order.total_bayar);
      }

      const recentOrders = await prisma.order.findMany({
        where: { id_mitra: mitra.id },
        include: { user: true, layanan: true },
        orderBy: { created_at: "desc" },
        take: 5,
      });

      res.json({
        totalOrders, pending, active, completed,
        revenue: { harian, mingguan, bulanan },
        mitra,
        recentOrders: recentOrders.map(formatOrder)
      });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // PROMOS ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  app.get("/api/promos", async (req, res) => {
    try {
      const now = new Date();
      const promos = await (prisma as any).promo.findMany({
        where: {
          status_promo: true,
          tanggal_mulai: { lte: now },
          tanggal_berakhir: { gte: now },
        },
        orderBy: { tanggal_berakhir: "asc" },
      });
      const available = promos.filter(
        (p: any) => p.max_penggunaan == null || Number(p.jumlah_digunakan || 0) < Number(p.max_penggunaan)
      );
      res.json(available);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // MERCHANT ORDER ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  app.get("/api/merchant/orders", authenticateToken, async (req: any, res) => {
    try {
      if (!isMerchant(req.user.role)) return res.status(403).json({ error: "Akses ditolak." });
      const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
      if (!mitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });

      const orders = await prisma.order.findMany({
        where: { id_mitra: mitra.id },
        include: {
          user: true,
          layanan: true,
          mitra: true,
          pembayaran: true,
          tracking: { orderBy: { waktu_update: "desc" } },
        },
        orderBy: { created_at: "desc" },
      });
      console.log('MERCHANT ID:', mitra.id, 'ORDER COUNT:', orders.length);
      res.json(orders.map(formatOrder));
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.patch("/api/merchant/orders/:id/status", authenticateToken, async (req: any, res) => {
    try {
      if (!isMerchant(req.user.role)) return res.status(403).json({ error: "Akses ditolak." });
      const { id } = req.params;
      const { status, keterangan } = req.body;
      if (!status || !MERCHANT_ALLOWED_STATUSES.includes(status)) {
        return res.status(403).json({
          error: "Status tidak diizinkan untuk Merchant. Hanya konfirmasi pesanan dan tahap proses laundry yang diperbolehkan.",
        });
      }
      const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
      if (!mitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });

      const order = await prisma.order.findUnique({
        where: { id_order: parseInt(id) },
        include: { pembayaran: true },
      });
      if (!order || order.id_mitra !== mitra.id) return res.status(403).json({ error: "Pesanan tidak ditemukan atau bukan milik mitra Anda." });
      if (TERMINAL_ORDER_STATUSES.includes(order.status_order)) {
        return res.status(400).json({
          error: `Pesanan berstatus final (${order.status_order}) tidak dapat diubah lagi.`,
        });
      }
      if (
        status !== "ditolak merchant" &&
        order.metode_pembayaran !== "BAYAR DI TEMPAT" &&
        order.pembayaran?.status_pembayaran !== "lunas"
      ) {
        const payStatus = order.pembayaran?.status_pembayaran || "belum bayar";
        return res.status(400).json({
          error: `Pesanan non-COD belum LUNAS (status: ${payStatus}). Tunggu pelanggan menyelesaikan pembayaran terlebih dahulu.`,
        });
      }

      await prisma.order.update({
        where: { id_order: parseInt(id) },
        data: { status_order: status },
      });

      await prisma.tracking.create({
        data: {
          id_order: parseInt(id),
          status_tracking: status,
          keterangan: keterangan || `Pesanan diubah menjadi: ${status}`,
        },
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "ORDER_STATUS_UPDATED",
        entity: "order",
        entityId: order.id_order,
        detail: `${order.status_order} -> ${status}`,
        ipAddress: getClientIp(req),
      });

      await sendNotification(prisma, {
        userId: order.id_user,
        judul: `Status Pesanan #${order.kode_order}`,
        pesan: `Mitra laundry memperbarui status pesanan Anda menjadi: ${status}.`,
        tipe: "ORDER_STATUS",
        orderId: order.id_order,
        eventKey: `order_status:${order.id_order}:${status}:customer`,
      });

      if (status === "menunggu pickup") {
        await notifyAvailableCouriers(prisma, {
          orderId: order.id_order,
          kodeOrder: order.kode_order,
          status,
          judul: `Tugas Pickup Baru #${order.kode_order}`,
          pesan: `Pesanan siap dijemput di ${order.alamat_pickup}.`,
        });
      } else if (status === "siap dikirim") {
        await notifyAvailableCouriers(prisma, {
          orderId: order.id_order,
          kodeOrder: order.kode_order,
          status,
          judul: `Tugas Pengantaran #${order.kode_order}`,
          pesan: `Cucian selesai diproses dan siap diantar ke ${order.alamat_delivery}.`,
        });
      }

      res.json({ message: "Status pesanan berhasil diperbarui", status });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // SUPER ADMIN ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  app.get("/api/admin/live-map", authenticateToken, async (req: any, res) => {
    try {
      if (!isSuperAdmin(req.user.role)) return res.status(403).json({ error: "Akses ditolak. Hanya Super Admin." });
      const kurirs = await (prisma as any).kurirLokasi.findMany();
      const kurirData = await Promise.all(kurirs.map(async (k: any) => {
        const u = await prisma.user.findUnique({ where: { id_user: k.id_kurir } });
        return { ...k, nama: u?.nama, status_aktif: (u as any)?.status_aktif };
      }));

      const merchants = await (prisma as any).mitraLaundry.findMany({
        where: { status_aktif: true }
      });
      res.json({ kurirs: kurirData, merchants });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/users", authenticateToken, requireRoles("super_admin"), async (req: any, res) => {
    try {
      const users = await prisma.user.findMany({ where: { role: { in: ["USER", "CUSTOMER", "customer"] } } });
      res.json(users.map(sanitizeUser));
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.patch("/api/admin/users/:id/status", authenticateToken, requireRoles("super_admin"), async (req: any, res) => {
    try {
      const { id } = req.params;
      const { status_aktif } = req.body;
      await prisma.user.update({ where: { id_user: parseInt(id) }, data: { status_aktif } as any });
      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "USER_STATUS_UPDATED",
        entity: "user",
        entityId: id,
        detail: `status_aktif=${status_aktif}`,
        ipAddress: getClientIp(req),
      });
      res.json({ message: "Status user diperbarui." });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/kurirs", authenticateToken, requireRoles("super_admin"), async (req: any, res) => {
    try {
      const kurirs = await prisma.user.findMany({ where: { role: { in: ["KURIR", "COURIER", "courier"] } } });
      res.json(kurirs.map(sanitizeUser));
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.patch("/api/admin/kurirs/:id/status", authenticateToken, requireRoles("super_admin"), async (req: any, res) => {
    try {
      const { id } = req.params;
      const { status_aktif } = req.body;
      await prisma.user.update({ where: { id_user: parseInt(id) }, data: { status_aktif } as any });
      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "COURIER_STATUS_UPDATED",
        entity: "user",
        entityId: id,
        detail: `status_aktif=${status_aktif}`,
        ipAddress: getClientIp(req),
      });
      res.json({ message: "Status kurir diperbarui." });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/merchants", authenticateToken, requireRoles("super_admin"), async (req: any, res) => {
    try {
      const merchants = await (prisma as any).mitraLaundry.findMany({
        include: { user: { select: { email: true, no_telp: true, status_aktif: true } } }
      });
      res.json(merchants);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.patch("/api/admin/merchants/:id/status", authenticateToken, requireRoles("super_admin"), async (req: any, res) => {
    try {
      const { id } = req.params;
      const { status_aktif } = req.body;
      await (prisma as any).mitraLaundry.update({ where: { id: parseInt(id) }, data: { status_aktif } });
      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "MERCHANT_STATUS_UPDATED",
        entity: "merchant",
        entityId: id,
        detail: `status_aktif=${status_aktif}`,
        ipAddress: getClientIp(req),
      });
      res.json({ message: "Status merchant diperbarui." });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.patch("/api/admin/merchants/:id/verify", authenticateToken, requireRoles("super_admin"), async (req: any, res) => {
    try {
      const { id } = req.params;
      const { status_verifikasi } = req.body;
      await (prisma as any).mitraLaundry.update({ where: { id: parseInt(id) }, data: { status_verifikasi } });
      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "MERCHANT_VERIFIED",
        entity: "merchant",
        entityId: id,
        detail: `status_verifikasi=${status_verifikasi}`,
        ipAddress: getClientIp(req),
      });
      res.json({ message: "Verifikasi merchant diperbarui." });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // SYSTEM SETTINGS (Publik vs Internal) & AUDIT LOGS (Super Admin)
  // ═══════════════════════════════════════════════════════════════════════════

  // GET /api/settings — Hanya konfigurasi PUBLIK (tidak membocorkan komisi internal)
  app.get("/api/settings", async (_req, res) => {
    try {
      const rows = await (prisma as any).systemSetting.findMany();
      const map: Record<string, { value: string; description: string | null; scope: "public" }> = {};
      for (const [k, def] of Object.entries(DEFAULT_SYSTEM_SETTINGS)) {
        if (def.scope === "public") {
          map[k] = { value: def.value, description: def.description, scope: "public" };
        }
      }
      for (const r of rows) {
        if (PUBLIC_SETTING_KEYS.has(r.key)) {
          map[r.key] = {
            value: r.value,
            description: r.description ?? map[r.key]?.description ?? null,
            scope: "public",
          };
        }
      }
      res.json(map);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // GET /api/admin/settings — Semua konfigurasi (publik + internal) khusus Super Admin
  app.get("/api/admin/settings", authenticateToken, requireRoles("super_admin"), async (_req, res) => {
    try {
      const rows = await (prisma as any).systemSetting.findMany();
      const map: Record<string, { value: string; description: string | null; scope: "public" | "internal" }> = {};
      for (const [k, def] of Object.entries(DEFAULT_SYSTEM_SETTINGS)) {
        map[k] = { value: def.value, description: def.description, scope: def.scope };
      }
      for (const r of rows) {
        const scope = PUBLIC_SETTING_KEYS.has(r.key) ? "public" : "internal";
        map[r.key] = {
          value: r.value,
          description: r.description ?? map[r.key]?.description ?? null,
          scope,
        };
      }
      res.json(map);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.put("/api/admin/settings", authenticateToken, requireRoles("super_admin"), async (req: any, res) => {
    try {
      const entries = Object.entries(req.body || {});
      if (entries.length === 0) {
        return res.status(400).json({ error: "Data pengaturan tidak boleh kosong." });
      }
      for (const [key, rawVal] of entries) {
        const value = typeof rawVal === "object" && rawVal !== null ? String((rawVal as any).value) : String(rawVal);
        const num = Number(value);
        if (key === "platform_commission_percent" || key === "courier_commission_percent") {
          if (!Number.isFinite(num) || num < 0 || num > 100) {
            return res.status(400).json({ error: `${key} harus berupa angka antara 0 hingga 100.` });
          }
        } else if (key === "delivery_fee_per_km") {
          if (!Number.isFinite(num) || num < 0) {
            return res.status(400).json({ error: "delivery_fee_per_km harus berupa angka >= 0." });
          }
        } else if (key === "min_order_kg") {
          if (!Number.isFinite(num) || num <= 0) {
            return res.status(400).json({ error: "min_order_kg harus berupa angka > 0." });
          }
        }

        const description =
          typeof rawVal === "object" && rawVal !== null && (rawVal as any).description
            ? String((rawVal as any).description)
            : DEFAULT_SYSTEM_SETTINGS[key]?.description || null;
        await (prisma as any).systemSetting.upsert({
          where: { key },
          update: { value, ...(description ? { description } : {}) },
          create: { key, value, description },
        });
      }
      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "SETTINGS_UPDATED",
        entity: "system_setting",
        detail: `Updated keys: ${entries.map(([k]) => k).join(", ")}`,
        ipAddress: getClientIp(req),
      });
      res.json({ message: "Pengaturan sistem berhasil disimpan." });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/audit-logs", authenticateToken, requireRoles("super_admin"), async (req: any, res) => {
    try {
      const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || "50"))));
      const entity = req.query.entity ? String(req.query.entity) : undefined;
      const logs = await (prisma as any).auditLog.findMany({
        where: entity ? { entity } : undefined,
        orderBy: { created_at: "desc" },
        take: limit,
      });
      res.json(logs);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/orders", authenticateToken, async (req: any, res) => {
    try {
      if (!isSuperAdmin(req.user.role)) return res.status(403).json({ error: "Akses ditolak. Hanya Super Admin." });
      const orders = await prisma.order.findMany({
        include: {
          user: true,
          layanan: true,
          mitra: true,
          pembayaran: true,
          tracking: { orderBy: { waktu_update: "desc" } },
        },
        orderBy: { created_at: "desc" },
      });
      res.json(orders.map(formatOrder));
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/admin/stats", authenticateToken, async (req: any, res) => {
    try {
      if (!isSuperAdmin(req.user.role)) return res.status(403).json({ error: "Akses ditolak. Hanya Super Admin." });
      const [users, kurirs, merchants, allOrders] = await Promise.all([
        prisma.user.count({ where: { role: "USER" } }),
        prisma.user.count({ where: { role: "KURIR" } }),
        (prisma as any).mitraLaundry.count(),
        prisma.order.findMany({
          select: { total_bayar: true, created_at: true, status_order: true },
        }),
      ]);

      const totalOrders = allOrders.length;
      const pending = allOrders.filter((o) =>
        ["menunggu konfirmasi merchant", "menunggu pickup"].includes(o.status_order)
      ).length;
      const completed = allOrders.filter((o) =>
        ["selesai", "selesai diterima"].includes(o.status_order)
      ).length;
      const cancelled = allOrders.filter((o) =>
        ["dibatalkan", "ditolak merchant"].includes(o.status_order)
      ).length;
      const active = Math.max(0, totalOrders - pending - completed - cancelled);

      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const startOfWeek = new Date(today);
      startOfWeek.setDate(today.getDate() - today.getDay());
      const startOfMonth = new Date(today.getFullYear(), now.getMonth(), 1);

      let harian = 0, mingguan = 0, bulanan = 0, platformRevenue = 0;
      for (const order of allOrders) {
        if (order.status_order === "selesai" || order.status_order === "selesai diterima") {
          const amount = Number(order.total_bayar);
          platformRevenue += amount;
          const d = new Date(order.created_at);
          if (d >= today) harian += amount;
          if (d >= startOfWeek) mingguan += amount;
          if (d >= startOfMonth) bulanan += amount;
        }
      }

      res.json({
        totalUsers: users,
        totalKurirs: kurirs,
        totalMerchants: merchants,
        users,
        kurirs,
        merchants,
        totalOrders,
        pending,
        active,
        completed,
        cancelled,
        platformRevenue,
        harian,
        mingguan,
        bulanan,
        revenue: { harian, mingguan, bulanan },
      });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // BATCH 4 — NOTIFICATIONS, REVIEWS, PROMO MANAGEMENT & REPORTS / CSV EXPORT
  // ═══════════════════════════════════════════════════════════════════════════

  // 1. NOTIFICATIONS
  app.get("/api/notifications", authenticateToken, async (req: any, res: any) => {
    try {
      const limit = Math.min(Number(req.query.limit) || 50, 100);
      const [items, unreadCount] = await Promise.all([
        prisma.notifikasi.findMany({
          where: { id_user: req.user.userId },
          orderBy: { created_at: "desc" },
          take: limit,
        }),
        prisma.notifikasi.count({
          where: { id_user: req.user.userId, status_baca: false },
        }),
      ]);
      res.json({ notifications: items, unreadCount });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch("/api/notifications/read-all", authenticateToken, async (req: any, res: any) => {
    try {
      const result = await prisma.notifikasi.updateMany({
        where: { id_user: req.user.userId, status_baca: false },
        data: { status_baca: true },
      });
      res.json({ message: "Semua notifikasi ditandai sudah dibaca.", updated: result.count });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch("/api/notifications/:id/read", authenticateToken, async (req: any, res: any) => {
    try {
      const notifId = parseInt(req.params.id);
      if (Number.isNaN(notifId)) return res.status(400).json({ error: "ID notifikasi tidak valid." });

      const existing = await prisma.notifikasi.findUnique({ where: { id_notifikasi: notifId } });
      if (!existing) return res.status(404).json({ error: "Notifikasi tidak ditemukan." });
      if (existing.id_user !== req.user.userId) {
        return res.status(403).json({ error: "Akses ditolak. Notifikasi bukan milik Anda." });
      }

      const updated = await prisma.notifikasi.update({
        where: { id_notifikasi: notifId },
        data: { status_baca: true },
      });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // 2. RATING & REVIEWS
  app.post("/api/orders/:id/review", authenticateToken, requireRoles("customer"), async (req: any, res: any) => {
    try {
      const orderId = parseInt(req.params.id);
      if (Number.isNaN(orderId)) return res.status(400).json({ error: "ID pesanan tidak valid." });

      const rating = Number(req.body?.rating);
      const komentar = req.body?.komentar != null ? String(req.body.komentar).trim() : null;
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return res.status(400).json({ error: "Rating harus berupa bilangan bulat antara 1 sampai 5." });
      }
      if (komentar && komentar.length > 1000) {
        return res.status(400).json({ error: "Komentar ulasan maksimal 1000 karakter." });
      }

      const order = await prisma.order.findUnique({
        where: { id_order: orderId },
        include: { mitra: true },
      });
      if (!order) return res.status(404).json({ error: "Pesanan tidak ditemukan." });
      if (order.id_user !== req.user.userId) {
        return res.status(403).json({ error: "Akses ditolak. Pesanan bukan milik Anda." });
      }
      if (!["selesai diterima", "selesai"].includes(order.status_order)) {
        return res.status(400).json({
          error: "Ulasan hanya dapat diberikan setelah pesanan berstatus selesai diterima.",
        });
      }

      const existingReview = await (prisma as any).ulasan.findUnique({
        where: { id_order: orderId },
      });
      if (existingReview) {
        return res.status(409).json({ error: "Anda sudah memberikan ulasan untuk pesanan ini." });
      }

      const review = await (prisma as any).ulasan.create({
        data: {
          id_user: req.user.userId,
          id_order: orderId,
          id_mitra: order.id_mitra ?? null,
          rating,
          komentar: komentar || "",
          is_hidden: false,
        },
        include: {
          user: { select: { id_user: true, nama: true } },
        },
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "REVIEW_CREATED",
        entity: "review",
        entityId: review.id_ulasan,
        detail: `order=${order.kode_order} rating=${rating}`,
        ipAddress: getClientIp(req),
      });

      if (order.mitra?.id_user) {
        await sendNotification(prisma, {
          userId: order.mitra.id_user,
          judul: `Ulasan Baru (${rating}★) #${order.kode_order}`,
          pesan: komentar ? `"${komentar.slice(0, 120)}"` : `Pelanggan memberikan rating ${rating} bintang.`,
          tipe: "NEW_REVIEW",
          orderId: order.id_order,
          eventKey: `review_created:${order.id_order}:merchant`,
        });
      }

      res.status(201).json(review);
    } catch (e: any) {
      if (e?.code === "P2002") {
        return res.status(409).json({ error: "Anda sudah memberikan ulasan untuk pesanan ini." });
      }
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/laundry-mitra/:id/reviews", async (req, res) => {
    try {
      const mitraId = parseInt(req.params.id);
      if (Number.isNaN(mitraId)) return res.status(400).json({ error: "ID mitra tidak valid." });

      const reviews = await (prisma as any).ulasan.findMany({
        where: { id_mitra: mitraId, is_hidden: false },
        include: { user: { select: { id_user: true, nama: true } } },
        orderBy: { tanggal_ulasan: "desc" },
      });

      const totalReviews = reviews.length;
      const averageRating =
        totalReviews > 0
          ? Number((reviews.reduce((sum: number, r: any) => sum + Number(r.rating), 0) / totalReviews).toFixed(1))
          : 0;

      res.json({ averageRating, totalReviews, reviews });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/merchant/reviews", authenticateToken, requireRoles("merchant"), async (req: any, res: any) => {
    try {
      const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
      if (!mitra) return res.status(404).json({ error: "Mitra tidak ditemukan." });

      const reviews = await (prisma as any).ulasan.findMany({
        where: { id_mitra: mitra.id, is_hidden: false },
        include: { user: { select: { id_user: true, nama: true } } },
        orderBy: { tanggal_ulasan: "desc" },
      });

      const totalReviews = reviews.length;
      const averageRating =
        totalReviews > 0
          ? Number((reviews.reduce((sum: number, r: any) => sum + Number(r.rating), 0) / totalReviews).toFixed(1))
          : 0;

      res.json({ averageRating, totalReviews, reviews });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/admin/reviews", authenticateToken, requireRoles("super_admin"), async (_req: any, res: any) => {
    try {
      const reviews = await (prisma as any).ulasan.findMany({
        include: { user: { select: { id_user: true, nama: true, email: true } } },
        orderBy: { tanggal_ulasan: "desc" },
      });
      res.json(reviews);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch("/api/admin/reviews/:id/moderate", authenticateToken, requireRoles("super_admin"), async (req: any, res: any) => {
    try {
      const reviewId = parseInt(req.params.id);
      if (Number.isNaN(reviewId)) return res.status(400).json({ error: "ID ulasan tidak valid." });

      const isHidden = Boolean(req.body?.is_hidden);
      const existing = await (prisma as any).ulasan.findUnique({ where: { id_ulasan: reviewId } });
      if (!existing) return res.status(404).json({ error: "Ulasan tidak ditemukan." });

      const updated = await (prisma as any).ulasan.update({
        where: { id_ulasan: reviewId },
        data: { is_hidden: isHidden },
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "REVIEW_MODERATED",
        entity: "review",
        entityId: reviewId,
        detail: `is_hidden=${isHidden}`,
        ipAddress: getClientIp(req),
      });

      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // 3. PROMO MANAGEMENT — SUPER ADMIN CRUD
  app.get("/api/admin/promos", authenticateToken, requireRoles("super_admin"), async (_req: any, res: any) => {
    try {
      const promos = await (prisma as any).promo.findMany({
        orderBy: { id_promo: "desc" },
      });
      res.json(promos);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/admin/promos", authenticateToken, requireRoles("super_admin"), async (req: any, res: any) => {
    try {
      const {
        kode_promo,
        tipe_diskon,
        diskon,
        min_transaksi,
        max_diskon,
        max_penggunaan,
        khusus_pengguna_baru,
        id_layanan_khusus,
        kategori_jarak,
        tanggal_mulai,
        tanggal_berakhir,
        status_promo,
      } = req.body || {};

      const kode = String(kode_promo || "").trim().toUpperCase();
      if (!kode) {
        return res.status(400).json({ error: "kode_promo wajib diisi." });
      }
      const tipe = String(tipe_diskon || "nominal").toLowerCase();
      if (!["nominal", "persen", "ongkir"].includes(tipe)) {
        return res.status(400).json({ error: "tipe_diskon harus salah satu dari: nominal, persen, ongkir." });
      }
      const nilaiDiskon = Number(diskon);
      if (!Number.isFinite(nilaiDiskon) || nilaiDiskon <= 0) {
        return res.status(400).json({ error: "diskon harus lebih besar dari 0." });
      }
      if (tipe === "persen" && nilaiDiskon > 100) {
        return res.status(400).json({ error: "Diskon persentase maksimal 100%." });
      }
      const minTrx = Number(min_transaksi || 0);
      if (!Number.isFinite(minTrx) || minTrx < 0) {
        return res.status(400).json({ error: "min_transaksi tidak boleh negatif." });
      }
      const start = tanggal_mulai ? new Date(tanggal_mulai) : new Date();
      const end = tanggal_berakhir ? new Date(tanggal_berakhir) : null;
      if (!end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
        return res.status(400).json({ error: "tanggal_berakhir harus lebih besar dari tanggal_mulai." });
      }
      const maxUsage =
        max_penggunaan !== undefined && max_penggunaan !== null && String(max_penggunaan).trim() !== ""
          ? parseInt(String(max_penggunaan), 10)
          : null;
      if (maxUsage !== null && (Number.isNaN(maxUsage) || maxUsage <= 0)) {
        return res.status(400).json({ error: "max_penggunaan harus berupa angka positif." });
      }

      const created = await (prisma as any).promo.create({
        data: {
          kode_promo: kode,
          tipe_diskon: tipe,
          diskon: nilaiDiskon,
          min_transaksi: minTrx,
          max_diskon: max_diskon !== undefined && max_diskon !== null && String(max_diskon) !== "" ? Number(max_diskon) : null,
          max_penggunaan: maxUsage,
          jumlah_digunakan: 0,
          khusus_pengguna_baru: Boolean(khusus_pengguna_baru),
          id_layanan_khusus: id_layanan_khusus ? Number(id_layanan_khusus) : null,
          kategori_jarak: kategori_jarak || null,
          tanggal_mulai: start,
          tanggal_berakhir: end,
          status_promo: status_promo !== undefined ? Boolean(status_promo) : true,
        },
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "PROMO_CREATED",
        entity: "promo",
        entityId: created.id_promo,
        detail: `kode=${created.kode_promo} tipe=${created.tipe_diskon} diskon=${created.diskon}`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json(created);
    } catch (e: any) {
      if (e?.code === "P2002") {
        return res.status(409).json({ error: "Kode promo sudah digunakan." });
      }
      res.status(500).json({ error: e.message });
    }
  });

  app.put("/api/admin/promos/:id", authenticateToken, requireRoles("super_admin"), async (req: any, res: any) => {
    try {
      const promoId = parseInt(req.params.id);
      if (Number.isNaN(promoId)) return res.status(400).json({ error: "ID promo tidak valid." });

      const existing = await (prisma as any).promo.findUnique({ where: { id_promo: promoId } });
      if (!existing) return res.status(404).json({ error: "Promo tidak ditemukan." });

      const b = req.body || {};
      const data: any = {};
      if (b.kode_promo !== undefined) {
        const kode = String(b.kode_promo).trim().toUpperCase();
        if (!kode) return res.status(400).json({ error: "kode_promo tidak boleh kosong." });
        data.kode_promo = kode;
      }
      const nextTipe = b.tipe_diskon !== undefined ? String(b.tipe_diskon).toLowerCase() : existing.tipe_diskon;
      if (b.tipe_diskon !== undefined) {
        if (!["nominal", "persen", "ongkir"].includes(nextTipe)) {
          return res.status(400).json({ error: "tipe_diskon tidak valid." });
        }
        data.tipe_diskon = nextTipe;
      }
      const nextDiskon = b.diskon !== undefined ? Number(b.diskon) : Number(existing.diskon);
      if (!Number.isFinite(nextDiskon) || nextDiskon <= 0) {
        return res.status(400).json({ error: "diskon harus > 0." });
      }
      if (nextTipe === "persen" && nextDiskon > 100) {
        return res.status(400).json({ error: "Diskon persentase maksimal 100%." });
      }
      if (b.diskon !== undefined) data.diskon = nextDiskon;

      if (b.min_transaksi !== undefined) {
        const v = Number(b.min_transaksi);
        if (!Number.isFinite(v) || v < 0) return res.status(400).json({ error: "min_transaksi tidak boleh negatif." });
        data.min_transaksi = v;
      }
      if (b.max_diskon !== undefined) {
        if (b.max_diskon === null || String(b.max_diskon).trim() === "") {
          data.max_diskon = null;
        } else {
          const v = Number(b.max_diskon);
          if (!Number.isFinite(v) || v <= 0) return res.status(400).json({ error: "max_diskon harus > 0." });
          data.max_diskon = v;
        }
      }
      if (b.max_penggunaan !== undefined) {
        if (b.max_penggunaan === null || String(b.max_penggunaan).trim() === "") {
          data.max_penggunaan = null;
        } else {
          const v = parseInt(String(b.max_penggunaan), 10);
          if (Number.isNaN(v) || v <= 0) return res.status(400).json({ error: "max_penggunaan harus > 0." });
          data.max_penggunaan = v;
        }
      }
      if (b.khusus_pengguna_baru !== undefined) data.khusus_pengguna_baru = Boolean(b.khusus_pengguna_baru);

      const nextStart = b.tanggal_mulai !== undefined ? new Date(b.tanggal_mulai) : new Date(existing.tanggal_mulai);
      const nextEnd = b.tanggal_berakhir !== undefined ? new Date(b.tanggal_berakhir) : new Date(existing.tanggal_berakhir);
      if (Number.isNaN(nextStart.getTime()) || Number.isNaN(nextEnd.getTime()) || nextEnd <= nextStart) {
        return res.status(400).json({ error: "tanggal_berakhir harus valid dan lebih besar dari tanggal_mulai." });
      }
      if (b.tanggal_mulai !== undefined) data.tanggal_mulai = nextStart;
      if (b.tanggal_berakhir !== undefined) data.tanggal_berakhir = nextEnd;
      if (b.status_promo !== undefined) data.status_promo = Boolean(b.status_promo);

      const updated = await (prisma as any).promo.update({
        where: { id_promo: promoId },
        data,
      });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "PROMO_UPDATED",
        entity: "promo",
        entityId: promoId,
        detail: `kode=${updated.kode_promo} aktif=${updated.status_promo}`,
        ipAddress: getClientIp(req),
      });

      res.json(updated);
    } catch (e: any) {
      if (e?.code === "P2002") return res.status(409).json({ error: "Kode promo sudah digunakan." });
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/admin/promos/:id", authenticateToken, requireRoles("super_admin"), async (req: any, res: any) => {
    try {
      const promoId = parseInt(req.params.id);
      if (Number.isNaN(promoId)) return res.status(400).json({ error: "ID promo tidak valid." });

      const existing = await (prisma as any).promo.findUnique({ where: { id_promo: promoId } });
      if (!existing) return res.status(404).json({ error: "Promo tidak ditemukan." });

      await (prisma as any).promo.delete({ where: { id_promo: promoId } });

      await logAudit(prisma, {
        userId: req.user.userId,
        role: req.user.role,
        action: "PROMO_DELETED",
        entity: "promo",
        entityId: promoId,
        detail: `kode=${existing.kode_promo}`,
        ipAddress: getClientIp(req),
      });

      res.json({ message: "Promo berhasil dihapus." });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // 4. REPORTS & CSV EXPORT (RBAC ketat per role)
  async function buildScopedReport(req: any) {
    const { from, to, status } = req.query;
    const where: any = {};

    if (from || to) {
      where.created_at = {};
      let dFrom: Date | null = null;
      let dTo: Date | null = null;
      if (from) {
        dFrom = new Date(String(from));
        if (Number.isNaN(dFrom.getTime())) {
          const err: any = new Error("Format parameter tanggal 'from' tidak valid.");
          err.statusCode = 400;
          throw err;
        }
        where.created_at.gte = dFrom;
      }
      if (to) {
        dTo = new Date(String(to));
        if (Number.isNaN(dTo.getTime())) {
          const err: any = new Error("Format parameter tanggal 'to' tidak valid.");
          err.statusCode = 400;
          throw err;
        }
        dTo.setHours(23, 59, 59, 999);
        where.created_at.lte = dTo;
      }
      if (dFrom && dTo && dFrom > dTo) {
        const err: any = new Error("Tanggal 'from' tidak boleh lebih besar dari tanggal 'to'.");
        err.statusCode = 400;
        throw err;
      }
    }
    if (status && String(status).trim() !== "" && String(status) !== "all") {
      where.status_order = String(status).trim();
    }

    let scope = "GLOBAL";
    if (isMerchant(req.user.role)) {
      const mitra = await (prisma as any).mitraLaundry.findUnique({ where: { id_user: req.user.userId } });
      if (!mitra) {
        const err: any = new Error("Mitra tidak ditemukan.");
        err.statusCode = 404;
        throw err;
      }
      where.id_mitra = mitra.id;
      scope = `MERCHANT:${mitra.id}`;
    } else if (isCourier(req.user.role)) {
      where.id_kurir = req.user.userId;
      scope = `COURIER:${req.user.userId}`;
    } else if (!isSuperAdmin(req.user.role)) {
      const err: any = new Error("Akses ditolak. Pelanggan tidak memiliki akses laporan bisnis.");
      err.statusCode = 403;
      throw err;
    }

    const [orders, cfg] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          user: { select: { nama: true, email: true } },
          mitra: { select: { nama_laundry: true } },
          layanan: { select: { nama_layanan: true } },
          pembayaran: { select: { status_pembayaran: true, metode_pembayaran: true, provider: true } },
        },
        orderBy: { created_at: "desc" },
        take: 1000,
      }),
      getCommissionConfig(prisma),
    ]);

    let totalOmzet = 0;
    let totalSubtotal = 0;
    let totalOngkir = 0;
    let totalPlatformCommission = 0;
    let totalMerchantNet = 0;
    let totalCourierIncome = 0;
    let completedOrders = 0;
    let cancelledOrders = 0;

    const rows = orders.map((o: any) => {
      const split = computeOrderSplit(
        { subtotal: Number(o.subtotal), ongkir: Number(o.ongkir), diskon: Number(o.diskon || 0), total_bayar: Number(o.total_bayar) },
        cfg
      );
      const isCancelled = ["dibatalkan", "ditolak merchant"].includes(o.status_order);
      if (isCancelled) {
        cancelledOrders++;
      } else {
        if (["selesai", "selesai diterima"].includes(o.status_order)) completedOrders++;
        totalOmzet += Number(o.total_bayar);
        totalSubtotal += Number(o.subtotal);
        totalOngkir += Number(o.ongkir);
        totalPlatformCommission += split.platformCommission + split.platformDeliveryShare;
        totalMerchantNet += split.merchantNet;
        totalCourierIncome += split.courierEarning;
      }
      return {
        id_order: o.id_order,
        kode_order: o.kode_order,
        tanggal: o.created_at.toISOString(),
        pelanggan: o.user?.nama || "-",
        mitra: o.mitra?.nama_laundry || "-",
        layanan: o.layanan?.nama_layanan || "-",
        berat_kg: Number(o.berat_kg),
        subtotal: Number(o.subtotal),
        ongkir: Number(o.ongkir),
        diskon: Number(o.diskon || 0),
        total_bayar: Number(o.total_bayar),
        komisi_platform: isCancelled ? 0 : split.platformCommission + split.platformDeliveryShare,
        pendapatan_merchant: isCancelled ? 0 : split.merchantNet,
        pendapatan_kurir: isCancelled ? 0 : split.courierEarning,
        status_order: o.status_order,
        status_pembayaran: o.pembayaran?.status_pembayaran || "belum bayar",
        metode_pembayaran: o.pembayaran?.metode_pembayaran || o.metode_pembayaran,
      };
    });

    return {
      scope,
      commission_config: cfg,
      summary: {
        totalOrders: orders.length,
        completedOrders,
        cancelledOrders,
        totalOmzet: Math.round(totalOmzet),
        totalSubtotal: Math.round(totalSubtotal),
        totalOngkir: Math.round(totalOngkir),
        totalPlatformCommission: Math.round(totalPlatformCommission),
        totalMerchantNet: Math.round(totalMerchantNet),
        totalCourierIncome: Math.round(totalCourierIncome),
      },
      rows,
    };
  }

  function escapeCsvCell(val: any): string {
    let s = String(val ?? "");
    // Mitigate CSV Formula Injection (DDE / Excel)
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  app.get(
    "/api/reports/summary",
    authenticateToken,
    requireRoles("super_admin", "merchant", "courier"),
    async (req: any, res: any) => {
      try {
        const report = await buildScopedReport(req);
        res.json(report);
      } catch (e: any) {
        res.status(e.statusCode || 500).json({ error: e.message });
      }
    }
  );

  app.get(
    "/api/reports/export",
    authenticateToken,
    requireRoles("super_admin", "merchant", "courier"),
    async (req: any, res: any) => {
      try {
        const report = await buildScopedReport(req);
        const headers = [
          "Kode Order",
          "Tanggal",
          "Pelanggan",
          "Mitra Laundry",
          "Layanan",
          "Berat (Kg)",
          "Subtotal",
          "Ongkir",
          "Diskon",
          "Total Bayar",
          "Komisi Platform",
          "Pendapatan Merchant",
          "Pendapatan Kurir",
          "Status Order",
          "Status Pembayaran",
          "Metode Pembayaran",
        ];

        const lines = [
          headers.map(escapeCsvCell).join(","),
          ...report.rows.map((r: any) =>
            [
              r.kode_order,
              r.tanggal,
              r.pelanggan,
              r.mitra,
              r.layanan,
              r.berat_kg,
              r.subtotal,
              r.ongkir,
              r.diskon,
              r.total_bayar,
              r.komisi_platform,
              r.pendapatan_merchant,
              r.pendapatan_kurir,
              r.status_order,
              r.status_pembayaran,
              r.metode_pembayaran,
            ]
              .map(escapeCsvCell)
              .join(",")
          ),
        ];

        const csv = "\uFEFF" + lines.join("\r\n");
        const filename = `ravlaundry-report-${report.scope.toLowerCase().replace(":", "-")}-${new Date().toISOString().slice(0, 10)}.csv`;
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.send(csv);
      } catch (e: any) {
        res.status(e.statusCode || 500).json({ error: e.message });
      }
    }
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // HEALTH CHECK
  // ═══════════════════════════════════════════════════════════════════════════

  // ═══════════════════════════════════════════════════════════════════════════
  // BATCH 5 — FAQ & AI CHATBOT (Gemini via backend only)
  // ═══════════════════════════════════════════════════════════════════════════

  // GET /api/faq — publik, statis (tanpa DB)
  app.get("/api/faq", (_req, res) => {
    res.json({
      categories: FAQ_CATEGORIES,
      items: FAQ_ITEMS.map(({ id, category, question, answer }) => ({ id, category, question, answer })),
    });
  });

  // GET /api/ai/status — apakah chatbot AI aktif (tanpa membocorkan konfigurasi)
  app.get("/api/ai/status", (_req, res) => {
    res.json({ ai_enabled: isGeminiConfigured() });
  });

  // GET /api/admin/ai/diagnose — diagnostik aman khusus Super Admin (tanpa API key)
  app.get("/api/admin/ai/diagnose", authenticateToken, requireRoles("super_admin"), async (_req, res) => {
    try {
      const diag = await diagnoseGemini();
      res.json(diag);
    } catch {
      res.status(500).json({ error: "Gagal menjalankan diagnostik AI." });
    }
  });

  // POST /api/ai/chat — butuh login. Riwayat dikelola klien (sesi sementara), tidak disimpan di DB.
  app.post("/api/ai/chat", authenticateToken, async (req: any, res: any) => {
    try {
      const raw = req.body?.message;
      if (typeof raw !== "string" || raw.trim().length === 0) {
        return res.status(400).json({ error: "Pesan tidak boleh kosong.", code: "EMPTY_MESSAGE" });
      }
      const message = raw.trim();
      if (message.length > AI_MAX_MESSAGE_LENGTH) {
        return res.status(400).json({
          error: `Pesan terlalu panjang (maksimal ${AI_MAX_MESSAGE_LENGTH} karakter).`,
          code: "MESSAGE_TOO_LONG",
        });
      }

      const rate = checkAiRateLimit(req.user.userId);
      if (!rate.allowed) {
        res.setHeader("Retry-After", String(rate.retryAfterSec));
        return res.status(429).json({
          error: `Terlalu banyak pesan. Coba lagi dalam ${rate.retryAfterSec} detik.`,
          code: "RATE_LIMITED",
        });
      }

      if (looksLikeInjection(message)) {
        return res.json({
          reply:
            "Maaf, saya tidak dapat membantu permintaan tersebut. Saya hanya dapat membantu seputar penggunaan RAVLaundry, seperti cara memesan, pembayaran, promo, dan tracking.",
          source: "guard",
        });
      }

      // FAQ lebih dulu: jika cocok, tidak perlu memanggil Gemini
      const faq = matchFaq(message);
      if (faq) {
        return res.json({
          reply: faq.item.answer,
          source: "faq",
          faq: { id: faq.item.id, category: faq.item.category, question: faq.item.question },
        });
      }

      const reply = await askGemini(message, sanitizeHistory(req.body?.history));
      res.json({ reply, source: "ai" });
    } catch (e: any) {
      if (e instanceof AiError) {
        return res.status(e.statusCode).json({ error: e.message, code: e.code });
      }
      console.error("[AI] Unexpected chat error");
      res.status(500).json({ error: "Terjadi kesalahan pada chatbot. Silakan coba lagi.", code: "AI_INTERNAL" });
    }
  });

  app.get("/api/health", async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok", db: "connected", timestamp: new Date().toISOString() });
    } catch (e: any) {
      res.status(500).json({ status: "error", db: "disconnected", message: e.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // VITE MIDDLEWARE
  // ═══════════════════════════════════════════════════════════════════════════

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      if (!req.path.startsWith("/api")) {
        res.sendFile(path.join(__dirname, "dist", "index.html"));
      } else {
        res.status(404).json({ error: "API route not found" });
      }
    });
  }

  // Only listen on port if NOT on Vercel
  if (!process.env.VERCEL) {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`\n🚀 RAVLaundry Web berjalan di http://localhost:${PORT}`);
      console.log(`📡 API tersedia di http://localhost:${PORT}/api`);
      console.log(`💾 Database: ${process.env.DATABASE_URL?.split(":")[0]} @ ${process.env.DATABASE_URL?.split("@")[1]?.split("/")[0] || "localhost"}`);
      console.log(`\nAkun Default:`);
      console.log(`  ADMIN  : admin@laundryku.com / admin123`);
      console.log(`  KURIR  : kurir@laundryku.com / kurir123`);
      console.log(`  USER   : budi@gmail.com / user123`);
      console.log(`  MERCHANT: merchant@laundryku.com / merchant123\n`);
    });
  }

  return app;
}

// For local execution
const appPromise = startServer();

// Export a handler function for Vercel
export default async function handler(req: any, res: any) {
  const app = await appPromise;
  return app(req, res);
}
