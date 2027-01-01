import {t as tr,tx} from './i18n.js';
import {preparePhoto,imageType} from './media-compress.js';
import {vipBadge} from './ui.js';
import {accountURL,accountFetch,draftKey,activeAccount} from './account-context.js';
import {saveAction,sendMedia} from './ui.js';
import {$,esc,avatar,icon,api,upload,modal,guard,toast} from './ui.js';
let context,feed=[],event=null,refreshing=null,refreshAgain=false;
import {storyEmoji as moods,storyStickers} from './story-reactions.js';
export function initStories(state,openChat,refresh){context={state,openChat,refresh};refreshStories().catch(()=>{});}
// A refresh asked for while another one runs is not dropped: it runs right after, so a new story always shows up.
export async function refreshStories(){if(!$('#stories-strip'))return;if(refreshing){refreshAgain=true;return refreshing;}refreshing=(async()=>{do{refreshAgain=false;await loadStories();}while(refreshAgain);})();try{await refreshing;}finally{refreshing=null;}}
// The first few unseen story photos are fetched in the background, so a story opens together with its
// picture. Only a few: most stories are never opened, and each full photo is hundreds of KB. Nothing is
// fetched ahead when the device asks to save data or the connection is slow.
const warmed=new Set(),WARM_LIMIT=4;
const thrifty=()=>{const c=navigator.connection;return !!(c&&(c.saveData||/(^|-)2g$/.test(c.effectiveType||'')));};
function warmMedia(list){if(thrifty())return;let left=WARM_LIMIT;for(const s of list){if(left<=0)break;if(s.kind!=='photo'||!s.media||s.viewed||warmed.has(s.media))continue;left--;warmed.add(s.media);const img=new Image();img.decoding='async';img.src=accountURL('/api/media/'+s.media);}}
async function loadStories(){{[feed,event]=await Promise.all([api('/stories'),api('/stories/event').catch(()=>null)]);warmMedia(feed);const live=document.querySelector('[data-story-live]');if(live){const story=feed.find(s=>s.id===live.dataset.storyLive);if(story?.stats)live.textContent='👁 '+story.stats.views+' · ♡ '+story.stats.reactions+' · '+story.stats.replies+tr(' ответов');}const groups=new Map();for(const s of feed){if(!groups.has(s.author.id))groups.set(s.author.id,[]);groups.get(s.author.id).push(s);}for(const list of groups.values())list.sort((a,b)=>a.created-b.created);$('#stories-strip').innerHTML=tx`<button class="story-bubble mine" id="story-add">${avatar(context.state.user.name,context.state.user.avatar)}<b>+</b><small>Моя история</small></button>${[...groups].map(([id,list])=>`<button class="story-bubble ${list.some(s=>!s.viewed)?'unseen':''}" data-story-owner="${id}">${avatar(list[0].author.name,list[0].author.avatar)}<small>${esc(list[0].author.name)} ${vipBadge(list[0].author)}</small></button>`).join('')}<button class="story-bubble ${event?'story-event unseen':''}" id="story-inbox" ${event?tx`aria-label="События: ${esc(event.title)}"`:''}><span>${event?esc(event.emoji||'✨'):'♡'}</span><small>События</small></button>`;$('#story-add').onclick=newStory;$('#story-inbox').onclick=guard(storyInbox);document.querySelectorAll('[data-story-owner]').forEach(el=>el.onclick=()=>{const selected=groups.get(el.dataset.storyOwner);const rest=[...groups.values()].filter(list=>list!==selected).flat();showStories([...selected,...rest]);});}}
function audienceFields(audience='contacts',targets=[]){return tx`<label class="field">Кто увидит<select id="story-audience">${[['everyone',tr('Все')],['contacts',tr('Мои контакты')],['friends',tr('Близкие друзья')],['selected',tr('Выбранные пользователи')],['except',tr('Все, кроме…')],['self',tr('Только я')]].map(([v,t])=>`<option value="${v}" ${audience===v?'selected':''}>${t}</option>`).join('')}</select></label><label class="field">ID выбранных пользователей / исключений<input id="story-targets" value="${esc(targets.join(', '))}" placeholder="ID через запятую"></label>`;}
const audienceData=()=>({audience:$('#story-audience').value,targets:$('#story-targets').value.split(',').map(x=>x.trim()).filter(Boolean)});
const GRADIENTS={aurora:['#0f3d33','#2a9d8f','#a8e6cf'],sunset:['#ff7e5f','#ff5e8a','#feb47b'],ocean:['#1e3c72','#2a5298','#6dd5ed'],peach:['#ffd1b3','#ffb199','#ff9ec4'],lilac:['#a18cd1','#c3a6f5','#fbc2eb'],night:['#0f0c29','#302b63','#24243e'],mint:['#d4fc79','#96e6a1','#5fd3b5'],candy:['#ff9a9e','#fecfef','#a1c4fd']};
const SOLIDS=['#153d32','#101418','#f4efe9','#ff6b6b','#ffd36e','#4dabf7','#9775fa','#f783ac'];
const TEXT_COLORS=['#ffffff','#111111','#ffd36e','#ff8fb3','#7ee0b5','#8fd8ff','#b590ff','#ff6b6b'];
const FONTS=[['sans-serif',tr('Обычный')],['serif',tr('Классика')],['monospace',tr('Код')]];
export const storyBackground=d=>GRADIENTS[d?.gradient]?`linear-gradient(160deg,${GRADIENTS[d.gradient].join(',')})`:(d?.background||'#153d32');
// Story designs use a 360px reference width. Preserve the chosen size where
// possible, then reduce long captions to a readable minimum before scrolling.
function fitCaption(text,box,size,preview=false){
  if(!text||!box?.clientWidth)return;
  const scale=Math.min(1.25,box.clientWidth/360);
  const min=preview?Math.max(8,16*scale):16;
  let px=Math.max(min,size*scale);
  const apply=()=>text.style.setProperty('font-size',px+'px','important');
  apply();
  while(px>min&&text.scrollHeight>text.clientHeight+1){
    px=Math.max(min,Math.floor(px*.9));
    apply();
  }
  text.classList.toggle('story-overflow',text.scrollHeight>text.clientHeight+1);
}
const STORY_TYPES='image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm';
// Like Telegram and VK: a new story starts from the photo picker, the editor opens with the chosen media.
// The input is clicked synchronously so browsers treat it as part of the user's tap.
export function newStory(){if(!context?.state?.user?.vip){toast(tr('Публиковать истории можно только с Cipherion VIP'));return;}const input=document.createElement('input');input.type='file';input.accept=STORY_TYPES;input.multiple=true;input.hidden=true;document.body.append(input);
 const done=()=>input.remove();input.addEventListener('cancel',done);input.onchange=guard(async()=>{const files=[...input.files];done();if(files.length)await storyEditor({files});});input.click();}
