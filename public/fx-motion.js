// Cipherion — motion between states: the chat avatar flies into the chat header (View
// Transitions API), a photo grows out of its thumbnail, a reaction flies to its message,
// a sent bubble leaves the composer, big emoji come alive. Every piece falls back to the
// plain, instant change when the browser lacks the API or less motion is asked for.
import {calmFx,emojiBurst,cssEscape,animate} from './fx-effects.js';

const spring='cubic-bezier(.2,.9,.25,1.12)';
const canTransition=()=>typeof document.startViewTransition==='function'&&!calmFx();

// ---------- Chat list ⇄ chat ----------
// `change()` must update the page synchronously (openChat does before its first await).
function morph(from,findTo,change,direction){
  if(!canTransition()||!from)return change();
  const root=document.documentElement;let result;
  from.style.viewTransitionName='fx-peer';
  root.classList.add('fx-vt',direction);
  let transition;
  try{
    transition=document.startViewTransition(()=>{
      from.style.viewTransitionName='';
      result=change();
      const to=findTo();if(to)to.style.viewTransitionName='fx-peer';
    });
  }catch{from.style.viewTransitionName='';root.classList.remove('fx-vt',direction);return change();}
  transition.finished.catch(()=>{}).finally(()=>{root.classList.remove('fx-vt',direction);for(const el of document.querySelectorAll('[style*="view-transition-name"]'))el.style.viewTransitionName='';});
  // Not awaited by the transition: opening a chat goes on loading messages after the first frame.
  return result;
}
export function morphOpenChat(item,open){
  return morph(item?.querySelector('.avatar'),()=>document.querySelector('.conversation-header .avatar'),open,'fx-forward');
}
export function morphCloseChat(chatId,close){
  return morph(document.querySelector('.conversation-header .avatar'),()=>document.querySelector(`.chat-item[data-chat="${cssEscape(String(chatId))}"] .avatar`),close,'fx-back');
}

