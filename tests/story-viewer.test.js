import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

const dom=new JSDOM('<div id="toast"></div>',{url:'https://cipherion.example'});
for(const key of ['window','document','navigator','location','localStorage','sessionStorage','HTMLElement']){
  Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]});
}
window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
window.HTMLDialogElement.prototype.close=function(){this.open=false;};
globalThis.ResizeObserver=class{observe(){} disconnect(){}};
globalThis.requestAnimationFrame=globalThis.cancelAnimationFrame=()=>{};
globalThis.matchMedia=()=>({matches:false});
after(()=>window.close());

const {showStories}=await import('../public/stories.js');
const q=selector=>document.querySelector(selector);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('holding the heart pauses the story and selects a sticker without sending a like on release',async()=>{
  const story={id:'example',author:{id:'author',name:'Alex'},created:Date.now(),kind:'photo',
    media:'photo',caption:'Caption',design:{position:'bottom',size:16,textStyle:'plain',duration:10}};
  const reactions=[];
  globalThis.fetch=async(path,options)=>{
    if(path.endsWith('/reaction'))reactions.push(JSON.parse(options.body).reaction);
    return Response.json(story);
  };
  showStories([story]);
  await wait(0);
  const heart=q('#story-like'),panel=q('.story-picker'),pause=q('#story-pause');
  assert.ok(heart.querySelector('svg'));
  const dispatch=type=>heart.dispatchEvent(new window.MouseEvent(type,{bubbles:true,detail:1}));
  dispatch('pointerdown');
  await wait(460);
  dispatch('pointerup');
  dispatch('click');
  assert.equal(panel.hidden,false);
  assert.equal(pause.getAttribute('aria-pressed'),'true');
  assert.deepEqual(reactions,[]);
  q('[data-react="v4-sifa-1"]').click();
  await wait(0);
  assert.equal(panel.hidden,true);
  assert.equal(pause.getAttribute('aria-pressed'),'false');
  assert.ok(heart.querySelector('img.story-stamp'));
  for(let i=0;i<2;i++){
    dispatch('pointerdown');
    dispatch('pointerup');
    dispatch('click');
    await wait(0);
  }
  assert.deepEqual(reactions,['v4-sifa-1','❤️','']);
  assert.equal(heart.getAttribute('aria-pressed'),'false');
  q('#story-exit').click();
});
