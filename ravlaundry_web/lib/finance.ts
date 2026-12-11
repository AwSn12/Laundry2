import type { PrismaClient } from "@prisma/client";

export interface CommissionConfig {
  platformCommissionPercent: number;
  courierCommissionPercent: number;
}

export interface OrderFinancialSplit {
  customerPaid: number;
  subtotal: number;
  ongkir: number;
  diskon: number;
  platformCommission: number;
  merchantNet: number;
  courierEarning: number;
  platformDeliveryShare: number;
  platformCommissionPercent: number;
  courierCommissionPercent: number;
}

export async function getCommissionConfig(prisma: PrismaClient): Promise<CommissionConfig> {
  const rows = await (prisma as any).systemSetting.findMany({
    where: {
      key: { in: ["platform_commission_percent", "courier_commission_percent"] },
    },
  });
  const map = new Map<string, number>();
  for (const r of rows) {
    const v = Number(r.value);
    if (Number.isFinite(v) && v >= 0 && v <= 100) {
      map.set(r.key, v);
    }
  }
  return {
    platformCommissionPercent: map.get("platform_commission_percent") ?? 10,
    courierCommissionPercent: map.get("courier_commission_percent") ?? 80,
  };
}

/**
 * Pembagian uang eksplisit dan konsisten secara matematis:
 * - merchantNet + platformCommission === subtotal
 * - courierEarning + platformDeliveryShare === ongkir
 */
export function computeOrderSplit(order: any, cfg: CommissionConfig): OrderFinancialSplit {
  const subtotal = Math.max(0, Math.round(Number(order.subtotal || 0)));
  const ongkir = Math.max(0, Math.round(Number(order.ongkir || 0)));
  const diskon = Math.max(0, Math.round(Number(order.diskon || 0)));
  const customerPaid = Math.max(0, Math.round(Number(order.total_bayar || 0)));

  const platformCommission = Math.round((subtotal * cfg.platformCommissionPercent) / 100);
  const merchantNet = Math.max(0, subtotal - platformCommission);
  const courierEarning = Math.round((ongkir * cfg.courierCommissionPercent) / 100);
  const platformDeliveryShare = Math.max(0, ongkir - courierEarning);

  return {
    customerPaid,
    subtotal,
    ongkir,
    diskon,
    platformCommission,
    merchantNet,
    courierEarning,
    platformDeliveryShare,
    platformCommissionPercent: cfg.platformCommissionPercent,
    courierCommissionPercent: cfg.courierCommissionPercent,
  };
}

async function ensureWallet(tx: any, ownerType: string, ownerId: number) {
  return tx.wallet.upsert({
    where: { owner_type_owner_id: { owner_type: ownerType, owner_id: ownerId } },
    update: {},
    create: {
      owner_type: ownerType,
      owner_id: ownerId,
      saldo_tersedia: 0,
      saldo_tertahan: 0,
      total_pendapatan: 0,
      total_komisi: 0,
      total_dicairkan: 0,
    },
  });
}

async function createLedgerIfAbsent(tx: any, data: {
  reference_key: string;
  id_order?: number | null;
  id_payout?: number | null;
  owner_type: string;
  owner_id: number;
  category: string;
  direction: "CREDIT" | "DEBIT";
  amount: number;
  balance_bucket: string;
  status: string;
  description?: string;
}): Promise<boolean> {
  const existing = await tx.ledgerEntry.findUnique({
    where: { reference_key: data.reference_key },
  });
  if (existing) return false;
  await tx.ledgerEntry.create({ data });
  return true;
}

/**
 * Dipanggil saat pembayaran digital dikonfirmasi LUNAS (settlement/capture valid dari Midtrans).
 * Dana merchant masuk ke saldo TERTAHAN sampai pesanan berstatus 'selesai diterima'.
 */
