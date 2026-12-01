// Penghubung ke HuniFlow. Content script (di web.whatsapp.com) tidak memanggil API langsung supaya token
// tidak terbuka ke halaman WhatsApp dan tidak terkena batasan lintas-origin.
'use strict';

let configPromise = null;

function config() {
  configPromise = configPromise || fetch(chrome.runtime.getURL('config.json')).then((r) => r.json());
  return configPromise;
}

async function request(path, options) {
  const cfg = await config();
  const res = await fetch(cfg.baseUrl.replace(/\/$/, '') + '/api/wa-browser/' + path, {
    ...options,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-WA-Token': cfg.token },
  });
  let data = null;
  try { data = await res.json(); } catch { /* bukan JSON */ }
  if (!res.ok) {
    return { ok: false, status: res.status, final: Boolean(data && data.final), error: (data && data.error) || 'HTTP ' + res.status };
  }
  return data || { ok: false, error: 'Respons bukan JSON' };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  let task = null;
  if (msg && msg.type === 'next') {
    task = request('next', { method: 'GET' });
  } else if (msg && msg.type === 'result') {
    task = request('result', { method: 'POST', body: JSON.stringify(msg.payload) });
  }
  if (!task) { return false; }

  task.then(sendResponse).catch((e) => sendResponse({ ok: false, error: String(e && e.message || e) }));
  return true; // respons asinkron
});
