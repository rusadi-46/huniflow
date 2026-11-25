// Uji API gateway dengan driver simulasi (tanpa WhatsApp sungguhan).
import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { after, before, test } from "node:test";

process.env.NODE_ENV = "test";
process.env.WA_FAKE = "1";
process.env.FAKE_QR_MS = "300";
process.env.SEND_MIN_DELAY_MS = "50";
process.env.SEND_MAX_DELAY_MS = "80";
process.env.WA_GATEWAY_TOKEN = "t".repeat(32);
process.env.SESSIONS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "wagw-"));

const results = [];
const cb = http.createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c));
  req.on("end", () => {
    results.push({ auth: req.headers.authorization, body: JSON.parse(b) });
    res.end("{}");
  });
});
let base, cbUrl, server;
before(async () => {
  await new Promise((r) => cb.listen(0, r));
  cbUrl = `http://127.0.0.1:${cb.address().port}`;
  process.env.APP_URL = cbUrl;
  ({ server } = await import("../server.mjs"));
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  cb.close();
});

const call = (p, { method = "GET", body, token = process.env.WA_GATEWAY_TOKEN } = {}) =>
  fetch(base + p, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("menolak token salah", async () => {
  assert.equal((await call("/health", { token: "salah" })).status, 401);
  assert.equal((await call("/health")).status, 200);
});

test("menolak kirim sebelum tersambung", async () => {
  const r = await call("/sessions/org1/messages", { method: "POST", body: { messageId: "m0", to: "6281234567890", text: "hai", callbackUrl: cbUrl + "/api/wa/callback" } });
  assert.equal(r.status, 409);
});

test("alur QR -> tersambung -> kirim massal -> callback", async () => {
  const st = await (await call("/sessions/org1/start", { method: "POST" })).json();
  assert.equal(st.state, "qr");
  assert.match(st.qr, /^data:image\/png;base64,/);
  await wait(400);
  const s2 = await (await call("/sessions/org1")).json();
  assert.equal(s2.state, "connected");

  const cbu = cbUrl + "/api/wa/callback";
  for (const [i, to] of ["6281234567890", "6281111111000", "6282222222222"].entries()) {
    const r = await call("/sessions/org1/messages", { method: "POST", body: { messageId: `m${i + 1}`, to, text: `Tagihan ${i}`, callbackUrl: cbu } });
    assert.equal(r.status, 202);
  }
  await wait(600);
  const byId = Object.fromEntries(results.map((x) => [x.body.messageId, x.body]));
  assert.equal(byId.m1.ok, true);
  assert.equal(byId.m2.ok, false); // nomor tidak terdaftar (simulasi)
  assert.equal(byId.m3.ok, true);
  assert.ok(results.every((x) => x.auth === `Bearer ${process.env.WA_GATEWAY_TOKEN}`));
});

test("validasi input & callback asing ditolak", async () => {
  assert.equal((await call("/sessions/../x")).status, 404);
  assert.equal((await call("/sessions/org1/messages", { method: "POST", body: { messageId: "x", to: "123", text: "a" } })).status, 400);
  assert.equal((await call("/sessions/org1/messages", { method: "POST", body: { messageId: "x", to: "6281234567890", text: "a", callbackUrl: "http://evil.example/x" } })).status, 400);
});

test("logout memutus sesi", async () => {
  assert.equal((await call("/sessions/org1/logout", { method: "POST" })).status, 200);
  assert.equal((await (await call("/sessions/org1")).json()).state, "disconnected");
});