export async function recordPaymentSettlement(prisma: PrismaClient, orderId: number): Promise<void> {
  const cfg = await getCommissionConfig(prisma);

  await prisma.$transaction(async (tx: any) => {
    const order = await tx.order.findUnique({
      where: { id_order: orderId },
      include: { pembayaran: true },
    });
    if (!order) return;

    const split = computeOrderSplit(order, cfg);

    // 1. Catat uang masuk dari Customer
    await createLedgerIfAbsent(tx, {
      reference_key: `PAY_IN:order_${orderId}`,
      id_order: orderId,
      owner_type: "CUSTOMER",
      owner_id: order.id_user,
      category: "CUSTOMER_PAYMENT",
      direction: "CREDIT",
      amount: split.customerPaid,
      balance_bucket: "EXTERNAL",
      status: "POSTED",
      description: `Pembayaran order #${order.kode_order} terverifikasi lunas`,
    });

    // 2. Tahan pendapatan bersih Merchant di saldo_tertahan (belum boleh dicairkan sebelum selesai)
    if (order.id_mitra && split.merchantNet > 0) {
      const inserted = await createLedgerIfAbsent(tx, {
        reference_key: `MERCHANT_HOLD:order_${orderId}`,
        id_order: orderId,
        owner_type: "MERCHANT",
        owner_id: order.id_mitra,
        category: "MERCHANT_REVENUE_HOLD",
        direction: "CREDIT",
        amount: split.merchantNet,
        balance_bucket: "TERTAHAN",
        status: "TERTAHAN",
        description: `Dana tertahan order #${order.kode_order} (menunggu pesanan selesai)`,
      });
      if (inserted) {
        await ensureWallet(tx, "MERCHANT", order.id_mitra);
        await tx.wallet.update({
          where: { owner_type_owner_id: { owner_type: "MERCHANT", owner_id: order.id_mitra } },
          data: { saldo_tertahan: { increment: split.merchantNet } },
        });
      }
    }
  }, { maxWait: 10000, timeout: 25000 });

  // Jika order sudah selesai saat settlement tiba, langsung rilis saldo ke tersedia
  const fresh = await prisma.order.findUnique({
    where: { id_order: orderId },
    include: { pembayaran: true },
  });
  if (fresh && fresh.status_order === "selesai diterima") {
    await releaseOrderEarningsOnCompletion(prisma, orderId);
  }
}

/**
 * Dipanggil saat pesanan mencapai 'selesai diterima'.
 * Hanya merilis pendapatan jika pembayaran sudah LUNAS atau metode COD.
 */
