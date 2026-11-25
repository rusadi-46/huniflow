// Manajer sesi WhatsApp Web (satu sesi per usaha) + antrean kirim dengan jeda acak.
// Driver "baileys" = WhatsApp sungguhan (scan QR). Driver "fake" = simulasi untuk uji lokal (WA_FAKE=1).
import fs from "node:fs";
import path from "node:path";
import QRCode from "qrcode";

const env = (k, d) => process.env[k] ?? d;
const MIN_DELAY = Number(env("SEND_MIN_DELAY_MS", 4000));
const MAX_DELAY = Number(env("SEND_MAX_DELAY_MS", 9000));
const DAILY_LIMIT = Number(env("DAILY_LIMIT", 250));
const SESSIONS_DIR = path.resolve(env("SESSIONS_DIR", "./sessions"));

export const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

/** Driver WhatsApp sungguhan berbasis Baileys (WhatsApp Web multi-device). */
async function baileysDriver(id, events, logger) {
  const baileys = await import("baileys");
  const { default: makeWASocket, Browsers, DisconnectReason, fetchLatestBaileysVersion } = baileys;
  // Bukan React hook, hanya nama fungsi Baileys yang kebetulan diawali "use".
  const loadAuthState = baileys.useMultiFileAuthState;
  const dir = path.join(SESSIONS_DIR, id);
  let sock = null;
  let stopped = false;

  const connect = async () => {
    const { state, saveCreds } = await loadAuthState(dir);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
    sock = makeWASocket({
      auth: state,
      version,
      logger,
      browser: Browsers.ubuntu("HuniFlow"),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
    });
    sock.ev.on("creds.update", saveCreds);
    sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
      if (qr) events.qr(qr);
      if (connection === "open") events.open(String(sock.user?.id ?? "").split(":")[0].split("@")[0]);
      if (connection === "close") {
        const code = lastDisconnect?.error?.output?.statusCode;
        if (code === DisconnectReason.loggedOut) {
          fs.rmSync(dir, { recursive: true, force: true });
          events.closed("Logout dari HP (Perangkat tertaut dihapus)");
        } else if (!stopped) {
          events.connecting();
          setTimeout(() => connect().catch((e) => events.closed(String(e))), code === DisconnectReason.restartRequired ? 500 : 3000);
        }
      }
    });
  };
  await connect();

  return {
    async send(phone, text) {
      const jid = `${phone}@s.whatsapp.net`;
      const [r] = await sock.onWhatsApp(jid);
      if (!r?.exists) throw new Error("Nomor tidak terdaftar di WhatsApp");
      await sock.presenceSubscribe(r.jid).catch(() => {});
      await sock.sendPresenceUpdate("composing", r.jid).catch(() => {});
      await sleep(800 + Math.random() * 1500);
      await sock.sendPresenceUpdate("paused", r.jid).catch(() => {});
      await sock.sendMessage(r.jid, { text });
    },
    async logout() {
      stopped = true;
      await sock?.logout().catch(() => {});
      fs.rmSync(dir, { recursive: true, force: true });
    },
    stop() {
      stopped = true;
      sock?.end(undefined);
    },
  };
}

/** Driver simulasi: QR palsu 4 detik, lalu "tersambung". Pesan hanya dicetak ke log. */
async function fakeDriver(id, events) {
  events.qr(`huniflow-fake-qr-${id}-${Date.now()}`);
  const t = setTimeout(() => events.open("6280000000000"), Number(env("FAKE_QR_MS", 4000)));
  return {
    async send(phone, text) {
      if (phone.endsWith("000")) throw new Error("Nomor tidak terdaftar di WhatsApp (simulasi)");
      console.log(`[WA fake ${id}] -> ${phone}\n${text}\n`);
    },
    async logout() {
      clearTimeout(t);
    },
    stop() {
      clearTimeout(t);
    },
  };
}

class Session {
  constructor(id, { logger, onResult }) {
    this.id = id;
    this.logger = logger;
    this.onResult = onResult;
    this.state = "disconnected";
    this.qr = null;
    this.me = null;
    this.error = null;
    this.queue = [];
    this.working = false;
    this.sentToday = { day: today(), n: 0 };
    this.driver = null;
  }

  async start() {
    if (this.driver && this.state !== "disconnected") return;
    this.state = "connecting";
    this.error = null;
    const events = {
      qr: (qr) => {
        this.state = "qr";
        this.qr = qr;
      },
      open: (me) => {
        this.state = "connected";
        this.qr = null;
        this.me = me;
        this.work();
      },
      connecting: () => {
        this.state = "connecting";
      },
      closed: (reason) => {
        this.state = "disconnected";
        this.qr = null;
        this.me = null;
        this.error = reason;
        this.driver = null;
        this.failAll("WhatsApp terputus dari gateway");
      },
    };
    const make = process.env.WA_FAKE === "1" ? fakeDriver : baileysDriver;
    this.driver = await make(this.id, events, this.logger.child({ session: this.id }));
  }

  async status() {
    return {
      state: this.state,
      qr: this.state === "qr" && this.qr ? await QRCode.toDataURL(this.qr, { margin: 1, width: 320 }) : undefined,
      me: this.me ?? undefined,
      queued: this.queue.length,
      error: this.error ?? undefined,
    };
  }

  enqueue(msg) {
    this.queue.push(msg);
    this.work();
    return this.queue.length;
  }

  failAll(error) {
    const items = this.queue.splice(0);
    for (const m of items) this.onResult(m, { ok: false, error });
  }

  async work() {
    if (this.working) return;
    this.working = true;
    try {
      while (this.queue.length && this.state === "connected") {
        if (this.sentToday.day !== today()) this.sentToday = { day: today(), n: 0 };
        if (this.sentToday.n >= DAILY_LIMIT) {
          this.failAll(`Batas harian ${DAILY_LIMIT} pesan tercapai (demi keamanan nomor)`);
          break;
        }
        const m = this.queue.shift();
        try {
          await this.driver.send(m.to, m.text);
          this.sentToday.n++;
          this.onResult(m, { ok: true });
        } catch (e) {
          this.onResult(m, { ok: false, error: e instanceof Error ? e.message : String(e) });
        }
        if (this.queue.length) await sleep(MIN_DELAY + Math.random() * Math.max(0, MAX_DELAY - MIN_DELAY));
      }
    } finally {
      this.working = false;
    }
  }

  async logout() {
    this.failAll("WhatsApp diputus");
    await this.driver?.logout();
    this.driver = null;
    this.state = "disconnected";
    this.qr = null;
    this.me = null;
  }
}

export class SessionManager {
  constructor({ logger, onResult }) {
    this.logger = logger;
    this.onResult = onResult;
    this.sessions = new Map();
    fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  }

  get(id, create = false) {
    let s = this.sessions.get(id);
    if (!s && create) {
      s = new Session(id, { logger: this.logger, onResult: this.onResult });
      this.sessions.set(id, s);
    }
    return s;
  }

  /** Sambungkan ulang sesi yang sudah pernah login (folder kredensial ada) saat gateway dinyalakan. */
  async restore() {
    if (process.env.WA_FAKE === "1") return;
    for (const id of fs.readdirSync(SESSIONS_DIR)) {
      if (ID_RE.test(id) && fs.existsSync(path.join(SESSIONS_DIR, id, "creds.json"))) {
        await this.get(id, true).start().catch((e) => this.logger.error({ id, err: String(e) }, "restore gagal"));
      }
    }
  }
}
