// Chat music player and profile music. One audio element keeps playing while chats change.
import {t as tr,tx} from './i18n.js';
import {$,esc,icon,api,upload,modal,guard,toast} from './ui.js';
import {accountURL,accountFetch} from './account-context.js';
import {sealedURL} from './sealed-media.js';
import {isMusicMessage,parseAudioMeta,coverBlob,formatDuration,fileTitle,isAudioType} from './music-meta.js';

const SPEEDS=[1,1.25,1.5,2];
const metaCache=new Map();
const player={
  audio:null,queue:[],index:0,order:[],shuffle:false,repeat:'off',rate:1,
  source:'chat',chatId:null,profileId:null,seeking:false
};

export {isMusicMessage,formatDuration};

function audioEl(){
  if(player.audio)return player.audio;
  const audio=document.createElement('audio');
  audio.id='music-audio';audio.preload='metadata';audio.setAttribute('playsinline','');audio.setAttribute('webkit-playsinline','');
  document.body.append(audio);player.audio=audio;
  audio.addEventListener('timeupdate',paintProgress);
  audio.addEventListener('loadedmetadata',()=>{paintProgress();syncMediaSession();});
  audio.addEventListener('play',()=>{paintChrome();pauseVoice();});
  audio.addEventListener('pause',paintChrome);
  audio.addEventListener('ended',onEnded);
  audio.addEventListener('error',()=>toast(tr('Не удалось воспроизвести трек')));
  bindMediaSession();
  document.addEventListener('play',e=>{
    if(e.target?.tagName==='AUDIO'&&e.target!==audio&&!audio.paused)audio.pause();
  },true);
  return audio;
}

function pauseVoice(){document.querySelectorAll('.messages audio').forEach(el=>{if(!el.paused)el.pause();});}

function current(){return player.queue[player.order[player.index]]||null;}

function coverURL(track){
  if(track?.coverUrl)return track.coverUrl;
  if(track?.cover)return accountURL('/api/media/'+encodeURIComponent(track.cover)+'?preview=1');
  return '';
}

function mediaURL(track){
  if(track?.url)return track.url;
  if(track?.media)return accountURL('/api/media/'+encodeURIComponent(track.media));
  return '';
}

async function resolveURL(track){
  if(track.url)return track.url;
  if(track.sealed&&track.file)return sealedURL(track.media,track.file);
  return mediaURL(track);
}

async function loadMeta(track){
  const key=track.media||track.id;if(!key)return track;
  if(metaCache.has(key)){const cached=metaCache.get(key);return Object.assign(track,cached,{title:track.title||cached.title,artist:track.artist||cached.artist,duration:track.duration||cached.duration,cover:track.cover||cached.cover});}
  try{
    const url=await resolveURL(track);if(!url)return track;
    const response=track.url||track.sealed?await fetch(url):await accountFetch(url,{headers:{Range:'bytes=0-524287'}});
    if(!response.ok&&response.status!==206)return track;
    const buffer=await response.arrayBuffer();
    const parsed=parseAudioMeta(buffer,track.name||track.title);
    const extra={title:parsed.title||track.title,artist:parsed.artist||track.artist,album:parsed.album||'',duration:track.duration||0,cover:track.cover||''};
    if(parsed.cover){extra.coverUrl=URL.createObjectURL(coverBlob(parsed.cover));extra.coverBlob=coverBlob(parsed.cover);}
    if(!extra.duration)extra.duration=await probeURL(await resolveURL(track));
    metaCache.set(key,extra);return Object.assign(track,extra);
  }catch{return track;}
}

export function musicNoteHTML(m,locked=false){
  const name=m.file?.n||m.media?.name||m.attachmentName||tr('Аудио');
  const cached=metaCache.get(m.media?.id)||{};
  const title=cached.title||fileTitle(name)||tr('Аудио');
  const artist=cached.artist||'';
  const duration=cached.duration?formatDuration(cached.duration):'';
  const cover=cached.coverUrl||'';
  const playing=current()?.messageId===m.id&&player.audio&&!player.audio.paused;
  const subtitle=[artist&&artist!==title?artist:'',duration].filter(Boolean).join(' · ');
  return `<div class="music-note ${playing?'playing':''}" data-music-message="${esc(m.id)}" role="group" aria-label="${esc(title)}">
    <div class="music-cover">${cover?`<img src="${esc(cover)}" alt="">`:''}<button type="button" class="music-play" data-music-play="${esc(m.id)}" aria-label="${playing?tr('Пауза'):tr('Слушать')}">${playing?pauseSVG():playSVG()}</button></div>
    <div class="music-meta"><b>${esc(title)}</b><small>${esc(subtitle||duration||tr('Аудио'))}</small></div>
    ${locked?'':`<button type="button" class="music-add" data-music-save="${esc(m.id)}" aria-label="${tr('Добавить в профиль')}" title="${tr('Добавить в профиль')}">${icon('plus')}</button>`}
  </div>`;
}

