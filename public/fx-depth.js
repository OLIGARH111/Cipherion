// Cipherion — depth: the chat wallpaper and the glass shift with the tilt of the phone
// (or the mouse on a computer), and own messages share one gradient tied to the screen.
import {calmFx} from './fx-effects.js';

// iPhone and iPad ask for permission to read the tilt. Chrome also has the call, but answers
// on its own, so there the switch works without a question.
const apple=()=>/iPad|iPhone|iPod/.test(globalThis.navigator?.userAgent||'')||globalThis.navigator?.platform==='MacIntel'&&globalThis.navigator?.maxTouchPoints>1;
export const tiltNeedsPermission=()=>apple()&&typeof globalThis.DeviceOrientationEvent?.requestPermission==='function';
const PERMISSION_KEY='cipherion:tilt-permission';
const granted=()=>{try{return localStorage.getItem(PERMISSION_KEY)==='granted';}catch{return false;}};
// Default: on, except on iPhone until the person turns it on and allows the motion sensor.
export const parallaxOn=s=>s?.parallax===undefined?!tiltNeedsPermission()||granted():s.parallax===true;

export async function requestTilt(){
  if(!tiltNeedsPermission())return true;
  try{const answer=await DeviceOrientationEvent.requestPermission();try{localStorage.setItem(PERMISSION_KEY,answer);}catch{}return answer==='granted';}catch{return false;}
}

let active=false,target={x:0,y:0},current={x:0,y:0},raf=0,listening=false,base=null;
const clamp=v=>Math.max(-1,Math.min(1,v));
function tick(){
  raf=0;
  current.x+=(target.x-current.x)*.12;current.y+=(target.y-current.y)*.12;
  document.documentElement.style.setProperty('--tilt-x',current.x.toFixed(3));document.documentElement.style.setProperty('--tilt-y',current.y.toFixed(3));
  if(Math.abs(target.x-current.x)>.002||Math.abs(target.y-current.y)>.002)raf=requestAnimationFrame(tick);
}
const kick=()=>{if(!raf&&active&&!document.hidden)raf=requestAnimationFrame(tick);};
function onOrientation(e){
  if(e.gamma==null||e.beta==null)return;
  // Relative to how the phone was held when the chat opened: lying flat or upright both work.
  base??={beta:e.beta,gamma:e.gamma};
  base.beta+=(e.beta-base.beta)*.01;base.gamma+=(e.gamma-base.gamma)*.01;
  target={x:clamp((e.gamma-base.gamma)/22),y:clamp((e.beta-base.beta)/22)};kick();
}
function onPointer(e){
  if(e.pointerType!=='mouse')return;
  target={x:clamp((e.clientX/innerWidth-.5)*1.2),y:clamp((e.clientY/innerHeight-.5)*1.2)};kick();
}
function listen(on){
  if(on===listening)return;listening=on;
  const method=on?'addEventListener':'removeEventListener';
  globalThis[method]?.('deviceorientation',onOrientation,{passive:true});
  globalThis[method]?.('pointermove',onPointer,{passive:true});
}
globalThis.document?.addEventListener?.('visibilitychange',()=>{base=null;if(!document.hidden)kick();});

// Called from applyTheme with the current settings.
export function applyDepthSettings(s){
  active=parallaxOn(s)&&!calmFx()&&(!tiltNeedsPermission()||granted());
  document.body.classList.toggle('fx-parallax',active);
  document.body.classList.toggle('fx-gradient',s?.bubbleGradient===true);
  listen(active);
  if(!active){target={x:0,y:0};current={x:0,y:0};document.documentElement.style.removeProperty('--tilt-x');document.documentElement.style.removeProperty('--tilt-y');}
}

// ---------- One gradient across all own messages ----------
// Each bubble shows the slice of a screen-tall gradient that lies behind it, so colours
// shift as the bubble scrolls. iPhone ignores background-attachment:fixed, hence the script.
const tracked=new WeakSet();
export function trackBubbleGradient(box){
  if(!box)return;
  const update=()=>{
    if(!document.body.classList.contains('fx-gradient'))return;
    const view=box.getBoundingClientRect(),bubbles=[...box.querySelectorAll('.message.own .bubble:not(.media-only)')];
    const tops=bubbles.map(b=>b.getBoundingClientRect());
    box.style.setProperty('--fx-h',Math.round(view.height)+'px');
    bubbles.forEach((b,i)=>{const r=tops[i];if(r.bottom<view.top-200||r.top>view.bottom+200)return;b.style.setProperty('--fx-y',Math.round(view.top-r.top)+'px');});
  };
  if(!tracked.has(box)){tracked.add(box);let pending=0;
    box.addEventListener('scroll',()=>{if(!pending)pending=requestAnimationFrame(()=>{pending=0;update();});},{passive:true});
    globalThis.addEventListener?.('resize',()=>{if(box.isConnected)update();});}
  update();
}