export async function storyEditor({files:initial=[]}={}){modal(tr('Новая история'),tx`<form id="story-editor" class="story-composer">
 <div class="sc-work"><div class="sc-preview"><div class="sc-stage story-editor-preview">
  <canvas id="story-canvas" width="720" height="1280"></canvas><video id="story-video" playsinline loop hidden></video>
  <div id="story-text-preview" aria-live="polite"></div>
  <div class="sc-empty" id="story-empty"><b>Ваша история</b><span>Напишите текст или добавьте фото и видео</span></div>
 </div><div class="sc-tools">
  <label class="sc-media" title="Фото или видео" aria-label="Фото или видео">${icon('image')}<span>Фото / видео</span><input id="story-file" type="file" accept="${STORY_TYPES}" multiple hidden></label>
  <div class="sc-rail"><button type="button" data-sc-tab="text" title="Текст">Аа</button><button type="button" id="story-draw-toggle" title="Рисовать">${icon('edit')}</button><button type="button" data-sc-tab="stickers" title="Стикеры">${icon('emoji')}</button><button type="button" data-sc-tab="bg" title="Фон">${icon('palette')}</button><button type="button" id="story-undo" title="Отменить" aria-label="Отменить">↶</button></div>
 </div>
  <span class="sc-files" id="story-files" hidden></span>
 </div>
 <div class="sc-panel">
  <div class="sc-tabs" role="tablist">${[['text',tr('Текст')],['bg',tr('Фон')],['stickers',tr('Стикеры')],['settings',tr('Настройки')]].map(([k,t])=>`<button type="button" role="tab" data-sc-tab="${k}">${t}</button>`).join('')}</div>
  <div class="sc-pane" data-sc-pane="text"><textarea id="story-caption" maxlength="2000" rows="2" placeholder="Что нового?"></textarea>
   <div class="sc-row">${FONTS.map(([v,t])=>`<button type="button" class="chip" data-sc-font="${v}" style="font-family:${v}">${t}</button>`).join('')}<span class="sc-sep"></span>${[['plain',tr('Аа')],['bubble',tr('Плашка')],['outline',tr('Контур')]].map(([v,t])=>`<button type="button" class="chip" data-sc-style="${v}">${t}</button>`).join('')}</div>
   <div class="sc-row">${[['top',tr('Сверху')],['center',tr('Центр')],['bottom',tr('Снизу')]].map(([v,t])=>`<button type="button" class="chip" data-sc-position="${v}">${t}</button>`).join('')}<label class="sc-range">Размер<input id="story-size" type="range" min="16" max="64" value="30"></label></div>
   <div class="sc-swatches">${TEXT_COLORS.map(c=>tx`<button type="button" class="sc-dot" data-sc-color="${c}" style="--c:${c}" aria-label="Цвет ${c}"></button>`).join('')}<label class="sc-dot custom" title="Свой цвет"><input id="story-color" type="color" value="#ffffff"></label></div>
   <div class="sc-row sc-emoji">${moods.map(e=>`<button type="button" class="chip" data-story-emoji="${e}">${e}</button>`).join('')}</div></div>
  <div class="sc-pane" data-sc-pane="bg" hidden><span class="sc-label">Градиенты</span><div class="sc-swatches big">${Object.entries(GRADIENTS).map(([k,c])=>`<button type="button" class="sc-dot" data-sc-gradient="${k}" style="--c:linear-gradient(160deg,${c.join(',')})" aria-label="${k}"></button>`).join('')}</div>
   <span class="sc-label">Цвета</span><div class="sc-swatches big">${SOLIDS.map(c=>`<button type="button" class="sc-dot" data-sc-bg="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}<label class="sc-dot custom" title="Свой цвет"><input id="story-bg" type="color" value="#153d32"></label></div>
   <label class="toggle-row">Заполнить кадр фото (обрезка)<input id="story-crop" type="checkbox" checked></label></div>
  <div class="sc-pane" data-sc-pane="stickers" hidden><div class="sc-row" id="story-sticker-packs"><span class="pe-hint">Загружаем наборы…</span></div><div class="sc-sticker-grid" id="story-sticker-list"></div>
   <div class="sc-row" id="story-layer-tools" hidden><label class="sc-range">Размер стикера<input id="story-sticker-size" type="range" min="60" max="520" value="220"></label><button type="button" class="chip danger" id="story-layer-remove">Убрать</button></div><p class="pe-hint">Нажмите на стикер, чтобы добавить. Перетаскивайте его пальцем прямо на превью.</p></div>
  <div class="sc-pane" data-sc-pane="settings" hidden>${audienceFields()}
   <label class="studio-field studio-slider"><span class="studio-label">Длительность показа<output id="story-duration-out">6 с</output></span><input id="story-duration" type="range" min="1" max="15" value="6"></label>
   <div id="story-video-options" hidden><label class="field">Начало видео, сек.<input id="story-start" type="number" min="0" max="600" value="0"></label><label class="toggle-row">Видео без звука<input id="story-muted" type="checkbox"></label></div>
   <label class="toggle-row">Разрешить ответы<input id="story-replies" type="checkbox" checked></label>
   <button type="button" class="pe-link" id="story-prefs"><i>${icon('people')}</i><span><b>Близкие друзья и уведомления</b><small>Кому показывать и о чём сообщать</small></span>${icon('chevron')}</button></div>
 </div>
 </div><div class="sc-publish"><progress id="story-progress" max="100" value="0" hidden></progress><button class="primary" id="story-publish">${icon('send')} Опубликовать на 24 часа</button></div>
</form>`,true);
 const dialog=$('#modal');dialog.classList.add('story-composer-modal');
 let file,files=[],published=0,image,objectUrl,strokes=[],layers=[],selected=null,drawing,drag,drawMode=false;
 const look={background:'#153d32',gradient:'aurora',color:'#ffffff',font:'sans-serif',position:initial.length?'bottom':'center',textStyle:'plain'};
 if(initial.length)$('#story-size').value=16;
 const canvas=$('#story-canvas'),ctx=canvas.getContext('2d'),video=$('#story-video');
 const design=()=>({...look,size:Number($('#story-size').value),muted:$('#story-muted').checked,start:Number($('#story-start').value),duration:Number($('#story-duration').value)});
 function fillBackground(){if(GRADIENTS[look.gradient]){const g=ctx.createLinearGradient(0,0,720*.5,1280);GRADIENTS[look.gradient].forEach((c,i,a)=>g.addColorStop(i/(a.length-1),c));ctx.fillStyle=g;}else ctx.fillStyle=look.background;ctx.fillRect(0,0,720,1280);}
 function paint(){const d=design(),isVideo=!!file?.type.startsWith('video/');const stage=$('.sc-stage');stage.style.background=storyBackground(d);
  const text=$('#story-text-preview');text.textContent=$('#story-caption').value;Object.assign(text.style,{color:d.color,fontFamily:d.font});text.dataset.position=d.position;text.dataset.style=d.textStyle;
  dialog.querySelector('.sc-media span').textContent=file?tr('Сменить'):tr('Фото / видео');$('#story-empty').hidden=!!(file||$('#story-caption').value||layers.length||strokes.length);
  fillBackground();if(image){const scale=($('#story-crop').checked?Math.max:Math.min)(720/image.width,1280/image.height),w=image.width*scale,h=image.height*scale;ctx.drawImage(image,(720-w)/2,(1280-h)/2,w,h);}
  for(const line of strokes){ctx.strokeStyle=line.color;ctx.lineWidth=line.width;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();line.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();}
  for(const l of layers){ctx.drawImage(l.img,l.x-l.size/2,l.y-l.size/2,l.size,l.size);if(l===selected&&!drawMode){ctx.save();ctx.setLineDash([14,10]);ctx.strokeStyle='rgba(255,255,255,.85)';ctx.lineWidth=4;ctx.strokeRect(l.x-l.size/2-8,l.y-l.size/2-8,l.size+16,l.size+16);ctx.restore();}}
  video.muted=d.muted;canvas.hidden=isVideo;video.hidden=!isVideo;$('#story-video-options').hidden=!isVideo;
  const max=isVideo?60:15,dur=$('#story-duration');if(Number(dur.max)!==max){dur.max=max;if(Number(dur.value)>max)dur.value=max;}$('#story-duration-out').textContent=dur.value+tr(' с');
  $('#story-layer-tools').hidden=!selected;$('#story-draw-toggle').classList.toggle('active',drawMode);stage.classList.toggle('drawing',drawMode);
  const standard=!!file&&d.position==='bottom'&&d.textStyle==='plain';
  text.classList.toggle('sc-description',standard);
  if(standard)text.classList.remove('story-overflow');
  if(standard)text.style.setProperty('font-size',Math.max(9,stage.clientWidth*d.size/360)+'px','important');
  else fitCaption(text,stage,d.size,true);
  for(const [attr,value]of [['scFont',d.font],['scStyle',d.textStyle],['scPosition',d.position],['scColor',d.color],['scGradient',look.gradient],['scBg',look.gradient?'':look.background]])dialog.querySelectorAll(`[data-${attr.replace(/[A-Z]/g,m=>'-'+m.toLowerCase())}]`).forEach(b=>b.classList.toggle('active',b.dataset[attr]===value));}
 function showTab(name,focus=true){dialog.querySelectorAll('.sc-tabs [data-sc-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.scTab===name);b.setAttribute('aria-selected',b.dataset.scTab===name);});dialog.querySelectorAll('[data-sc-pane]').forEach(p=>p.hidden=p.dataset.scPane!==name);if(name==='stickers')loadPacks().catch(()=>{});if(name==='text'&&focus)$('#story-caption').focus({preventScroll:true});}
 dialog.querySelectorAll('[data-sc-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.scTab));
 const bind=(attr,fn)=>dialog.querySelectorAll(`[data-${attr}]`).forEach(b=>b.onclick=()=>{fn(b.dataset[attr.replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]);paint();navigator.vibrate?.(6);});
 bind('sc-font',v=>look.font=v);bind('sc-style',v=>look.textStyle=v);bind('sc-position',v=>look.position=v);bind('sc-color',v=>{look.color=v;$('#story-color').value=v;});bind('sc-gradient',v=>look.gradient=v);bind('sc-bg',v=>{look.gradient='';look.background=v;$('#story-bg').value=v;});
 $('#story-color').oninput=e=>{look.color=e.target.value;paint();};$('#story-bg').oninput=e=>{look.gradient='';look.background=e.target.value;paint();};
 async function useFiles(list){if(!list.length)return;if(list.some(f=>f.size>50*1024*1024))throw Error(tr('Файл должен быть до 50 МБ'));files=list;file=files[0];if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(file);image=null;strokes=[];layers=[];selected=null;published=0;const isVideo=isVideoFile(file);video.pause();video.removeAttribute('src');if(isVideo){video.src=objectUrl;drawMode=false;$('#story-duration').max=60;$('#story-duration').value=30;video.play().catch(()=>{});}else{const picture=new Image();picture.src=objectUrl;try{await picture.decode();image=picture;}catch{/* HEIC and other formats the browser cannot draw are converted on publish */}}$('#story-files').hidden=files.length<2;$('#story-files').textContent=files.length+tr(' файла · остальные опубликуются следом');paint();}
 $('#story-start').onchange=()=>{if(Number.isFinite(video.duration))video.currentTime=Math.min(design().start,Math.max(0,video.duration-1));};
 $('#story-file').onchange=guard(e=>useFiles([...e.target.files]));
 for(const input of dialog.querySelectorAll('#story-editor input:not([type=file]):not([type=color]),#story-editor select,#story-caption'))input.addEventListener('input',paint);
 const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*720/r.width,(e.clientY-r.top)*1280/r.height];};
 canvas.onpointerdown=e=>{const [x,y]=point(e);canvas.setPointerCapture(e.pointerId);if(drawMode){drawing={color:look.color,width:Math.max(6,Number($('#story-size').value)/3),points:[[x,y]]};strokes.push(drawing);return;}selected=[...layers].reverse().find(l=>Math.abs(l.x-x)<l.size/2+12&&Math.abs(l.y-y)<l.size/2+12)||null;if(selected){drag={dx:x-selected.x,dy:y-selected.y};layers=[...layers.filter(l=>l!==selected),selected];$('#story-sticker-size').value=selected.size;}paint();};
 canvas.onpointermove=e=>{const [x,y]=point(e);if(drawing){drawing.points.push([x,y]);paint();}else if(drag&&selected){selected.x=Math.max(0,Math.min(720,x-drag.dx));selected.y=Math.max(0,Math.min(1280,y-drag.dy));paint();}};
 canvas.onpointerup=canvas.onpointercancel=()=>{drawing=null;drag=null;};
 $('#story-draw-toggle').onclick=()=>{if(file?.type.startsWith('video/')){toast(tr('Рисовать можно на фото и текстовых историях'));return;}drawMode=!drawMode;selected=null;if(drawMode)toast(tr('Рисуйте пальцем по превью. Цвет — во вкладке «Текст»'));paint();};
 $('#story-undo').onclick=()=>{if(strokes.length)strokes.pop();else if(layers.length){layers.pop();selected=null;}paint();};
 $('#story-sticker-size').oninput=e=>{if(selected){selected.size=Number(e.target.value);paint();}};
 $('#story-layer-remove').onclick=()=>{layers=layers.filter(l=>l!==selected);selected=null;paint();};
 let packsLoaded=false;
 async function loadPacks(){if(packsLoaded)return;packsLoaded=true;const [installed,mine]=await Promise.all([api('/packs?mode=installed').catch(()=>[]),api('/packs?mode=mine').catch(()=>[])]);const seen=new Set(),list=[...installed,...mine].filter(p=>p.kind!=='emoji'&&!seen.has(p.id)&&seen.add(p.id));const bar=$('#story-sticker-packs');if(!bar)return;if(!list.length){bar.innerHTML=tr('<span class="pe-hint">Добавьте наборы стикеров в чате — они появятся здесь.</span>');return;}bar.innerHTML=list.map(p=>`<button type="button" class="chip" data-story-pack="${esc(p.id)}">${p.cover?`<img src="${esc(accountURL(p.cover))}" alt="">`:''}${esc(p.title)}</button>`).join('');bar.querySelectorAll('[data-story-pack]').forEach(b=>b.onclick=guard(()=>openPack(b.dataset.storyPack)));await openPack(list[0].id);}
 async function openPack(id){dialog.querySelectorAll('[data-story-pack]').forEach(b=>b.classList.toggle('active',b.dataset.storyPack===id));const p=await api('/packs/'+id);const grid=$('#story-sticker-list');if(!grid)return;grid.innerHTML=p.items.map(i=>`<button type="button" data-story-stamp="${esc(i.id)}" title="${esc(i.label||tr('Стикер'))}"><img src="${esc(accountURL(i.poster||i.url))}" ${i.animated?`data-motion="${esc(accountURL(i.url))}" data-poster="${esc(accountURL(i.poster))}"`:''} alt="${esc(i.label||tr('Стикер'))}" loading="lazy"></button>`).join('');grid.querySelectorAll('[data-story-stamp]').forEach(b=>b.onclick=guard(async()=>{if(file?.type.startsWith('video/'))throw Error(tr('Стикеры доступны для фото и текстовых историй'));const item=p.items.find(i=>i.id===b.dataset.storyStamp),stamp=new Image();stamp.src=accountURL(item.poster||item.url);await stamp.decode();selected={img:stamp,x:360,y:560+layers.length*40,size:220};layers.push(selected);drawMode=false;$('#story-sticker-size').value=220;paint();navigator.vibrate?.(8);}));}
 dialog.querySelectorAll('[data-story-emoji]').forEach(b=>b.onclick=()=>{$('#story-caption').value+=b.dataset.storyEmoji;paint();});$('#story-prefs').onclick=guard(storyPreferences);
 const audience=$('#story-audience'),targets=$('#story-targets').closest('label');const syncAudience=()=>{targets.hidden=!['selected','except'].includes(audience.value);};audience.addEventListener('change',syncAudience);syncAudience();
 $('#story-editor').onsubmit=guard(async e=>{e.preventDefault();const button=$('#story-publish');button.disabled=true;const progress=$('#story-progress');progress.value=0;progress.hidden=false;const keep=selected;selected=null;paint();try{const list=files.length?files:[null],base={caption:$('#story-caption').value,design:design(),...audienceData(),replies:$('#story-replies').checked};if(!files.length&&!base.caption.trim()&&!layers.length&&!strokes.length)throw Error(tr('Добавьте текст, фото или стикер'));
   // The edited first photo is taken from the editor canvas; if that fails, the original photo is used.
   let first=list[0];if(published===0&&(image||layers.length||strokes.length)&&!(first&&isVideoFile(first))){const blob=await new Promise(r=>{try{canvas.toBlob(r,'image/jpeg',.9);}catch{r(null);}});if(blob?.size)first=new File([blob],'story.jpg',{type:'image/jpeg'});}
   const items=[first,...list.slice(1)],shares=items.map(()=>0),show=()=>{progress.value=Math.min(99,shares.reduce((a,b)=>a+b,0)/items.length*100);};
   // All files upload at the same time (two at once), and are published in the order they were chosen.
   const limit=twoAtOnce();for(let i=0;i<published;i++)shares[i]=1;const uploads=items.map((f,i)=>i<published||!f?Promise.resolve(null):limit(()=>uploadProgress(f,p=>{shares[i]=p/100;show();})).then(r=>(shares[i]=1,show(),r)));uploads.forEach(u=>u.catch(()=>{}));
   for(let i=published;i<items.length;i++){const media=await uploads[i];const f=items[i];await api('/stories','POST',{...base,kind:f?(media.type||f.type).startsWith('video/')?'video':'photo':'text',media:media?.id});published=i+1;}
   progress.value=100;dialog.close();toast(items.length>1?tr('Истории опубликованы'):tr('История опубликована'));await refreshStories();}catch(error){selected=keep;paint();if(published)toast(tr('Опубликовано ')+published+tr(' из ')+files.length+tr('. Нажмите «Опубликовать», чтобы отправить остальные'));throw error;}finally{button.disabled=false;progress.hidden=true;}});

 const resize=new ResizeObserver(()=>{if(canvas.isConnected)paint();});
 resize.observe(canvas.parentElement);
 dialog.addEventListener('close',()=>{resize.disconnect();dialog.classList.remove('story-composer-modal');video.pause();if(objectUrl)URL.revokeObjectURL(objectUrl);},{once:true});
 showTab('text',!initial.length);paint();requestAnimationFrame(paint);
 if(initial.length)await useFiles(initial);
}
// Runs at most two tasks at the same time, in the order they were added.
function twoAtOnce(){let active=0;const queue=[];const pump=()=>{while(active<2&&queue.length){const [task,resolve,reject]=queue.shift();active++;Promise.resolve().then(task).then(resolve,reject).finally(()=>{active--;pump();});}};return task=>new Promise((resolve,reject)=>{queue.push([task,resolve,reject]);pump();});}
const isVideoFile=f=>!!f&&(f.type||'').startsWith('video/');
// Photos are shrunk and turned into JPEG (HEIC from iPhone too) before upload; busy server and lost connection are retried.
async function uploadProgress(original,onprogress){const file=isVideoFile(original)?original:await preparePhoto(original);if(file.size>50*1024*1024)throw Error(tr('Истории: файл до 50 МБ'));const type=file.type||imageType(file)||'application/octet-stream';
 return sendMedia(file,activeAccount(),()=>new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST','/api/media');xhr.setRequestHeader('Content-Type',type);xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name||'story'));if(activeAccount())xhr.setRequestHeader('X-Cipherion-Account',activeAccount());xhr.upload.onprogress=e=>{if(e.lengthComputable)onprogress(e.loaded/e.total*100);};xhr.onerror=()=>reject(Object.assign(Error(tr('Нет соединения. Проверьте интернет и повторите.')),{transient:true}));xhr.ontimeout=xhr.onerror;xhr.onload=()=>{let r=null;try{r=JSON.parse(xhr.responseText);}catch{}if(xhr.status<300&&r?.id)return resolve(r);reject(Object.assign(Error(r?.error||tr('Сервер временно недоступен. Попробуйте ещё раз.')),{status:xhr.status,transient:!r?.error&&(xhr.status>=500||xhr.status===0)}));};xhr.send(file);}));}
const heartIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 21S2 15 2 8.5C2 3 8 1 12 6c4-5 10-3 10 2.5C22 15 12 21 12 21Z"/></svg>';
function reactionHTML(value){
 const sticker=storyStickers.get(value);
 return sticker?`<img class="story-stamp" src="${sticker.src}" alt="${esc(tr(sticker.label))}">`:esc(value);
}

function bindReactions(overlay,s,pause,isPaused){
 const heart=overlay.querySelector('#story-like'),panel=overlay.querySelector('.story-picker');
 let timer,held=false,pending=false,wasPaused=false;
 const update=()=>{
   heart.innerHTML=!s.reaction||s.reaction===moods[0]?heartIcon:reactionHTML(s.reaction);
   heart.setAttribute('aria-pressed',String(!!s.reaction));
   for(const option of panel.querySelectorAll('[data-react]'))option.setAttribute('aria-pressed',String(option.dataset.react===s.reaction));
 };
 update();
 const choose=guard(async value=>{
   if(pending)return;
   pending=true;
   try{
     const reaction=s.reaction===value?'':value;
     await api('/stories/'+s.id+'/reaction','POST',{reaction});
     s.reaction=reaction;update();
   }finally{pending=false;}
 });
 function hide(){
   if(panel.hidden)return;
   panel.hidden=true;heart.setAttribute('aria-expanded','false');
   pause(wasPaused);
 }
 function show(){
   if(!panel.hidden||!heart.isConnected)return;
   if(timer===undefined)wasPaused=isPaused();
   clearTimeout(timer);
   timer=undefined;
   if(!panel.childElementCount){
     panel.innerHTML=[moods,[...storyStickers.keys()]].map(group=>`<div>${group.map(value=>`<button type="button" data-react="${value}">${reactionHTML(value)}</button>`).join('')}</div>`).join('');
     update();
   }
   held=true;pause(true);
   panel.hidden=false;heart.setAttribute('aria-expanded','true');
   heart.focus({preventScroll:true});
 }
 panel.onclick=e=>{
   const option=e.target.closest('[data-react]');
   if(option){choose(option.dataset.react);hide();}
 };
 heart.addEventListener('pointerdown',e=>{
   if(e.button!==0||e.isPrimary===false)return;
   held=false;
   if(!panel.hidden)return;
   wasPaused=isPaused();pause(true);
   timer=setTimeout(show,420);
 });
 const endPress=()=>{
   if(timer===undefined)return;
   clearTimeout(timer);timer=undefined;pause(wasPaused);
 };
 for(const type of ['pointerup','pointercancel','pointerleave'])heart.addEventListener(type,endPress);
 heart.oncontextmenu=e=>{e.preventDefault();show();};
 heart.onclick=e=>{
   if(held&&e.detail){held=false;return;}
   if(!panel.hidden)hide();else choose(moods[0]);
 };
 heart.onkeydown=e=>{
   if(e.key==='ArrowUp'||e.key==='ArrowDown'){
     e.preventDefault();show();panel.querySelector('button').focus();
   }
 };
 const stage=heart.closest('.story-stage');
 stage.addEventListener('pointerdown',e=>{
   if(!panel.hidden&&!panel.contains(e.target)&&!heart.contains(e.target)){
     hide();e.stopPropagation();
   }
 },true);
 stage.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!panel.hidden){e.preventDefault();hide();heart.focus();}
 });
}

async function shareStory(id){
 const url=location.origin+'/#story='+encodeURIComponent(id);
 if(navigator.share){
   try{await navigator.share({title:'Cipherion',url});return;}
   catch(error){if(error.name==='AbortError')return;}
 }
 await navigator.clipboard.writeText(url);
 toast(tr('Ссылка скопирована. Права доступа сохраняются.'));
}

export function showStories(list,start=0){
 if(!list.length){toast(tr('Историй пока нет'));return;}
 let generation=0,index=start,elapsed=0,paused=false,loading=true,stamp=performance.now(),frame,closed=false;
 const overlay=document.createElement('dialog');
 overlay.className='story-viewer';
 document.body.append(overlay);
 overlay.showModal();
 let layout=()=>{};
 const resize=new ResizeObserver(()=>layout());
 overlay.onkeydown=e=>{
   if(e.target.closest('input,textarea,.story-picker,#story-like[aria-expanded=true]'))return;
   if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();next(e.key==='ArrowRight'?1:-1);}
   if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();overlay.querySelector('#story-pause')?.click();}
 };
 function stopMedia(){
   resize.disconnect();
   const video=overlay.querySelector('.story-content video');
   if(video){video.pause();video.removeAttribute('src');video.load();}
 }
 function close(){
   if(closed)return;
   closed=true;cancelAnimationFrame(frame);stopMedia();
   overlay.close();overlay.remove();refreshStories().catch(()=>{});
 }
 overlay.addEventListener('cancel',e=>{e.preventDefault();close();});
 function next(delta){
   index+=delta;
   if(index<0||index>=list.length)return close();
   render().catch(fail);
 }
 function fail(error){if(!closed){toast(error.message);close();}}
 async function render(){
   const current=++generation;
   const active=()=>!closed&&current===generation&&overlay.isConnected;
   stopMedia();
   elapsed=0;paused=false;loading=true;
   let s=list[index];
   try{s=await api('/stories/'+s.id);}
   catch{if(active())next(1);return;}
   if(!active())return;
   list[index]=s;
   const d=s.design;
   const segments=list.filter(item=>item.author?.id===s.author.id);
   const position=segments.findIndex(item=>item.id===s.id);
   // Older unedited media captions were saved as plain, centered 30px text.
   const standard=s.kind!=='text'&&d.textStyle==='plain'&&(d.position==='bottom'||(d.position==='center'&&d.size===30));
   const date=new Date(s.created).toLocaleDateString(document.documentElement.lang||'ru',{day:'2-digit',month:'2-digit',year:'2-digit'});
   overlay.innerHTML=tx`<article class="story-stage">
    <div class="story-card" style="background:${s.kind==='photo'?'#090909':esc(storyBackground(d))}">
     <div class="story-progress">${segments.map((_,i)=>`<span><i class="${i===position?'current':''}" style="width:${i<position?100:0}%"></i></span>`).join('')}</div>
     <header>${avatar(s.author.name,s.author.avatar)}
      <div><b title="${esc(s.author.name)}"><span>${esc(s.author.name)}</span>${vipBadge(s.author)}</b><small>${date}</small></div>
      <button id="story-pause" aria-label="Пауза / продолжить"></button>
      ${s.kind==='video'?tr('<button id="story-sound" aria-label="Звук вкл. / выкл."></button>'):''}
      <button id="story-menu" aria-label="Меню">${icon('more')}</button>
      <button id="story-exit" aria-label="Закрыть">${icon('close')}</button>
     </header>
     <div class="story-content">
      ${s.kind==='photo'?tx`<img src="${accountURL('/api/media/'+s.media)}" alt="История" draggable="false">`:s.kind==='video'?`<video src="${accountURL('/api/media/'+s.media)}#t=${d.start||0}" playsinline ${d.muted?'muted':''}></video>`:''}
      ${standard?`<div class="story-description" style="color:${esc(d.color)};font-family:${esc(d.font)};--caption-size:${d.position==='bottom'?d.size:16}" ${s.caption?'':'hidden'}><p>${esc(s.caption)}</p><button hidden aria-expanded="false"></button></div>`:
        `<div class="story-frame"><p data-position="${d.position}" data-style="${esc(d.textStyle||'plain')}" style="color:${esc(d.color)};font-family:${esc(d.font)}">${esc(s.caption)}</p></div>`}
      <button class="story-prev" aria-label="Предыдущая">‹</button><button class="story-next" aria-label="Следующая">›</button>
     </div>
    </div>
    <footer>
     ${s.own?tx`<button id="story-viewers" data-story-live="${s.id}">👁 ${s.stats.views} · ♡ ${s.stats.reactions} · ${s.stats.replies} ответов</button>`:
       s.replies?tx`<form id="story-reply"><input name="body" required maxlength="3000" placeholder="${tr('Ответить сообщением…')}"><button aria-label="${tr('Отправить')}">${icon('arrow')}</button></form>`:''}
     <button id="story-share" aria-label="${tr('Поделиться')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 20c0-7 3-11 11-12V3l8 8-8 8v-5c-5 0-8 2-11 6Z"/></svg></button>
     ${s.own?'':`<button id="story-like" aria-label="${tr('Нравится')}" aria-expanded="false" aria-controls="story-reactions" title="${tr('Удерживайте для выбора реакции')}"></button>
       <div id="story-reactions" class="story-picker" role="group" aria-label="${tr('Выбрать реакцию')}" hidden></div>`}
    </footer>
   </article>`;
   // Replacing a focused control otherwise sends subsequent arrow keys to the body.
   overlay.focus({preventScroll:true});
   const q=selector=>overlay.querySelector(selector);
   const content=q('.story-content'),box=q('.story-frame'),caption=q('.story-frame p'),video=q('.story-content video'),photo=q('.story-content img');
   q('#story-exit').onclick=close;
   q('.story-prev').onclick=()=>next(-1);
   q('.story-next').onclick=()=>next(1);
   const control=q('#story-pause');
   function pause(value){
     paused=value;
     control.innerHTML=value?'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z"/></svg>':'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg>';
     control.setAttribute('aria-pressed',String(value));
     stamp=performance.now();
     if(!video)return;
     if(value)video.pause();
     else video.play().catch(()=>{if(active()&&!paused)pause(true);});
   }
   const description=q('.story-description');
   let expanded=false,resume=false;
   layout=()=>{
     if(!active())return;
     if(caption){
       fitCaption(caption,box,d.size);
       if(caption.classList.contains('story-overflow'))pause(true);
     }else if(!description.hidden){
       const text=description.querySelector('p'),more=description.querySelector('button');
       more.hidden=!expanded&&text.scrollHeight<=text.clientHeight+1;
       more.textContent=expanded?tr('Свернуть'):tr('Показать больше');
       more.setAttribute('aria-expanded',String(expanded));
     }
   };
   if(description)description.querySelector('button').onclick=()=>{
     expanded=!expanded;
     description.classList.toggle('expanded',expanded);
     if(expanded){resume=!paused;pause(true);}else if(resume)pause(false);
     layout();
   };
   q('#story-share').onclick=guard(async()=>{
     const resume=!paused;pause(true);
     try{await shareStory(s.id);}finally{if(active()&&resume)pause(false);}
   });
   if(video){
     const sound=q('#story-sound');
     const syncSound=()=>{sound.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-4v14l-5-4H3z M16 9${video.muted?'l6 6m0-6-6 6':'q3 3 0 6m3-9q6 6 0 12'}"/></svg>`;sound.setAttribute('aria-pressed',String(!video.muted));};
     syncSound();
     sound.onclick=()=>{video.muted=!video.muted;syncSound();};
     video.onloadedmetadata=()=>{video.currentTime=Math.min(d.start||0,Math.max(0,video.duration-1));};
     video.onended=()=>{if(active()&&!paused)next(1);};
   }
   pause(false);layout();resize.observe(content);
   // Start the timer only after media is ready. A retry must precede the #t fragment.
   const ready=()=>{if(active()){loading=false;stamp=performance.now();content.classList.remove('story-loading');}};
   const media=photo||video;
   if(media){
     content.classList.add('story-loading');
     let retried=false;
     media.onerror=()=>{
       if(!active())return;
       if(retried){ready();toast(tr('Не удалось загрузить медиа истории'));return;}
       retried=true;
       const url=new URL(media.src);url.searchParams.set('retry',Date.now());media.src=url.href;
       if(video&&!paused)pause(false);
     };
     if(photo?.complete&&photo.naturalWidth||video?.readyState>=2)ready();
     else media.addEventListener(photo?'load':'loadeddata',ready,{once:true});
   }else ready();
   for(const ahead of list.slice(index+1,index+3))if(ahead.kind==='photo'&&ahead.media){const img=new Image();img.src=accountURL('/api/media/'+ahead.media);}
   let down;
   content.onpointerdown=e=>{
     if(e.target.closest('button,.story-description.expanded'))return;
     if(e.target.closest('.story-overflow')){pause(true);return;}
     down={x:e.clientX,y:e.clientY,time:Date.now(),paused};
     content.setPointerCapture(e.pointerId);pause(true);
   };
   content.onpointerup=e=>{
     if(!down)return;
     const dx=e.clientX-down.x,dy=e.clientY-down.y;
     if(dy>80)close();
     else if(dy< -80&&s.own){close();viewers(s.id);}
     else if(Math.abs(dx)>60)next(dx<0?1:-1);
     else if(Date.now()-down.time<250)next(e.clientX>content.getBoundingClientRect().left+content.clientWidth/2?1:-1);
     else pause(down.paused);
     down=null;
   };
   content.onpointercancel=()=>{if(down)pause(down.paused);down=null;};
   control.onclick=()=>pause(!paused);
   q('#story-menu').onclick=()=>storyMenu(s,close);
   if(s.own)q('#story-viewers').onclick=()=>{close();viewers(s.id);};
   if(!s.own)bindReactions(overlay,s,pause,()=>paused);
   const reply=q('#story-reply');
   if(reply){
     reply.onfocusin=()=>pause(true);
     reply.onsubmit=guard(async e=>{
       e.preventDefault();
       const result=await api('/stories/'+s.id+'/reply','POST',Object.fromEntries(new FormData(reply)));
       close();await context.refresh();await context.openChat(result.chat);
     });
   }
   await api('/stories/'+s.id+'/view','POST',{}).catch(error=>{if(active())toast(error.message);});
 }
 function animate(time){
   if(!overlay.isConnected){close();return;}
   const design=list[index].design;
   let duration=design?.duration||6;
   const video=overlay.querySelector('.story-content video');
   if(video&&Number.isFinite(video.duration)&&!loading){
     const offset=Math.min(design.start||0,Math.max(0,video.duration-1));
     duration=Math.min(duration,video.duration-offset);
     elapsed=Math.max(0,video.currentTime-offset);
   }else if(!paused&&!loading&&!document.hidden)elapsed+=Math.max(0,time-stamp)/1000;
   stamp=time;
   const progress=overlay.querySelector('.story-progress i.current');
   if(progress)progress.style.width=Math.min(100,elapsed/duration*100)+'%';
   if(!loading&&!paused&&elapsed>=duration)next(1);
   if(!closed)frame=requestAnimationFrame(animate);
 }
 render().catch(fail);frame=requestAnimationFrame(animate);
}
async function viewers(id){const d=await api('/stories/'+id+'/viewers');modal(tr('Просмотрели'),tx`<div class="story-stats">
 <span><b>${d.stats.views}</b>${tr('Зрители')}</span>
 <span><b>${d.stats.reactions}</b>${tr('Реакции')}</span>
 <span><b>${d.stats.replies}</b>${tr('Ответы')}</span>
</div>${d.viewers.map(v=>`<div class="person">${avatar(v.user.name,v.user.avatar)}<div><b>${esc(v.user.name)} ${vipBadge(v.user)}</b><small>@${esc(v.user.username)} · ${new Date(v.viewed).toLocaleString('ru')}</small></div><span>${reactionHTML(v.reaction)}</span></div>`).join('')||tr('<p>Пока никто не посмотрел</p>')}`);}
function storyMenu(s,close){close();modal(tr('История'),tx`${s.media?tx`<a class="secondary" href="${accountURL('/api/media/'+s.media)}" download>Сохранить медиа</a>`:''}<button class="secondary" id="story-copy">Скопировать ссылку</button>${s.own?tx`${audienceFields(s.audience,s.targets)}<label><input type="checkbox" id="edit-replies" ${s.replies?'checked':''}> Разрешить ответы</label><label class="field">Подборка в профиле (пусто — убрать)<input id="story-highlight" maxlength="60" value="${esc(s.highlight)}" placeholder="Проекты, Жизнь…"></label><button class="primary" id="story-save">Сохранить настройки</button><button class="secondary" id="story-stats">Статистика</button><button class="secondary" id="story-republish">Опубликовать повторно</button><button class="secondary danger" id="story-delete">Удалить</button>`:''}`);$('#story-copy').onclick=guard(async()=>{await navigator.clipboard.writeText(location.origin+'/#story='+s.id);toast(tr('Ссылка скопирована. Права доступа сохраняются.'));});if(!s.own)return;$('#story-save').onclick=saveAction(async()=>{await api('/stories/'+s.id,'PATCH',{...audienceData(),highlight:$('#story-highlight').value,replies:$('#edit-replies').checked});$('#modal').close();await refreshStories();});$('#story-delete').onclick=guard(async()=>{if(confirm(tr('Удалить историю окончательно?'))){await api('/stories/'+s.id,'DELETE',{});$('#modal').close();await refreshStories();}});$('#story-stats').onclick=guard(()=>viewers(s.id));$('#story-republish').onclick=guard(async()=>{await api('/stories','POST',{kind:s.kind,media:s.media,caption:s.caption,design:s.design,audience:s.audience,targets:s.targets,replies:s.replies});$('#modal').close();await refreshStories();});}
export async function storyArchive(){const list=await api('/stories?archive=1');modal(tr('Архив историй'),list.map((s,i)=>`<button class="secondary" data-archive="${i}">${new Date(s.created).toLocaleString('ru')} · ${esc(s.caption.slice(0,50)||s.kind)}</button>`).join('')||tr('<p>Здесь появятся ваши истории спустя 24 часа.</p>'));document.querySelectorAll('[data-archive]').forEach(b=>b.onclick=()=>showStories(list,Number(b.dataset.archive)));}
export async function storyPreferences(){const [p,contacts]=await Promise.all([api('/stories/preferences'),api('/contacts')]);modal(tr('Истории: приватность и уведомления'),tx`<form id="story-preferences" class="stack"><label><input name="reactions" type="checkbox" ${p.reactions?'checked':''}> Уведомления о реакциях</label><label><input name="replies" type="checkbox" ${p.replies?'checked':''}> Уведомления об ответах</label><h3>Близкие друзья и новые истории</h3>${contacts.map(c=>tx`<p>${esc(c.name)} <small>${esc(c.id)}</small><label><input type="checkbox" data-friend="${c.id}" ${p.friends.includes(c.id)?'checked':''}> Близкий друг</label><label><input type="checkbox" data-sub="${c.id}" ${p.subscriptions.includes(c.id)?'checked':''}> Новые истории</label></p>`).join('')||tr('<p>Сначала добавьте людей в контакты.</p>')}<button class="primary">Сохранить</button></form>`);$('#story-preferences').onsubmit=saveAction(async e=>{e.preventDefault();await api('/stories/preferences','PATCH',{reactions:e.currentTarget.elements.reactions.checked,replies:e.currentTarget.elements.replies.checked,friends:[...document.querySelectorAll('[data-friend]:checked')].map(x=>x.dataset.friend),subscriptions:[...document.querySelectorAll('[data-sub]:checked')].map(x=>x.dataset.sub)});toast(tr('Настройки сохранены'));$('#modal').close();});}
async function storyInbox(){const list=await api('/stories/notifications');modal(tr('События'),(event?tx`<button type="button" class="event-card" id="story-event-open"><span class="event-emoji">${esc(event.emoji||'✨')}</span><span><b>${esc(event.title)}</b><small>${esc(event.text||'')}</small></span><span class="event-go">Смотреть</span></button><p class="group-caption">Истории</p>`:'')+(list.map(n=>`<button class="secondary" data-notify-story="${n.story_id}">${esc(n.actor.name)} ${vipBadge(n.actor)} ${n.kind==='reaction'?tr('отреагировал на историю'):n.kind==='reply'?tr('ответил на историю'):tr('опубликовал историю')} · ${new Date(n.created).toLocaleString('ru')}</button>`).join('')||tr('<p class="note">Новых реакций и ответов на ваши истории нет</p>')));$('#story-event-open')?.addEventListener('click',guard(async()=>{let list=event.stories.map(id=>feed.find(s=>s.id===id)).filter(Boolean);if(list.length<event.stories.length)list=(await api('/stories?user='+encodeURIComponent(event.author))).filter(s=>event.stories.includes(s.id));if(list.length)showStories(list);}));document.querySelectorAll('[data-notify-story]').forEach(b=>b.onclick=guard(async()=>showStories([await api('/stories/'+b.dataset.notifyStory)])));await api('/stories/notifications','POST',{});}

