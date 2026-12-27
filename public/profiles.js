import {t as tr,tx} from './i18n.js';
import {VIP_BADGES} from './vip-badges.js';
import {icon,previewURL,videoThumbAttrs} from './ui.js';
import {accountURL,accountFetch,draftKey} from './account-context.js';
import {saveAction} from './ui.js';
import {profileStudio,profileVisual,profileEffect,profileBackground} from './profile-studio.js';
import {renderCustom,renderToken} from './stickers.js';
import {pickBadge,setBadge} from './badge-picker.js';
import {$,esc,avatar,api,upload,modal,guard,toast,lastSeenText,vipBadge,peopleCount} from './ui.js';
import {openPublic} from './growth.js';
import {showStories,storyArchive,storyBackground,newStory} from './stories.js';
import {prepareAvatar,pickImage,pickImages,preparePhoto} from './media-compress.js';
let context;
export function configureProfiles(c){context=c;}
export const profileThemes={'Emerald Glass':['#153d32','#83d9b5'],Midnight:['#10172c','#a5b9ff'],'Black Glass':['#131719','#dce6e8'],Snow:['#e8f1ef','#236245'],Ocean:['#103149','#81c9ff'],Purple:['#312041','#d6adff'],Rose:['#452635','#ffb9db'],Bronze:['#3c2d21','#edbf89'],Aurora:['#183141','#acffe1'],Sunset:['#482d3a','#ffbc98']};
function cardStyle(p){const theme=profileThemes[p.theme]||profileThemes['Emerald Glass'];return `--profile-accent:${p.accent||theme[1]};color:${p.theme==='Snow'?'#203c30':'#eef8f3'};background:linear-gradient(${p.gradient==='horizontal'?90:135}deg,${theme[0]},${p.gradient==='solid'?theme[0]:'#162e36'});border-radius:${p.cardStyle==='square'?8:28}px;--profile-blur:${Number(p.blur)||20}px;`;}
// Profile screen: hero with avatar, name + VIP badge (any emoji or sticker), round actions, info card and tabs.
// Header pattern: a faint scattered layer over the whole header plus bigger items around the avatar.
const heroRing=[[22,17],[78,15],[11,40],[89,38],[25,60],[75,59]];
const heroField=[[6,6],[30,4],[50,3],[70,5],[94,7],[4,24],[38,22],[62,23],[96,25],[17,32],[83,30],[3,52],[97,50],[12,70],[40,71],[60,70],[88,72],[5,88],[27,84],[50,90],[73,86],[95,92],[35,40],[65,41]];
function heroPattern(a){const list=(a.patternEmoji||[]).filter(Boolean);if(!list.length)return '';const size=Number(a.patternSize)||30,faint=Math.max(.14,Math.min(.6,(a.patternOpacity??.2)+.12));
 const field=heroField.map(([x,y],i)=>`<span class="tgp-faint" style="left:${x}%;top:${y}%;font-size:${Math.round(size*.62)}px;opacity:${faint};transform:translate(-50%,-50%) rotate(${a.patternRotation?(i*47%60)-30:0}deg)">${renderToken(list[(i+1)%list.length])}</span>`).join('');
 const ring=heroRing.map(([x,y],i)=>`<span class="tgp-ring" style="left:${x}%;top:${y}%;font-size:${Math.round(size*1.05)}px;animation-delay:${(i*.37).toFixed(2)}s">${renderToken(list[i%list.length])}</span>`).join('');
 return `<div class="tgp-pattern ${a.patternMotion?'pattern-motion':''}" aria-hidden="true" style="filter:blur(${Number(a.patternBlur)||0}px)">${field}${ring}</div>`;}
// Colours of a photo, read from a tiny copy: a gradient for the profile and a soft «spread» of the picture.
const photoColors=new Map();
export function readPhoto(src){if(photoColors.has(src))return photoColors.get(src);const job=new Promise(resolve=>{const img=new Image();img.onload=()=>{try{const W=3,H=4,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,W,H);const d=x.getImageData(0,0,W,H).data;
 const at=(i,j)=>[d[(j*W+i)*4],d[(j*W+i)*4+1],d[(j*W+i)*4+2]],row=j=>[0,1,2].map(k=>Math.round((at(0,j)[k]+at(1,j)[k]+at(2,j)[k])/3));
 const hex=([r,g,b],dark=0)=>'#'+[r,g,b].map(v=>Math.round(v*(1-dark)).toString(16).padStart(2,'0')).join('');
 // Soft blobs of the photo's colours, each where it sits in the picture: the photo «spreads» without any pixels showing.
 const blobs=[];for(let j=0;j<H;j++)for(let i=0;i<W;i++)blobs.push(`radial-gradient(circle at ${i*50}% ${j*28+4}%,${hex(at(i,j),.06+j*.08)},transparent 48%)`);
 resolve({gradient:`linear-gradient(180deg,${hex(row(0),0)} 0%,${hex(row(2),.28)} 50%,${hex(row(3),.58)} 100%)`,spread:`linear-gradient(180deg,rgba(0,0,0,0) 30%,rgba(0,0,0,.18) 60%,rgba(0,0,0,.42)),${blobs.join(',')},${hex(row(2),.35)}`});}catch{resolve(null);}};img.onerror=()=>resolve(null);img.src=src;});photoColors.set(src,job);return job;}