function playSVG(){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';}
function pauseSVG(){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z"/></svg>';}

export function bindMusicNotes(root,messages,chatId){
  root.querySelectorAll('[data-music-play]').forEach(btn=>btn.onclick=guard(async e=>{
    e.stopPropagation();
    const m=messages.find(x=>x.id===btn.dataset.musicPlay);if(!m)return;
    await playChatTrack(m,messages,chatId);
  }));
  root.querySelectorAll('[data-music-message]').forEach(el=>el.onclick=guard(async e=>{
    if(e.target.closest('[data-music-save],.music-play'))return;
    const m=messages.find(x=>x.id===el.dataset.musicMessage);if(!m)return;
    await playChatTrack(m,messages,chatId);openFullPlayer();
  }));
  root.querySelectorAll('[data-music-save]').forEach(btn=>btn.onclick=guard(async e=>{
    e.stopPropagation();
    const m=messages.find(x=>x.id===btn.dataset.musicSave);if(m)await addMessageToProfile(m);
  }));
  for(const m of messages.filter(isMusicMessage))hydrateNote(root,m);
}

async function hydrateNote(root,m){
  const el=root.querySelector(`[data-music-message="${CSS.escape(m.id)}"]`);if(!el)return;
  const track=await trackFromMessage(m);await loadMeta(track);
  if(!el.isConnected)return;
  const title=el.querySelector('.music-meta b'),sub=el.querySelector('.music-meta small'),img=el.querySelector('.music-cover img');
  if(title)title.textContent=track.title||title.textContent;
  if(sub)sub.textContent=[track.artist&&track.artist!==track.title?track.artist:'',track.duration?formatDuration(track.duration):''].filter(Boolean).join(' · ')||sub.textContent;
  if(track.coverUrl&&!img){const cover=el.querySelector('.music-cover');cover?.querySelector('.music-cover-fallback')?.remove();cover?.insertAdjacentHTML('afterbegin',`<img src="${esc(track.coverUrl)}" alt="">`);}
  if(track.duration)metaCache.set(m.media?.id,{...(metaCache.get(m.media?.id)||{}),duration:track.duration,title:track.title,artist:track.artist,coverUrl:track.coverUrl});
}

async function trackFromMessage(m){
  const name=m.file?.n||m.media?.name||m.attachmentName||'';
  const track={id:m.id,messageId:m.id,media:m.media?.id,name,title:fileTitle(name)||tr('Аудио'),artist:'',duration:0,sealed:m.media?.type==='application/x-cipherion-sealed',file:m.file};
  if(m.localFile)track.url=URL.createObjectURL(m.localFile);
  return track;
}

function chatQueue(messages){return messages.filter(m=>isMusicMessage(m)&&!m.pending&&(m.media||m.file));}

async function playChatTrack(message,messages,chatId){
  const items=chatQueue(messages);
  const queue=[];
  for(const m of items)queue.push(await trackFromMessage(m));
  const index=Math.max(0,queue.findIndex(t=>t.messageId===message.id));
  await startQueue(queue,index,{source:'chat',chatId});
}

export async function playProfileTracks(tracks,index,profileId){
  const queue=tracks.map(t=>({id:t.id,media:t.media,cover:t.cover,title:t.title,artist:t.artist,duration:t.duration,name:t.name}));
  await startQueue(queue,index,{source:'profile',profileId});
}

async function startQueue(queue,index,opts){
  if(!queue.length)return;
  player.queue=queue;player.source=opts.source;player.chatId=opts.chatId||null;player.profileId=opts.profileId||null;
  rebuildOrder(index);await playIndex(player.order.indexOf(index)<0?0:player.order.indexOf(index),true);
}

function rebuildOrder(startAt=0){
  const ids=player.queue.map((_,i)=>i);
  if(player.shuffle){
    for(let i=ids.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
    const at=ids.indexOf(startAt);if(at>0){[ids[0],ids[at]]=[ids[at],ids[0]];}
    player.order=ids;player.index=0;
  }else{player.order=ids;player.index=Math.max(0,ids.indexOf(startAt));}
}

async function playIndex(index,autoplay){
  const audio=audioEl();
  if(index<0||index>=player.order.length){stopPlayer();return;}
  player.index=index;const track=current();if(!track)return;
  await loadMeta(track);
  const url=await resolveURL(track);if(!url){toast(tr('Файл недоступен'));return;}
  if(audio.dataset.src!==url){audio.src=url;audio.dataset.src=url;}
  audio.playbackRate=player.rate;
  paintChrome();mountMiniPlayer();syncMediaSession();
  if(autoplay){try{await audio.play();}catch{toast(tr('Нажмите воспроизведение ещё раз'));}}
}

function onEnded(){
  if(player.repeat==='one'){player.audio.currentTime=0;player.audio.play().catch(()=>{});return;}
  if(player.index<player.order.length-1)playIndex(player.index+1,true);
  else if(player.repeat==='all')playIndex(0,true);
  else paintChrome();
}

export function togglePlay(){
  const audio=audioEl();if(!current())return;
  if(audio.paused)audio.play().catch(()=>toast(tr('Нажмите воспроизведение ещё раз')));else audio.pause();
}
export function playNext(){if(player.index<player.order.length-1)playIndex(player.index+1,true);else if(player.repeat==='all')playIndex(0,true);}
export function playPrev(){if(player.audio?.currentTime>3){player.audio.currentTime=0;return;}if(player.index>0)playIndex(player.index-1,true);else if(player.repeat==='all')playIndex(player.order.length-1,true);}
export function stopPlayer(){
  const audio=player.audio;if(audio){audio.pause();audio.removeAttribute('src');audio.dataset.src='';}
  player.queue=[];player.order=[];player.index=0;
  $('#music-mini')?.classList.remove('show');closeFullPlayer();
  if(navigator.mediaSession){navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none';}
  paintNotes();
}

function cycleRepeat(){player.repeat=player.repeat==='off'?'all':player.repeat==='all'?'one':'off';paintChrome();}
function toggleShuffle(){const track=current();player.shuffle=!player.shuffle;rebuildOrder(player.queue.indexOf(track));paintChrome();}
function cycleRate(){player.rate=SPEEDS[(SPEEDS.indexOf(player.rate)+1)%SPEEDS.length];if(player.audio)player.audio.playbackRate=player.rate;paintChrome();}

function seekRatio(ratio){const audio=player.audio;if(!audio?.duration)return;audio.currentTime=Math.max(0,Math.min(1,ratio))*audio.duration;paintProgress();}

export function mountMiniPlayer(){
  try{
    audioEl();
    let mini=$('#music-mini');
    if(!mini){
      mini=document.createElement('div');mini.id='music-mini';mini.setAttribute('role','region');mini.setAttribute('aria-label',tr('Плеер'));
      document.body.append(mini);
    }
    placeMiniPlayer(mini);
    paintChrome();
  }catch{}
}
function placeMiniPlayer(mini=$('#music-mini')){
  if(!mini)return;
  const conv=$('.conversation');
  const visible=conv&&conv.getClientRects().length;
  mini.classList.toggle('floating',!visible);
  if(visible){
    mini.style.position='';mini.style.left='';mini.style.right='';mini.style.top='';mini.style.bottom='';mini.style.margin='';mini.style.width='';
    const header=conv.querySelector('.conversation-header');
    if(header)header.after(mini);else conv.prepend(mini);
  }else{
    if(mini.parentElement!==document.body)document.body.append(mini);
    const mobile=matchMedia('(max-width:700px)').matches;
    const side=$('.side'),workspace=$('.workspace'),header=$('.side-header');
    mini.style.position='fixed';mini.style.margin='0';mini.style.bottom='auto';
    if(mobile){
      mini.style.left='8px';mini.style.right='8px';mini.style.top='auto';
      mini.style.bottom='calc(88px + env(safe-area-inset-bottom,0px))';
    }else{
      const box=(workspace||side||document.body).getBoundingClientRect();
      mini.style.left=Math.max(12,box.left+12)+'px';
      mini.style.right=Math.max(12,(window.innerWidth||document.documentElement.clientWidth||0)-box.right+12)+'px';
      mini.style.top='10px';
    }
  }
}

function paintChrome(){
  const mini=$('#music-mini'),track=current(),audio=player.audio;
  const active=!!track;
  if(mini){
    mini.classList.toggle('show',active);
    if(active){
      const playing=audio&&!audio.paused;
      mini.innerHTML=`<div class="music-cover">${coverURL(track)?`<img src="${esc(coverURL(track))}" alt="">`:icon('music')}</div>
        <div class="music-meta" data-music-expand><b>${esc(track.title||tr('Аудио'))}</b><small>${esc(track.artist|| (player.audio?.duration?formatDuration(player.audio.duration):'') || tr('Аудио'))}</small></div>
        <div class="music-mini-actions">
          <button type="button" data-music-prev aria-label="${tr('Предыдущий')}">${icon('prev')}</button>
          <button type="button" class="music-mini-play" data-music-toggle aria-label="${playing?tr('Пауза'):tr('Слушать')}">${playing?pauseSVG():playSVG()}</button>
          <button type="button" data-music-next aria-label="${tr('Следующий')}">${icon('next')}</button>
          <button type="button" data-music-close aria-label="${tr('Закрыть плеер')}">${icon('close')}</button>
        </div>`;
      mini.querySelector('[data-music-expand]').onclick=()=>openFullPlayer();
      mini.querySelector('[data-music-toggle]').onclick=e=>{e.stopPropagation();togglePlay();};
      mini.querySelector('[data-music-prev]').onclick=e=>{e.stopPropagation();playPrev();};
      mini.querySelector('[data-music-next]').onclick=e=>{e.stopPropagation();playNext();};
      mini.querySelector('[data-music-close]').onclick=e=>{e.stopPropagation();stopPlayer();};
    }
  }
  paintFull();paintNotes();paintProgress();
  if(navigator.mediaSession)navigator.mediaSession.playbackState=!track?'none':audio&&!audio.paused?'playing':'paused';
}

function paintNotes(){
  const id=current()?.messageId,playing=player.audio&&!player.audio.paused;
  document.querySelectorAll('[data-music-message]').forEach(el=>{
    const on=el.dataset.musicMessage===id;
    el.classList.toggle('playing',on&&playing);
    const btn=el.querySelector('.music-play');if(btn)btn.innerHTML=on&&playing?pauseSVG():playSVG();
  });
}

function paintProgress(){
  const audio=player.audio,seek=$('#music-seek'),now=$('#music-now'),dur=$('#music-dur');
  if(!audio||!seek)return;
  const duration=audio.duration||current()?.duration||0;
  if(!player.seeking)seek.value=duration?String(Math.round(audio.currentTime/duration*1000)):0;
  seek.style.setProperty('--seek',(duration?audio.currentTime/duration*100:0)+'%');
  if(now)now.textContent=formatDuration(audio.currentTime);
  if(dur)dur.textContent=formatDuration(duration);
  if(navigator.mediaSession&&duration)try{navigator.mediaSession.setPositionState({duration,playbackRate:audio.playbackRate||1,position:Math.min(audio.currentTime,duration)});}catch{}
}

export function openFullPlayer(){
  if(!current())return;
  let full=$('#music-full');
  if(!full){full=document.createElement('div');full.id='music-full';document.body.append(full);}
  full.classList.add('show');document.body.classList.add('music-open');paintFull();
}
export function closeFullPlayer(){$('#music-full')?.classList.remove('show');document.body.classList.remove('music-open');}

function paintFull(){
  const full=$('#music-full');if(!full?.classList.contains('show'))return;
  const track=current();if(!track){closeFullPlayer();return;}
  const playing=player.audio&&!player.audio.paused;
  full.innerHTML=`<div class="music-full-top"><button type="button" data-music-collapse aria-label="${tr('Свернуть плеер')}">${icon('down')}</button><span>${tr('Плеер')}</span><button type="button" data-music-close aria-label="${tr('Закрыть плеер')}">${icon('close')}</button></div>
    <div class="music-full-art"><div class="music-cover">${coverURL(track)?`<img src="${esc(coverURL(track))}" alt="">`:icon('music')}</div></div>
    <div class="music-full-info"><b>${esc(track.title||tr('Аудио'))}</b><small>${esc(track.artist||tr('Аудио'))}</small></div>
    <div class="music-seek"><span id="music-now">0:00</span><input id="music-seek" type="range" min="0" max="1000" value="0" aria-label="${tr('Перемотка')}"><span id="music-dur">${formatDuration(player.audio?.duration||track.duration)}</span></div>
    <div class="music-full-controls">
      <button type="button" data-music-shuffle class="${player.shuffle?'active':''}" aria-label="${tr('Перемешать')}">${icon('shuffle')}</button>
      <button type="button" data-music-prev aria-label="${tr('Предыдущий')}">${icon('prev')}</button>
      <button type="button" class="music-full-play" data-music-toggle aria-label="${playing?tr('Пауза'):tr('Слушать')}">${playing?pauseSVG():playSVG()}</button>
      <button type="button" data-music-next aria-label="${tr('Следующий')}">${icon('next')}</button>
      <button type="button" data-music-repeat class="${player.repeat!=='off'?'active':''}" aria-label="${tr('Повтор')}">${icon(player.repeat==='one'?'repeatone':'repeat')}</button>
    </div>
    <div class="music-full-extra"><button type="button" data-music-rate>${player.rate}×</button></div>
    <div class="music-queue">${player.order.map((qi,i)=>{const t=player.queue[qi];return `<button type="button" data-music-jump="${i}" class="${i===player.index?'current':''}"><span class="music-meta"><b>${esc(t.title||tr('Аудио'))}</b><small>${esc(t.artist||'')}</small></span></button>`;}).join('')}</div>`;
  full.querySelector('[data-music-collapse]').onclick=closeFullPlayer;
  full.querySelector('[data-music-close]').onclick=stopPlayer;
  full.querySelector('[data-music-toggle]').onclick=togglePlay;
  full.querySelector('[data-music-prev]').onclick=playPrev;
  full.querySelector('[data-music-next]').onclick=playNext;
  full.querySelector('[data-music-shuffle]').onclick=toggleShuffle;
  full.querySelector('[data-music-repeat]').onclick=cycleRepeat;
  full.querySelector('[data-music-rate]').onclick=cycleRate;
  full.querySelectorAll('[data-music-jump]').forEach(b=>b.onclick=()=>playIndex(Number(b.dataset.musicJump),true));
  const seek=full.querySelector('#music-seek');
  seek.onpointerdown=()=>{player.seeking=true;};
  seek.oninput=()=>{const duration=player.audio?.duration||0;if($('#music-now'))$('#music-now').textContent=formatDuration(duration*Number(seek.value)/1000);};
  seek.onchange=()=>{seekRatio(Number(seek.value)/1000);player.seeking=false;};
  paintProgress();
}

function bindMediaSession(){
  if(!navigator.mediaSession)return;
  const set=(action,fn)=>{try{navigator.mediaSession.setActionHandler(action,fn);}catch{}};
  set('play',()=>togglePlay());
  set('pause',()=>player.audio?.pause());
  set('previoustrack',()=>playPrev());
  set('nexttrack',()=>playNext());
  set('seekto',d=>{if(player.audio&&d.seekTime!=null)player.audio.currentTime=d.seekTime;});
  set('seekbackward',d=>{if(player.audio)player.audio.currentTime=Math.max(0,player.audio.currentTime-(d.seekOffset||10));});
  set('seekforward',d=>{if(player.audio)player.audio.currentTime=Math.min(player.audio.duration||0,player.audio.currentTime+(d.seekOffset||10));});
  set('stop',()=>stopPlayer());
}
if(typeof addEventListener==='function')addEventListener('resize',()=>placeMiniPlayer());
function syncMediaSession(){
  if(!navigator.mediaSession||typeof MediaMetadata!=='function')return;
  const track=current();if(!track)return;
  const artwork=[];const src=coverURL(track);if(src)artwork.push({src,sizes:'512x512',type:'image/jpeg'});
  navigator.mediaSession.metadata=new MediaMetadata({title:track.title||tr('Аудио'),artist:track.artist||'',album:track.album||'Cipherion',artwork});
}

async function ensureUnsealedMedia(m){
  if(m.media?.type!=='application/x-cipherion-sealed')return m.media?.id;
  if(!m.file)throw new Error(tr('Файл недоступен'));
  const url=await sealedURL(m.media.id,m.file);
  const blob=await (await fetch(url)).blob();
  const file=new File([blob],m.file.n||'track.mp3',{type:m.file.m||blob.type||'audio/mpeg'});
  return (await upload(file)).id;
}

export async function addMessageToProfile(m){
  if(!isMusicMessage(m))throw new Error(tr('В профиль можно добавить только аудио'));
  const media=await ensureUnsealedMedia(m);
  const track=await trackFromMessage(m);await loadMeta(track);
  let cover='';
  if(track.coverBlob){try{cover=(await upload(new File([track.coverBlob],'cover.jpg',{type:track.coverBlob.type||'image/jpeg'}))).id;}catch{}}
  await api('/profile/music','POST',{media,title:track.title,artist:track.artist,duration:track.duration||0,cover});
  toast(tr('Трек добавлен в профиль'));
}

export async function profileMusicHTML(userId,own){
  let data={tracks:[]};
  try{data=await api('/profile/music?user='+encodeURIComponent(userId));}catch{return '';}
  const tracks=data.tracks||[];
  if(!tracks.length&&!own)return '';
  const list=tracks.map((t,i)=>`<div class="tgp-music-row" data-profile-track="${esc(t.id)}"><button type="button" class="tgp-music-strip" data-profile-play="${i}"><div class="music-cover">${t.cover?`<img src="${esc(accountURL('/api/media/'+encodeURIComponent(t.cover)+'?preview=1'))}" alt="">`:`<span class="music-cover-fallback">${icon('music')}</span>`}</div><span class="music-meta"><b>${esc(t.title)}</b><small>${esc(t.artist||fileTitle(t.name)||tr('Неизвестный исполнитель'))}${t.duration?' · '+formatDuration(t.duration):''}</small></span><span class="tgp-music-play">${playSVG()}</span></button>${own?`<div class="tgp-music-tools"><button type="button" data-music-up="${i}" aria-label="${tr('Выше')}" ${i?'':'disabled'}>${icon('up')}</button><button type="button" data-music-down="${i}" aria-label="${tr('Ниже')}" ${i<tracks.length-1?'':'disabled'}>${icon('down')}</button><button type="button" data-music-remove="${esc(t.id)}" aria-label="${tr('Убрать из профиля')}">${icon('trash')}</button></div>`:''}</div>`).join('');
  return `<section class="tgp-music" data-profile-music="${esc(userId)}"><h3><span>${tr('Музыка')}</span>${own?`<button type="button" class="chip tgp-music-add" id="profile-music-add">${tr('Добавить')}</button>`:''}</h3>${tracks.length?`<div class="tgp-music-list">${list}</div>`:`<p class="tgp-music-empty">${tr('Добавьте треки, чтобы они звучали в профиле')}</p>`}</section>`;
}

export function bindProfileMusic(root,userId,own,reload){
  const section=root.querySelector('[data-profile-music]');if(!section)return;
  const play=guard(async i=>{
    const data=await api('/profile/music?user='+encodeURIComponent(userId));
    await playProfileTracks(data.tracks||[],Number(i)||0,userId);$('#modal')?.close();
  });
  section.querySelectorAll('[data-profile-play]').forEach(b=>b.onclick=()=>play(b.dataset.profilePlay));
  if(!own)return;
  section.querySelector('#profile-music-add')?.addEventListener('click',guard(()=>addProfileMusicDialog(reload)));
  section.querySelectorAll('[data-music-remove]').forEach(b=>b.onclick=guard(async()=>{await api('/profile/music/'+encodeURIComponent(b.dataset.musicRemove),'DELETE',{});toast(tr('Трек убран из профиля'));await reload();}));
  const move=async(from,to)=>{
    const data=await api('/profile/music?user='+encodeURIComponent(userId));
    const ids=(data.tracks||[]).map(t=>t.id);if(to<0||to>=ids.length)return;
    const [item]=ids.splice(from,1);ids.splice(to,0,item);
    await api('/profile/music','PATCH',{order:ids});await reload();
  };
  section.querySelectorAll('[data-music-up]').forEach(b=>b.onclick=guard(()=>move(Number(b.dataset.musicUp),Number(b.dataset.musicUp)-1)));
  section.querySelectorAll('[data-music-down]').forEach(b=>b.onclick=guard(()=>move(Number(b.dataset.musicDown),Number(b.dataset.musicDown)+1)));
}

async function addProfileMusicDialog(reload){
  const [library,mine]=await Promise.all([api('/profile/music/library').catch(()=>[]),api('/profile/music').catch(()=>({tracks:[]}))]);
  const added=new Set((mine.tracks||[]).map(t=>t.media));
  modal(tr('Музыка профиля'),tx`<div class="stack"><button type="button" class="primary" id="profile-music-upload">${tr('Загрузить аудио')}</button><p class="note">${tr('Или выберите трек из чатов')}</p><div class="music-library">${library.map(f=>`<button type="button" data-lib-media="${esc(f.id)}" ${added.has(f.id)?'disabled':''}><span class="music-cover"><span class="music-cover-fallback">${icon('music')}</span></span><span class="music-meta"><b>${esc(fileTitle(f.name)||f.name)}</b><small>${added.has(f.id)?tr('Уже в профиле'):esc(f.name)}</small></span></button>`).join('')||tr('<p class="note">В чатах пока нет аудиофайлов</p>')}</div></div>`);
  $('#profile-music-upload').onclick=()=>{
    const input=document.createElement('input');input.type='file';input.accept='audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac';
    input.onchange=guard(async()=>{if(input.files[0]){await addFileToProfile(input.files[0]);$('#modal').close();await reload();}});
    input.click();
  };
  document.querySelectorAll('[data-lib-media]').forEach(b=>b.onclick=guard(async()=>{
    await addMediaToProfile(b.dataset.libMedia,b.querySelector('b')?.textContent||'');
    $('#modal').close();await reload();
  }));
}

async function addFileToProfile(file){
  if(!isAudioType(file.type,file.name))throw new Error(tr('В профиль можно добавить только аудио'));
  const parsed=parseAudioMeta(await file.arrayBuffer(),file.name);
  const media=await upload(file);
  let cover='';
  if(parsed.cover){try{cover=(await upload(new File([coverBlob(parsed.cover)],'cover.jpg',{type:parsed.cover.mime}))).id;}catch{}}
  const duration=await probeDuration(file);
  await api('/profile/music','POST',{media:media.id,title:parsed.title,artist:parsed.artist,duration,cover});
  toast(tr('Трек добавлен в профиль'));
}

async function addMediaToProfile(mediaId,fallback){
  const url=accountURL('/api/media/'+encodeURIComponent(mediaId));
  let title=fallback,artist='',duration=0,cover='';
  try{
    const response=await accountFetch(url);const buffer=await response.arrayBuffer();
    const parsed=parseAudioMeta(buffer,fallback);
    title=parsed.title||fallback;artist=parsed.artist;
    if(parsed.cover){try{cover=(await upload(new File([coverBlob(parsed.cover)],'cover.jpg',{type:parsed.cover.mime}))).id;}catch{}}
    duration=await probeDuration(new Blob([buffer]));
  }catch{}
  await api('/profile/music','POST',{media:mediaId,title,artist,duration,cover});
  toast(tr('Трек добавлен в профиль'));
}

function probeDuration(blob){
  return probeURL(URL.createObjectURL(blob),true);
}
function probeURL(url,revoke=false){
  return new Promise(resolve=>{
    const audio=new Audio();
    const done=value=>{if(revoke)URL.revokeObjectURL(url);resolve(value);};
    audio.preload='metadata';audio.onloadedmetadata=()=>done(Number.isFinite(audio.duration)?audio.duration:0);audio.onerror=()=>done(0);audio.src=url;
    setTimeout(()=>done(0),4000);
  });
}

export function musicPreview(m){
  if(!isMusicMessage(m))return '';
  const cached=metaCache.get(m.media?.id);
  return '🎵 '+(cached?.title||fileTitle(m.media?.name||m.file?.n)||tr('Аудио'));
}
