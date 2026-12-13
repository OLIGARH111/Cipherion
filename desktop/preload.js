// Мост между встроенным интерфейсом и приложением: уведомления, счётчик непрочитанных
// и окно обновления внутри интерфейса.
const {ipcRenderer} = require('electron');

window.addEventListener('message', e => {
  if (e.source !== window || !e.data || typeof e.data.cipherionDesktop !== 'string') return;
  const {cipherionDesktop: type, detail} = e.data;
  if (type === 'message') ipcRenderer.send('desktop:message', detail);
  else if (type === 'call') ipcRenderer.send('desktop:call', detail);
  else if (type === 'unread') ipcRenderer.send('desktop:unread', detail?.count || 0);
});
ipcRenderer.on('desktop:open-chat', (_e, chat) => { location.hash = 'chat=' + encodeURIComponent(chat); });

// ——— окно обновления ———
const css = `
#cipherion-update{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:360px;max-width:calc(100vw - 40px);box-sizing:border-box;padding:18px 18px 16px;border-radius:20px;
 background:rgba(14,22,32,.94);color:#e9eef5;border:1px solid rgba(131,217,181,.25);box-shadow:0 20px 60px rgba(0,0,0,.45);backdrop-filter:blur(24px) saturate(1.4);
 font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;animation:cu-in .25s ease-out}
#cipherion-update h4{margin:0 0 4px;font-size:16px;font-weight:650}
#cipherion-update .cu-sub{color:#9ba7ba;font-size:13px;margin-bottom:10px}
#cipherion-update .cu-notes{max-height:180px;overflow:auto;white-space:pre-wrap;font-size:13px;color:#c9d3df;margin:0 0 12px;padding-right:4px}
#cipherion-update .cu-bar{height:6px;border-radius:3px;background:rgba(255,255,255,.1);overflow:hidden;margin:6px 0 12px}
#cipherion-update .cu-bar i{display:block;height:100%;width:0;background:var(--accent,#83d9b5);transition:width .2s}
#cipherion-update .cu-row{display:flex;gap:8px;justify-content:flex-end}
#cipherion-update button{border:0;border-radius:999px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer;background:rgba(255,255,255,.08);color:#e9eef5}
#cipherion-update button.cu-main{background:var(--accent,#83d9b5);color:#08130f}
#cipherion-update button:hover{filter:brightness(1.1)}
#cipherion-update .cu-x{position:absolute;top:10px;right:10px;padding:4px 9px;background:transparent;color:#9ba7ba}
@keyframes cu-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}`;
let box = null, skipped = null;
const mb = n => (n / 1048576).toFixed(1).replace('.', ',') + ' МБ';
function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
function ensure() {
  if (!document.body) return null;
  if (!document.getElementById('cipherion-update-style')) { const s = el('style'); s.id = 'cipherion-update-style'; s.textContent = css; document.head.append(s); }
  if (!box) { box = el('section'); box.id = 'cipherion-update'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Обновление Cipherion'); }
  if (!box.isConnected) document.body.append(box);
  box.replaceChildren();
  const x = el('button', 'cu-x', '✕'); x.title = 'Закрыть'; x.onclick = close; box.append(x);
  return box;
}
function close() { box?.remove(); }
function buttons(...list) { const row = el('div', 'cu-row'); for (const [label, fn, main] of list) { const b = el('button', main ? 'cu-main' : '', label); b.onclick = fn; row.append(b); } return row; }
function render(state) {
  if (!state) return;
  const r = state.release;
  if (state.status === 'available') {
    if (!state.manual && skipped === r.version) return;
    const b = ensure(); if (!b) return;
    b.append(el('h4', '', 'Доступно обновление'), el('div', 'cu-sub', `Cipherion ${r.version}${r.size ? ' · ' + mb(r.size) : ''}`));
    if (r.notes) b.append(el('div', 'cu-notes', r.notes));
    b.append(buttons(['Позже', () => { skipped = r.version; ipcRenderer.invoke('desktop:skip-update', r.version); close(); }], ['Обновить', () => ipcRenderer.invoke('desktop:download-update'), true]));
  } else if (state.status === 'downloading') {
    const b = box?.isConnected ? box : ensure(); if (!b) return;
    let bar = b.querySelector('.cu-bar i');
    if (!bar) { ensure(); b.append(el('h4', '', 'Загрузка обновления'), el('div', 'cu-sub cu-progress', '')); const wrap = el('div', 'cu-bar'); bar = el('i'); wrap.append(bar); b.append(wrap); }
    const pct = state.total ? Math.min(100, Math.round(state.received / state.total * 100)) : 0;
    bar.style.width = pct + '%';
    b.querySelector('.cu-progress').textContent = state.total ? `${mb(state.received)} из ${mb(state.total)} · ${pct}%` : mb(state.received);
  } else if (state.status === 'ready') {
    const b = ensure(); if (!b) return;
    b.append(el('h4', '', 'Обновление готово'), el('div', 'cu-sub', `Cipherion ${r.version} установится и сразу запустится снова. Это займёт несколько секунд.`));
    b.append(buttons(['Позже', close], ['Перезапустить', () => ipcRenderer.invoke('desktop:install-update'), true]));
  } else if (state.status === 'latest' && state.manual) {
    const b = ensure(); if (!b) return;
    b.append(el('h4', '', 'У вас последняя версия'), el('div', 'cu-sub', `Cipherion ${state.current}`), buttons(['Хорошо', close, true]));
    setTimeout(close, 5000);
  } else if (state.status === 'error' && (state.manual || r)) {
    const b = ensure(); if (!b) return;
    b.append(el('h4', '', 'Обновление не удалось'), el('div', 'cu-sub', state.message || ''), buttons(['Закрыть', close], ['Повторить', () => r ? ipcRenderer.invoke('desktop:download-update') : ipcRenderer.invoke('desktop:check-update'), true]));
  }
}
ipcRenderer.on('desktop:update', (_e, state) => render(state));
window.addEventListener('DOMContentLoaded', async () => {
  skipped = await ipcRenderer.invoke('desktop:skipped-update').catch(() => null);
  const info = await ipcRenderer.invoke('desktop:info').catch(() => null);
  if (info?.update) render(info.update);
  document.documentElement.dataset.desktopVersion = info?.version || '';
});
