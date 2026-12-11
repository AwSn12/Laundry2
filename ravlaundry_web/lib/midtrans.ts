import crypto from "node:crypto";

export interface MidtransConfig {
  isProduction: boolean;
  serverKey: string;
  clientKey: string;
  notificationUrl: string;
  snapBaseUrl: string;
  apiBaseUrl: string;
  snapJsUrl: string;
}

export function getMidtransConfig(): MidtransConfig {
  const isProduction = String(process.env.MIDTRANS_IS_PRODUCTION || "false").toLowerCase() === "true";
  const serverKey = (process.env.MIDTRANS_SERVER_KEY || "").trim();
  const clientKey = (process.env.MIDTRANS_CLIENT_KEY || "").trim();
  const notificationUrl = (process.env.MIDTRANS_NOTIFICATION_URL || "").trim();

  return {
    isProduction,
    serverKey,
    clientKey,
    notificationUrl,
    snapBaseUrl: isProduction
      ? "https://app.midtrans.com/snap/v1"
      : "https://app.sandbox.midtrans.com/snap/v1",
    apiBaseUrl: isProduction
      ? "https://api.midtrans.com/v2"
      : "https://api.sandbox.midtrans.com/v2",
    snapJsUrl: isProduction
      ? "https://app.midtrans.com/snap/snap.js"
      : "https://app.sandbox.midtrans.com/snap/snap.js",
  };
}

export function isMidtransConfigured(): boolean {
  const cfg = getMidtransConfig();
  return cfg.serverKey.length > 0 && cfg.clientKey.length > 0;
}

/**
 * Verifikasi signature webhook resmi Midtrans:
 * SHA512(order_id + status_code + gross_amount + serverKey)
 */
export function verifyMidtransSignature(params: {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
}): boolean {
  const cfg = getMidtransConfig();
  if (!cfg.serverKey) return false;

  const { order_id, status_code, gross_amount, signature_key } = params;
  if (!order_id || !status_code || !gross_amount || !signature_key) return false;

  const payload = `${order_id}${status_code}${gross_amount}${cfg.serverKey}`;
  const expected = crypto.createHash("sha512").update(payload).digest("hex");

  const sigBuf = Buffer.from(String(signature_key).toLowerCase(), "utf8");
  const expBuf = Buffer.from(expected.toLowerCase(), "utf8");
  if (sigBuf.length !== expBuf.length) return false;

  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function mapMidtransStatus(transactionStatus?: string | null, fraudStatus?: string | null): string {
  const st = String(transactionStatus || "").toLowerCase();
  const fraud = String(fraudStatus || "").toLowerCase();

  switch (st) {
    case "settlement":
      return "lunas";
    case "capture":
      return fraud === "challenge" ? "pending" : "lunas";
    case "pending":
      return "pending";
    case "expire":
      return "expired";
    case "cancel":
      return "dibatalkan";
    case "deny":
      return "gagal";
    case "refund":
    case "partial_refund":
      return "refund";
    default:
      return "pending";
  }
}

export interface SnapCreateInput {
  midtransOrderId: string;
  grossAmount: number;
  customer: {
    first_name: string;
    email: string;
    phone?: string;
  };
  itemDetails: Array<{
    id: string;
    price: number;
    quantity: number;
    name: string;
  }>;
}

export async function createSnapTransaction(input: SnapCreateInput): Promise<{
  token: string;
  redirect_url: string;
}> {
  const cfg = getMidtransConfig();
  if (!cfg.serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY belum dikonfigurasi di environment backend.");
  }

  const auth = Buffer.from(`${cfg.serverKey}:`).toString("base64");
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Basic ${auth}`,
  };
  if (cfg.notificationUrl) {
    headers["X-Override-Notification"] = cfg.notificationUrl;
  }

  const payload = {
    transaction_details: {
      order_id: input.midtransOrderId,
      gross_amount: Math.round(input.grossAmount),
    },
    customer_details: {
      first_name: input.customer.first_name.slice(0, 50),
      email: input.customer.email,
      ...(input.customer.phone ? { phone: input.customer.phone } : {}),
    },
    item_details: input.itemDetails,
  };

  const res = await fetch(`${cfg.snapBaseUrl}/transactions`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.token || !data?.redirect_url) {
    const msg = Array.isArray(data?.error_messages)
      ? data.error_messages.join("; ")
      : data?.status_message || `Midtrans Snap gagal (HTTP ${res.status})`;
    throw new Error(msg);
  }

  return {
    token: String(data.token),
    redirect_url: String(data.redirect_url),
  };
}

export async function fetchMidtransStatus(midtransOrderId: string): Promise<any> {
  const cfg = getMidtransConfig();
  if (!cfg.serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY belum dikonfigurasi di environment backend.");
  }

  const auth = Buffer.from(`${cfg.serverKey}:`).toString("base64");
  const res = await fetch(`${cfg.apiBaseUrl}/${encodeURIComponent(midtransOrderId)}/status`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${auth}`,
    },
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok && res.status !== 404) {
    throw new Error(data?.status_message || `Gagal memeriksa status Midtrans (HTTP ${res.status})`);
  }
  return data;
}
