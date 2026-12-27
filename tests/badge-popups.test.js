import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';

const dom = new JSDOM('<!doctype html><html lang="ru"><body><button type="button" id="chat-row">Chat</button><div class="badge-options"><span class="vip-mark vip-badge" data-badge-info="vip">VIP</span></div><dialog id="modal"></dialog></body></html>', {url: 'https://cipherion.example'});
for (const key of ['window', 'document', 'navigator', 'Event', 'MouseEvent', 'KeyboardEvent', 'HTMLElement', 'localStorage', 'sessionStorage', 'location']) {
  Object.defineProperty(globalThis, key, {configurable: true, value: dom.window[key]});
}
dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
after(() => dom.window.close());

const {verifiedBadge, vipBadge, setVipPageOpener, openBadgePopup} = await import('../public/ui.js');
const {EN} = await import('../public/i18n-en.js');

test('verified badge is a scalloped Telegram-blue seal with a tappable control', () => {
  const html = verifiedBadge({verified: true});
  assert.match(html, /verified-badge/);
  assert.match(html, /data-badge-info="verified"/);
  assert.match(html, /role="button"/);
  assert.match(html, /Q12\.00 0\.55 14\.08 4\.22/);
  assert.match(html, /vb-tick/);
  assert.equal(verifiedBadge({}), '');
  const css = new URL('../public/profile-hero.css', import.meta.url);
  return readFile(css, 'utf8').then(text => {
    assert.match(text, /\.verified-badge \.vb-seal\{fill:#3390EC\}/);
    assert.match(text, /dialog\.badge-popup/);
  });
});

test('VIP mark is tappable and still renders before no extra verified badge when unverified', () => {
  assert.match(vipBadge({vip: true, vipBadge: '✦'}), /data-badge-info="vip"/);
  assert.match(vipBadge({verified: true, vip: true, vipBadge: '✦'}), /verified-badge.*vip-mark/s);
});

test('tapping a verified or VIP badge opens a popup and does not activate the parent chat row', () => {
  const row = document.querySelector('#chat-row');
  let opened = 0;
  row.onclick = () => { opened += 1; };
  row.insertAdjacentHTML('beforeend', vipBadge({verified: true, vip: true, vipBadge: '✦'}));
  row.querySelector('.verified-badge').dispatchEvent(new dom.window.MouseEvent('click', {bubbles: true, cancelable: true}));
  const verified = document.querySelector('dialog.badge-popup');
  assert.ok(verified?.open);
  assert.match(verified.textContent, /Подтверждённый аккаунт/);
  assert.match(verified.textContent, /Cipherion подтвердил, что этот аккаунт подлинный/);
  verified.querySelector('[data-badge-close]').click();
  assert.equal(document.querySelector('dialog.badge-popup'), null);

  row.querySelector('.vip-mark').dispatchEvent(new dom.window.MouseEvent('click', {bubbles: true, cancelable: true}));
  const vip = document.querySelector('dialog.badge-popup');
  assert.ok(vip?.open);
  assert.match(vip.textContent, /Этот значок доступен в VIP-подписке/);
  assert.equal(opened, 0);
  vip.querySelector('[data-badge-close]').click();
});

test('VIP popup can open the existing VIP screen, and picker badges stay silent', () => {
  let openedVip = 0;
  setVipPageOpener(() => { openedVip += 1; });
  const mark = document.querySelector('#chat-row .vip-mark');
  openBadgePopup(mark);
  const popup = document.querySelector('dialog.badge-popup');
  popup.querySelector('[data-badge-vip]').click();
  assert.equal(openedVip, 1);
  document.querySelector('.badge-options .vip-mark').dispatchEvent(new dom.window.MouseEvent('click', {bubbles: true, cancelable: true}));
  assert.equal(document.querySelector('dialog.badge-popup'), null);
});

test('English strings exist for the verified and VIP badge popups', () => {
  assert.equal(EN['Подтверждённый аккаунт'], 'Verified account');
  assert.equal(EN['Cipherion подтвердил, что этот аккаунт подлинный.'], 'Cipherion confirmed that this account is authentic.');
  assert.equal(EN['Этот значок доступен в VIP-подписке'], 'This badge is available with a VIP subscription');
  assert.equal(EN['Открыть VIP'], 'Open VIP');
  assert.equal(EN['Закрыть'], 'Close');
});
