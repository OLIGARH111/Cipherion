import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

test('iPhone keeps the millkivey tab drop, tracks tabs and respects user settings',async t=>{
  const dom=new JSDOM('<body class="glass-ui"><main id="app"><aside class="rail"><nav class="nav"><button class="active" data-tab="chat" aria-current="page"><span class="nav-label">Chats</span></button><button data-tab="settings"><span class="nav-label">Settings</span></button></nav></aside></main></body>',{url:'https://cipherion.example',pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  for(const key of ['window','document','navigator','MutationObserver'])
    Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]});
  Object.defineProperty(navigator,'userAgent',{configurable:true,value:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15'});
  globalThis.ResizeObserver=class {observe(){} disconnect(){}};
  globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);
  globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);
  globalThis.matchMedia=()=>({matches:false});
  const app=document.querySelector('#app'),nav=app.querySelector('.nav'),[chat,settings]=nav.querySelectorAll('button');
  nav.getBoundingClientRect=()=>({left:10,top:700,width:200,height:60});
  chat.getBoundingClientRect=()=>({left:15,top:705,width:90,height:50});
  settings.getBoundingClientRect=()=>({left:105,top:705,width:90,height:50});
  const waitFor=async predicate=>{for(let i=0;i<150&&!predicate();i++)await new Promise(r=>setTimeout(r,20));assert.ok(predicate());};
  const {installGlassNav}=await import('../public/glass-surfaces.js');
  installGlassNav(app);
  const optics=()=>nav.classList.contains('lg-tabs')||nav.classList.contains('ci-glass-nav');
  await waitFor(()=>optics()||nav.querySelector('button[data-tab]'));
  assert.equal(nav.querySelectorAll('button[data-tab]').length,2);
  chat.classList.remove('active');chat.removeAttribute('aria-current');settings.classList.add('active');settings.setAttribute('aria-current','page');
  assert.equal(settings.getAttribute('aria-current'),'page');
  const glass=await readFile(new URL('../public/glass-surfaces.js',import.meta.url),'utf8');
  assert.match(glass,/mounted\.source = source/,'a new page behind the tabs leaves the drop mounted');
  assert.doesNotMatch(glass,/tabs\.refresh\(\)/,'a page change does not remeasure the bar while the drop is moving');
  assert.match(glass,/delete document\.body\.dataset\.glassSource/,'Safari drops the named copy source');
  assert.match(glass,/!canSvgBackdrop\(\) \|\| !el/,'only Chromium names a page for the glass to bend');
  const vendor=await readFile(new URL('../public/liquid-glass-vendor.js',import.meta.url),'utf8');
  assert.match(vendor,/if \(config.engine !== "live"\) return null/,"copy mode rejects DOM sources even if CSS parses url()");
  document.body.classList.add('no-motion');
  await waitFor(()=>!nav.classList.contains('lg-tabs'));
  assert.equal(nav.querySelectorAll('button[data-tab]').length,2,'reduced motion keeps the real tab buttons');
  document.body.classList.remove('no-motion');
  document.body.classList.add('nav-filled');
  await waitFor(()=>!nav.classList.contains('lg-tabs'));
  document.body.classList.remove('nav-filled');
  document.body.classList.remove('glass-ui');
  await waitFor(()=>!nav.classList.contains('ci-glass-nav'));
});

test('SVG syntax support alone does not imply live backdrop refraction', async () => {
  const {canSvgBackdrop} = await import('../public/liquid-glass-core.js');
  const css = globalThis.CSS;
  const ua = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
  try {
    globalThis.CSS = {supports: () => true};
    for (const [value, live] of [['AppleWebKit/605.1.15 Safari/605.1.15',false],['Firefox/153',false],['Chrome/145',true]]) {
      Object.defineProperty(navigator,'userAgent',{configurable:true,value});
      assert.equal(canSvgBackdrop(), live);
    }
  } finally {
    globalThis.CSS = css;
    if (ua) Object.defineProperty(navigator,'userAgent',ua);
    else delete navigator.userAgent;
  }
});

test('wallpaper follows a resized rail and releases its observers without copying content', async t => {
  const dom = new JSDOM('<div class="ambient"></div><aside class="rail"><nav></nav></aside>');
  const {document, Event} = dom.window;
  const background = document.querySelector('.ambient'), nav = document.querySelector('nav');
  const previous = globalThis.ResizeObserver;
  t.after(() => { globalThis.ResizeObserver = previous; dom.window.close(); });
  let resize, disconnected = false;
  const observed = [];
  globalThis.ResizeObserver = class {
    constructor(fn) { resize = fn; }
    observe(el) { observed.push(el); }
    disconnect() { disconnected = true; }
  };
  background.getBoundingClientRect = () => ({left: 0, top: 0, width: 390, height: 844});
  let top = 773.25;
  nav.getBoundingClientRect = () => ({left: 18, top});
  const {alignWallpaper} = await import('../public/glass-surfaces.js');
  const wallpaper = alignWallpaper(nav, background);
  const values = () => ['left', 'top', 'width', 'height'].map(k => nav.style.getPropertyValue('--ci-bg-' + k));
  assert.deepEqual(observed, [nav, background]);
  assert.deepEqual(values(), ['-18px', '-773.25px', '390px', '844px']);
  top = 700;
  resize();
  assert.equal(values()[1], '-700px');
  const settle = () => nav.parentNode.dispatchEvent(Object.assign(new Event('transitionend'), {propertyName: 'transform'}));
  top = 735;
  settle();
  assert.equal(values()[1], '-735px');
  assert.equal(nav.childElementCount, 0);
  wallpaper.release();
  settle();
  assert.equal(disconnected, true);
  assert.deepEqual(values(), ['', '', '', '']);
});
