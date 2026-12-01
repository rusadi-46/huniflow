// Berjalan di web.whatsapp.com. Alur: minta satu pesan ke HuniFlow -> buka chat lewat /send?phone&text ->
// tekan tombol kirim -> laporkan hasil -> tunggu jeda dari server -> ulangi. Hanya aktif setelah pengguna menekan "Mulai".
(() => {
  'use strict';

  const JOB_KEY = 'wa_huniflow_job';
  const ENABLED_KEY = 'wa_huniflow_enabled';
  const REPORT_PREFIX = 'wa_huniflow_report_';
  const DIALOG_SELECTOR = '[role="dialog"], [data-animate-modal-popup="true"]';
  // Penanda tombol kirim berbeda antar versi WhatsApp Web; dicoba berurutan.
  const SEND_SELECTORS = ['[data-icon="send"]', '[data-icon="wds-ic-send-filled"]', '[data-testid="send"]', '[aria-label="Send"]', '[aria-label="Kirim"]'];
  // Teks dialog yang berarti nomor tidak bisa dihubungi (Indonesia dan Inggris). Dialog lain tidak boleh divonis.
  const NO_WA_TEXT = /(url|tautan)[^.]{0,30}(invalid|tidak valid)|(isn['’]t|not) (registered )?on whatsapp|tidak (ada|terdaftar) di whatsapp|tidak menggunakan whatsapp/i;
  // Harus jauh di bawah 3 menit: setelah itu server menandai pesan yang diambil sebagai tidak dilaporkan.
  const CHAT_TIMEOUT_MS = 90000;
  let enabled = false;
  let running = false;
  let timer = null;
  let banner = null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (sel) => document.querySelector(sel);

  // ---- komunikasi ----
  function call(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (res) => {
          resolve(res || { ok: false, error: (chrome.runtime.lastError && chrome.runtime.lastError.message) || 'Tidak ada respons dari ekstensi' });
        });
      } catch (e) {
        resolve({ ok: false, error: String(e && e.message || e) });
      }
    });
  }

  // ---- penyimpanan ----
  const loadJob = () => { try { return JSON.parse(sessionStorage.getItem(JOB_KEY)); } catch { return null; } };
  const saveJob = (job) => sessionStorage.setItem(JOB_KEY, JSON.stringify(job));
  const clearJob = () => sessionStorage.removeItem(JOB_KEY);

  function loadEnabled() {
    return new Promise((resolve) => chrome.storage.local.get(ENABLED_KEY, (v) => resolve(Boolean(v && v[ENABLED_KEY]))));
  }
  const saveEnabled = (value) => chrome.storage.local.set({ [ENABLED_KEY]: value });

  // Hasil kirim disimpan sampai diterima HuniFlow, supaya tidak hilang saat jaringan atau server bermasalah.
  const pendingReports = () => new Promise((resolve) => chrome.storage.local.get(null, (all) => {
    resolve(Object.keys(all || {}).filter((k) => k.startsWith(REPORT_PREFIX)).map((k) => all[k]));
  }));
  const saveReport = (payload) => new Promise((resolve) => chrome.storage.local.set({ [REPORT_PREFIX + payload.id]: payload }, resolve));
  const removeReport = (id) => new Promise((resolve) => chrome.storage.local.remove(REPORT_PREFIX + id, resolve));

  // ---- elemen WhatsApp Web (bisa berubah saat WhatsApp memperbarui tampilannya) ----
  const loggedIn = () => Boolean($('#pane-side'));
  const composer = () => $('footer [contenteditable="true"]');
  const buttonOf = (el) => (el ? el.closest('button, [role="button"]') : null);
  function sendButton() {
    for (const sel of SEND_SELECTORS) {
      const button = buttonOf($('footer ' + sel));
      if (button) { return button; }
    }
    return null;
  }
  // Nama ikon dan label tombol di bawah chat (bukan isi chat), untuk melengkapi SEND_SELECTORS bila WhatsApp berubah.
  function footerHints() {
    const nodes = document.querySelectorAll('footer [data-icon], footer button[aria-label], footer [role="button"][aria-label]');
    return Array.from(nodes, (n) => n.getAttribute('data-icon') || n.getAttribute('aria-label')).filter(Boolean).join(', ').slice(0, 200);
  }
  function timeoutReason() {
    if (!loggedIn()) { return 'WhatsApp Web belum login.'; }
    const limit = CHAT_TIMEOUT_MS / 1000 + ' detik';
    if (!composer()) { return 'Chat tidak terbuka dalam ' + limit + '. Kolom pesan tidak ditemukan.'; }
    return 'Tombol kirim tidak ditemukan dalam ' + limit + '. Tombol yang ada: ' + (footerHints() || 'tidak terbaca');
  }
  const dialogText = () => Array.from(document.querySelectorAll(DIALOG_SELECTOR), (d) => d.textContent).join(' ').replace(/\s+/g, ' ').trim();
  const composerEmpty = () => { const c = composer(); return Boolean(c) && c.textContent.trim() === ''; };

  // ---- panel kecil ----
  function ensureBanner() {
    if (banner) { return; }
    banner = document.createElement('div');
    banner.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;background:#111b21;color:#e9edef;font:13px/1.4 system-ui,sans-serif;padding:8px 10px;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.4);max-width:320px';
    banner.innerHTML = '<div style="font-weight:600;margin-bottom:4px">Pengirim WhatsApp HuniFlow</div><div data-s></div><button data-b style="margin-top:6px;padding:4px 10px;border:0;border-radius:6px;cursor:pointer"></button>';
    banner.querySelector('[data-b]').addEventListener('click', toggle);
    document.documentElement.appendChild(banner);
  }

  function setStatus(text) {
    ensureBanner();
    banner.querySelector('[data-s]').textContent = text;
    const b = banner.querySelector('[data-b]');
    b.textContent = enabled ? '⏸ Jeda' : '▶ Mulai';
    b.style.background = enabled ? '#e9c46a' : '#25d366';
  }

  function toggle() {
    enabled = !enabled;
    saveEnabled(enabled);
    if (enabled) {
      setStatus('Memeriksa antrean…');
      schedule(1);
    } else {
      clearTimeout(timer);
      setStatus('Dijeda. Tekan Mulai untuk melanjutkan.');
    }
  }

  function schedule(seconds) {
    clearTimeout(timer);
    if (enabled) { timer = setTimeout(tick, Math.max(1, seconds) * 1000); }
  }

  const REASONS = {
    empty: 'Antrean kosong.',
    gap: 'Menunggu jeda antar pesan.',
    cap: 'Batas pesan harian tercapai.',
    paused: 'Dihentikan sementara karena beberapa pengiriman terakhir gagal atau nomornya tanpa WhatsApp. Periksa WhatsApp Web.',
  };

  // ---- alur utama ----
  async function tick() {
    // satu proses saja: Jeda lalu Mulai saat pengiriman berjalan tidak boleh memicu klik kirim kedua
    if (!enabled || running) { return; }
    running = true;
    try {
      await step();
    } catch (e) {
      await recover(e);
    } finally {
      running = false;
    }
  }

  // Kesalahan tak terduga tidak boleh menghentikan antrean diam-diam.
  async function recover(e) {
    const text = String((e && e.message) || e).slice(0, 200);
    try {
      const job = loadJob();
      if (job) {
        // setelah tombol kirim ditekan hasilnya tidak diketahui, jadi tidak boleh dianggap gagal biasa
        await report(job, job.state === 'clicked' ? 'unknown' : 'failed', 'Kesalahan ekstensi: ' + text);
        return;
      }
      setStatus('Kesalahan ekstensi: ' + text + '. Dicoba lagi sebentar lagi.');
    } catch {
      setStatus('Kesalahan ekstensi: ' + text + '. Muat ulang halaman bila berulang.');
    }
    schedule(30);
  }

  async function step() {
    const job = loadJob();
    if (job) { await processJob(job); return; }

    // pesan berikutnya tidak diambil sebelum semua hasil sebelumnya diterima HuniFlow
    const blocked = await flushReports();
    if (blocked !== null) {
      setStatus('Hasil kirim belum diterima HuniFlow: ' + blocked + '. Dicoba lagi.');
      schedule(30);
      return;
    }

    if (!loggedIn()) {
      setStatus('Menunggu WhatsApp Web login (scan QR bila diminta)…');
      schedule(5);
      return;
    }

    const res = await call({ type: 'next' });
    if (!res.ok) {
      setStatus('Tidak bisa terhubung ke HuniFlow: ' + res.error);
      schedule(60);
      return;
    }
    if (!res.job) {
      setStatus((REASONS[res.reason] || 'Tidak ada pesan.') + (res.queued ? ' Menunggu: ' + res.queued : ''));
      schedule(res.retry_in || 30);
      return;
    }

    setStatus('Membuka chat ' + res.job.phone + '…');
    saveJob({ id: res.job.id, attempt: res.job.attempt, phone: res.job.phone, message: res.job.message, state: 'opening' });
    location.href = 'https://web.whatsapp.com/send?phone=' + encodeURIComponent(res.job.phone) + '&text=' + encodeURIComponent(res.job.message);
  }

  async function waitForChat() {
    const t0 = Date.now();
    for (;;) {
      if (composer() && sendButton()) { return { state: 'ready' }; }
      // vonis "tanpa WhatsApp" hanya dari isi dialog; dialog lain (mis. pemuatan chat) ditunggu
      if (loggedIn() && !composer() && NO_WA_TEXT.test(dialogText())) { return { state: 'no_wa' }; }
      // Batas waktu dicek setelah halaman diperiksa: di tab latar belakang, sleep bisa molor jauh melewati batas.
      if (Date.now() - t0 >= CHAT_TIMEOUT_MS) { break; }
      await sleep(500);
    }
    const text = loggedIn() && !composer() ? dialogText() : '';
    return text ? { state: 'dialog', text } : { state: 'timeout' };
  }

  async function processJob(job) {
    // Halaman dimuat ulang setelah tombol kirim ditekan: jangan kirim lagi, minta pengguna memeriksa.
    if (job.state === 'clicked') {
      await report(job, 'unknown', 'Halaman dimuat ulang setelah menekan kirim.');
      return;
    }

    setStatus('Menunggu chat ' + job.phone + ' terbuka…');
    const chat = await waitForChat();
    if (chat.state === 'no_wa') { await report(job, 'no_wa'); return; }
    // teks dialog ikut dilaporkan agar pemilik bisa memeriksa dan pola NO_WA_TEXT bisa dilengkapi
    if (chat.state === 'dialog') { await report(job, 'unknown', 'Dialog tidak dikenal: ' + chat.text.slice(0, 200)); return; }
    if (chat.state === 'timeout') {
      await report(job, 'failed', timeoutReason());
      return;
    }
    if (composerEmpty()) { await report(job, 'failed', 'Kolom pesan kosong; teks tidak terisi dari tautan.'); return; }

    job.state = 'clicked';
    saveJob(job); // disimpan sebelum klik agar muat ulang tidak membuat kirim ganda
    sendButton().click();

    const t0 = Date.now();
    while (Date.now() - t0 < 15000 && !composerEmpty()) { await sleep(500); }
    if (!composerEmpty()) { await report(job, 'unknown', 'Kolom pesan masih terisi setelah menekan kirim.'); return; }

    await sleep(2000); // beri waktu WhatsApp Web menandai pesan
    await report(job, 'sent');
  }

  async function deliverReport(payload) {
    const res = await call({ type: 'result', payload });
    // "final" (pesan sudah tidak ada) dan 422 tidak akan pernah diterima: jangan menahan antrean selamanya
    const done = Boolean(res.ok || res.final || res.status === 422);
    if (done) { await removeReport(payload.id); }
    return { ...res, done };
  }

  // Kirim ulang hasil yang tertunda; kembalikan pesan error bila masih ada yang belum diterima.
  async function flushReports() {
    for (const payload of await pendingReports()) {
      const res = await deliverReport(payload);
      if (!res.done) { return res.error || 'tanpa keterangan'; }
    }
    return null;
  }

  async function report(job, status, error) {
    const payload = { id: job.id, attempt: job.attempt, status, error: error ? String(error).slice(0, 400) : null };
    await saveReport(payload); // disimpan sebelum job dihapus
    clearJob();
    const res = await deliverReport(payload);
    const label = { sent: 'terkirim', failed: 'gagal', no_wa: 'tidak ada WhatsApp', unknown: 'tidak terverifikasi' }[status];
    const note = res.ok ? '' : (res.done ? ' [laporan ditolak HuniFlow: ' : ' [laporan belum diterima, dicoba lagi: ') + res.error + ']';
    setStatus('Pesan ke ' + job.phone + ': ' + label + (error ? ' (' + error + ')' : '') + note);
    schedule(res.ok && res.next_in ? res.next_in : 30);
  }

  async function init() {
    enabled = await loadEnabled();
    setStatus(enabled ? 'Memeriksa antrean…' : 'Dijeda. Tekan Mulai untuk mengirim antrean.');
    schedule(3);
  }

  init();
})();
