export type CanonicalRole = "customer" | "merchant" | "courier" | "super_admin";

/**
 * Normalisasi role lama (USER, MERCHANT, KURIR, ADMIN) dan role target
 * (customer, merchant, courier, super_admin) agar migrasi 100% zero-downtime.
 */
export function normalizeRole(role?: string | null): CanonicalRole | null {
  if (!role) return null;
  const r = role.trim().toUpperCase();
  switch (r) {
    case "USER":
    case "CUSTOMER":
      return "customer";
    case "MERCHANT":
    case "ADMIN_LAUNDRY":
      return "merchant";
    case "KURIR":
    case "COURIER":
      return "courier";
    case "ADMIN":
    case "SUPER_ADMIN":
      return "super_admin";
    default:
      return null;
  }
}

export const isSuperAdmin = (role?: string | null) => normalizeRole(role) === "super_admin";
export const isMerchant = (role?: string | null) => normalizeRole(role) === "merchant";
export const isCourier = (role?: string | null) => normalizeRole(role) === "courier";
export const isCustomer = (role?: string | null) => normalizeRole(role) === "customer";

export function requireRoles(...allowed: CanonicalRole[]) {
  return (req: any, res: any, next: any) => {
    const canonical = normalizeRole(req.user?.role);
    if (!canonical || !allowed.includes(canonical)) {
      return res.status(403).json({
        error: "Akses ditolak. Peran Anda tidak memiliki izin untuk aksi ini.",
      });
    }
    req.user.roleKey = canonical;
    next();
  };
}

export const MERCHANT_ALLOWED_STATUSES = [
  "menunggu pickup",
  "ditolak merchant",
  "sedang dicuci",
  "sedang dikeringkan",
  "sedang disetrika",
  "siap dikirim",
];

export const KURIR_ALLOWED_STATUSES = [
  "dijemput kurir",
  "diterima laundry",
  "dalam pengantaran",
  "selesai diterima",
  "diantar",
  "selesai",
];

export const SUPER_ADMIN_ALLOWED_STATUSES = ["dibatalkan"];

export const CUSTOMER_CANCELLABLE_FROM = [
  "menunggu konfirmasi merchant",
  "menunggu pickup",
];

export const TERMINAL_ORDER_STATUSES = [
  "dibatalkan",
  "ditolak merchant",
  "selesai diterima",
];

/**
 * Hapus field sensitif (password) dan sertakan role_key standar.
 */
export function sanitizeUser(user: any) {
  if (!user) return null;
  const { password: _password, ...safe } = user;
  return {
    ...safe,
    id: safe.id_user,
    noTelp: safe.no_telp,
    statusAktif: safe.status_aktif,
    role_key: normalizeRole(safe.role),
  };
}
