// Cipherion для компьютера. Окно показывает интерфейс сайта (версия для планшета и компьютера),
// который лежит внутри приложения: запросы к страницам, скриптам, стилям и картинкам интерфейса
// отвечаются с диска, а к серверу уходят только данные (/api/…), файлы и звонки.
// Страница при этом работает от адреса сервера, поэтому вход, куки и проверка источника запросов
// на сервере остаются такими же, как в браузере.
const {app, BrowserWindow, Menu, Tray, Notification, nativeImage, ipcMain, net, protocol, session, shell, desktopCapturer} = require('electron');
const {spawn} = require('node:child_process');
const {join} = require('node:path');
const {readFileSync, writeFileSync} = require('node:fs');
const {uiResponse} = require('./ui-server.js');
const {createUpdater} = require('./updater.js');

const ORIGIN = new URL(process.env.CIPHERION_ORIGIN || 'https://cipherion-messenger.onrender.com');
const UI_DIR = join(__dirname, 'ui');
const ICON = join(__dirname, 'ui', 'desktop-icon.png');
const CHECK_EVERY = 4 * 3600 * 1000;

let win = null, tray = null, quitting = false, unread = 0;
const iconImage = () => { try { return nativeImage.createFromPath(ICON); } catch { return undefined; } };

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.setAppUserModelId('io.cipherion.desktop');

// ——— окно ———
const boundsFile = () => join(app.getPath('userData'), 'window.json');
function savedBounds() { try { return JSON.parse(readFileSync(boundsFile(), 'utf8')); } catch { return null; } }
function saveBounds() { try { if (win && !win.isMinimized()) writeFileSync(boundsFile(), JSON.stringify({...win.getNormalBounds(), maximized: win.isMaximized()})); } catch {} }

