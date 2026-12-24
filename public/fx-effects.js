// Cipherion — full-screen effects: send effects (confetti, hearts, fire, fireworks) and the
// burst of a big emoji. One <canvas> above the page, drawn only while an effect plays.
// Everything is skipped when the system or the app asks for less motion.
import {t as tr,tx} from './i18n.js';
export const EFFECTS=[
  {id:'confetti',emoji:'🎉',label:tr('Конфетти')},
  {id:'hearts',emoji:'❤️',label:tr('Сердца')},
  {id:'fire',emoji:'🔥',label:tr('Огонь')},
  {id:'fireworks',emoji:'🎆',label:tr('Салют')}
];
export const effectIds=EFFECTS.map(e=>e.id);
// jsdom (tests) and very old browsers have neither CSS.escape nor element.animate.
export const cssEscape=v=>globalThis.CSS?.escape?CSS.escape(String(v)):String(v).replace(/["\\\]\[]/g,'\\$&');
export function animate(el,frames,options){if(!el?.animate)return{finished:Promise.resolve()};try{return el.animate(frames,options);}catch{return{finished:Promise.resolve()};}}
export const calmFx=()=>!!globalThis.matchMedia?.('(prefers-reduced-motion:reduce)')?.matches||document.body.classList.contains('no-motion');

const COLORS=['#2de1a4','#7b5cff','#ff5e8a','#ffd166','#4cc9f0','#ff9f1c','#f72585','#b8f2e6'];
const rand=(a,b)=>a+Math.random()*(b-a);
const pick=list=>list[Math.floor(Math.random()*list.length)];

let canvas=null,ctx=null,scenes=[],frame=0,last=0;
const glyphs=new Map();
// Emoji are drawn once into a small bitmap and then stamped: fillText every frame is slow on phones.
function glyph(emoji,size){
  const key=emoji+'|'+size;if(glyphs.has(key))return glyphs.get(key);
  if(glyphs.size>60)glyphs.delete(glyphs.keys().next().value);
  const c=document.createElement('canvas'),px=Math.ceil(size*1.3*Math.min(2,devicePixelRatio||1));c.width=c.height=px;
  const g=c.getContext('2d');if(g){g.textAlign='center';g.textBaseline='middle';g.font=`${px/1.3}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;g.fillText(emoji,px/2,px/2+px*.04);}
  glyphs.set(key,c);return c;
}
function ensureCanvas(){
  if(canvas?.isConnected)return true;
  canvas=document.createElement('canvas');canvas.className='fx-canvas';canvas.setAttribute('aria-hidden','true');
  ctx=canvas.getContext('2d');if(!ctx){canvas=null;return false;}
  document.body.append(canvas);resize();return true;
}
function resize(){if(!canvas)return;const dpr=Math.min(2,devicePixelRatio||1);canvas.width=Math.round(innerWidth*dpr);canvas.height=Math.round(innerHeight*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);}
globalThis.addEventListener?.('resize',()=>{if(canvas?.isConnected)resize();});

function loop(now){
  const dt=Math.min(3,(now-(last||now))/16.67);last=now;
  const w=innerWidth,h=innerHeight;
  // Fireworks leave short trails: fade the previous frame instead of wiping it.
  if(scenes.some(s=>s.trails)){ctx.save();ctx.globalCompositeOperation='destination-out';ctx.fillStyle='rgba(0,0,0,.28)';ctx.fillRect(0,0,w,h);ctx.restore();}
  else ctx.clearRect(0,0,w,h);
  scenes=scenes.filter(s=>{s.t+=dt*16.67;return s.step(ctx,dt,s.t,w,h)!==false&&s.t<s.duration;});
  if(scenes.length)frame=requestAnimationFrame(loop);
  else{frame=0;last=0;canvas?.remove();canvas=null;}
}
function start(scene){
  if(document.hidden||!ensureCanvas())return false;
  scene.t=0;scenes.push(scene);if(scenes.length>3)scenes.shift();
  if(!frame)frame=requestAnimationFrame(loop);return true;
}
const fade=(t,duration,tail=600)=>Math.max(0,Math.min(1,(duration-t)/tail));

function confetti(w,h){
  const parts=[],count=w<600?110:170;
  // Two cannons in the bottom corners shoot up and towards the middle.
  for(let i=0;i<count;i++){const left=i%2===0,speed=rand(11,19),angle=rand(.2,.7);
    parts.push({x:left?-10:w+10,y:h*rand(.72,.95),vx:(left?1:-1)*Math.sin(angle)*speed,vy:-Math.cos(angle)*speed,r:rand(0,6.28),vr:rand(-.25,.25),flip:rand(0,6.28),vf:rand(.08,.25),c:pick(COLORS),s:rand(6,11),delay:rand(0,260)});}
  return{duration:3400,step(g,dt,t,W,H){const a=fade(t,this.duration,700);
    for(const p of parts){if(t<p.delay)continue;p.vy+=.32*dt;p.vx*=Math.pow(.988,dt);p.vy*=Math.pow(.992,dt);p.x+=p.vx*dt;p.y+=p.vy*dt;p.r+=p.vr*dt;p.flip+=p.vf*dt;if(p.y>H+40)continue;
      g.save();g.globalAlpha=a;g.translate(p.x,p.y);g.rotate(p.r);g.scale(1,Math.cos(p.flip));g.fillStyle=p.c;g.fillRect(-p.s/2,-p.s/3,p.s,p.s*.62);g.restore();}}};
}
function rising(list,{count,sizes,speed,duration,embers=0}){
  return(w,h)=>{
    const parts=Array.from({length:count},()=>({e:pick(list),x:rand(.05,.95)*w,y:h+rand(20,80),vy:-rand(...speed),s:Math.round(rand(...sizes)),ph:rand(0,6.28),amp:rand(10,34),delay:rand(0,1100)}));
    const sparks=Array.from({length:embers},()=>({x:rand(0,w),y:h+rand(0,40),vy:-rand(1.5,4.5),vx:rand(-.6,.6),r:rand(1.2,3.4),life:rand(.5,1),delay:rand(0,1400),c:pick(['#ffb347','#ff7a18','#ffd166','#ff4d2e'])}));
    return{duration,step(g,dt,t,W,H){const a=fade(t,this.duration,700);
      if(embers){const glow=g.createLinearGradient(0,H,0,H*.55);const k=Math.min(1,t/400)*a*.55;glow.addColorStop(0,`rgba(255,110,30,${k})`);glow.addColorStop(1,'rgba(255,110,30,0)');g.fillStyle=glow;g.fillRect(0,H*.55,W,H*.45);
        g.save();g.globalCompositeOperation='lighter';for(const s of sparks){if(t<s.delay)continue;s.x+=s.vx*dt+Math.sin((t+s.delay)/180)*.4;s.y+=s.vy*dt;g.globalAlpha=a*s.life*(.6+.4*Math.sin(t/60+s.r));g.fillStyle=s.c;g.beginPath();g.arc(s.x,s.y,s.r,0,6.283);g.fill();}g.restore();}
      for(const p of parts){if(t<p.delay)continue;const life=t-p.delay;p.y+=p.vy*dt;const x=p.x+Math.sin(life/420+p.ph)*p.amp,pop=Math.min(1,life/220),scale=pop<1?.4+pop*.75:1;
        const top=Math.max(0,Math.min(1,(p.y+40)/(H*.35)));g.globalAlpha=a*top;const img=glyph(p.e,p.s),size=p.s*1.3*scale;g.drawImage(img,x-size/2,p.y-size/2,size,size);}
      g.globalAlpha=1;}};
  };
}
const hearts=rising(['❤️','💖','💕','💗','💘','❤️','🩷'],{count:36,sizes:[22,50],speed:[2.6,5.2],duration:4200});
const fire=rising(['🔥','🔥','🔥','✨'],{count:26,sizes:[26,56],speed:[3,6],duration:3800,embers:130});
function fireworks(w,h){
  const shells=Array.from({length:w<600?5:7},(_,i)=>({x:rand(.15,.85)*w,y:h+10,ty:rand(.15,.45)*h,vy:0,delay:i*rand(260,420),c:pick(COLORS),c2:pick(COLORS),burst:null}));
  for(const s of shells)s.vy=-Math.sqrt(2*.22*(s.y-s.ty));
  return{duration:4300,trails:true,step(g,dt,t){const a=fade(t,this.duration,800);g.save();g.globalCompositeOperation='lighter';
    for(const s of shells){if(t<s.delay)continue;
      if(!s.burst){s.vy+=.22*dt;s.y+=s.vy*dt;g.globalAlpha=a;g.fillStyle='#fff6d5';g.beginPath();g.arc(s.x,s.y,2.4,0,6.283);g.fill();
        if(s.vy>=-.6){const n=Math.round(rand(54,80));s.burst=Array.from({length:n},(_,i)=>{const ang=i/n*6.283+rand(-.05,.05),sp=rand(2.2,6.2);return{x:s.x,y:s.y,vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp,life:1,c:Math.random()<.7?s.c:s.c2};});}}
      else for(const p of s.burst){if(p.life<=0)continue;p.vx*=Math.pow(.965,dt);p.vy=p.vy*Math.pow(.965,dt)+.07*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=.0105*dt;g.globalAlpha=a*Math.max(0,p.life);g.fillStyle=p.c;g.beginPath();g.arc(p.x,p.y,1.9,0,6.283);g.fill();}}
    g.restore();}};
}
const SCENES={confetti,hearts,fire,fireworks};

// Plays a send effect over the whole screen. Returns false when it was not shown.
export function playEffect(name){
  if(calmFx()||!SCENES[name])return false;
  return start(SCENES[name](innerWidth,innerHeight));
}

// A big emoji bursts from where it was tapped: copies fly out, then fall.
let lastBurst=0;
export function emojiBurst(emoji,x,y){
  if(calmFx()||!emoji||Date.now()-lastBurst<700)return false;lastBurst=Date.now();
  const parts=Array.from({length:26},(_,i)=>{const ang=i/26*6.283+rand(-.2,.2),sp=rand(4,11);return{x,y,vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp-5,s:Math.round(rand(22,46)),r:rand(-.4,.4),vr:rand(-.08,.08)};});
  return start({duration:2200,step(g,dt,t){const a=fade(t,this.duration,600);
    for(const p of parts){p.vy+=.34*dt;p.vx*=Math.pow(.985,dt);p.x+=p.vx*dt;p.y+=p.vy*dt;p.r+=p.vr*dt;const pop=Math.min(1,t/180),size=p.s*1.3*(.3+.7*pop);
      g.save();g.globalAlpha=a;g.translate(p.x,p.y);g.rotate(p.r);g.drawImage(glyph(emoji,p.s),-size/2,-size/2,size,size);g.restore();}}});
}

// The effect picker that opens on a long press (or right click) of the send button.
// `send(effect)` sends the current draft with that effect.
export function bindEffectPicker(button,{canUse,send,popover,closePopover}){
  if(!button||button.dataset.fxPicker)return;button.dataset.fxPicker='1';
  let timer=0,fired=false,startX=0,startY=0;
  const open=()=>{
    if(!canUse())return;fired=true;navigator.vibrate?.(12);
    const el=popover({anchor:button,align:'end',className:'fx-picker',label:tr('Отправить с эффектом'),html:tx`<div class="fx-picker-title">Отправить с эффектом</div><div class="fx-picker-grid">${EFFECTS.map(e=>`<button type="button" role="menuitem" class="fx-pick" data-fx="${e.id}"><span class="fx-pick-emoji" aria-hidden="true">${e.emoji}</span><span>${e.label}</span></button>`).join('')}</div>`});
    el?.querySelectorAll('[data-fx]').forEach(b=>{
      b.onpointerenter=()=>b.classList.add('hover');b.onpointerleave=()=>b.classList.remove('hover');
      b.onclick=()=>{closePopover();send(b.dataset.fx);};
    });
  };
  const cancel=()=>{clearTimeout(timer);timer=0;};
  button.addEventListener('pointerdown',e=>{if(e.button>0)return;fired=false;startX=e.clientX;startY=e.clientY;cancel();timer=setTimeout(open,420);});
  button.addEventListener('pointermove',e=>{if(timer&&Math.hypot(e.clientX-startX,e.clientY-startY)>10)cancel();});
  for(const type of ['pointerup','pointercancel','pointerleave'])button.addEventListener(type,cancel);
  button.addEventListener('contextmenu',e=>{e.preventDefault();cancel();open();});
  // The press that opened the picker must not also send the message without an effect.
  button.addEventListener('click',e=>{if(fired){e.preventDefault();e.stopImmediatePropagation();fired=false;}},true);
}

// Remembers which effects were already shown on this device, so each plays once.
const PLAYED_KEY='cipherion:fx-played';
let played=null;
function playedSet(){if(played)return played;try{played=new Set(JSON.parse(localStorage.getItem(PLAYED_KEY)||'[]'));}catch{played=new Set();}return played;}
export function markPlayed(...ids){const set=playedSet();for(const id of ids)if(id)set.add(String(id));const list=[...set].slice(-300);played=new Set(list);try{localStorage.setItem(PLAYED_KEY,JSON.stringify(list));}catch{}}
export const wasPlayed=m=>{const set=playedSet();return set.has(String(m.id))||!!m.clientMessageId&&set.has(String(m.clientMessageId));};
const FRESH=48*3600_000;
// Plays the effect of a message that has just come into view and was not shown here yet.
// Old messages (opened on a new device, for example) are marked without the show.
export function playNewEffects(box,messages,me){
  if(!box)return;const view=box.getBoundingClientRect();
  for(const m of messages){
    if(!m.effect||m.pending||m.deleted||wasPlayed(m))continue;
    if(m.user_id===me||Date.now()-m.created>FRESH){markPlayed(m.id,m.clientMessageId);continue;}
    const el=box.querySelector(`.message[data-id="${cssEscape(String(m.id))}"]`);if(!el)continue;
    const r=el.getBoundingClientRect();if(r.bottom<view.top||r.top>view.bottom)continue;
    markPlayed(m.id,m.clientMessageId);playEffect(m.effect);break;
  }
}
// Runs after each render and while the person scrolls, so an effect further down plays
// when its message comes into view.
const watched=new WeakSet();
export function watchEffects(box,getMessages,me){
  if(!box)return;
  if(!watched.has(box)){watched.add(box);let timer=0;
    box.addEventListener('scroll',()=>{clearTimeout(timer);timer=setTimeout(()=>playNewEffects(box,getMessages(),me),150);},{passive:true});}
  playNewEffects(box,getMessages(),me);
}
