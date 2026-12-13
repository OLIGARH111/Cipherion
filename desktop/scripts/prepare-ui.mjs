// Копирует интерфейс сайта (public/) внутрь приложения и подключает desktop.js первым скриптом.
import {cp, rm, readFile, writeFile, copyFile, mkdir, readdir} from 'node:fs/promises';
import {dirname, resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const desktop = resolve(here, '..');
const pub = resolve(desktop, '..', 'public');
const ui = join(desktop, 'ui');

await rm(ui, {recursive: true, force: true});
await cp(pub, ui, {recursive: true, filter: src => !/[\\/](sw\.js|yandex_[^\\/]*\.html)$/.test(src)});
await copyFile(join(desktop, 'shim', 'desktop.js'), join(ui, 'desktop.js'));
const indexPath = join(ui, 'index.html');
let html = await readFile(indexPath, 'utf8');
if (!html.includes('/desktop.js')) html = html.replace('</head>', '<script src="/desktop.js"></script></head>');
await writeFile(indexPath, html);
await mkdir(join(desktop, 'build'), {recursive: true});
const icon = (await readdir(join(pub, 'brand'))).find(name => /^icon-512-[a-f0-9]+\.png$/.test(name)) || 'original.png';
await copyFile(join(pub, 'brand', icon), join(desktop, 'build', 'icon.png'));
// Значок окна, трея и уведомлений — под постоянным именем, не зависящим от хэша в имени файла.
const small = (await readdir(join(pub, 'brand'))).find(name => /^icon-192-[a-f0-9]+\.png$/.test(name)) || icon;
await copyFile(join(pub, 'brand', small), join(ui, 'desktop-icon.png'));
console.log('Интерфейс скопирован в', ui);
