// Test alur content.js ekstensi dengan WhatsApp Web tiruan dan jam virtual.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../wa-extension/content.js', import.meta.url), 'utf8');
const JOB = { id: 7, attempt: 1000, phone: '628111111111', message: 'Halo' };

/** Satu "tab" yang baru dimuat. session dan local bisa dipakai ulang untuk meniru muat ulang halaman. */
function openTab({ job = null, server = () => ({ ok: true }), page = {}, local = {}, throttle = 0 } = {}) {
  const wa = { composer: null, dialogs: [], clicks: 0, send: '[data-icon="send"]', footer: [], onClick: () => { wa.composer = ''; }, ...page };
  const session = new Map(job ? [['wa_huniflow_job', JSON.stringify({ state: 'opening', ...job })]] : []);
  const storage = { wa_huniflow_enabled: true, ...local };
  const sent = [];
  let now = 0;
  let seq = 0;
  const timers = new Map();

  const button = { click: () => { wa.clicks++; wa.onClick(); } };
  const status = { textContent: '' };
  let toggle = null;
  const toggleButton = { style: {}, textContent: '', addEventListener: (_, fn) => { toggle = fn; } };

  const context = {
    setTimeout: (fn, ms = 0) => { timers.set(++seq, { at: now + Math.max(ms, throttle), fn }); return seq; },
    clearTimeout: (id) => timers.delete(id),
    Date: { now: () => now },
    location: { href: '' },
    sessionStorage: {
      getItem: (k) => session.get(k) ?? null,
      setItem: (k, v) => session.set(k, v),
      removeItem: (k) => session.delete(k),
    },
    chrome: {
      runtime: { sendMessage: (msg, cb) => { sent.push(structuredClone(msg)); cb(server(msg)); } },
      storage: {
        local: {
          get: (key, cb) => cb(key === null ? { ...storage } : { [key]: storage[key] }),
          set: (values, cb) => { Object.assign(storage, values); cb?.(); },
          remove: (key, cb) => { delete storage[key]; cb?.(); },
        },
      },
    },
    document: {
      documentElement: { appendChild: () => {} },
      createElement: () => ({ style: {}, querySelector: (s) => (s === '[data-s]' ? status : toggleButton) }),
      querySelector: (sel) => {
        if (sel === '#pane-side') return {};
        if (sel === 'footer [contenteditable="true"]') return wa.composer === null ? null : { get textContent() { return wa.composer; } };
        if (sel === 'footer ' + wa.send) return wa.composer === null ? null : { closest: () => button };
        if (sel.startsWith('[role="dialog"], ')) return wa.dialogs.length ? {} : null;
        return null;
      },
      querySelectorAll: (sel) => (sel.startsWith('footer ')
        ? wa.footer.map((attrs) => ({ getAttribute: (name) => attrs[name] ?? null }))
        : wa.dialogs.map((textContent) => ({ textContent }))),
    },
  };
  vm.runInNewContext(SOURCE, context);

  const flush = () => new Promise((r) => setImmediate(r));
  async function advance(seconds) {
    const target = now + seconds * 1000;
    await flush();
    for (;;) {
      const next = [...timers].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].fn();
      await flush();
    }
    now = target;
  }

  return {
    wa, storage, session, status, advance,
    toggle: () => toggle(),
    reports: () => sent.filter((m) => m.type === 'result').map((m) => m.payload),
    types: () => sent.map((m) => m.type),
    pending: () => Object.keys(storage).filter((k) => k.startsWith('wa_huniflow_report_')),
  };
}

for (const text of [
  'Phone number shared via url is invalid.OK',
  'Nomor telepon yang dibagikan melalui url tidak valid.Oke',
  "The phone number +62 811 isn't on WhatsApp.OK",
  'Nomor telepon +62 811 tidak terdaftar di WhatsApp.Oke',
]) {
  test('melaporkan no_wa untuk dialog: ' + text, async () => {
    const tab = openTab({ job: JOB, page: { dialogs: [text] } });
    await tab.advance(5);
    assert.deepEqual(tab.reports().map((r) => [r.id, r.attempt, r.status]), [[7, 1000, 'no_wa']]);
  });
}

test('menunggu dialog pemuatan yang lama, tidak memvonis tanpa WhatsApp', async () => {
  const tab = openTab({ job: JOB, page: { dialogs: ['Memulai chat'] } });
  await tab.advance(30);
  assert.equal(tab.reports().length, 0);

  tab.wa.dialogs = [];
  tab.wa.composer = 'Halo';
  await tab.advance(10);
  assert.deepEqual(tab.reports().map((r) => r.status), ['sent']);
  assert.equal(tab.wa.clicks, 1);
});

test('dialog tak dikenal sampai batas waktu dilaporkan tidak terverifikasi beserta teksnya', async () => {
  const tab = openTab({ job: JOB, page: { dialogs: ['Perbarui WhatsApp'] } });
  await tab.advance(100);
  const [report] = tab.reports();
  assert.equal(report.status, 'unknown');
  assert.match(report.error, /Perbarui WhatsApp/);
});

