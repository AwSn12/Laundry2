import type { PrismaClient } from "@prisma/client";

export interface SendNotificationInput {
  userId: number;
  judul: string;
  pesan: string;
  tipe?: string;
  orderId?: number | null;
  eventKey?: string | null;
}

/**
 * Idempotent notification sender.
 * If `eventKey` already exists in `notifications.event_key`, it is skipped silently (P2002 / pre-check).
 * Never throws so notification errors never break primary order/payment transactions.
 */
export async function sendNotification(
  prisma: PrismaClient,
  input: SendNotificationInput
): Promise<{ created: boolean; id?: number }> {
  try {
    if (input.eventKey) {
      const existing = await prisma.notifikasi.findUnique({
        where: { event_key: input.eventKey },
        select: { id_notifikasi: true },
      });
      if (existing) {
        return { created: false, id: existing.id_notifikasi };
      }
    }

    const created = await prisma.notifikasi.create({
      data: {
        id_user: input.userId,
        judul: input.judul.slice(0, 180),
        pesan: input.pesan,
        tipe: input.tipe || "INFO",
        id_order: input.orderId ?? null,
        event_key: input.eventKey ?? null,
        status_baca: false,
      },
      select: { id_notifikasi: true },
    });

    return { created: true, id: created.id_notifikasi };
  } catch (err: any) {
    // P2002: Unique constraint failed on event_key (concurrent duplicate event)
    if (err?.code === "P2002") {
      return { created: false };
    }
    console.error("[Notifikasi] Failed to send notification:", err?.message || err);
    return { created: false };
  }
}

/**
 * Notify all active online couriers (or all active couriers if none online) about a new pickup/delivery task.
 */
export async function notifyAvailableCouriers(
  prisma: PrismaClient,
  params: {
    orderId: number;
    kodeOrder: string;
    status: string;
    judul: string;
    pesan: string;
  }
): Promise<void> {
  try {
    const couriers = await prisma.user.findMany({
      where: {
        role: { in: ["KURIR", "COURIER", "kurir", "courier"] },
        status_aktif: true,
      },
      select: { id_user: true, courier_online: true },
    });

    const onlineCouriers = couriers.filter((c) => c.courier_online);
    const targets = onlineCouriers.length > 0 ? onlineCouriers : couriers;

    await Promise.all(
      targets.map((c) =>
        sendNotification(prisma, {
          userId: c.id_user,
          judul: params.judul,
          pesan: params.pesan,
          tipe: "COURIER_TASK",
          orderId: params.orderId,
          eventKey: `courier_task:${params.orderId}:${params.status}:u${c.id_user}`,
        })
      )
    );
  } catch (err: any) {
    console.error("[Notifikasi] notifyAvailableCouriers error:", err?.message || err);
  }
}

/**
 * Notify all active Super Admins about platform events (e.g., payout requests).
 */
export async function notifySuperAdmins(
  prisma: PrismaClient,
  params: {
    judul: string;
    pesan: string;
    tipe?: string;
    orderId?: number | null;
    eventKeyPrefix: string;
  }
): Promise<void> {
  try {
    const admins = await prisma.user.findMany({
      where: {
        role: { in: ["ADMIN", "SUPER_ADMIN", "admin", "super_admin"] },
        status_aktif: true,
      },
      select: { id_user: true },
    });

    await Promise.all(
      admins.map((a) =>
        sendNotification(prisma, {
          userId: a.id_user,
          judul: params.judul,
          pesan: params.pesan,
          tipe: params.tipe || "ADMIN_ALERT",
          orderId: params.orderId ?? null,
          eventKey: `${params.eventKeyPrefix}:a${a.id_user}`,
        })
      )
    );
  } catch (err: any) {
    console.error("[Notifikasi] notifySuperAdmins error:", err?.message || err);
  }
}