export async function releaseOrderEarningsOnCompletion(prisma: PrismaClient, orderId: number): Promise<void> {
  const cfg = await getCommissionConfig(prisma);

  await prisma.$transaction(async (tx: any) => {
    const order = await tx.order.findUnique({
      where: { id_order: orderId },
      include: { pembayaran: true },
    });
    if (!order || order.status_order !== "selesai diterima") return;

    const isCod = String(order.metode_pembayaran || "").toUpperCase() === "BAYAR DI TEMPAT";
    const isPaid = order.pembayaran?.status_pembayaran === "lunas";
    if (!isCod && !isPaid) return;

    const split = computeOrderSplit(order, cfg);

    // 1. Rilis pendapatan Merchant ke saldo_tersedia
    if (order.id_mitra && split.merchantNet > 0) {
      const holdExists = await tx.ledgerEntry.findUnique({
        where: { reference_key: `MERCHANT_HOLD:order_${orderId}` },
      });
      const released = await createLedgerIfAbsent(tx, {
        reference_key: `MERCHANT_RELEASE:order_${orderId}`,
        id_order: orderId,
        owner_type: "MERCHANT",
        owner_id: order.id_mitra,
        category: "MERCHANT_REVENUE_RELEASE",
        direction: "CREDIT",
        amount: split.merchantNet,
        balance_bucket: "TERSEDIA",
        status: "TERSEDIA",
        description: `Pendapatan bersih order #${order.kode_order} (komisi ${split.platformCommissionPercent}%: Rp ${split.platformCommission})`,
      });
      if (released) {
        const w = await ensureWallet(tx, "MERCHANT", order.id_mitra);
        const deductHold = holdExists ? Math.min(Number(w.saldo_tertahan), split.merchantNet) : 0;
        await tx.wallet.update({
          where: { owner_type_owner_id: { owner_type: "MERCHANT", owner_id: order.id_mitra } },
          data: {
            saldo_tertahan: { decrement: deductHold },
            saldo_tersedia: { increment: split.merchantNet },
            total_pendapatan: { increment: split.merchantNet },
            total_komisi: { increment: split.platformCommission },
          },
        });
      }
    }

    // 2. Catat komisi platform ke Wallet PLATFORM (owner_id = 0)
    if (split.platformCommission > 0) {
      const commPosted = await createLedgerIfAbsent(tx, {
        reference_key: `PLATFORM_COMM:order_${orderId}`,
        id_order: orderId,
        owner_type: "PLATFORM",
        owner_id: 0,
        category: "PLATFORM_COMMISSION",
        direction: "CREDIT",
        amount: split.platformCommission,
        balance_bucket: "TERSEDIA",
        status: "TERSEDIA",
        description: `Komisi platform (${split.platformCommissionPercent}%) order #${order.kode_order}`,
      });
      if (commPosted) {
        await ensureWallet(tx, "PLATFORM", 0);
        await tx.wallet.update({
          where: { owner_type_owner_id: { owner_type: "PLATFORM", owner_id: 0 } },
          data: {
            saldo_tersedia: { increment: split.platformCommission },
            total_pendapatan: { increment: split.platformCommission },
            total_komisi: { increment: split.platformCommission },
          },
        });
      }
    }

    // 3. Catat pendapatan Courier ke saldo_tersedia
    if (order.id_kurir && split.courierEarning > 0) {
      const courierPosted = await createLedgerIfAbsent(tx, {
        reference_key: `COURIER_EARN:order_${orderId}`,
        id_order: orderId,
        owner_type: "COURIER",
        owner_id: order.id_kurir,
        category: "COURIER_REVENUE",
        direction: "CREDIT",
        amount: split.courierEarning,
        balance_bucket: "TERSEDIA",
        status: "TERSEDIA",
        description: `Pendapatan kurir (${split.courierCommissionPercent}% ongkir) order #${order.kode_order}`,
      });
      if (courierPosted) {
        await ensureWallet(tx, "COURIER", order.id_kurir);
        await tx.wallet.update({
          where: { owner_type_owner_id: { owner_type: "COURIER", owner_id: order.id_kurir } },
          data: {
            saldo_tersedia: { increment: split.courierEarning },
            total_pendapatan: { increment: split.courierEarning },
          },
        });
      }
    }

    // 4. Catat bagian ongkir untuk Platform (jika courierCommissionPercent < 100)
    if (split.platformDeliveryShare > 0) {
      const delivPosted = await createLedgerIfAbsent(tx, {
        reference_key: `PLATFORM_DELIV:order_${orderId}`,
        id_order: orderId,
        owner_type: "PLATFORM",
        owner_id: 0,
        category: "PLATFORM_DELIVERY_SHARE",
        direction: "CREDIT",
        amount: split.platformDeliveryShare,
        balance_bucket: "TERSEDIA",
        status: "TERSEDIA",
        description: `Porsi ongkir platform order #${order.kode_order}`,
      });
      if (delivPosted) {
        await ensureWallet(tx, "PLATFORM", 0);
        await tx.wallet.update({
          where: { owner_type_owner_id: { owner_type: "PLATFORM", owner_id: 0 } },
          data: {
            saldo_tersedia: { increment: split.platformDeliveryShare },
            total_pendapatan: { increment: split.platformDeliveryShare },
          },
        });
      }
    }
  }, { maxWait: 10000, timeout: 25000 });
}

/**
 * Pencatatan ledger reversal saat transaksi digital di-refund.
 */