// ---------- Photo grows out of its thumbnail ----------
function fitted(w,h){
  const vw=innerWidth,vh=innerHeight,k=Math.min(vw/w,vh/h);
  return{width:w*k,height:h*k,left:(vw-w*k)/2,top:(vh-h*k)/2};
}
function ghost(img,rect){
  const el=document.createElement('img');el.className='fx-zoom';el.alt='';el.src=img.currentSrc||img.src;el.setAttribute('aria-hidden','true');
  Object.assign(el.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
  document.body.append(el);return el;
}
export function zoomFromThumbnail(thumb){
  const img=thumb?.querySelector('img');
  if(calmFx()||!img||!img.complete||!img.naturalWidth)return;
  const from=img.getBoundingClientRect(),to=fitted(img.naturalWidth,img.naturalHeight),el=ghost(img,to);
  document.body.classList.add('fx-zooming');
  const dx=from.left+from.width/2-(to.left+to.width/2),dy=from.top+from.height/2-(to.top+to.height/2),s=Math.max(from.width/to.width,from.height/to.height);
  const radius=getComputedStyle(img).borderRadius||'14px';
  animate(el,[{transform:`translate(${dx}px,${dy}px) scale(${s})`,borderRadius:radius},{transform:'none',borderRadius:'0px'}],{duration:340,easing:'cubic-bezier(.2,.85,.25,1)'})
    .finished.catch(()=>{}).finally(()=>{animate(el,[{opacity:1},{opacity:0}],{duration:160}).finished.catch(()=>{}).finally(()=>{el.remove();});document.body.classList.remove('fx-zooming');});
}
export function zoomToThumbnail(media,thumb){
  const img=thumb?.querySelector('img');
  if(calmFx()||!img||!media||media.tagName!=='IMG'||!media.naturalWidth)return false;
  const to=img.getBoundingClientRect();if(to.bottom<0||to.top>innerHeight||!to.width)return false;
  const from=media.getBoundingClientRect();if(!from.width)return false;
  const el=ghost(media,from);
  const dx=to.left+to.width/2-(from.left+from.width/2),dy=to.top+to.height/2-(from.top+from.height/2),s=Math.max(to.width/from.width,to.height/from.height);
  animate(el,[{transform:'none',borderRadius:'0px',opacity:1},{transform:`translate(${dx}px,${dy}px) scale(${s})`,borderRadius:'14px',opacity:1}],{duration:280,easing:'cubic-bezier(.3,.7,.2,1)',fill:'forwards'})
    .finished.catch(()=>{}).finally(()=>el.remove());
  return true;
}

// ---------- A reaction flies from the menu to its message ----------
function arc(from,to,lift){
  const frames=[];
  for(let i=0;i<=12;i++){const t=i/12,u=1-t,cx=(from.x+to.x)/2,cy=Math.min(from.y,to.y)-lift;
    const x=u*u*from.x+2*u*t*cx+t*t*to.x,y=u*u*from.y+2*u*t*cy+t*t*to.y,scale=t<.45?1.4+t*1.6:2.1-(t-.45)*2;
    frames.push({transform:`translate(${x}px,${y}px) translate(-50%,-50%) scale(${scale})`,offset:t});}
  return frames;
}
export function flyReaction(fromRect,emoji,messageId){
  if(calmFx()||!fromRect||!emoji)return;
  const chip=document.querySelector(`.message[data-id="${cssEscape(String(messageId))}"] .reaction[data-react="${cssEscape(emoji)}"]`);if(!chip)return;
  const target=chip.getBoundingClientRect();if(!target.width)return;
  const from={x:fromRect.left+fromRect.width/2,y:fromRect.top+fromRect.height/2},to={x:target.left+14,y:target.top+target.height/2};
  const el=document.createElement('span');el.className='fx-fly';el.textContent=emoji;el.setAttribute('aria-hidden','true');document.body.append(el);
  chip.classList.add('fx-waiting');
  animate(el,arc(from,to,Math.max(60,Math.abs(from.y-to.y)*.35)),{duration:560,easing:'cubic-bezier(.45,.05,.35,1)',fill:'forwards'}).finished.catch(()=>{}).finally(()=>{
    el.remove();
    const now=document.querySelector(`.message[data-id="${cssEscape(String(messageId))}"] .reaction[data-react="${cssEscape(emoji)}"]`)||chip;
    now.classList.remove('fx-waiting');chip.classList.remove('fx-waiting');
    animate(now,[{transform:'scale(.6)'},{transform:'scale(1.35)'},{transform:'scale(1)'}],{duration:380,easing:spring});
    sparkle(to.x,to.y,emoji);
  });
}
function sparkle(x,y,emoji){
  const wrap=document.createElement('div');wrap.className='fx-sparkle';wrap.setAttribute('aria-hidden','true');
  wrap.style.left=x+'px';wrap.style.top=y+'px';
  wrap.innerHTML=Array.from({length:8},(_,i)=>{const a=i/8*6.283;return`<i style="--dx:${Math.round(Math.cos(a)*46)}px;--dy:${Math.round(Math.sin(a)*46)}px">${emoji}</i>`;}).join('');
  document.body.append(wrap);setTimeout(()=>wrap.remove(),700);
}

// ---------- Sending: the plane takes off, the bubble leaves the composer ----------
let launch=null;
export function launchSend(form){
  const send=form?.querySelector('.send'),field=form?.querySelector('.composer-field');
  launch={at:Date.now(),from:field?.getBoundingClientRect()||null};
  if(calmFx()||!send)return;
  const r=send.getBoundingClientRect();if(!r.width)return;
  const plane=document.createElement('div');plane.className='fx-plane';plane.setAttribute('aria-hidden','true');plane.innerHTML=send.innerHTML;
  Object.assign(plane.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});document.body.append(plane);
  animate(plane,[{transform:'none',opacity:1},{transform:'translate(-6px,4px) rotate(-8deg) scale(.92)',opacity:1,offset:.25},{transform:'translate(70px,-90px) rotate(-28deg) scale(.5)',opacity:0}],{duration:520,easing:'cubic-bezier(.5,0,.6,1)'}).finished.catch(()=>{}).finally(()=>plane.remove());
  const record=form.querySelector('#record');animate(record,[{transform:'scale(.3) rotate(-90deg)',opacity:0},{transform:'none',opacity:1}],{duration:340,delay:120,easing:spring,fill:'backwards'});
}

