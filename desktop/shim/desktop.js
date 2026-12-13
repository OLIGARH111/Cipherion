// Cipherion для компьютера: подключается первым скриптом встроенного интерфейса.
// Интерфейс уже лежит на диске, поэтому сервис-воркер (кэш сайта и веб-push) не нужен.
// Вместо веб-push приложение само показывает уведомления, пока оно запущено (в том числе из трея).
(() => {
  'use strict';
  try { delete Navigator.prototype.serviceWorker; } catch {}
  document.documentElement.classList.add('cipherion-desktop');
  const post = (type, detail) => window.postMessage({cipherionDesktop: type, detail}, location.origin);
  let me = null, settings = {}, chats = new Map();
  const seen = new Set();
  const remember = list => { for (const c of list || []) if (c && c.id) chats.set(c.id, c); };
  const isApi = (url, re) => { try { const u = new URL(url, location.href); return u.origin === location.origin && re.test(u.pathname); } catch { return false; } };
  function incoming(m) {
    if (!m || !m.id || seen.has(m.id)) return;
    seen.add(m.id); if (seen.size > 500) seen.delete(seen.values().next().value);
    if (m.deleted || !me || m.user_id === me) return;
    const created = Number(m.created_at || m.created || 0);
    if (created && Date.now() - created > 120000) return;
    if (settings.notifications === false || (settings.muted || []).includes(m.chat_id)) return;
    const text = m.e2e ? 'Зашифрованное сообщение' : m.kind && m.kind !== 'text' ? 'Вложение' : String(m.body || 'Новое сообщение');
    // Новый чат появляется в списке чуть позже сообщения: название берётся после обновления списка.
    const send = () => post('message', {chat: m.chat_id, id: m.id, title: chats.get(m.chat_id)?.title || 'Cipherion', body: text.slice(0, 180)});
    if (chats.has(m.chat_id)) send(); else setTimeout(send, 1500);
  }
  // Ответы сервера уже приходят в интерфейс; здесь из них только запоминаются профиль, список чатов
  // и новые сообщения — для уведомлений и счётчика на значке.
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const response = await nativeFetch(input, init);
    try {
      const url = typeof input === 'string' ? input : input?.url || String(input);
      const method = (init?.method || input?.method || 'GET').toUpperCase();
      if (method === 'GET' && response.ok && response.status === 200) {
        if (isApi(url, /^\/api\/me$/)) response.clone().json().then(r => { me = r?.user?.id || me; settings = r?.settings || settings; post('account', {user: me}); }).catch(() => {});
        else if (isApi(url, /^\/api\/chats$/)) response.clone().json().then(r => { const list = Array.isArray(r) ? r : r?.chats; remember(list); post('unread', {count: (list || []).reduce((n, c) => n + (Number(c.unread) || 0), 0)}); }).catch(() => {});
        else if (isApi(url, /^\/api\/messages\/[^/]+$/)) response.clone().json().then(incoming).catch(() => {});
      }
      if (method === 'PATCH' && isApi(url, /^\/api\/me$/) && typeof init?.body === 'string') { try { const s = JSON.parse(init.body).settings; if (s) settings = s; } catch {} }
    } catch {}
    return response;
  };
  const NativeEventSource = window.EventSource;
  if (NativeEventSource) {
    window.EventSource = class extends NativeEventSource {
      constructor(url, options) {
        super(url, options);
        if (!isApi(url, /^\/api\/events$/)) return;
        this.addEventListener('message', e => { try { const d = JSON.parse(e.data); if (d.message) incoming(d.message); } catch {} });
        this.addEventListener('call', e => { try { const d = JSON.parse(e.data); if (d.state === 'ringing' && me && d.caller !== me) post('call', {id: d.id, chat: d.chat, video: !!d.video, title: chats.get(d.chat)?.title || 'Cipherion'}); } catch {} });
      }
    };
  }
})();
