import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || "super-secret-laundry-key";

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
    kode_order: order.kode_order,
    berat_kg: Number(order.berat_kg),
    subtotal: Number(order.subtotal),
    ongkir: Number(order.ongkir),
    total_bayar: Number(order.total_bayar),
    alamat_pickup: order.alamat_pickup,
    alamat_delivery: order.alamat_delivery,
    tanggal_pickup: order.tanggal_pickup,
    jam_pickup: order.jam_pickup,
    catatan: order.catatan,
    status_order: order.status_order,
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
          status_pembayaran: order.pembayaran.status_pembayaran,
          jumlah: Number(order.pembayaran.jumlah),
        }
      : null,
  };
}

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;

  app.use(express.json());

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
      req.user = user;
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
      });
      if (!user) return res.status(401).json({ error: "Email/username atau password salah." });
      const validPassword = await bcrypt.compare(password, user.password);
      if (!validPassword) return res.status(401).json({ error: "Email/username atau password salah." });
      const token = jwt.sign({ userId: user.id_user, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
      res.json({
        token,
        user: { id: user.id_user, nama: user.nama, role: user.role, email: user.email },
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  };

  app.post("/api/auth/login", loginHandler);
  app.post("/api/login", loginHandler);

  // ═══════════════════════════════════════════════════════════════════════════
  // LAYANAN ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  // GET /api/layanan
  app.get("/api/layanan", async (req, res) => {
    try {
      const layanan = await prisma.layanan.findMany({ orderBy: { id_layanan: "asc" } });
      const mapped = layanan.map((l) => ({
        id_layanan: l.id_layanan,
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
        tracking: { orderBy: { waktu_update: "desc" as const } },
        pembayaran: true,
      };

      if (role === "ADMIN") {
        const orders = await prisma.order.findMany({
          include: includeOpts,
          orderBy: { created_at: "desc" },
        });
        return res.json(orders.map(formatOrder));
      }

      if (role === "KURIR") {
        const kurirStatuses = ["menunggu pickup", "dijemput kurir", "sedang dicuci", "sedang disetrika", "selesai", "diantar"];
        const orders = await prisma.order.findMany({
          where: { status_order: { in: kurirStatuses } },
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
  app.get("/api/admin/orders", authenticateToken, getOrdersHandler);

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
          tracking: { orderBy: { waktu_update: "desc" as const } },
          pembayaran: true,
        },
      });

      if (!order) return res.status(404).json({ error: "Order tidak ditemukan." });

      if (role === "USER" && order.id_user !== userId) {
        return res.status(403).json({ error: "Akses ditolak." });
      }

      res.json(formatOrder(order));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // POST /api/orders — Buat order baru
  app.post("/api/orders", authenticateToken, async (req: any, res) => {
    try {
      const { id_layanan, berat_kg, alamat_pickup, alamat_delivery, tanggal_pickup, jam_pickup, catatan, metode_pembayaran } = req.body;
      if (!id_layanan || !alamat_pickup || !alamat_delivery || !tanggal_pickup || !jam_pickup) {
        return res.status(400).json({ error: "Data order tidak lengkap." });
      }

      const berat = parseFloat(berat_kg) || 0;
      if (berat <= 0) {
        return res.status(400).json({ error: "Berat cucian harus lebih dari 0 Kg." });
      }

      const layanan = await prisma.layanan.findUnique({ where: { id_layanan: Number(id_layanan) } });
      if (!layanan) {
        return res.status(404).json({ error: "Layanan tidak ditemukan." });
      }

      const subtotal = berat * Number(layanan.harga_per_kg);
      const ongkir = 0;
      const total_bayar = subtotal + ongkir;

      let kode_order = generateKodeOrder();
      let attempts = 0;
      while (attempts < 5) {
        const existing = await prisma.order.findUnique({ where: { kode_order } });
        if (!existing) break;
        kode_order = generateKodeOrder();
        attempts++;
      }

      const order = await prisma.order.create({
        data: {
          id_user: req.user.userId,
          id_layanan: Number(id_layanan),
          kode_order,
          berat_kg: berat,
          subtotal,
          ongkir,
          total_bayar,
          alamat_pickup,
          alamat_delivery,
          tanggal_pickup: new Date(tanggal_pickup),
          jam_pickup,
          catatan: catatan || null,
          status_order: "menunggu pickup",
        },
        include: { layanan: true, tracking: true, user: true, pembayaran: true },
      });

      await prisma.pembayaran.create({
        data: {
          id_order: order.id_order,
          metode_pembayaran: metode_pembayaran || "BAYAR DI TEMPAT",
          jumlah: 0,
          status_pembayaran: "belum bayar",
        },
      });

      const tracking = await prisma.tracking.create({
        data: {
          id_order: order.id_order,
          status_tracking: "Order Dibuat",
          keterangan: "Pesanan Anda telah berhasil dibuat dan sedang menunggu kurir.",
        },
      });

      res.json(formatOrder({ ...order, tracking: [tracking] }));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // PATCH /api/orders/:id/status
  const updateOrderStatusHandler = async (req: any, res: any) => {
    try {
      const { id } = req.params;
      const { status_order, keterangan } = req.body;
      const { role } = req.user;

      if (role !== "ADMIN" && role !== "KURIR") {
        return res.status(403).json({ error: "Hanya Admin atau Kurir yang dapat mengubah status." });
      }
      if (!status_order) {
        return res.status(400).json({ error: "status_order wajib diisi." });
      }

      const orderId = parseInt(id);

      await prisma.order.update({
        where: { id_order: orderId },
        data: { status_order },
      });

      await prisma.tracking.create({
        data: {
          id_order: orderId,
          status_tracking: status_order,
          keterangan: keterangan || null,
        },
      });

      const updatedOrder = await prisma.order.findUnique({
        where: { id_order: orderId },
        include: {
          user: true,
          layanan: true,
          tracking: { orderBy: { waktu_update: "desc" } },
          pembayaran: true,
        },
      });

      res.json(formatOrder(updatedOrder));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  };

  app.patch("/api/orders/:id/status", authenticateToken, updateOrderStatusHandler);
  app.put("/api/orders/:id/status", authenticateToken, updateOrderStatusHandler);
  app.patch("/api/admin/orders/:id/status", authenticateToken, updateOrderStatusHandler);

  // ═══════════════════════════════════════════════════════════════════════════
  // ADMIN STATS ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  // GET /api/admin/stats — Statistik lengkap untuk admin
  app.get("/api/admin/stats", authenticateToken, async (req: any, res) => {
    try {
      if (req.user.role !== "ADMIN") {
        return res.status(403).json({ error: "Akses ditolak. Hanya Admin." });
      }

      const allOrders = await prisma.order.findMany({
        select: { status_order: true, total_bayar: true, created_at: true },
      });

      const totalOrders = allOrders.length;
      const pending = allOrders.filter((o) => o.status_order === "menunggu pickup").length;
      const completed = allOrders.filter((o) => o.status_order === "selesai diterima").length;
      const active = totalOrders - pending - completed;

      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const startOfWeek = new Date(today);
      startOfWeek.setDate(today.getDate() - today.getDay());
      const startOfMonth = new Date(today.getFullYear(), now.getMonth(), 1);

      const completedOrders = allOrders.filter((o) =>
        ["selesai", "selesai diterima"].includes(o.status_order)
      );

      let harian = 0, mingguan = 0, bulanan = 0;
      for (const order of completedOrders) {
        const d = new Date(order.created_at);
        if (d >= today) harian += Number(order.total_bayar);
        if (d >= startOfWeek) mingguan += Number(order.total_bayar);
        if (d >= startOfMonth) bulanan += Number(order.total_bayar);
      }

      res.json({
        totalOrders,
        pending,
        active,
        completed,
        revenue: { harian, mingguan, bulanan },
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/admin/stats/revenue (backward compat)
  app.get("/api/admin/stats/revenue", authenticateToken, async (req: any, res) => {
    try {
      if (req.user.role !== "ADMIN") {
        return res.status(403).json({ error: "Akses ditolak. Hanya Admin." });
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
          tracking: { orderBy: { waktu_update: "desc" } },
          pembayaran: true,
        },
      });
      if (!order) return res.status(404).json({ error: "Order tidak ditemukan." });
      res.json(formatOrder(order));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // KURIR LOKASI ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  app.post("/api/kurir/lokasi", authenticateToken, async (req: any, res) => {
    try {
      const { role, userId } = req.user;
      if (role !== "KURIR" && role !== "ADMIN") {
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
      const mitraList = await (prisma as any).mitraLaundry.findMany({
        orderBy: { id: "asc" },
      });
      const mapped = mitraList.map((m: any) => ({
        id: m.id,
        nama_laundry: m.nama_laundry,
        alamat: m.alamat,
        latitude: Number(m.latitude),
        longitude: Number(m.longitude),
        harga_per_kg: Number(m.harga_per_kg),
        status_aktif: m.status_aktif,
      }));
      res.json(mapped);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/laundry-mitra/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const mitra = await (prisma as any).mitraLaundry.findUnique({
        where: { id: parseInt(id) },
      });
      if (!mitra) return res.status(404).json({ error: "Mitra laundry tidak ditemukan." });
      res.json(mitra);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // PROMOS ROUTES
  // ═══════════════════════════════════════════════════════════════════════════

  app.get("/api/promos", async (req, res) => {
    try {
      const promos = await prisma.promo.findMany({
        where: { status_promo: true },
        orderBy: { tanggal_berakhir: "asc" },
      });
      res.json(promos);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // HEALTH CHECK
  // ═══════════════════════════════════════════════════════════════════════════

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
      console.log(`  USER   : budi@gmail.com / user123\n`);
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
