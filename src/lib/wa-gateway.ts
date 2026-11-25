// Klien HTTP untuk layanan wa-gateway (folder /wa-gateway): WhatsApp Web milik pemilik usaha,
// login dengan scan QR, satu sesi per organisasi. Gratis, tapi tidak resmi dari WhatsApp.
import "server-only";

export type GatewayState = "disconnected" | "connecting" | "qr" | "connected";
export interface GatewayStatus {
  state: GatewayState;
  qr?: string; // data URL gambar QR (hanya saat state = "qr")
  me?: string; // nomor WA yang tersambung
  queued?: number; // pesan yang masih antre di gateway
  error?: string;
}

export const isGatewayConfigured = () => Boolean(process.env.WA_GATEWAY_URL && process.env.WA_GATEWAY_TOKEN);

async function call<T>(path: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const base = process.env.WA_GATEWAY_URL?.replace(/\/$/, "");
  const token = process.env.WA_GATEWAY_TOKEN;
  if (!base || !token) throw new Error("WA_GATEWAY_URL / WA_GATEWAY_TOKEN belum diisi");
  const res = await fetch(base + path, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(init.timeoutMs ?? 10_000),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Gateway HTTP ${res.status}`);
  return data;
}

const sid = (orgId: string) => encodeURIComponent(orgId);

export async function gatewayStatus(orgId: string): Promise<GatewayStatus> {
  if (!isGatewayConfigured()) return { state: "disconnected", error: "Gateway belum dipasang" };
  try {
    return await call<GatewayStatus>(`/sessions/${sid(orgId)}`, { timeoutMs: 5_000 });
  } catch (e) {
    return { state: "disconnected", error: e instanceof Error ? e.message : String(e) };
  }
}

export const gatewayStart = (orgId: string) => call<GatewayStatus>(`/sessions/${sid(orgId)}/start`, { method: "POST" });
export const gatewayLogout = (orgId: string) => call<{ ok: true }>(`/sessions/${sid(orgId)}/logout`, { method: "POST" });

/**
 * Titip pesan ke antrean gateway. Gateway langsung menjawab (202) lalu mengirim di belakang layar
 * dengan jeda acak antar pesan, kemudian melapor hasilnya ke /api/wa/callback.
 */
export function gatewayEnqueue(orgId: string, msg: { messageId: string; to: string; text: string }) {
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return call<{ queued: number }>(`/sessions/${sid(orgId)}/messages`, {
    method: "POST",
    body: { ...msg, callbackUrl: `${appUrl}/api/wa/callback` },
  });
}
