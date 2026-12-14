import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

const dom = new JSDOM('<!doctype html><body class="glass-ui"><section class="conversation"><header class="conversation-header pill-head"><button class="icon-button mobile-back"></button><div class="conversation-title"></div></header><div id="chat-find-bar"></div><div id="pinned-bar"></div><div class="messages-wrap"><div class="messages"></div></div><div class="composer-wrap"><form class="composer"><div class="composer-field"></div></form></div></section><dialog id="modal"></dialog></body>', {url: 'https://cipherion.example'});
const {window} = dom;
for (const key of ['window', 'document', 'navigator', 'getComputedStyle', 'MutationObserver']) {
  Object.defineProperty(globalThis, key, {configurable: true, value: window[key]});
}
globalThis.requestAnimationFrame = cb => setTimeout(cb, 0);
after(() => { delete globalThis.requestAnimationFrame; dom.window.close(); });

test('the message list runs under the chat header and the composer', async () => {
  const {mountClearGlass, installClearGlass} = await import('../public/clear-glass.js');
  installClearGlass();
  const conversation = document.querySelector('.conversation');
  mountClearGlass(conversation);
  assert.ok(conversation.classList.contains('cg-flow'));
  assert.match(conversation.style.getPropertyValue('--cg-top'), /^\d+px$/);
  assert.match(conversation.style.getPropertyValue('--cg-bottom'), /^\d+px$/);
  mountClearGlass(conversation);
  assert.equal(document.querySelectorAll('filter').length, 0, 'no refraction without Chromium');
});
