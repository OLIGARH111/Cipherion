// Встроенный интерфейс: страницы, скрипты, стили и картинки сайта лежат внутри приложения (папка ui).
// С сервера приходят только данные (/api/…) и файлы пользователей. Модуль не зависит от Electron,
// поэтому его можно проверить обычными тестами Node.
const {readFile, stat} = require('node:fs/promises');
const {join, normalize, extname, sep} = require('node:path');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8'
};
// Та же политика, что отдаёт сервер сайта.
const APP_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
const MINIAPP_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

// Путь запроса → файл внутри ui, или null, если это запрос к серверу.
function resolveUiPath(uiDir, pathname) {
  let path;
  try { path = decodeURIComponent(pathname); } catch { return null; }
  if (path.startsWith('/api/') || path === '/health') return null;
  // Сервис-воркер не нужен: интерфейс и так лежит на диске.
  if (path === '/sw.js') return null;
  const versioned = path.match(/^\/v\/[a-f0-9]{12}(\/.+)$/);
  if (versioned) path = versioned[1];
  if (path === '/' || path === '/index.html') path = '/index.html';
  if (path.includes('\0')) return null;
  const file = normalize(join(uiDir, '.' + path));
  if (!file.startsWith(normalize(uiDir) + sep)) return null;
  return file;
}

async function uiResponse(uiDir, pathname, method = 'GET') {
  const file = resolveUiPath(uiDir, pathname);
  if (!file) return null;
  try { if (!(await stat(file)).isFile()) return null; } catch { return null; }
  const body = method === 'HEAD' ? null : await readFile(file);
  const miniApp = /^\/miniapps\//.test(pathname);
  const headers = {
    'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': miniApp ? MINIAPP_CSP : APP_CSP,
    'X-Frame-Options': miniApp ? 'SAMEORIGIN' : 'DENY'
  };
  if (miniApp && file.endsWith('.woff2')) headers['Access-Control-Allow-Origin'] = '*';
  return {status: 200, headers, body};
}

module.exports = {resolveUiPath, uiResponse, MIME};