const seen=new WeakMap();
const MOODS=[[/^(❤️|🧡|💛|💚|💙|💜|🖤|🤍|🤎|💖|💗|💓|💞|💕|❤️‍🔥|🩷|🩵|🩶)+$/u,'beat'],[/^(😂|🤣|😆|😹)+$/u,'shake'],[/^(🔥|✨|⚡|💥|🌟|⭐)+$/u,'flicker'],[/^(👍|👋|🙌|👏|🤝|✌️|🤙)+$/u,'wave'],[/^(🎉|🥳|🎊|🎈|🎁|🍾)+$/u,'pop'],[/^(😍|🥰|😘|😻)+$/u,'beat'],[/^(😢|😭|🥺|😿)+$/u,'sob']];
function mood(text){for(const [re,name] of MOODS)if(re.test(text))return name;return'float';}
// Called after every render of the message list.
export function afterMessagesRender(box){
  if(!box)return[];
  const before=seen.get(box),now=new Set(),fresh=[];
  for(const el of box.querySelectorAll('.message[data-key]')){const key=el.dataset.key;now.add(key);if(before&&!before.has(key))fresh.push(el);}
  seen.set(box,now);
  for(const j of box.querySelectorAll('.jumbo-emoji:not([data-mood])'))j.dataset.mood=mood(j.textContent.replace(/\s+/g,''));
  if(calmFx())return fresh;
  for(const el of fresh){const j=el.querySelector('.jumbo-emoji');if(j)animate(j,[{transform:'scale(.2) rotate(-12deg)',opacity:0},{transform:'scale(1.18) rotate(4deg)',opacity:1,offset:.6},{transform:'none'}],{duration:520,easing:spring});}
  // The bubble the person has just sent comes out of the composer.
  if(launch&&Date.now()-launch.at<2500&&launch.from){
    const mine=fresh.filter(el=>el.classList.contains('own')).at(-1),bubble=mine?.querySelector('.bubble');
    if(bubble){const to=bubble.getBoundingClientRect(),from=launch.from;launch=null;
      const dx=from.right-to.right,dy=from.bottom-to.bottom;
      if(Math.abs(dy)<innerHeight)animate(bubble,[{transform:`translate(${dx}px,${dy}px) scale(.92)`,opacity:.4,transformOrigin:'100% 100%'},{transform:'none',opacity:1,transformOrigin:'100% 100%'}],{duration:380,easing:spring});}
  }
  return fresh;
}
// Taps on big emoji: a burst of copies over the screen.
export function bindJumbo(box){
  if(!box||box.dataset.fxJumbo)return;box.dataset.fxJumbo='1';
  box.addEventListener('click',e=>{
    const j=e.target.closest('.jumbo-emoji');if(!j||document.querySelector('.messages .select-mark'))return;
    const text=[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(j.textContent.trim())].map(s=>s.segment).filter(s=>s.trim())[0];
    const img=j.querySelector('img');
    if(text&&emojiBurst(text,e.clientX,e.clientY))animate(j,[{transform:'scale(1)'},{transform:'scale(1.3)'},{transform:'scale(1)'}],{duration:420,easing:spring});
    else if(img&&!calmFx())animate(j,[{transform:'scale(1)'},{transform:'scale(1.3) rotate(6deg)'},{transform:'scale(1)'}],{duration:420,easing:spring});
  });
}
