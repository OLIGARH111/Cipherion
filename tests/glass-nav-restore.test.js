import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

test('legacy tabs mount the moving loupe and remove decorative glass when disabled',async t=>{
  const dom=new JSDOM('<body class="glass-ui"><main id="app"><aside class="rail"><nav class="nav"><button data-tab="chat" aria-current="page">Chats</button><button data-tab="settings">Settings</button></nav></aside></main></body>',{url:'https://cipherion.example',pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  for(const key of ['window','document','navigator','MutationObserver']){
    Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]});
  }
  globalThis.ResizeObserver=class {};
  globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);
  globalThis.matchMedia=()=>({matches:false});
  const calls=[],glass=(nav,opts)=>calls.push({nav,opts});
  glass.remove=nav=>calls.push({removed:nav});
  const {installGlassNav}=await import('../public/glass-surfaces.js');
  const app=document.querySelector('#app'),nav=app.querySelector('.nav');
  const waitFor=async predicate=>{for(let i=0;i<30&&!predicate();i++)await new Promise(r=>setTimeout(r,20));assert.ok(predicate());};
  installGlassNav(app,async()=>({config:{engine:'picture'},glass}));
  await waitFor(()=>calls.length===1);
  const backdrop=nav.previousElementSibling;
  assert.equal(backdrop.className,'ci-glass-backdrop');
  assert.equal(backdrop.getAttribute('aria-hidden'),'true');
  assert.match(backdrop.src,/glass-nav-backdrop\.svg$/);
  assert.equal(calls[0].opts.source,backdrop);
  assert.deepEqual(calls[0].opts.drop,{kind:'loupe'});
  assert.notEqual(calls[0].opts.fixedLabels,true);
  assert.equal(nav.querySelectorAll('button[data-tab]').length,2);
  document.body.classList.add('nav-filled');
  await waitFor(()=>calls.length===2);
  assert.equal(calls[1].removed,nav);
  assert.equal(nav.classList.contains('ci-glass-nav'),false);
  assert.equal(backdrop.isConnected,false);
  document.body.classList.remove('nav-filled');
  await waitFor(()=>calls.length===3);
  document.body.classList.remove('glass-ui');
  await waitFor(()=>calls.length===4);
  assert.equal(document.querySelector('.ci-glass-backdrop'),null);
});
