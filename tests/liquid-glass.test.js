import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

const dom = new JSDOM('<!doctype html><body class="glass-ui"><nav class="nav"><button class="icon-button active" data-tab="chat">Чаты</button><button class="icon-button" data-tab="settings">Настройки</button></nav><form class="composer"><button class="icon-button" id="attach" type="button">+</button><button class="icon-button" id="record" type="button">mic</button></form><label class="setting-row"><input type="checkbox"></label><input id="size" type="range" min="12" max="20" value="16"></body>', {url: 'https://cipherion.example'});
const window = dom.window;
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'getComputedStyle', 'MutationObserver']) {
  Object.defineProperty(globalThis, key, {configurable: true, value: window[key]});
}
globalThis.matchMedia = () => ({matches: false});
after(() => dom.window.close());

test('press glass and knobs attach to the existing controls', async () => {
  const {installLiquidGlass} = await import('../public/liquid-glass.js');
  installLiquidGlass();
  const down = (el, x) => el.dispatchEvent(new window.MouseEvent('pointerdown', {bubbles: true, clientX: x, clientY: 10}));
  const up = el => el.dispatchEvent(new window.MouseEvent('pointerup', {bubbles: true, clientX: 10, clientY: 10}));
  const attach = document.querySelector('#attach');
  down(attach, 10);
  assert.ok(Number(attach.style.getPropertyValue('--lg')) > 0.5, 'press shows glass without changing the button');
  assert.ok(attach.querySelector('.lg-fx'));
  up(attach);
  const box = document.querySelector('input[type=checkbox]');
  down(box, 4);
  assert.equal(box.classList.contains('lg-hot'), true);
  assert.ok(Number(box.style.getPropertyValue('--flash')) > 0, 'knob flashes on press');
  up(box);
  const range = document.querySelector('#size');
  assert.match(range.style.getPropertyValue('--pct'), /%/, 'slider fill follows the thumb');
});

test('dynamic controls use glass while tabs share their own lens and samples retain their paint', async () => {
  const {installLiquidGlass} = await import('../public/liquid-glass.js');
  installLiquidGlass();
  const panel = document.createElement('dialog');
  panel.innerHTML = '<button class="primary">OK</button><button>Cancel</button><button class="studio-color"></button>';
  document.body.append(panel);
  const tick = () => new Promise(resolve => setTimeout(resolve, 40));
  await tick();
  assert.equal(panel.querySelectorAll('.ci-glass-control').length, 3);
  assert.ok(panel.querySelector('.studio-color.ci-glass-sample'));
  assert.equal(document.querySelector('.nav .ci-glass-control'), null);
  document.body.classList.remove('glass-ui');
  await tick();
  assert.equal(document.querySelector('.ci-glass-control'), null);
  panel.remove();
  document.body.classList.add('glass-ui');
});

test('chat, story and settings entries keep theme colours alongside glass actions', async () => {
  const {installLiquidGlass} = await import('../public/liquid-glass.js');
  installLiquidGlass();
  const view = document.createElement('main');
  view.innerHTML = `
    <div class="chat-list"><button class="chat-item selected unread">Чат</button></div>
    <button class="story-bubble mine">Моя история</button>
    <div class="settings-group">
      <button class="settings-row" data-section="language">Язык</button>
      <button class="settings-row danger">Выйти</button>
      <button class="secondary">Сохранить</button>
    </div>`;
  document.body.append(view);
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.deepEqual([...view.querySelectorAll('.ci-glass-control')].map(el => el.textContent), ['Сохранить']);
  view.remove();
});
