import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

test('iPhone uses the persistent legacy lens, tracks tabs and respects user settings',async t=>{
  const dom=new JSDOM('<body class="glass-ui"><main id="app"><aside class="rail"><nav class="nav"><button class="active" data-tab="chat" aria-current="page"><span class="nav-label">Chats</span></button><button data-tab="settings"><span class="nav-label">Settings</span></button></nav></aside></main></body>',{url:'https://cipherion.example',pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  for(const key of ['window','document','navigator','MutationObserver'])
    Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]});
  Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15'});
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
  const lens=()=>nav.querySelector('.lg-lens');
  await waitFor(lens);

  const first=lens();
  assert.equal(first.hidden,false);
  assert.equal(first.getAttribute('aria-hidden'),'true');
  assert.equal(first.style.width,'84px');
  assert.equal(first.style.height,'44px');
  assert.match(first.style.transform,/translate3d\(8px,8px,0\)/);
  chat.classList.remove('active');chat.removeAttribute('aria-current');settings.classList.add('active');settings.setAttribute('aria-current','page');
  await waitFor(()=>first.style.transform.includes('translate3d(98px,8px,0)'));
  assert.equal(first,lens(),'a single persistent lens travels between the real buttons');
  assert.equal(first.hidden,false);
  assert.equal(nav.querySelectorAll('button[data-tab]').length,2);
  document.body.classList.add('no-motion');
  chat.classList.add('active');chat.setAttribute('aria-current','page');settings.removeAttribute('aria-current');settings.classList.remove('active');
  await waitFor(()=>first.style.transform.includes('translate3d(8px,8px,0)'));
  assert.equal(first.hidden,false,'reduced motion keeps a static lens');
  document.body.classList.add('nav-filled');
  await waitFor(()=>!lens());
  assert.equal(nav.classList.contains('ci-apple-lens'),false);
  document.body.classList.remove('nav-filled');
  await waitFor(lens);
  document.body.classList.remove('glass-ui');
  await waitFor(()=>!lens());
});
