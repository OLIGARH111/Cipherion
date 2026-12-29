// Telegram-style view counter: eye icon + unique viewer count.
// A view is reported only when the message is actually on screen.
import {t as tr, tx} from './i18n.js';
import {esc, icon, api} from './ui.js';

const reported = new Map();
const pending = new Map();
let observer = null;
let timer = 0;
let watchingChat = null;
let countsListener = null;

export function onViewCounts(fn) { countsListener = typeof fn === 'function' ? fn : null; }

export function formatViews(value) {
  const n = Math.max(0, Number(value) || 0);
  if (n < 1000) return String(n);
  if (n < 10000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  if (n < 1_000_000) return Math.round(n / 1000) + 'K';
  return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
}

export function viewsHTML(m) {
  if (!m || m.pending || m.deleted || !m.id) return '';
  const n = Math.max(0, Number(m.views) || 0);
  const label = tx`${tr('Просмотры')}: ${n}`;
  return `<span class="footer-views" data-views="${esc(m.id)}" aria-label="${esc(label)}">${icon('eye')}<span>${esc(formatViews(n))}</span></span>`;
}

function seen(chatId) {
  if (!reported.has(chatId)) reported.set(chatId, new Set());
  return reported.get(chatId);
}

function queue(chatId, id) {
  if (!chatId || !id || seen(chatId).has(id)) return;
  if (!pending.has(chatId)) pending.set(chatId, new Set());
  pending.get(chatId).add(id);
  if (!timer) timer = setTimeout(() => { timer = 0; flushViews().catch(() => {}); }, 700);
}

export async function flushViews() {
  if (timer) { clearTimeout(timer); timer = 0; }
  const jobs = [...pending.entries()];
  pending.clear();
  for (const [chatId, ids] of jobs) {
    const list = [...ids].filter(id => !seen(chatId).has(id)).slice(0, 80);
    if (!list.length) continue;
    try {
      const result = await api(`/chats/${encodeURIComponent(chatId)}/views`, 'POST', {messages: list});
      for (const id of list) seen(chatId).add(id);
      if (result?.views) {
        applyViewCounts(chatId, result.views);
        countsListener?.(chatId, result.views);
      }
    } catch {
      for (const id of list) queue(chatId, id);
    }
  }
}

export function applyViewCounts(chatId, rows, messages) {
  if (!Array.isArray(rows) || !rows.length) return;
  const byId = new Map((messages || []).map(m => [m.id, m]));
  for (const row of rows) {
    const n = Math.max(0, Number(row.views) || 0);
    const message = byId.get(row.id);
    if (message) message.views = Math.max(Number(message.views) || 0, n);
    const el = document.querySelector(`.footer-views[data-views="${CSS.escape(row.id)}"]`);
    if (!el) continue;
    const shown = Math.max(n, Number(message?.views) || 0);
    const label = `${tr('Просмотры')}: ${shown}`;
    el.setAttribute('aria-label', label);
    const count = el.querySelector('span');
    if (count) count.textContent = formatViews(shown);
  }
}

export function watchMessageViews(box, chatId, messages) {
  watchingChat = chatId;
  if (!box || !chatId) return;
  if (typeof IntersectionObserver !== 'function') {
    for (const m of messages || []) if (m?.id && !m.pending && !m.deleted) queue(chatId, m.id);
    return;
  }
  observer?.disconnect?.();
  observer = new IntersectionObserver(entries => {
    if (document.visibilityState !== 'visible' || watchingChat !== chatId) return;
    const known = new Map((messages || []).map(m => [m.id, m]));
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const id = entry.target.dataset.id;
      const message = known.get(id);
      if (!id || !message || message.pending || message.deleted) continue;
      queue(chatId, id);
    }
  }, {root: box, threshold: 0.35});
  box.querySelectorAll('.message[data-id]').forEach(el => observer.observe(el));
}

export function resetMessageViews() {
  observer?.disconnect?.();
  observer = null;
  watchingChat = null;
  pending.clear();
  if (timer) { clearTimeout(timer); timer = 0; }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushViews().catch(() => {});
  });
}