test('laporan yang gagal terkirim disimpan, dicoba lagi, dan menahan pesan berikutnya', async () => {
  let online = false;
  const server = (msg) => {
    if (msg.type === 'next') return { ok: true, job: null, reason: 'empty', retry_in: 30 };
    return online ? { ok: true, next_in: 5 } : { ok: false, error: 'Failed to fetch' };
  };
  const tab = openTab({ job: JOB, server, page: { composer: 'Halo' } });
  await tab.advance(70);
  assert.equal(tab.pending().length, 1);
  assert.ok(tab.reports().length >= 2);
  assert.ok(!tab.types().includes('next'));

  online = true;
  await tab.advance(40);
  assert.equal(tab.pending().length, 0);
  assert.equal(tab.reports().at(-1).status, 'sent');
  assert.ok(tab.types().includes('next'));
  assert.equal(tab.wa.clicks, 1);
});

test('laporan tertunda tetap dikirim setelah halaman dimuat ulang', async () => {
  const stored = { wa_huniflow_report_7: { id: 7, attempt: 1000, status: 'sent', error: null } };
  const tab = openTab({ local: stored, server: () => ({ ok: true, job: null, retry_in: 30 }) });
  await tab.advance(5);
  assert.deepEqual(tab.types().slice(0, 2), ['result', 'next']);
  assert.equal(tab.pending().length, 0);
});

test('laporan yang ditolak permanen dibuang agar antrean tidak tertahan', async () => {
  for (const rejection of [{ ok: false, status: 404, final: true, error: 'Pesan tidak ditemukan.' }, { ok: false, status: 422, error: 'HTTP 422' }]) {
    const tab = openTab({ job: JOB, page: { composer: 'Halo' }, server: (m) => (m.type === 'result' ? rejection : { ok: true, job: null }) });
    await tab.advance(60);
    assert.equal(tab.pending().length, 0);
    assert.equal(tab.reports().length, 1);
  }
});

test('error setelah menekan kirim dilaporkan tidak terverifikasi dan antrean lanjut', async () => {
  const tab = openTab({
    job: JOB, server: (m) => (m.type === 'next' ? { ok: true, job: null } : { ok: true, next_in: 5 }),
    page: { composer: 'Halo', onClick: () => { throw new Error('tombol hilang'); } },
  });
  await tab.advance(20);
  const [report] = tab.reports();
  assert.equal(report.status, 'unknown');
  assert.match(report.error, /tombol hilang/);
  assert.ok(tab.types().includes('next'));
});

test('error sebelum menekan kirim dilaporkan gagal', async () => {
  const tab = openTab({ job: JOB });
  Object.defineProperty(tab.wa, 'composer', { get() { throw new Error('halaman berubah'); } });
  await tab.advance(10);
  const [report] = tab.reports();
  assert.equal(report.status, 'failed');
  assert.match(report.error, /halaman berubah/);
});

test('Jeda lalu Mulai saat pengiriman berjalan tidak membuat klik kirim kedua', async () => {
  // WhatsApp Web mengosongkan kolom pesan beberapa saat setelah klik, bukan seketika
  const tab = openTab({ job: JOB, page: { onClick: () => {} } });
  await tab.advance(5); // menunggu chat terbuka
  tab.toggle();
  tab.toggle();
  await tab.advance(3);
  tab.wa.composer = 'Halo';
  await tab.advance(2);
  tab.wa.composer = '';
  await tab.advance(20);
  assert.equal(tab.wa.clicks, 1);
});

for (const send of ['[data-icon="send"]', '[data-icon="wds-ic-send-filled"]', '[data-testid="send"]', '[aria-label="Send"]', '[aria-label="Kirim"]']) {
  test('mengenali tombol kirim: ' + send, async () => {
    const tab = openTab({ job: JOB, page: { composer: 'Halo', send } });
    await tab.advance(10);
    assert.deepEqual(tab.reports().map((r) => r.status), ['sent']);
    assert.equal(tab.wa.clicks, 1);
  });
}

test('tombol kirim tak dikenal: error menyebut ikon dan label tombol yang ada', async () => {
  const footer = [{ 'data-icon': 'plus-rounded' }, { 'data-icon': 'ikon-baru' }, { 'aria-label': 'Kirim pesan' }];
  const tab = openTab({ job: JOB, page: { composer: 'Halo', send: '[data-icon="ikon-baru"]', footer } });
  await tab.advance(100);
  const [report] = tab.reports();
  assert.equal(report.status, 'failed');
  assert.match(report.error, /Tombol kirim tidak ditemukan.*plus-rounded, ikon-baru, Kirim pesan/);
  assert.equal(tab.wa.clicks, 0);
});

test('kolom pesan tidak muncul dilaporkan jelas', async () => {
  const tab = openTab({ job: JOB });
  await tab.advance(100);
  assert.match(tab.reports()[0].error, /Kolom pesan tidak ditemukan/);
});

test('tab diperlambat: chat yang sudah siap setelah batas waktu tetap dikirim', async () => {
  const tab = openTab({ job: JOB, throttle: 100_000 });
  await tab.advance(100); // pemeriksaan pertama: chat belum siap, timer berikutnya molor 100 detik
  tab.wa.composer = 'Halo';
  await tab.advance(400);
  assert.deepEqual(tab.reports().map((r) => r.status), ['sent']);
  assert.equal(tab.wa.clicks, 1);
});

test('chat yang baru siap setelah 75 detik tetap dikirim', async () => {
  const tab = openTab({ job: JOB });
  await tab.advance(75);
  tab.wa.composer = 'Halo';
  await tab.advance(10);
  assert.deepEqual(tab.reports().map((r) => r.status), ['sent']);
});
