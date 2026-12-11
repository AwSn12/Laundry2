import type { PrismaClient } from "@prisma/client";
import { normalizeRole } from "./rbac.js";

export interface AuditInput {
  userId?: number | null;
  role?: string | null;
  action: string;
  entity: string;
  entityId?: string | number | null;
  detail?: string | null;
  ipAddress?: string | null;
}

export async function logAudit(prisma: PrismaClient, input: AuditInput): Promise<void> {
  try {
    await (prisma as any).auditLog.create({
      data: {
        id_user: input.userId ?? null,
        role: normalizeRole(input.role) ?? input.role ?? null,
        action: input.action,
        entity: input.entity,
        entity_id: input.entityId != null ? String(input.entityId) : null,
        detail: input.detail ?? null,
        ip_address: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    // Audit log tidak boleh menggagalkan transaksi utama
    console.error("[AuditLog] gagal mencatat log:", err);
  }
}

export function getClientIp(req: any): string | null {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || req.ip || null;
}
