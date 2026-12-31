import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
const dom=new JSDOM('<div id="toast"></div><dialog id="modal"></dialog><main class="workspace"></main>',{url:'https://cipherion.example'});
for(const k of ['window','document','navigator','Event','FormData','HTMLElement','localStorage','sessionStorage','location'])Object.defineProperty(globalThis,k,{configurable:true,value:dom.window[k]});
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
after(()=>dom.window.close());const tick=()=>new Promise(r=>setTimeout(r,0));
globalThis.matchMedia=()=>({matches:false});
globalThis.requestAnimationFrame=globalThis.cancelAnimationFrame=()=>{};
window.HTMLCanvasElement.prototype.getContext=()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}});
const {cypherPage}=await import('../public/cypher-ui.js');
const q=s=>document.querySelector(s);
test('AI tab opens blank, starts independent chats and resumes a selected conversation',async()=>{
  sessionStorage.setItem('cypher-view','chat');
  const sent=[];
  globalThis.fetch=async(path,opts)=>{
    if(path==='/api/ai/chat'){
      sent.push(JSON.parse(opts.body).thread);
      return new Response('event: delta\ndata: {"text":"Ответ"}\n\nevent: done\ndata: {}\n\n');
    }
    const routes={
      '/api/ai/config':{configured:true,settings:{}},
      '/api/ai/history':[{role:'user',body:'Старое'}],
      '/api/cypher/links':{links:[]},'/api/ai/memory':[],
      '/api/ai/threads':[{thread:sent[0],title:'Первая тема',updated:1}],
      ['/api/ai/threads/'+sent[0]]:[{role:'user',body:'Первая тема'}]
    };
    return Response.json(routes[path]);
  };
  await cypherPage({tab:'ai',chats:[]},null,null,{});
  assert.ok(q('.cy-empty'));
  const send=async text=>{
    const form=q('.cy-composer');
    form.elements.text.value=text;
    await form.onsubmit({preventDefault(){}});
  };
  await send('Первая тема');
  assert.equal(q('.assistant .cy-msg-text').textContent,'Ответ');
  q('[data-new]').click();
  assert.ok(q('.cy-empty'));
  await send('Другая тема');
  assert.notEqual(sent[0],sent[1]);
  await q('[data-threads]').onclick();
  await q('[data-thread]').onclick();
  assert.equal(q('.cy-msg-text').textContent,'Первая тема');
  await send('Продолжение');
  assert.equal(sent[2],sent[0]);
});