export async function recordPaymentRefund(prisma: PrismaClient, orderId: number, reason?: string): Promise<void> {
  const cfg = await getCommissionConfig(prisma);

  await prisma.$transaction(async (tx: any) => {
    const order = await tx.order.findUnique({ where: { id_order: orderId } });
    if (!order) return;

    const split = computeOrderSplit(order, cfg);
    const reversed = await createLedgerIfAbsent(tx, {
      reference_key: `REFUND:order_${orderId}`,
      id_order: orderId,
      owner_type: "CUSTOMER",
      owner_id: order.id_user,
      category: "REFUND_REVERSAL",
      direction: "DEBIT",
      amount: split.customerPaid,
      balance_bucket: "EXTERNAL",
      status: "REFUNDED",
      description: reason || `Refund transaksi order #${order.kode_order}`,
    });
    if (!reversed) return;

    if (order.id_mitra && split.merchantNet > 0) {
      const holdExists = await tx.ledgerEntry.findUnique({
        where: { reference_key: `MERCHANT_HOLD:order_${orderId}` },
      });
      if (holdExists) {
        const w = await ensureWallet(tx, "MERCHANT", order.id_mitra);
        const deductHold = Math.min(Number(w.saldo_tertahan), split.merchantNet);
        if (deductHold > 0) {
          await tx.wallet.update({
            where: { owner_type_owner_id: { owner_type: "MERCHANT", owner_id: order.id_mitra } },
            data: { saldo_tertahan: { decrement: deductHold } },
          });
          await createLedgerIfAbsent(tx, {
            reference_key: `REFUND_MERCHANT:order_${orderId}`,
            id_order: orderId,
            owner_type: "MERCHANT",
            owner_id: order.id_mitra,
            category: "REFUND_REVERSAL",
            direction: "DEBIT",
            amount: deductHold,
            balance_bucket: "TERTAHAN",
            status: "REFUNDED",
            description: `Pembalikan dana tertahan karena refund order #${order.kode_order}`,
          });
        }
      }
    }
  });
}

/**
 * Pengajuan payout oleh Merchant atau Courier — atomik, cegah saldo negatif.
 */
export async function createPayoutRequest(
  prisma: PrismaClient,
  input: {
    ownerType: "MERCHANT" | "COURIER";
    ownerId: number;
    userId: number;
    jumlah: number;
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  }
) {
  const jumlah = Math.round(Number(input.jumlah));
  if (!Number.isFinite(jumlah) || jumlah <= 0) {
    throw Object.assign(new Error("Nominal pencairan harus lebih dari Rp 0."), { statusCode: 400 });
  }

  return prisma.$transaction(async (tx: any) => {
    const wallet = await ensureWallet(tx, input.ownerType, input.ownerId);
    if (Number(wallet.saldo_tersedia) < jumlah) {
      throw Object.assign(
        new Error(
          `Saldo tersedia tidak mencukupi (tersedia: Rp ${Math.round(Number(wallet.saldo_tersedia)).toLocaleString("id-ID")}).`
        ),
        { statusCode: 400 }
      );
    }

    // Atomic conditional decrement to prevent race condition & negative balance
    const upd = await tx.wallet.updateMany({
      where: {
        owner_type: input.ownerType,
        owner_id: input.ownerId,
        saldo_tersedia: { gte: jumlah },
      },
      data: {
        saldo_tersedia: { decrement: jumlah },
        saldo_tertahan: { increment: jumlah },
      },
    });
    if (upd.count === 0) {
      throw Object.assign(new Error("Saldo tersedia tidak mencukupi."), { statusCode: 400 });
    }

    const payout = await tx.payoutRequest.create({
      data: {
        owner_type: input.ownerType,
        owner_id: input.ownerId,
        id_user: input.userId,
        jumlah,
        bank_name: input.bankName.trim(),
        account_number: input.accountNumber.trim(),
        account_holder: input.accountHolder.trim(),
        status: "PENDING",
      },
    });

    await createLedgerIfAbsent(tx, {
      reference_key: `PAYOUT_HOLD:payout_${payout.id_payout}`,
      id_payout: payout.id_payout,
      owner_type: input.ownerType,
      owner_id: input.ownerId,
      category: "PAYOUT_HOLD",
      direction: "DEBIT",
      amount: jumlah,
      balance_bucket: "TERSEDIA",
      status: "PENDING",
      description: `Pengajuan pencairan #${payout.id_payout} ke ${payout.bank_name} (${payout.account_number})`,
    });

    return payout;
  }, { maxWait: 10000, timeout: 25000 });
}