const mediaKinds={media:['photo','video','round'],files:['file'],voice:['voice'],links:['text']};
function mediaTab(kind,rows){
 if(kind==='media')return `<div class="tgp-grid">${rows.map(m=>{const src=accountURL('/api/media/'+encodeURIComponent(m.media_id));return `<a class="tgp-tile ${m.kind==='round'?'round':''}" href="${src}" target="_blank" rel="noopener">${m.kind==='photo'?`<img src="${previewURL(m.media_id)}" alt="" loading="lazy" decoding="async">`:`<video src="${src}#t=0.1" ${videoThumbAttrs(m.media_id)} muted playsinline></video><i>${icon('video')}</i>`}</a>`;}).join('')}</div>`;
 if(kind==='links')return `<div class="tgp-list">${rows.map(m=>{const link=(String(m.body).match(/https?:\/\/\S+/)||[''])[0];return `<a class="tgp-row" href="${esc(link)}" target="_blank" rel="noopener noreferrer"><i>${icon('link')}</i><span><b>${esc(link.replace(/^https?:\/\//,'').slice(0,60))}</b><small>${esc(String(m.body).slice(0,90))}</small></span></a>`;}).join('')}</div>`;
 return `<div class="tgp-list">${rows.map(m=>`<a class="tgp-row" href="${accountURL('/api/media/'+encodeURIComponent(m.media_id))}" target="_blank" rel="noopener"><i>${icon(kind==='voice'?'mic':'file')}</i><span><b>${esc(m.body||(kind==='voice'?tr('Голосовое сообщение'):tr('Файл')))}</b><small>${new Date(m.created).toLocaleString('ru',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></span></a>`).join('')}</div>`;
}
// Stories in a profile: a grid of tall tiles under «Публикации», as in Telegram, with the albums
// (highlights) as filters above it instead of a single row of buttons.
export function storyTileHTML(s,i){const d=s.design||{},label=s.highlight||'';
 const face=s.kind==='photo'&&s.media?`<img src="${previewURL(s.media)}" alt="" loading="lazy" decoding="async">`:s.kind==='video'&&s.media?`<video src="${accountURL('/api/media/'+encodeURIComponent(s.media))}#t=0.1" ${videoThumbAttrs(s.media)} muted playsinline></video><i class="story-tile-kind">${icon('video')}</i>`:`<span class="story-tile-text" style="background:${esc(storyBackground(d))};color:${esc(d.color||'#fff')}">${esc(String(s.caption||'').slice(0,120))}</span>`;
 const caption=s.kind!=='text'&&s.caption?`<small>${esc(s.caption.slice(0,60))}</small>`:'';
 return `<button type="button" class="story-tile" data-profile-story="${i}" aria-label="${esc(label||tr('История'))}${s.caption?': '+esc(s.caption.slice(0,60)):''}">${face}<span class="story-tile-foot">${label?`<b>${esc(label)}</b>`:''}${caption}<time>${new Date(s.created).toLocaleDateString('ru',{day:'numeric',month:'short'})}</time></span></button>`;}
export function bindStoryGrid(pane,stories,own){const albums=[...new Set(stories.map(s=>s.highlight).filter(Boolean))];let album='';
 const draw=()=>{const shown=stories.map((s,i)=>[s,i]).filter(([s])=>!album||s.highlight===album);
  pane.innerHTML=`<div class="story-albums">${albums.length||own?tx`<button type="button" class="chip ${album?'':'active'}" data-story-album="">Все истории</button>`:''}${albums.map(a=>`<button type="button" class="chip ${album===a?'active':''}" data-story-album="${esc(a)}">${esc(a)}</button>`).join('')}${own?tr(tx`<button type="button" class="story-add" id="story-add">+ Добавить историю</button>`):''}</div>${shown.length?`<div class="story-grid">${shown.map(([s,i])=>storyTileHTML(s,i)).join('')}</div>`:`<p class="tgp-empty">${own?tr('Здесь появятся ваши истории и подборки'):tr('Историй пока нет')}</p>`}`;
  pane.querySelectorAll('[data-story-album]').forEach(b=>b.onclick=()=>{album=b.dataset.storyAlbum;draw();});
  pane.querySelectorAll('[data-profile-story]').forEach(b=>b.onclick=()=>{const list=shown.map(([s])=>s),at=shown.findIndex(([,i])=>i===Number(b.dataset.profileStory));showStories(list,Math.max(0,at));});
  const add=pane.querySelector('#story-add');if(add)add.onclick=()=>{$('#modal').close();newStory();};};
 draw();}
export async function extendedProfile(user){const p=await api('/profile?user='+encodeURIComponent(user));const stories=await api('/stories?user='+encodeURIComponent(user));const a=p.profile||{};
 const full=[p.name,p.surname].filter(Boolean).join(' ')||tr('Без имени'),expired=a.statusExpires&&a.statusExpires<Date.now(),badge=a.badge||p.vipBadge||'✦',statusText=expired?'':a.status||'';
 const muted=!!(p.chat&&context?.state.settings.muted?.includes(p.chat));
 const groups={media:[],files:[],voice:[],links:[]};for(const m of p.media||[])for(const [k,kinds]of Object.entries(mediaKinds))if(kinds.includes(m.kind)&&(k==='links'?/https?:\/\//.test(m.body||''):m.media_id))groups[k].push(m);
 const tabs=[['media',tr('Медиа')],['files',tr('Файлы')],['voice',tr('Голосовые')],['links',tr('Ссылки')]].filter(([k])=>groups[k].length);if(p.shared?.length)tabs.push(['groups',tr('Группы')]);if(stories.length||p.own)tabs.unshift(['posts',tr('Публикации')]);
 const extraNames=(p.usernames||[]).filter(n=>!n.primary&&(p.own||!n.hidden)).map(n=>'@'+n.username);
 const rows=[[p.username?'@'+p.username:'',tr('имя пользователя')],extraNames.length?[extraNames.join('   '),tr('другие имена')]:['',''],[p.phone,tr('телефон')],[p.email,'email'],[a.description||p.bio,tr('о себе')],[p.birthday?new Date(p.birthday+'T00:00').toLocaleDateString('ru',{day:'numeric',month:'long',year:'numeric'}):'',tr('день рождения')],[p.pinned,tr('закреплено')]].filter(([v])=>v);
 const round=(id,ic,label,extra='')=>`<button type="button" class="tgp-action" ${id} aria-label="${label}" title="${label}" ${extra}><i>${icon(ic)}</i><small>${label}</small></button>`;
 const actions=p.own?round('id="profile-edit-all"','edit',tr('Изменить'))+round('id="tgp-set-badge"','star',tr('Значок'))+round('id="tgp-appearance"','palette',tr('Оформление'))+round('id="profile-story-archive"','history',tr('Архив'))
  :(p.official?'':round('data-profile-action="call"','phone',tr('Звонок'))+round('data-profile-action="video"','video',tr('Видео')))+round('data-profile-action="mute"',muted?'mute':'bell',muted?tr('Включить'):tr('Звук'))+round('data-profile-action="search"','search',tr('Поиск'))+round('id="tgp-more-toggle"','more',tr('Ещё'),'aria-expanded="false"');
 const vid=a.videoAvatar?`<video class="avatar large" src="${accountURL('/api/media/'+encodeURIComponent(a.videoAvatar))}" ${videoThumbAttrs(a.videoAvatar)} data-autoplay-video muted loop playsinline></video>`:avatar(full,p.avatar,'large');
 const cover=a.backgroundImage||a.cover;
 const photo=!a.videoAvatar&&p.avatar?accountURL('/api/media/'+encodeURIComponent(p.avatar)):'';
 modal(p.own?tr('Ваш профиль'):tr('Профиль'),tx`<div class="tgp painted ${a.buttonStyle==='solid'?'solid-buttons':''}" style="--profile-accent:${esc(a.accent||'#83d9b5')}">
 <header class="tgp-hero ${cover?'has-cover':''} frame-${esc(a.frame||'None')}">${photo?`<div class="tgp-photo" aria-hidden="true"><img src="${photo}" alt=""></div>`:''}${cover?`<img class="tgp-cover" src="${accountURL('/api/media/'+encodeURIComponent(cover))}" alt="">`:''}${heroPattern(a)}
  <button type="button" class="tgp-avatar ${stories.length?'has-stories':''}" aria-label="Фото профиля">${vid}</button>
  <h2 class="tgp-name"><span class="${a.nameStyle==='gradient'?'gradient-name':''}" style="${a.nameColor?`--name-color:${esc(a.nameColor)};`:''}">${esc(full)}</span>${p.own&&p.vip?tx`<button type="button" class="tgp-badge" id="tgp-badge" aria-label="Изменить значок у имени">${vipBadge({...p,vipBadge:badge})}</button>`:vipBadge({...p,vipBadge:badge})}</h2>
  <p class="tgp-sub ${p.online?'online':''}">${esc(p.own?tr('в сети'):p.official?tr('официальный аккаунт'):lastSeenText(p))}</p>${statusText?`<p class="tgp-status-text">${esc(statusText)}</p>`:''}
  <div class="tgp-actions">${actions}</div>
  ${p.own?'':`<div class="tgp-more" id="tgp-more" hidden>${[['write','chat',tr('Написать')],['share','arrow',tr('Поделиться профилем')],['contact','plus',tr('Добавить в контакты')],['block','lock',tr('Заблокировать')],['report','info',tr('Пожаловаться')]].map(([k,ic,t])=>`<button type="button" class="pe-link ${k==='block'||k==='report'?'danger':''}" data-profile-action="${k}"><i>${icon(ic)}</i><span><b>${t}</b></span></button>`).join('')}</div>`}
 </header>
 ${rows.length||a.links?.length?`<section class="tgp-card">${rows.map(([v,k])=>`<div class="tgp-field"><small>${k}</small><p>${esc(v)}</p></div>`).join('')}${(a.links||[]).length?tx`<div class="tgp-field"><small>ссылки</small>${a.links.map(l=>`<p><a href="${esc(l)}" target="_blank" rel="noopener noreferrer">${esc(l.replace(/^https?:\/\//,''))}</a></p>`).join('')}</div>`:''}</section>`:''}
 ${p.pinnedChannel?channelCardHTML(p.pinnedChannel):''}
 ${tabs.length?`<nav class="tgp-tabs" role="tablist">${tabs.map(([k,t],i)=>`<button type="button" role="tab" data-tgp-tab="${k}" class="${i?'':'active'}" aria-selected="${!i}">${t}</button>`).join('')}</nav><div class="tgp-pane" id="tgp-pane"></div>`:`<p class="tgp-empty">${p.own?tr('Здесь появятся ваши истории и подборки'):tr('Здесь появятся общие фото, файлы, ссылки и группы')}</p>`}
 </div>`,true);
 const dialog=$('#modal'),gestures=new AbortController();dialog.classList.add('tgp-modal');dialog.addEventListener('close',()=>{dialog.classList.remove('tgp-modal');dialog.style.removeProperty('--tgp-bg');gestures.abort();},{once:true});
 // Whole-screen colours: VIP appearance for VIP, otherwise the colours of the photo.
 const root=$('.tgp'),hero=$('.tgp-hero');let collapsedBg=p.vip?profileBackground(a):'',spread='',expanded=false;
 const paint=()=>dialog.style.setProperty('--tgp-bg',expanded&&spread?spread:collapsedBg||'linear-gradient(180deg,color-mix(in srgb,var(--accent) 38%,var(--bg)),var(--bg) 75%)');paint();
 const fit=()=>{const d=dialog.getBoundingClientRect(),h=root.getBoundingClientRect();root.style.setProperty('--px',(h.left-d.left)+'px');root.style.setProperty('--pt',(h.top-d.top+dialog.scrollTop)+'px');};fit();
 if(photo)readPhoto(photo).then(c=>{if(!c||!dialog.classList.contains('tgp-modal'))return;spread=c.spread;if(!p.vip)collapsedBg=c.gradient;paint();});
 // Pull the profile down (or tap the photo) to open the photo across the whole width; swipe up to close it.
 const setExpanded=v=>{if(!photo||v===expanded||!root.isConnected)return;const box=$('.tgp-photo'),av=$('.tgp-avatar').getBoundingClientRect(),r=box.getBoundingClientRect();if(!expanded){box.style.setProperty('--cx',(av.left+av.width/2-r.left)+'px');box.style.setProperty('--cy',(av.top+av.height/2-r.top)+'px');}expanded=v;root.classList.toggle('expanded',v);paint();navigator.vibrate?.(8);};
 let startY=null,pulled=0;const opts={signal:gestures.signal};
 dialog.addEventListener('touchstart',e=>{startY=dialog.scrollTop<=0?e.touches[0].clientY:null;pulled=0;},{...opts,passive:true});
 dialog.addEventListener('touchmove',e=>{if(startY===null||!root.isConnected)return;const dy=e.touches[0].clientY-startY;
  if(!expanded&&photo&&dy>0){e.preventDefault();pulled=dy;hero.style.transform=`translateY(${Math.min(dy,180)*.35}px)`;}
  else if(expanded&&dy<-24){e.preventDefault();startY=null;setExpanded(false);}},{...opts,passive:false});
 dialog.addEventListener('touchend',()=>{hero.style.transform='';if(pulled>70)setExpanded(true);startY=null;pulled=0;},opts);
 dialog.addEventListener('scroll',()=>{if(expanded&&dialog.scrollTop>140)setExpanded(false);},{...opts,passive:true});
 const showTab=k=>{document.querySelectorAll('[data-tgp-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tgpTab===k);b.setAttribute('aria-selected',b.dataset.tgpTab===k);});const pane=$('#tgp-pane');if(!pane)return;if(k==='posts'){bindStoryGrid(pane,stories,p.own);return;}pane.innerHTML=k==='groups'?`<div class="tgp-list">${p.shared.map(c=>`<button type="button" class="tgp-row" data-shared-chat="${c.id}">${avatar(c.title,'','small')}<span><b>${esc(c.title)}</b><small>${c.kind==='channel'?tr('канал'):tr('группа')}</small></span></button>`).join('')}</div>`:mediaTab(k,groups[k]);pane.querySelectorAll('[data-shared-chat]').forEach(b=>b.onclick=guard(async()=>{$('#modal').close();await context.openChat(b.dataset.sharedChat);}));};
 document.querySelectorAll('[data-tgp-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.tgpTab));if(tabs.length)showTab(tabs[0][0]);
 const channelCard=$('#tgp-channel');if(channelCard)channelCard.onclick=guard(async()=>{const ch=p.pinnedChannel;$('#modal').close();if(ch.member||context?.state.chats?.some(c=>c.id===ch.id)){await context.openChat(ch.id);return;}if(ch.slug){await openPublic(ch.slug);return;}toast(tr('Канал недоступен'));});
 profileEffect(a,p.id,context?.state.settings);const gallery=()=>{const photos=[p.avatar,...(a.gallery||[])].filter(Boolean);if(!photos.length){if(stories.length)showStories(stories,0);return;}let index=0;modal(tr('Фото профиля'),tr('<img id="full-avatar" style="width:100%;object-fit:contain;max-height:70dvh"><div class="row"><button class="secondary" id="prev-avatar">Назад</button><button class="secondary" id="next-avatar">Далее</button></div>'),true);const draw=()=>{$('#full-avatar').src=accountURL('/api/media/'+encodeURIComponent(photos[index]));};$('#prev-avatar').onclick=()=>{index=(index+photos.length-1)%photos.length;draw();};$('#next-avatar').onclick=()=>{index=(index+1)%photos.length;draw();};draw();};$('.tgp-avatar').onclick=()=>photo?setExpanded(true):gallery();if($('.tgp-photo'))$('.tgp-photo').onclick=gallery;
 if(p.own){const choose=guard(async()=>{if(!p.vip){toast(tr('Значок у имени доступен с Cipherion VIP'));await editExtendedProfile();return;}if(await setBadge(badge)!==null)await extendedProfile(user);});if($('#tgp-badge'))$('#tgp-badge').onclick=choose;$('#tgp-set-badge').onclick=choose;$('#profile-edit-all').onclick=guard(editProfile);$('#tgp-appearance').onclick=guard(editExtendedProfile);$('#profile-story-archive').onclick=guard(storyArchive);return;}
 $('#tgp-more-toggle').onclick=()=>{const more=$('#tgp-more');more.hidden=!more.hidden;$('#tgp-more-toggle').setAttribute('aria-expanded',!more.hidden);};
 async function chat(){const c=await api('/chats','POST',{users:[user]});await context.refresh();return c;}
 document.querySelectorAll('[data-profile-action]').forEach(b=>b.onclick=guard(async()=>{const action=b.dataset.profileAction;if(action==='share'){await navigator.clipboard.writeText(location.origin+'/#profile='+user);toast(tr('Ссылка скопирована'));}else if(action==='contact'){await api('/contacts','POST',{target:user});toast(tr('Контакт добавлен'));}else if(action==='block'){if(confirm(tr('Заблокировать пользователя?'))){await api('/blocks','POST',{target:user});$('#modal').close();toast(tr('Пользователь заблокирован'));}}else if(action==='report'){modal(tr('Пожаловаться'),tr('<form id="report-user"><label class="field">Причина<textarea name="reason" required maxlength="2000"></textarea></label><button class="primary">Отправить жалобу</button></form>'));$('#report-user').onsubmit=guard(async e=>{e.preventDefault();await api('/reports','POST',{target:user,...Object.fromEntries(new FormData(e.currentTarget))});$('#modal').close();toast(tr('Жалоба сохранена для администратора'));});}else{const c=await chat();if(action==='mute'){const muted=context.state.settings.muted||[];context.state.settings.muted=muted.includes(c.id)?muted.filter(x=>x!==c.id):[...muted,c.id];await context.save();toast(context.state.settings.muted.includes(c.id)?tr('Уведомления выключены'):tr('Уведомления включены'));}else{$('#modal').close();await context.openChat(c.id);if(action==='call'||action==='video')await context.call(c,action==='video');if(action==='search')searchChat(c.id);}}}));
}
async function searchChat(chat){modal(tr('Поиск в переписке'),tr('<form id="profile-search" class="row"><input name="q" required placeholder="Текст"><button class="primary">Найти</button></form><div id="profile-search-results"></div>'));$('#profile-search').onsubmit=guard(async e=>{e.preventDefault();const q=new FormData(e.currentTarget).get('q').toLowerCase();let before='',found=[];for(let i=0;i<100;i++){const rows=await api('/chats/'+chat+'/messages'+(before?'?before='+before:''));found.push(...rows.filter(m=>!m.deleted&&m.body.toLowerCase().includes(q)));if(rows.length<60)break;before=rows[0].created;}$('#profile-search-results').innerHTML=found.map(m=>`<p><small>${new Date(m.created).toLocaleString('ru')}</small><br>${esc(m.body)}</p>`).join('')||tr('<p>Совпадений не найдено в последних 6000 сообщениях.</p>');});}
export async function editProfile(){
 const p=await api('/profile');let avatarId=p.avatar||'',dirty=false,uploading=false;
 const bioMax=Math.max(p.vip?500:300,(p.bio||'').length);
 const field=(k,t,v,extra='')=>`<label class="pe-row" aria-label="${t}"><input name="${k}" value="${esc(v)}" placeholder="${t}" ${extra}></label>`;
 const link=(id,ic,title,hint)=>`<button type="button" class="pe-link" id="${id}"><i>${icon(ic)}</i><span><b>${title}</b><small>${hint}</small></span>${icon('chevron')}</button>`;
 modal(tr('Изменить профиль'),tx`<div class="profile-editor">
 <div class="pe-hero"><button type="button" class="pe-photo" id="profile-avatar" aria-label="Изменить фото"><span id="pe-avatar"></span><i>${icon('image')}</i></button><h3 id="pe-name"></h3><p id="pe-username"></p><div class="pe-photo-actions"><button type="button" class="pe-text-button" id="profile-avatar-pick">Выбрать фото</button><button type="button" class="pe-text-button danger" id="profile-avatar-remove">Убрать</button></div></div>
 <section class="pe-group pe-gallery-group"><h4>Фото профиля</h4><div class="pe-gallery" id="pe-gallery"></div><p class="pe-hint" id="pe-gallery-hint"></p></section>
 <section class="pe-group pe-look-group"><h4>Оформление профиля</h4><button type="button" class="pe-look" id="profile-appearance" style="--look:${esc(profileBackground(p.profile||{}))}"><span class="pe-look-art" aria-hidden="true"><span class="pe-look-dot"></span><span class="pe-look-line"></span><span class="pe-look-line short"></span></span><span class="pe-look-text"><b>Фон, цвета и узор</b><small>${p.vip?tr('Цвета профиля, узор из эмодзи, статус, рамка и значок'):tr('Доступно с VIP · фон, узор, статус и значок')}</small></span>${icon('chevron')}</button></section>
 <form id="profile-all" class="pe-form">
  <section class="pe-group"><h4>Имя</h4>${field('name',tr('Имя'),p.name,'maxlength="80" required autocomplete="given-name"')}${field('surname',tr('Фамилия'),p.surname,'maxlength="80" autocomplete="family-name"')}<p class="pe-hint">Так вас увидят в чатах и звонках.</p></section>
  <section class="pe-group"><h4>О себе</h4><label class="pe-row pe-area"><textarea name="bio" maxlength="${bioMax}" rows="3" placeholder="Пара слов о себе">${esc(p.bio)}</textarea></label><p class="pe-hint"><span id="pe-bio-count"></span> · например: дизайнер из Казани ✨</p></section>
  <section class="pe-group"><h4>Имя пользователя</h4><label class="pe-row pe-username"><span>@</span><input name="username" maxlength="32" value="${esc(p.username)}" placeholder="username" autocapitalize="off" autocomplete="off" spellcheck="false" pattern="[a-zA-Z0-9_]{5,32}" title="От 5 до 32 латинских букв, цифр или _"></label><p class="pe-hint">Латиница, цифры и _, от 5 символов. По нему вас смогут найти.</p></section>
  <section class="pe-group" id="pe-usernames"><h4>${tr('Другие имена')}</h4><div id="pe-username-list"></div><p class="pe-hint">${tr('Можно перенести имена с другого вашего аккаунта. После подтверждения исходный аккаунт будет удалён.')}</p><button type="button" class="pe-link" id="pe-username-transfer"><i>${icon('plus')}</i><span><b>${tr('Перенести имя с другого аккаунта')}</b><small>${tr('Нужно подтверждение исходного аккаунта')}</small></span>${icon('chevron')}</button></section>
  <section class="pe-group" id="pe-channel"><h4>${tr('Канал в профиле')}</h4><div id="pe-channel-current"></div><p class="pe-hint">${tr('Закрепите канал, которым вы владеете или администрируете. Его увидят в профиле.')}</p></section>
  ${p.vip?tx`<section class="pe-group profile-badge-options"><h4>VIP-значок</h4><div class="badge-options">${VIP_BADGES.map(([symbol,label])=>`<label title="${label}"><input type="radio" name="badge" value="${symbol}" ${(p.profile.badge||'✦')===symbol?'checked':''}><span>${symbol==='✦'?'<b class="vip-badge vip-text">VIP</b>':symbol}<small>${label}</small></span></label>`).join('')}<label title="Свой" class="badge-custom" ${VIP_BADGES.some(([symbol])=>symbol===(p.profile.badge||'✦'))?'hidden':''}><input type="radio" name="badge" value="${esc(p.profile.badge||'')}" ${VIP_BADGES.some(([symbol])=>symbol===(p.profile.badge||'✦'))?'':'checked'}><span>${vipBadge({vip:true,vipBadge:p.profile.badge})}<small>Свой</small></span></label><button type="button" class="badge-more" id="profile-badge-any"><span>${icon('plus')}</span><small>Любой</small></button></div><p class="pe-hint">Виден рядом с именем в чатах и профиле. «Любой» — все эмодзи, эмодзи из паков и стикеры.</p></section>`:''}
  <section class="pe-group"><h4>Дополнительно</h4><label class="pe-row"><span>День рождения</span><input name="birthday" type="date" value="${esc(p.birthday)}"></label><label class="pe-row pe-area"><textarea name="pinned" maxlength="1000" rows="2" placeholder="Закреплённая информация: ссылка, график, контакты">${esc(p.pinned)}</textarea></label></section>
  <section class="pe-group"><h4>Как вас видят</h4><div id="edit-profile-preview"></div></section>
  <div class="pe-save"><button class="primary" type="submit">Сохранить изменения</button></div>
 </form>
 <section class="pe-group pe-links">${link('profile-email','user',tr('Почта и аккаунты'),tr('Вход, привязка, другие аккаунты'))}<details class="pe-phone"><summary><i>${icon('phone')}</i><span><b>Телефон</b><small>${esc(p.phone||tr('Не указан'))}</small></span>${icon('chevron')}</summary>${p.verification?.phone?tr(tx`<form data-verify="phone" class="stack"><input name="value" required placeholder="+79990000000"><button class="secondary">Отправить код</button></form><form data-confirm="phone" class="row"><input name="code" required placeholder="Код подтверждения"><button class="primary">Подтвердить</button></form>`):tr('<p class="pe-hint">Сервис отправки кодов пока не подключён. Подтверждённые данные здесь не подменяются.</p>')}</details></section>
 </div>`,true);
 $('#modal').classList.add('profile-editor-modal');$('#modal').addEventListener('close',()=>$('#modal').classList.remove('profile-editor-modal'),{once:true});
 document.querySelectorAll('[data-verify],[data-confirm]').forEach(form=>form.onsubmit=guard(async e=>{e.preventDefault();await api('/profile/'+(form.dataset.verify?'verify':'confirm'),'POST',{kind:form.dataset.verify||form.dataset.confirm,...Object.fromEntries(new FormData(form))});toast(form.dataset.verify?tr('Код отправлен'):tr('Подтверждено'));}));
 const form=$('#profile-all'),username=form.elements.username,preview=$('#edit-profile-preview');
 function validateUsername(){const same=username.value.trim().toLowerCase()===(p.username||'');username.minLength=same?3:5;username.pattern=same?'[a-zA-Z0-9_]{3,32}':'[a-zA-Z0-9_]{5,32}';}
 function draw(){const draft=Object.fromEntries(new FormData(form));preview.innerHTML=profileVisual({...p.profile,description:draft.bio,badge:draft.badge||p.profile.badge,videoAvatar:avatarId===p.avatar?p.profile.videoAvatar:undefined},{...p,...draft,avatar:avatarId});
  const full=[draft.name,draft.surname].filter(Boolean).join(' ')||tr('Без имени');$('#pe-avatar').innerHTML=avatar(full,avatarId,'large');$('#pe-name').textContent=full;$('#pe-username').textContent=draft.username?'@'+draft.username:tr('Имя пользователя не задано');$('#pe-bio-count').textContent=(draft.bio||'').length+' / '+bioMax;$('#profile-avatar-remove').hidden=!avatarId;}
 form.oninput=()=>{dirty=true;validateUsername();draw();};validateUsername();draw();
 // The photo is saved right away, like in Telegram: no need to press "Save" after choosing it.
 const savePhoto=async id=>{await api('/profile/details','PATCH',{avatar:id});p.avatar=id;avatarId=id;const r=await api('/me');if(context){context.state.user=r.user;await context.refresh();}window.dispatchEvent(new Event('profile-saved'));if(form.isConnected)draw();};
 const choosePhoto=()=>pickImage(guard(async original=>{const button=$('#profile-avatar');button.disabled=true;button.classList.add('loading');uploading=true;try{const media=await upload(await prepareAvatar(original));await savePhoto(media.id);toast(tr('Фото профиля обновлено'));}finally{button.disabled=false;button.classList.remove('loading');uploading=false;}}));
 $('#profile-avatar').onclick=choosePhoto;$('#profile-avatar-pick').onclick=choosePhoto;
 // Extra profile photos, shown after the main one when someone opens your photo. Several can be picked at once:
 // they appear right away, upload in parallel and are saved as soon as each one is ready.
 let gallery=[...new Set((p.savedProfile?.gallery||p.profile?.gallery||[]).filter(Boolean))];const galleryMax=p.vip?10:2,pending=new Map();let galleryChain=Promise.resolve();
 const saveGallery=()=>galleryChain=galleryChain.catch(()=>{}).then(()=>api('/profile','PATCH',{gallery}));
 const drawGallery=()=>{const box=$('#pe-gallery');if(!box?.isConnected)return;const free=galleryMax-gallery.length-pending.size;
  box.innerHTML=gallery.map(id=>tx`<figure class="pe-gallery-item"><img src="${esc(previewURL(id))}" alt="Фото профиля" decoding="async"><button type="button" class="pe-gallery-main" data-gallery-main="${esc(id)}" title="Сделать главным">★</button><button type="button" class="pe-gallery-remove" data-gallery-remove="${esc(id)}" aria-label="Удалить фото">×</button></figure>`).join('')+[...pending.values()].map(url=>`<figure class="pe-gallery-item loading"><img src="${url}" alt=""><i></i></figure>`).join('')+(free>0?tx`<button type="button" class="pe-gallery-add" id="pe-gallery-add">${icon('plus')}<small>Добавить</small></button>`:'');
  $('#pe-gallery-hint').textContent=tx`${gallery.length} из ${galleryMax}${p.vip?'':tr(' · с VIP до 10 фото')} · ★ — сделать главным`;
  $('#pe-gallery-add')?.addEventListener('click',addGallery);
  box.querySelectorAll('[data-gallery-remove]').forEach(b=>b.onclick=guard(async()=>{gallery=gallery.filter(x=>x!==b.dataset.galleryRemove);drawGallery();await saveGallery();}));
  box.querySelectorAll('[data-gallery-main]').forEach(b=>b.onclick=guard(async()=>{const id=b.dataset.galleryMain,old=avatarId;gallery=gallery.map(x=>x===id?old:x).filter(Boolean);drawGallery();await saveGallery();await savePhoto(id);toast(tr('Главное фото обновлено'));}));};
 const addGallery=()=>pickImages(guard(async chosen=>{const room=galleryMax-gallery.length-pending.size;if(room<=0)throw new Error(tx`Можно добавить до ${galleryMax} фото`);if(chosen.length>room)toast(tx`Добавим ${room} из ${chosen.length}: можно до ${galleryMax} фото`);
  const jobs=chosen.slice(0,room).map(file=>{const key=Symbol(),url=URL.createObjectURL(file);pending.set(key,url);return {file,key,url};});drawGallery();let failed=0;
  await Promise.all(jobs.map(async({file,key,url})=>{try{const media=await upload(await preparePhoto(file,1600));if(!avatarId){pending.delete(key);await savePhoto(media.id);}else{gallery.push(media.id);pending.delete(key);drawGallery();await saveGallery();}}catch(error){failed++;pending.delete(key);gallery=gallery.filter(Boolean);drawGallery();if(failed===1)toast(error.message);}finally{pending.delete(key);setTimeout(()=>URL.revokeObjectURL(url),1000);}}));
  drawGallery();if(!failed)toast(jobs.length>1?tr('Фото добавлены в профиль'):tr('Фото добавлено в профиль'));}));
 drawGallery();
 $('#profile-avatar-remove').onclick=guard(async()=>{await savePhoto('');toast(tr('Фото удалено'));});
 form.onsubmit=saveAction(async()=>{
  if(uploading)throw new Error(tr('Дождитесь загрузки фотографии.'));
  const draft=Object.fromEntries(new FormData(form));
  // Save all profile fields together so a rejected username cannot partially save the photo.
  await api('/profile/details','PATCH',{...draft,avatar:avatarId});
  const r=await api('/me');if(context){context.state.user=r.user;await context.refresh();}
  dirty=false;window.dispatchEvent(new Event('profile-saved'));toast(tr('Профиль сохранён'));
 });
 $('#profile-appearance').onclick=guard(async()=>{if(dirty){toast(tr('Сохраните изменения профиля перед настройкой оформления.'));return;}await editExtendedProfile();});
 if($('#profile-badge-any'))$('#profile-badge-any').onclick=guard(async()=>{const box=document.querySelector('.badge-custom'),input=box.querySelector('input'),current=new FormData(form).get('badge')||'✦';const value=await pickBadge(current);if(value===null)return;const preset=[...form.querySelectorAll('[name="badge"]')].find(r=>r.value===value);if(preset&&preset!==input){preset.checked=true;box.hidden=true;}else{input.value=value;box.querySelector('span').innerHTML=vipBadge({vip:true,vipBadge:value})+tr('<small>Свой</small>');box.hidden=false;input.checked=true;}dirty=true;draw();});
 $('#profile-email').onclick=guard(async()=>{if(dirty){toast(tr('Сначала сохраните изменения профиля.'));return;}await context?.state.accounts.show();});
 drawUsernameManager(p);
 drawChannelPicker(p);
}

function channelCardHTML(ch){
 const preview=ch.latest?.body||tr('Публикаций пока нет');
 return `<button type="button" class="tgp-channel" id="tgp-channel">${avatar(ch.title,ch.avatar)}<span><small>${tr('канал')}</small><b>${esc(ch.title)}</b><em>${esc(peopleCount(ch.subscribers||0,true))}</em><i>${esc(preview)}</i></span></button>`;
}

function drawUsernameManager(p){
 const box=$('#pe-username-list');if(!box)return;
 const names=p.usernames||[];
 box.innerHTML=names.map((n,i)=>`<div class="pe-uname" data-uname="${esc(n.username)}"><span><b>@${esc(n.username)}</b><small>${n.primary?tr('основное'):n.hidden?tr('скрыто'):tr('дополнительное')}</small></span><span class="pe-uname-actions">${i?`<button type="button" class="pe-text-button" data-uname-up="${esc(n.username)}" aria-label="${tr('Выше')}">↑</button>`:''}${i<names.length-1?`<button type="button" class="pe-text-button" data-uname-down="${esc(n.username)}" aria-label="${tr('Ниже')}">↓</button>`:''}${n.primary?'':`<button type="button" class="pe-text-button" data-uname-primary="${esc(n.username)}">${tr('Сделать основным')}</button><button type="button" class="pe-text-button" data-uname-hide="${esc(n.username)}">${n.hidden?tr('Показать'):tr('Скрыть')}</button>`}</span></div>`).join('')||`<p class="pe-hint">${tr('Дополнительных имён пока нет')}</p>`;
 const incoming=p.usernameTransfers?.incoming||[],outgoing=p.usernameTransfers?.outgoing||[];
 if(incoming.length||outgoing.length)box.innerHTML+=incoming.map(t=>`<div class="pe-uname pe-uname-pending"><span><b>@${esc(t.username)}</b><small>${tr('Запрос на перенос на другой аккаунт')}</small></span><span class="pe-uname-actions"><button type="button" class="pe-text-button" data-transfer-confirm="${esc(t.id)}">${tr('Подтвердить')}</button><button type="button" class="pe-text-button danger" data-transfer-reject="${esc(t.id)}">${tr('Отклонить')}</button></span></div>`).join('')+outgoing.map(t=>`<div class="pe-uname pe-uname-pending"><span><b>@${esc(t.username)}</b><small>${tr('Ожидает подтверждения исходного аккаунта')}</small></span><span class="pe-uname-actions"><button type="button" class="pe-text-button" data-transfer-cancel="${esc(t.id)}">${tr('Отменить')}</button>${context?.state.accounts?`<button type="button" class="pe-text-button" data-transfer-confirm-as="${esc(t.from_user)}" data-transfer-id="${esc(t.id)}">${tr('Подтвердить с исходного аккаунта')}</button>`:''}</span></div>`).join('');
 const reload=async()=>{const fresh=await api('/profile');drawUsernameManager(fresh);};
 const move=async(name,dir)=>{const order=names.map(n=>n.username),at=order.indexOf(name),to=at+dir;if(to<0||to>=order.length)return;[order[at],order[to]]=[order[to],order[at]];await api('/usernames','PATCH',{order,primary:order[0]});await reload();toast(tr('Порядок имён обновлён'));};
 box.querySelectorAll('[data-uname-up]').forEach(b=>b.onclick=guard(()=>move(b.dataset.unameUp,-1)));
 box.querySelectorAll('[data-uname-down]').forEach(b=>b.onclick=guard(()=>move(b.dataset.unameDown,1)));
 box.querySelectorAll('[data-uname-primary]').forEach(b=>b.onclick=guard(async()=>{await api('/usernames','PATCH',{primary:b.dataset.unamePrimary});await reload();toast(tr('Основное имя обновлено'));}));
 box.querySelectorAll('[data-uname-hide]').forEach(b=>b.onclick=guard(async()=>{const row=names.find(n=>n.username===b.dataset.unameHide);await api('/usernames','PATCH',{hidden:{[b.dataset.unameHide]:!row?.hidden}});await reload();}));
  box.querySelectorAll('[data-transfer-confirm]').forEach(b=>b.onclick=guard(()=>confirmUsernameTransfer(b.dataset.transferConfirm)));
 box.querySelectorAll('[data-transfer-reject]').forEach(b=>b.onclick=guard(async()=>{await api('/usernames/transfer/reject','POST',{id:b.dataset.transferReject});await reload();}));
 box.querySelectorAll('[data-transfer-cancel]').forEach(b=>b.onclick=guard(async()=>{await api('/usernames/transfer/cancel','POST',{id:b.dataset.transferCancel});await reload();}));
 box.querySelectorAll('[data-transfer-confirm-as]').forEach(b=>b.onclick=guard(()=>confirmUsernameTransfer(b.dataset.transferId,b.dataset.transferConfirmAs)));
 const transfer=$('#pe-username-transfer');if(transfer)transfer.onclick=()=>transferUsernameDialog(reload);
}

function transferUsernameDialog(reload){
 modal(tr('Перенести имя'),tx`<form id="uname-transfer" class="stack"><label class="field">${tr('Имя с другого вашего аккаунта')}<input name="username" required maxlength="32" placeholder="username" autocapitalize="off" autocomplete="off" spellcheck="false"></label><p class="note">${tr('Оба аккаунта должны принадлежать вам. После подтверждения на исходном аккаунте все его имена перейдут сюда, а исходный аккаунт будет удалён.')}</p><button class="primary">${tr('Запросить перенос')}</button></form>`);
 $('#uname-transfer').onsubmit=guard(async e=>{e.preventDefault();const username=new FormData(e.currentTarget).get('username');await api('/usernames/transfer','POST',{username});$('#modal').close();await editProfile();toast(tr('Запрос отправлен. Подтвердите его на исходном аккаунте.'));});
}

function confirmUsernameTransfer(id,sourceAccount){
 modal(tr('Удалить исходный аккаунт?'),tx`<div class="stack">
  <p>${tr('Все имена исходного аккаунта перейдут на этот аккаунт.')}</p>
  <p class="note">${tr('Исходный аккаунт и его данные — чаты, сообщения и профиль — будут удалены навсегда. Это действие нельзя отменить.')}</p>
  <label class="setting-row"><span>${tr('Я понимаю, что исходный аккаунт будет удалён безвозвратно')}</span><input type="checkbox" id="transfer-delete-confirm"></label>
  <button type="button" class="primary danger" id="transfer-delete-go" disabled>${tr('Перенести имена и удалить аккаунт')}</button>
  <button type="button" class="secondary" id="transfer-delete-cancel">${tr('Отмена')}</button>
 </div>`);
 const box=$('#transfer-delete-confirm'),go=$('#transfer-delete-go');
 box.onchange=()=>{go.disabled=!box.checked;};
 $('#transfer-delete-cancel').onclick=()=>$('#modal').close();
 go.onclick=guard(async()=>{
  if(!box.checked)return;
  const result=await api('/usernames/transfer/confirm','POST',{id,confirm:true},undefined,sourceAccount);
  $('#modal').close();
  toast(tr('Имена перенесены, исходный аккаунт удалён'));
  const gone=result.deleted;
  if(gone&&context?.state.accounts){
   try{await context.state.accounts.refresh();}catch{}
   if(context.state.user?.id===gone){
    const next=result.target;
    if(next&&context.state.accounts.switchTo)await context.state.accounts.switchTo(next);
    else location.reload();
    return;
   }
  }
  if(context?.state.user)await editProfile();
 });
}

function drawChannelPicker(p){
 const box=$('#pe-channel-current');if(!box)return;
 const current=p.pinnedChannel,list=p.pinableChannels||[];
 box.innerHTML=`${current?`<div class="pe-uname"><span><b>${esc(current.title)}</b><small>${esc(peopleCount(current.subscribers||0,true))}</small></span><button type="button" class="pe-text-button danger" id="pe-channel-remove">${tr('Убрать')}</button></div>`:`<p class="pe-hint">${tr('Канал не закреплён')}</p>`}<div class="pe-channel-list">${list.map(c=>`<button type="button" class="pe-link ${current?.id===c.id?'active':''}" data-pin-channel="${esc(c.id)}">${avatar(c.title,c.avatar,'small')}<span><b>${esc(c.title)}</b><small>${esc(peopleCount(c.subscribers||0,true))} · ${c.role==='owner'?tr('владелец'):tr('администратор')}</small></span>${icon('chevron')}</button>`).join('')||`<p class="pe-hint">${tr('Нет каналов, которые можно закрепить')}</p>`}</div>`;
 const save=async id=>{await api('/profile/details','PATCH',{pinnedChannel:id||''});toast(id?tr('Канал закреплён в профиле'):tr('Канал убран из профиля'));await editProfile();};
 box.querySelectorAll('[data-pin-channel]').forEach(b=>b.onclick=guard(()=>save(b.dataset.pinChannel)));
 $('#pe-channel-remove')?.addEventListener('click',guard(()=>save('')));
}

function pick(accept,callback){const input=document.createElement('input');input.type='file';input.accept=accept;input.onchange=guard(async()=>{if(input.files[0])await callback(input.files[0]);});input.click();}
async function legacyProfileEditor(){const result=await api('/profile'),p={...result.profile};modal(tr('Оформление профиля'),tx`<div class="extended-card" id="profile-preview"><h2>${esc(result.name)}</h2><p id="preview-bio">${esc(p.description||result.bio)}</p><a href="#" id="preview-link">Ваша ссылка</a></div><form id="profile-style" class="stack"><label class="field">Тема<select name="theme">${Object.keys(profileThemes).map(t=>`<option ${p.theme===t?'selected':''}>${t}</option>`).join('')}</select></label>${[['gradient',tr('Градиент'),['diagonal','horizontal','solid']],['cardStyle',tr('Карточка'),['rounded','square']],['buttonStyle',tr('Кнопки'),['glass','solid']],['bioStyle',tr('Описание'),['normal','italic']],['linkStyle',tr('Ссылки'),['text','button']]].map(([k,t,options])=>`<label class="field">${t}<select name="${k}">${options.map(v=>`<option ${p[k]===v?'selected':''}>${v}</option>`).join('')}</select></label>`).join('')}<label class="field">Описание<textarea name="description" maxlength="${result.vip?2000:300}">${esc(p.description)}</textarea></label><label class="field">Статус<input name="status" maxlength="80" value="${esc(p.status)}"></label><label class="field">Эмодзи<input name="emoji" maxlength="8" value="${esc(p.emoji)}"></label><label class="field">Ссылки, по одной в строке<textarea name="links">${esc((p.links||[]).join('\n'))}</textarea></label>${['accent','nameColor','badgeColor'].map(k=>`<label>${{accent:tr('Акцент'),nameColor:tr('Цвет имени'),badgeColor:tr('Цвет значка')}[k]}<input name="${k}" type="color" value="${p[k]||'#83d9b5'}"></label>`).join('')}<label>Прозрачность<input name="opacity" type="range" min="0.25" max="1" step="0.05" value="${p.opacity||.8}"></label><label>Размытие<input name="blur" type="range" min="0" max="40" value="${p.blur??20}"></label>${result.vip?tx`<label>Значок<select name="badge">${['✦','💎','👑','✨'].map(v=>`<option value="${v}" ${p.badge===v?'selected':''}>${v==='✦'?'VIP':v}</option>`).join('')}</select></label>`:''}${[['cover',tr('Обложка / GIF')],['backgroundImage',tr('Фото фона')],['gallery',tr('Фотография в галерею')],...(result.vip?[['videoAvatar',tr('Видеоаватар')]]:[])].map(([k,t])=>`<button type="button" class="secondary" data-profile-upload="${k}">${t}</button>`).join('')}<button class="primary">Сохранить оформление</button></form>`,true);
 const form=$('#profile-style');function draft(){const d=Object.fromEntries(new FormData(form));return {...p,...d,opacity:Number(d.opacity),blur:Number(d.blur),links:d.links.split('\n').map(x=>x.trim()).filter(Boolean)};}function preview(){const d=draft();$('#profile-preview').setAttribute('style',cardStyle(d));$('#profile-preview h2').style.color=d.nameColor;$('#preview-bio').textContent=d.description;$('#preview-bio').style.fontStyle=d.bioStyle==='italic'?'italic':'normal';$('#preview-link').className=d.linkStyle==='button'?'secondary':'';}form.oninput=preview;preview();document.querySelectorAll('[data-profile-upload]').forEach(b=>b.onclick=()=>pick(b.dataset.profileUpload==='videoAvatar'?'video/mp4,video/webm':'image/png,image/jpeg,image/webp,image/gif',async file=>{const key=b.dataset.profileUpload,media=await upload(file);if(key==='gallery')p.gallery=[...(p.gallery||[]),media.id];else p[key]=media.id;toast(tr('Файл выбран. Сохраните оформление.'));}));form.onsubmit=guard(async e=>{e.preventDefault();await api('/profile','PATCH',draft());toast(tr('Оформление сохранено'));await extendedProfile(result.id);});}


export const editExtendedProfile=profileStudio;

