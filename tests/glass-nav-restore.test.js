import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

test('tabs mount the liquid drop and remove decorative glass when disabled',async t=>{
  const dom=new JSDOM('<body class="glass-ui"><main id="app"><aside class="rail"><nav class="nav"><button data-tab="chat" aria-current="page">Chats</button><button data-tab="settings">Settings</button></nav></aside></main></body>',{url:'https://cipherion.example',pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  for(const key of ['window','document','navigator','MutationObserver']){
    Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]});
  }
  globalThis.ResizeObserver=class {observe(){} disconnect(){}};
  globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);
  globalThis.matchMedia=()=>({matches:false});
  globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);

  const {installGlassNav}=await import('../public/glass-surfaces.js');
  const app=document.querySelector('#app'),nav=app.querySelector('.nav');
  const waitFor=async predicate=>{for(let i=0;i<30&&!predicate();i++)await new Promise(r=>setTimeout(r,20));assert.ok(predicate());};
  installGlassNav(app);
  await waitFor(()=>nav.querySelectorAll('button[data-tab]').length===2);
  assert.equal(nav.querySelectorAll('button[data-tab]').length,2);
  document.body.classList.add('nav-filled');
  await new Promise(r=>setTimeout(r,40));
  assert.equal(nav.classList.contains('lg-tabs'),false);
  document.body.classList.remove('nav-filled');
  document.body.classList.remove('glass-ui');
  await new Promise(r=>setTimeout(r,40));
  assert.equal(nav.classList.contains('ci-glass-nav'),false);
  assert.equal(nav.querySelectorAll('button[data-tab]').length,2);
});