function createWindow() {
  const b = savedBounds() || {};
  win = new BrowserWindow({
    width: b.width || 1280, height: b.height || 820, x: b.x, y: b.y,
    // Не уже планшетной ширины: на узком окне сайт переключился бы на телефонную раскладку.
    minWidth: 900, minHeight: 600,
    backgroundColor: '#070c13', title: 'Cipherion', icon: iconImage(), show: false, autoHideMenuBar: true,
    webPreferences: {preload: join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true}
  });
  if (b.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', e => { saveBounds(); if (!quitting && tray) { e.preventDefault(); win.hide(); } });
  win.on('focus', () => win.flashFrame(false));
  // Меню скрыто, поэтому привычные сочетания клавиш заданы здесь.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta, key = input.key.toLowerCase(), wc = win.webContents;
    if (key === 'f5' || (ctrl && key === 'r')) { wc.reload(); e.preventDefault(); }
    else if (key === 'f11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (ctrl && (key === '=' || key === '+')) { wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 4)); e.preventDefault(); }
    else if (ctrl && key === '-') { wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3)); e.preventDefault(); }
    else if (ctrl && key === '0') { wc.setZoomLevel(0); e.preventDefault(); }
    else if (ctrl && input.shift && key === 'i') { wc.toggleDevTools(); e.preventDefault(); }
  });
  win.webContents.setWindowOpenHandler(({url}) => {
    try { const u = new URL(url); if (['http:', 'https:', 'mailto:'].includes(u.protocol) && u.origin !== ORIGIN.origin) shell.openExternal(url); } catch {}
    return {action: 'deny'};
  });
  win.webContents.on('will-navigate', (e, url) => {
    try { if (new URL(url).origin !== ORIGIN.origin) { e.preventDefault(); shell.openExternal(url); } } catch { e.preventDefault(); }
  });
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMain) => { if (isMain && code !== -3) setTimeout(() => win?.loadURL(ORIGIN.origin + '/'), 3000); });
  win.loadURL(ORIGIN.origin + '/');
}
function showWindow() { if (!win) return createWindow(); if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

// ——— встроенный интерфейс ———
function setupSession() {
  const ses = session.defaultSession;
  const scheme = ORIGIN.protocol.slice(0, -1);
  ses.protocol.handle(scheme, async request => {
    const url = new URL(request.url);
    if (url.origin === ORIGIN.origin && (request.method === 'GET' || request.method === 'HEAD')) {
      const local = await uiResponse(UI_DIR, url.pathname, request.method).catch(() => null);
      if (local) return new Response(local.body, {status: local.status, headers: local.headers});
      if (url.pathname === '/sw.js') return new Response('', {status: 404});
    }
    return net.fetch(request, {bypassCustomProtocolHandlers: true});
  });
  const trusted = wc => { try { return new URL(wc.getURL()).origin === ORIGIN.origin; } catch { return false; } };
  const allowed = new Set(['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'geolocation', 'display-capture', 'pointerLock', 'idle-detection']);
  ses.setPermissionRequestHandler((wc, permission, done) => done(trusted(wc) && allowed.has(permission)));
  ses.setPermissionCheckHandler((wc, permission) => !!wc && trusted(wc) && allowed.has(permission));
  // Демонстрация экрана в звонке: показывается весь основной экран.
  ses.setDisplayMediaRequestHandler((_req, done) => {
    desktopCapturer.getSources({types: ['screen']}).then(s => done(s[0] ? {video: s[0], audio: process.platform === 'win32' ? 'loopback' : undefined} : {})).catch(() => done({}));
  }, {useSystemPicker: true});
  // Интерфейс лежит на диске; прежний кэш сервис-воркера сайта ему не нужен.
  ses.clearStorageData({storages: ['serviceworkers', 'cachestorage']}).catch(() => {});
}

// ——— трей, значок, уведомления ———
function setUnread(count) {
  unread = Math.max(0, count | 0);
  app.setBadgeCount?.(unread);
  tray?.setToolTip(unread ? `Cipherion — непрочитанных: ${unread}` : 'Cipherion');
  if (process.platform === 'win32' && win) win.setOverlayIcon(unread ? badgeIcon(unread) : null, unread ? `Непрочитанных: ${unread}` : '');
}
function badgeIcon(n) {
  const text = n > 99 ? '99+' : String(n);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="15" fill="#e5484d"/><text x="16" y="21" font-family="Segoe UI,Arial" font-size="${text.length > 2 ? 11 : 15}" font-weight="700" fill="#fff" text-anchor="middle">${text}</text></svg>`;
  return nativeImage.createFromDataURL('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'));
}
function notify({title, body, chat, call}) {
  if (!Notification.isSupported()) return;
  if (win && win.isVisible() && win.isFocused() && !call) return;
  const n = new Notification({title, body, icon: iconImage(), silent: false, urgency: call ? 'critical' : 'normal'});
  n.on('click', () => { showWindow(); if (chat) win.webContents.send('desktop:open-chat', chat); });
  n.show();
  if (win && !win.isFocused()) win.flashFrame(true);
}
function buildTray() {
  tray = new Tray(iconImage().resize({width: 16, height: 16}));
  tray.setToolTip('Cipherion');
  tray.setContextMenu(Menu.buildFromTemplate([
    {label: 'Открыть Cipherion', click: showWindow},
    {label: 'Проверить обновления', click: () => { showWindow(); updater.check({manual: true}); }},
    {type: 'separator'},
    {label: `Версия ${app.getVersion()}`, enabled: false},
    {label: 'Выход', click: () => { quitting = true; app.quit(); }}
  ]));
  tray.on('click', showWindow);
}

// ——— обновления ———
const updater = createUpdater({
  net, app, current: app.getVersion(),
  onState: state => {
    win?.webContents.send('desktop:update', state);
    if (state.status === 'downloading' && state.total) win?.setProgressBar(state.received / state.total);
    else win?.setProgressBar(-1);
    if (state.status === 'available' && !state.manual && (!win || !win.isFocused())) notify({title: 'Доступно обновление Cipherion', body: `Версия ${state.release.version} — откройте приложение, чтобы установить`});
  }
});
function install(file) {
  if (process.platform !== 'win32') { shell.showItemInFolder(file); return; }
  // Тихая установка поверх текущей версии; --force-run запускает Cipherion сразу после неё.
  spawn(file, ['/S', '--force-run'], {detached: true, stdio: 'ignore'}).unref();
  quitting = true; app.quit();
}

ipcMain.on('desktop:message', (_e, d) => { if (d && typeof d.title === 'string') notify({title: d.title.slice(0, 80), body: String(d.body || '').slice(0, 200), chat: typeof d.chat === 'string' ? d.chat : null}); });
ipcMain.on('desktop:call', (_e, d) => { notify({title: d?.video ? 'Входящий видеозвонок' : 'Входящий звонок', body: String(d?.title || 'Cipherion').slice(0, 80), chat: typeof d?.chat === 'string' ? d.chat : null, call: true}); if (win && !win.isFocused()) { win.show(); win.flashFrame(true); } });
ipcMain.on('desktop:unread', (_e, n) => setUnread(Number(n) || 0));
ipcMain.handle('desktop:info', () => ({version: app.getVersion(), platform: process.platform, update: updater.state}));
ipcMain.handle('desktop:check-update', () => updater.check({manual: true}));
ipcMain.handle('desktop:download-update', async () => { const file = await updater.download(); return !!file; });
ipcMain.handle('desktop:install-update', () => { const s = updater.state; if (s.status === 'ready' && s.file) install(s.file); return s.status === 'ready'; });
ipcMain.handle('desktop:skip-update', (_e, version) => { try { writeFileSync(join(app.getPath('userData'), 'skip-update.json'), JSON.stringify({version: String(version)})); } catch {} return true; });
ipcMain.handle('desktop:skipped-update', () => { try { return JSON.parse(readFileSync(join(app.getPath('userData'), 'skip-update.json'), 'utf8')).version; } catch { return null; } });

app.on('second-instance', showWindow);
app.on('before-quit', () => { quitting = true; saveBounds(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', showWindow);

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  setupSession();
  createWindow();
  try { buildTray(); } catch { tray = null; }
  setTimeout(() => updater.check(), 8000);
  setInterval(() => updater.check(), CHECK_EVERY);
});