/**
 * Persetujuan atau penolakan payout oleh Super Admin — atomik, cegah double processing (409).
 */
export async function processPayoutDecision(
  prisma: PrismaClient,
  input: {
    payoutId: number;
    adminId: number;
    decision: "APPROVED" | "REJECTED";
    transferReference?: string | null;
    catatanAdmin?: string | null;
  }
) {
  return prisma.$transaction(async (tx: any) => {
    const existing = await tx.payoutRequest.findUnique({
      where: { id_payout: input.payoutId },
    });
    if (!existing) {
      throw Object.assign(new Error("Pengajuan pencairan tidak ditemukan."), { statusCode: 404 });
    }
    if (existing.status !== "PENDING") {
      throw Object.assign(
        new Error(`Pengajuan pencairan #${input.payoutId} sudah diproses sebelumnya (${existing.status}).`),
        { statusCode: 409 }
      );
    }

    const updated = await tx.payoutRequest.updateMany({
      where: { id_payout: input.payoutId, status: "PENDING" },
      data: {
        status: input.decision,
        transfer_reference: input.transferReference ? String(input.transferReference).trim() : null,
        catatan_admin: input.catatanAdmin ? String(input.catatanAdmin).trim() : null,
        processed_by: input.adminId,
        processed_at: new Date(),
      },
    });
    if (updated.count === 0) {
      throw Object.assign(new Error("Pengajuan pencairan sudah diproses oleh admin lain."), { statusCode: 409 });
    }

    const w = await ensureWallet(tx, existing.owner_type, existing.owner_id);
    const amount = Number(existing.jumlah);
    const safeHoldDeduct = Math.min(Number(w.saldo_tertahan), amount);

    if (input.decision === "APPROVED") {
      await tx.wallet.update({
        where: { owner_type_owner_id: { owner_type: existing.owner_type, owner_id: existing.owner_id } },
        data: {
          saldo_tertahan: { decrement: safeHoldDeduct },
          total_dicairkan: { increment: amount },
        },
      });
      await createLedgerIfAbsent(tx, {
        reference_key: `PAYOUT_DISBURSED:payout_${existing.id_payout}`,
        id_payout: existing.id_payout,
        owner_type: existing.owner_type,
        owner_id: existing.owner_id,
        category: "PAYOUT_DISBURSED",
        direction: "DEBIT",
        amount,
        balance_bucket: "DICAIRKAN",
        status: "DICAIRKAN",
        description: `Pencairan #${existing.id_payout} disetujui (Ref: ${input.transferReference || "Manual"})`,
      });
    } else {
      await tx.wallet.update({
        where: { owner_type_owner_id: { owner_type: existing.owner_type, owner_id: existing.owner_id } },
        data: {
          saldo_tertahan: { decrement: safeHoldDeduct },
          saldo_tersedia: { increment: amount },
        },
      });
      await createLedgerIfAbsent(tx, {
        reference_key: `PAYOUT_REFUND:payout_${existing.id_payout}`,
        id_payout: existing.id_payout,
        owner_type: existing.owner_type,
        owner_id: existing.owner_id,
        category: "PAYOUT_REFUND",
        direction: "CREDIT",
        amount,
        balance_bucket: "TERSEDIA",
        status: "TERSEDIA",
        description: `Pencairan #${existing.id_payout} ditolak (${input.catatanAdmin || "dikembalikan ke saldo tersedia"})`,
      });
    }

    return tx.payoutRequest.findUnique({ where: { id_payout: input.payoutId } });
  }, { maxWait: 10000, timeout: 25000 });
}
