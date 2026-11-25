// HuniFlow WA Gateway — HTTP API kecil di atas WhatsApp Web.
//
// Semua endpoint wajib header: Authorization: Bearer <WA_GATEWAY_TOKEN>
//   GET  /health
//   GET  /sessions/:id              -> { state, qr?, me?, queued, error? }
//   POST /sessions/:id/start        -> mulai sesi (muncul QR jika belum login)
//   POST /sessions/:id/logout       -> putuskan & hapus kredensial
//   POST /sessions/:id/messages     -> { messageId, to, text, callbackUrl? }  (202, dikirim bertahap)
// Setelah tiap pesan diproses, gateway memanggil callback: POST { messageId, ok, error? }.
import { createHash, timingSafeEqual } from "node:crypto";
import http from "node:http";
import pino from "pino";
import { ID_RE, SessionManager } from "./sessions.mjs";

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? "0.0.0.0";
const TOKEN = process.env.WA_GATEWAY_TOKEN ?? "";
// Callback hanya boleh ke aplikasi HuniFlow sendiri (cegah gateway dipakai menembak URL lain).
const APP_URL = (process.env.APP_URL ?? "").replace(/\/$/, "");

if (TOKEN.length < 24) {
  console.error("WA_GATEWAY_TOKEN wajib diisi (minimal 24 karakter acak).");
  process.exit(1);
}

const logger = pino({ level: process.env.LOG_LEVEL ?? "warn" });

const sha = (s) => createHash("sha256").update(s).digest();
const authorized = (req) => {
  const h = req.headers.authorization ?? "";
  return timingSafeEqual(sha(h), sha(`Bearer ${TOKEN}`));
};

async function report(msg, result) {
  const url = msg.callbackUrl;
  if (!url) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: msg.messageId, ok: result.ok, error: result.error }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return;
    } catch {
      /* coba lagi */
    }
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  logger.error({ messageId: msg.messageId }, "callback gagal");
}

const manager = new SessionManager({ logger, onResult: (m, r) => void report(m, r) });

function send(res, code, body) {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readJson(req, limit = 64 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error("Body terlalu besar"), { status: 413 });
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw Object.assign(new Error("JSON tidak valid"), { status: 400 });
  }
}

export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    if (!authorized(req)) return send(res, 401, { error: "unauthorized" });
    if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true });

    const m = url.pathname.match(/^\/sessions\/([^/]+)(?:\/(start|logout|messages))?$/);
    if (!m) return send(res, 404, { error: "not found" });
    const id = decodeURIComponent(m[1]);
    if (!ID_RE.test(id)) return send(res, 400, { error: "session id tidak valid" });
    const action = m[2];

    if (req.method === "GET" && !action) {
      const s = manager.get(id);
      return send(res, 200, s ? await s.status() : { state: "disconnected", queued: 0 });
    }
    if (req.method !== "POST") return send(res, 405, { error: "method not allowed" });

    if (action === "start") {
      const s = manager.get(id, true);
      await s.start();
      return send(res, 200, await s.status());
    }
    if (action === "logout") {
      await manager.get(id)?.logout();
      return send(res, 200, { ok: true });
    }
    if (action === "messages") {
      const b = await readJson(req);
      const to = String(b.to ?? "").replace(/\D/g, "");
      const text = String(b.text ?? "");
      const messageId = String(b.messageId ?? "");
      const callbackUrl = b.callbackUrl ? String(b.callbackUrl) : "";
      if (!messageId || messageId.length > 100) return send(res, 400, { error: "messageId wajib" });
      if (!/^\d{8,15}$/.test(to)) return send(res, 400, { error: "nomor tujuan tidak valid" });
      if (!text || text.length > 4000) return send(res, 400, { error: "isi pesan kosong / terlalu panjang" });
      if (callbackUrl && APP_URL && !callbackUrl.startsWith(APP_URL + "/")) return send(res, 400, { error: "callbackUrl tidak diizinkan" });
      const s = manager.get(id);
      if (!s || s.state !== "connected") return send(res, 409, { error: "WhatsApp belum tersambung. Sambungkan di Pengaturan" });
      const queued = s.enqueue({ messageId, to, text, callbackUrl });
      return send(res, 202, { queued });
    }
    return send(res, 404, { error: "not found" });
  } catch (e) {
    logger.error({ err: String(e) }, "request error");
    return send(res, e.status ?? 500, { error: e.status ? e.message : "internal error" });
  }
});

if (process.env.NODE_ENV !== "test") {
  await manager.restore();
  server.listen(PORT, HOST, () => {
    console.log(`HuniFlow WA Gateway jalan di http://${HOST}:${PORT}${process.env.WA_FAKE === "1" ? " (mode simulasi)" : ""}`);
  });
}
