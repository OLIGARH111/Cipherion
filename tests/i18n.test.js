import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

const dom = new JSDOM('<!doctype html><html lang="ru"><head><title>Cipherion — мессенджер с AI, чатами и звонками</title><meta name="description" content=""></head><body><div id="launch" role="status" aria-label="Загрузка Cipherion"><p>Ваше пространство для общения</p></div><div class="workspace"></div><dialog id="modal"></dialog><div id="toast"></div></body></html>', {url: 'https://cipherion.example'});
for (const key of ['window', 'document', 'navigator', 'Event', 'HTMLElement', 'localStorage', 'sessionStorage', 'location']) {
  Object.defineProperty(globalThis, key, {configurable: true, value: dom.window[key]});
}
dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
after(() => dom.window.close());

const {EN} = await import('../public/i18n-en.js');
globalThis.CIPHERION_EN = EN;
const {language, setLanguage, t, applyDocumentLanguage} = await import('../public/i18n.js');
const {settingsPage} = await import('../public/settings.js');

test('language switcher appears in Settings and offers Russian and English', () => {
  setLanguage('ru', {notify: false});
  const state = {user: {id: 'u1', name: 'Ada', username: 'ada'}, settings: {}, openSaved() {}};
  settingsPage(state, async () => {}, () => {});
  const row = document.querySelector('[data-section="language"]');
  assert.ok(row, 'Languages row is in Settings');
  assert.match(row.textContent, /Языки|Русский/);
  row.click();
  const dialog = document.querySelector('#modal');
  assert.equal(dialog.open, true);
  assert.match(dialog.textContent, /Русский/);
  assert.match(dialog.textContent, /English/);
  assert.ok(dialog.querySelector('[data-language="ru"]'));
  assert.ok(dialog.querySelector('[data-language="en"]'));
});

test('switching ru to en to ru persists and translates interface strings', () => {
  setLanguage('ru', {notify: false});
  assert.equal(language(), 'ru');
  assert.equal(t('Настройки'), 'Настройки');
  assert.equal(t('Чаты'), 'Чаты');

  setLanguage('en', {notify: false});
  assert.equal(language(), 'en');
  assert.equal(localStorage.getItem('cipherion-language'), 'en');
  assert.equal(t('Настройки'), 'Settings');
  assert.equal(t('Чаты'), 'Chats');
  assert.equal(t('Конфиденциальность'), 'Privacy');
  assert.equal(document.documentElement.lang, 'en');
  assert.match(document.title, /messenger with AI/);

  const state = {user: {id: 'u1', name: 'Ada', username: 'ada'}, settings: {}, openSaved() {}};
  settingsPage(state, async () => {}, () => {});
  assert.match(document.querySelector('.settings-page h1').textContent, /Settings/);
  assert.equal(t('Язык'), 'Language');
  assert.ok(document.querySelector('[data-section="language"]'));

  setLanguage('ru', {notify: false});
  assert.equal(language(), 'ru');
  assert.equal(localStorage.getItem('cipherion-language'), 'ru');
  assert.equal(t('Настройки'), 'Настройки');
  applyDocumentLanguage();
  assert.equal(document.documentElement.lang, 'ru');
  settingsPage(state, async () => {}, () => {});
  assert.match(document.querySelector('.settings-page h1').textContent, /Настройки/);
});
