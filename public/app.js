import {t as tr,tx,language,syncLanguageFromSettings} from './i18n.js';
import {createChatDialog} from './create-chat.js';
import {initGrowth,growthAfterBoot,growthLink,inviteCTA,publicItemHTML,searchCatalog,afterCall,openPublic} from './growth.js';
import {vipBadge,verifiedBadge,previewURL,posterAttrs} from './ui.js';
import {saveAction} from './ui.js';
import {createAccountSessionManager} from './accounts.js';
import {activeAccount,accountEpoch,setActiveAccount} from './account-context.js';
import {accountURL,accountFetch,draftKey} from './account-context.js';
import {peopleCount,lastSeenText} from './ui.js';
import './viewport.js';
import {bindStickerEffects} from './sticker-effects.js';
import {bindEffectPicker,playEffect,watchEffects} from './fx-effects.js';
import {morphOpenChat,morphCloseChat,zoomFromThumbnail,zoomToThumbnail,flyReaction,launchSend,afterMessagesRender,bindJumbo} from './fx-motion.js';
import {trackBubbleGradient} from './fx-depth.js';
import {createSync,savedMessages} from './sync.js';
import './motion.js';
import {installLiquidGlass} from './liquid-glass.js';
import {installGlassNav, installGlassChrome, syncGlassQuality} from './glass-surfaces.js';
installLiquidGlass();
installGlassChrome();
import {mountClearGlass} from './clear-glass.js';
import {createOutbox} from './outbox.js';
import {seal,emojiKeys,open as openSealed,ensureDevice,encryptionInfo,warmKeys} from './e2e.js';
import {mergeMessages,messageKey,reconcileMessages,reconcileChatList,optimisticMessage} from './message-state.js';
import {preparePush,muteChat,promptNotifications} from './notifications.js';
import {setupComposerAI} from './composer-ai.js';
import {initStories,refreshStories,showStories} from './stories.js';
import {initRoundVideos,stopRoundNote} from './round-video.js';
import {configureProfiles,extendedProfile} from './profiles.js';
import {pollCard,bindPolls,pollEditor} from './polls.js';
import {renderCustom,stickerPanel} from './stickers.js';
import {toggleEmojiPanel,closeEmojiPanel,emojiPanelOpen,setupStickerSuggestions,showStickerPreview} from './sticker-panel.js';
import {jumboSize} from './emoji-data.js';
import { $,esc,icon,button,avatar,tone,time,toast,api,upload,modal,guard,asSheet,setVipPageOpener } from './ui.js';
import {imageType} from './media-compress.js';
import { applyTheme, settingsPage, setNight } from './settings.js';
import {renderAuth} from './auth-screen.js';
import {navTabs,navSettingsDialog} from './nav-tabs.js';
import {applyChatWallpaper,wallpaperPicker,pulseBackdrop} from './wallpapers.js';
import {popover,closePopover,popoverOpen,menuItem,longPress,swipeBack,dayKey,dayLabel,listTime,ticks,tickSVG,mobile} from './chat-ui.js';
import { createCalls } from './calls.js';
import { groupPanel,verifyDialog } from './groups.js';
import {syncProtection,restricted,isProtected,protectionText} from './content-protection.js';
import {schedulePage} from './social.js';
import {aiPage,familyPage,vipPage} from './extensions.js';
import {approveCypher} from './cypher-link.js';
import {syncHalloween,maybeWhatsNew,decorateComposer,treatMenuButton,ghostLine,treatCard,bindHalloween} from './halloween.js';
import {syncNewYear,maybeNewYearNews} from './newyear.js';
import {chatDraft,saveDraft,flushDrafts,forgetDraft,bindMessageGestures,heartBurst,bindFileInput,confirmFiles} from './chat-extras.js';
import {richText,plainText,firstURL} from './rich-text.js';
import {emojiHTML} from './stickers.js';
import {linkCard,onPreviewsReady} from './link-cards.js';
import {setupComposeTools,mentionIds} from './compose-tools.js';
import {ttlDialog,slowDialog,toggleFeature,modeNotice,slowGuard,markSent,runSlowCountdown,topicsView,topicMenu,createMentionNavigator} from './chat-modes.js';
import {commentButton,openComments} from './comments.js';
import {checklistCard,bindChecklists,checklistEditor} from './checklist.js';
import {locationCard,bindLocations,locationDialog} from './location.js';
import {exportDialog} from './chat-export.js';
import {SEALED_TYPE,hydrateSealed,sealedURL} from './sealed-media.js';
import {openMediaViewer,closeMediaViewer} from './media-viewer.js';
import {canSeal,openDraft,historyKey,prepareHistory} from './e2e.js';
import {approveDevice} from './passwordless.js';
import {promptRecoveryEmail,showPendingRecovery} from './password-recovery.js';
import {botsPage} from './bots.js';
import {initPasscode} from './passcode.js';
import {translateMessage,translationHTML,translationOf,looksForeign,readersDialog,setupQuoteSelection,selectedQuote,waveformOf,waveHTML,bindWaves,quoteLabel} from './message-tools.js';
import {folderTabsHTML,bindFolderTabs,folderChats,folderMenuDialog} from './folders.js';
import {botKeyboard,bindBotButtons} from './bot-buttons.js';
import {openMiniApp} from './miniapp.js';
import {sendTransfer,historyPage} from './key-transfer.js';
import {isMusicMessage,musicNoteHTML,bindMusicNotes,mountMiniPlayer,addMessageToProfile,musicPreview} from './music.js';
import {viewsHTML,watchMessageViews,applyViewCounts,flushViews,onViewCounts} from './message-views.js';

export const state={user:null,settings:{},chats:[],chat:null,messages:[],tab:'chat',reply:null,editing:null,events:null,recording:null,mode:'voice'};
let outbox,synchronizer;
const messagesByChat=new Map();
onViewCounts((chat,rows)=>{const list=chat===state.chat?state.messages:messagesByChat.get(chat);applyViewCounts(chat,rows,list||[]);});
const clearedAt=chat=>state.chats.find(c=>c.id===chat)?.cleared_at||0;
function acceptMessages(chat,rows,scroll=false){const cut=clearedAt(chat);const messages=mergeMessages(messagesByChat.get(chat)||[],rows).filter(m=>m.pending||m.created>cut);messagesByChat.set(chat,messages);if(state.chat===chat){state.messages=messages;renderMessages(scroll);}return messages;}
function outboxChanged(event){if(!event)return;const {item}=event;if(event.type==='confirmed'){acceptMessages(item.chat,[event.message]);synchronizer?.write([event.message]).catch(()=>{});scheduleChatRefresh(item.chat);}else acceptMessages(item.chat,[optimisticMessage(item)],true);}
// A new message changes one row of the chat list, so only that chat is asked for again. Anything
// else (an unknown chat, many chats at once, a call without a chat) reloads the whole list.
// A new message keeps the member list as it is, so it asks for the light row (without members);
// a membership or settings change asks for the full row.
const refreshIds=new Set(),fullIds=new Set();let refreshAll=false;
function scheduleChatRefresh(chatId,full=false){if(chatId&&state.chats.some(c=>c.id===chatId)){refreshIds.add(chatId);if(full)fullIds.add(chatId);}else refreshAll=true;clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>runChatRefresh().catch(()=>{}),100);}
const chatOrder=(a,b)=>(b.last?.created||b.created)-(a.last?.created||a.created);
async function runChatRefresh(){
  const ids=[...refreshIds],full=new Set(fullIds),whole=refreshAll||ids.length>3,canPost=selected()?.canPost;refreshIds.clear();fullIds.clear();refreshAll=false;
  const settle=()=>{if(state.chat&&selected()&&canPost!==undefined&&canPost!==selected().canPost)openChat(state.chat);};
  if(whole)return refresh().then(settle);
  const ticket=accountEpoch(),lists=await Promise.all(ids.map(id=>api('/chats?chat='+encodeURIComponent(id)+(full.has(id)?'':'&light=1'))));if(ticket!==accountEpoch())return;
  for(const [i,id] of ids.entries()){
    const fresh=lists[i][0],index=state.chats.findIndex(c=>c.id===id);
    if(!fresh||index<0)return refresh().then(settle);
    if(!fresh.members)fresh.members=state.chats[index].members;
    for(const member of fresh.members){const previous=state.chats[index].members.find(m=>m.user_id===member.user_id);member.read_at=Math.max(member.read_at||0,previous?.read_at||0);member.delivered_at=Math.max(member.delivered_at||0,previous?.delivered_at||0);}
    state.chats[index]=fresh;
  }
  state.chats.sort(chatOrder);renderChats();if(state.chat)setStatus();saveSnapshot();settle();
}
let catchingUp=0;
let calls, typingAt=0,refreshTimer, register=false, searchTimer, chatGeneration=0;
const app=$('#app');
const mediaLabel={photo:tr('Фотография'),video:tr('Видео'),file:tr('Файл'),voice:tr('Голосовое сообщение'),round:tr('Видеосообщение'),poll:tr('Опрос')};
const navButtons=settings=>navTabs(settings).map(([key,title])=>`<button class="icon-button ${state.tab===key?'active':''}" data-tab="${key}" title="${title}" aria-label="${title}" ${state.tab===key?'aria-current="page"':''}>${icon(key)}<span class="nav-label">${title}</span></button>`).join('');
const bindNav=()=>document.querySelectorAll('.nav > [data-tab]').forEach(el=>el.onclick=guard(event=>{
  // The lens must not select a tab when navigation is blocked during recording.
  if(state.recording)event.stopPropagation();
  return navigate(el.dataset.tab);
}));
// Settings → Оформление changes the bottom menu live; it is rebuilt from the given settings.
const refreshNav=settings=>{const nav=$('.nav');if(!nav||!state.user)return;nav.querySelectorAll(':scope > [data-tab]').forEach(button=>button.remove());nav.insertAdjacentHTML('afterbegin',navButtons(settings||state.settings));bindNav();};
window.addEventListener('nav-tabs',e=>refreshNav(e.detail));
window.addEventListener('open-tab',e=>{if(state.user)guard(()=>navigate(e.detail))();});
const pageCache=new Map();let childRegistration=false;
const preview=m=>m?.deleted?tr('Сообщение удалено'):m?.ghost?tr('👻 Призрачное сообщение'):m?.kind==='treat'?tr('🍬 Сладость или гадость?'):m?.kind==='location'?(m.live_until>Date.now()?tr('📍 Геопозиция в реальном времени'):tr('📍 Геопозиция')):m?.poll?.checklist?'☑️ '+(m.body||tr('Чек-лист')):m?.kind==='sticker'?tr('Стикер')+(m.sticker?.label?' · '+m.sticker.label:''):musicPreview(m)||plainText(String(m?.body||'')).replace(/:ce\[[a-zA-Z0-9-]+\]/g,'✨') || mediaLabel[m?.kind] || tr('Начните разговор');
const selected=()=>state.chats.find(c=>c.id===state.chat);
// In a forum group only the open topic's messages are shown; «Общее» holds those without a topic.
const inTopic=m=>!state.topic||(m.topic_id||m.topic||'general')===state.topic;
const savedAvatar=()=>`<span class="avatar saved-avatar" aria-hidden="true">${icon('bookmark')}</span>`;
const chatAvatar=c=>c?.kind==='saved'?savedAvatar():avatar(c?.title,c?.avatar||chatPeer(c)?.avatar);
export async function saveSettings(){await api('/me','PATCH',{settings:state.settings});applyTheme(state.settings);syncHalloween(state,saveSettings);syncNewYear(state,saveSettings);}
function auth(){renderAuth({accountManager});}
const backgroundEvents=new Map();
function resetAccount(){
 state.events?.close();for(const ev of backgroundEvents.values())ev.close();backgroundEvents.clear();
 const pending=[outbox?.dispose(),synchronizer?.dispose()];calls?.dispose();calls=null;outbox=null;synchronizer=null;
 clearTimeout(refreshTimer);refreshIds.clear();refreshAll=false;clearTimeout(searchTimer);chatGeneration++;messagesByChat.clear();pageCache.clear();
closePopover();$('#modal')?.close();$('#modal')?.classList.remove('sheet');document.querySelectorAll('.story-viewer,.story-overlay,.profile-effect').forEach(e=>e.remove());closeMediaViewer();
 Object.assign(state,{user:null,settings:{},chats:[],chat:null,messages:[],tab:'chat',reply:null,editing:null,events:null,recording:null,sendSticker:null,selection:null,find:null,unseen:0,loading:false});typingNow.clear();
 window.speechSynthesis?.cancel();window.dispatchEvent(new Event('account-change'));app.replaceChildren();return Promise.allSettled(pending);
}
const accountManager=createAccountSessionManager({deactivate:resetAccount,canSwitch:()=>!calls?.busy()&&!state.recording,activate:async id=>{await resetAccount();if(!id){auth();return;}try{await boot();}catch(e){if(e.status===401){auth();toast(tr('Сессия этого аккаунта истекла. Другие аккаунты остаются доступны.'));}else throw e;}}});
state.accounts=accountManager;
async function connectBackgroundAccounts(){const ticket=accountEpoch(),list=await accountManager.refresh();if(ticket!==accountEpoch())return;for(const a of list){if(a.user.id===state.user.id)continue;const ev=new EventSource(accountURL('/api/events',a.user.id));backgroundEvents.set(a.user.id,ev);ev.addEventListener('message',()=>{if(ticket===accountEpoch())toast(tr('Новое сообщение — ')+a.user.name);});ev.addEventListener('call',e=>{if(ticket!==accountEpoch())return;const call=JSON.parse(e.data);if(call.state!=='ringing')return;if(calls?.busy()){toast(tr('Входящий звонок — ')+a.user.name);return;}modal(tr('Звонок — ')+a.user.name,tx`<p>${esc(call.name)} звонит вашему аккаунту ${esc(a.user.name)}.</p><button class="primary" id="switch-call-account">Открыть звонок</button>`);$('#switch-call-account').onclick=guard(async()=>{$('#modal').close();await accountManager.switchTo(a.user.id);await calls.event(call);});});}}
const calm=()=>!!globalThis.matchMedia?.('(prefers-reduced-motion:reduce)')?.matches||document.body.classList.contains('no-motion');
function shell(){const me=avatar(state.user.name,state.user.avatar);app.innerHTML=tx`<main class="shell"><aside class="rail"><div class="brand"><img src="/brand/icon-192-1f66c49421df.png" alt="Cipherion"></div><nav class="nav" aria-label="Основная навигация">${navButtons(state.settings)}</nav><button class="account" id="main-menu" title="Профиль и меню" aria-label="Профиль и меню" aria-haspopup="menu" aria-expanded="false">${me}</button></aside><aside class="side" aria-label="Чаты"><div class="side-header"><div class="row between"><div><h1>Cipherion<span style="color:var(--accent)">.</span></h1><p class="count-label">Ваши разговоры, в одном месте</p></div><div class="side-actions">${button('search',tr('Поиск'),'id="open-search" aria-expanded="false" aria-controls="side-search"')}${button('edit',tr('Новый чат'),'id="new-chat"')}</div></div><div id="stories-strip" class="stories-strip" aria-label="Истории"></div><div class="search side-search" id="side-search" hidden>${icon('search')}<input id="chat-search" type="search" placeholder="Поиск" aria-label="Поиск по чатам, людям и сообщениям" autocomplete="off" enterkeyhint="search"><button type="button" class="search-cancel" id="close-search">Отмена</button></div></div><div id="folder-bar"></div><div class="chat-list"></div><div class="side-foot" role="status"><span class="dot"></span><span id="connection">Подключение…</span></div></aside><section class="workspace"></section></main>`;
  bindNav();
  syncGlassQuality(state.settings);installGlassNav(app);mountMiniPlayer();
  // Hold any menu item (right-click on a computer) to choose and reorder the sections.
  {const nav=$('.nav'),open=()=>{if(!$('#modal').open)guard(()=>navSettingsDialog(state,saveSettings))();};longPress(nav,'[data-tab]',open,500,5);nav.addEventListener('contextmenu',e=>{if(e.target.closest('[data-tab]')){e.preventDefault();open();}});}
  document.querySelectorAll('.account').forEach(el=>el.onclick=()=>mainMenu(el));$('#new-chat').onclick=()=>newChat();$('#chat-search').oninput=searchInput;
  $('#open-search').onclick=()=>openSearch();$('#close-search').onclick=()=>closeSearch();
  $('#chat-search').onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(e.target.value){e.target.value='';searchInput();}else closeSearch();}else if(e.key==='Enter'){e.preventDefault();$('.chat-list [data-chat]')?.click();}};
  // Stories and the title stay pinned above the list: only .chat-list scrolls. iOS may still scroll an
  // overflow:hidden column when an input gets focus, so snap it back.
  const side=$('.side');side.addEventListener('scroll',()=>{if(side.scrollTop)side.scrollTop=0;});pinSideHeader(side);
  swipeBack($('.workspace'),()=>!!$('.shell')?.classList.contains('show-chat'),()=>closeChat());
  const list=$('.chat-list');list.oncontextmenu=e=>{const item=e.target.closest('[data-chat]');if(!item)return;e.preventDefault();chatContextMenu(item.dataset.chat,e.clientX,e.clientY);};longPress(list,'[data-chat]',(e,item)=>chatContextMenu(item.dataset.chat,e.clientX,e.clientY));
  renderChats();empty();
}
// iOS rubber-bands the whole page when the chat list is pulled past its top or bottom (or when the header
// is dragged), so the title and stories slid along with the finger. Vertical drags are only allowed to
// scroll the chat list itself; horizontal drags (the stories strip) are untouched.
function pinSideHeader(side){
  let x=0,y=0;
  side.addEventListener('touchstart',e=>{x=e.touches[0].clientX;y=e.touches[0].clientY;},{passive:true});
  side.addEventListener('touchmove',e=>{
    if(e.touches.length!==1||!e.cancelable)return;const dx=e.touches[0].clientX-x,dy=e.touches[0].clientY-y;if(Math.abs(dy)<=Math.abs(dx))return;
    const list=e.target.closest('.chat-list');if(!list){e.preventDefault();return;}
    const top=list.scrollTop<=0,bottom=list.scrollTop+list.clientHeight>=list.scrollHeight-1;
    if((top&&dy>0)||(bottom&&dy<0))e.preventDefault();
  },{passive:false});
}
function openSearch(){const box=$('#side-search');if(!box)return;box.hidden=false;$('.side')?.classList.add('search-open');$('#open-search')?.setAttribute('aria-expanded','true');$('#chat-search').focus();}
function closeSearch(){const box=$('#side-search'),input=$('#chat-search');if(!box)return;const had=!!input.value;input.value='';input.blur();box.hidden=true;$('.side')?.classList.remove('search-open');$('#open-search')?.setAttribute('aria-expanded','false');if(had)searchInput();$('#open-search')?.focus({preventScroll:true});}
function setConnection(online){const el=$('#connection');if(el)el.textContent=online?tr('На связи'):tr('Восстанавливаем соединение…');$('.shell')?.setAttribute('data-connection',online?'online':'offline');}
function mainMenu(anchor=$('#main-menu')){
  const u=state.user,dark=!document.body.classList.contains('light');anchor.setAttribute('aria-expanded','true');
  const el=popover({anchor,className:'main-menu',label:tr('Главное меню'),onClose:()=>anchor.setAttribute('aria-expanded','false'),html:tx`<button type="button" role="menuitem" class="menu-profile" data-menu="profile">${avatar(u.name,u.avatar)}<span><b>${esc(u.name)} ${vipBadge(u)}</b><small>${u.username?'@'+esc(u.username):tr('Мой профиль')}</small></span></button><div class="ctx-sep"></div>${menuItem('data-menu="saved"',icon('bookmark'),tr('Избранное'))}${menuItem('data-menu="tab" data-goto="chat"',icon('chat'),tr('Чаты'))}${menuItem('data-menu="tab" data-goto="ai"',icon('ai'),tr('AI-помощник'))}${menuItem('data-menu="tab" data-goto="phone"',icon('phone'),tr('Звонки'))}${menuItem('data-menu="tab" data-goto="settings"',icon('settings'),tr('Настройки'))}<div class="ctx-sep"></div>${menuItem('data-menu="group"',icon('group'),tr('Создать группу'))}${menuItem('data-menu="channel"',icon('channel'),tr('Создать канал'))}${menuItem('data-menu="bots"',icon('bot'),tr('Мои боты'))}${menuItem('data-menu="accounts"',icon('people'),tr('Аккаунты'))}<div class="ctx-sep"></div><button type="button" role="menuitemcheckbox" aria-checked="${dark}" class="ctx-item" data-menu="night">${icon('moon')}<span>Ночной режим</span><i class="switch" aria-hidden="true"></i></button>`});
  el.querySelectorAll('[data-menu]').forEach(b=>b.onclick=guard(async()=>{const what=b.dataset.menu;if(what==='night'){await toggleNight();b.setAttribute('aria-checked',String(!document.body.classList.contains('light')));return;}closePopover();
    if(what==='profile')await asSheet(()=>extendedProfile(u.id));else if(what==='saved')await openSaved();else if(what==='tab')await navigate(b.dataset.goto);else if(what==='accounts')await accountManager.show();else if(what==='bots')await botsPage(state.openBotChat);else await newChat(what);}));
}
async function toggleNight(){const s=state.settings,light=document.body.classList.contains('light'),previous={...s};setNight(s,light);try{await saveSettings();}catch(error){state.settings=previous;applyTheme(previous);throw error;}}
function empty(){const w=$('.workspace');if(!w)return;w.innerHTML=tx`<div class="empty"><div class="empty-symbol">${icon('chat')}</div><span class="eyebrow">БЫТЬ НА СВЯЗИ — ПРОСТО</span><h2>Хорошие разговоры<br>начинаются с «привет»</h2><p>Выберите чат или найдите человека по username, чтобы написать первым.</p><button class="primary" id="start-chat">${icon('plus')} Новый разговор</button>${state.user?.guest?'':inviteCTA(tr('Позвать друзей в Cipherion'))}<small>${icon('shield')} Ваше пространство. Ваш круг общения.</small></div>`;$('#start-chat').onclick=()=>newChat();mountMiniPlayer();}
function closeChat(){
  if(state.recording){toast(tr('Завершите или отмените запись'));return;}
  const shellEl=$('.shell');if(!shellEl||!state.chat)return;closePopover();
  const leaving=state.chat;return morphCloseChat(leaving,()=>leaveChat(shellEl));
}
function leaveChat(shellEl){
  flushDrafts();flushViews().catch(()=>{});state.chat=null;state.topic=null;state.topicChat=null;state.reply=null;state.editing=null;state.stashedDraft=null;state.selection=null;state.find=null;pageCache.delete('chat');
  shellEl.classList.remove('show-chat');renderChats();mountMiniPlayer();
  setTimeout(()=>{if(!state.chat&&state.tab==='chat')empty();},mobile()&&!calm()?260:0);
}
function chatVipBadge(c){return c?.kind==='direct'?vipBadge(c.members.find(m=>m.user_id!==state.user.id)):verifiedBadge({verified:c?.verified===true,chat:c?.kind});}
function chatPeer(c){return c?.kind==='direct'?c.members.find(m=>m.user_id!==state.user.id):null;}
const typingNow=new Map(),typingTimers=new Map();
function lastTicks(c){const m=c.last;if(!m||m.user_id!==state.user.id||m.deleted)return '';const others=c.members.filter(p=>p.user_id!==state.user.id);if(!others.length)return '';return ticks(others.every(p=>(p.read_at||0)>=m.created)?'read':others.every(p=>(p.delivered_at||0)>=m.created)?'delivered':'sent');}
function previewAuthor(c){const m=c.last;if(!m||m.deleted)return '';if(m.user_id===state.user.id)return tr('Вы');if(c.kind!=='group')return '';return String(c.members.find(p=>p.user_id===m.user_id)?.name||m.author?.name||'').split(' ')[0];}
function chatMuted(c){return !!c.muted||(state.settings.muted||[]).includes(c.id);}
function chatItem(c,pins=state.settings.pins||[]){
  const peer=chatPeer(c),pinned=pins.includes(c.id),muted=chatMuted(c),sel=c.id===state.chat,author=previewAuthor(c),typing=typingNow.get(c.id),draft=!sel&&!typing&&chatDraft(c);
  const line=typing?`<em class="typing-text">${esc(typing)}</em>`:draft?tx`<span class="draft-label">Черновик:</span> ${esc(draft.body.replace(/\s+/g,' '))}`:`${author?`<span class="preview-author">${esc(author)}:</span> `:''}${esc(c.kind==='saved'&&!c.last?tr('Заметки, файлы и пересланные сообщения'):preview(c.last))}`;
  return `<button class="chat-item ${sel?'selected':''} ${muted?'muted':''} ${c.unread?'unread':''}" data-chat="${c.id}" ${sel?'aria-current="true"':''}><span class="chat-avatar">${chatAvatar(c)}${peer?.online?tr('<i class="online-dot" aria-label="в сети"></i>'):''}</span><span class="chat-info"><span class="chat-line"><strong class="chat-title">${c.kind==='group'?icon('group'):c.kind==='channel'?icon('channel'):''}<span class="chat-name">${esc(c.title)}</span>${chatVipBadge(c)}${muted?tx`<span class="muted-icon" aria-label="Без звука">${icon('mute')}</span>`:''}</strong><span class="chat-meta">${draft?'':lastTicks(c)}<time>${draft?listTime(draft.updated||c.last?.created):c.last?listTime(c.last.created):''}</time></span></span><span class="chat-line"><span class="chat-preview">${line}</span><span class="chat-badges">${c.mentions?tr('<span class="badge mention-badge" aria-label="Вас упомянули">@</span>'):''}${c.unread?tx`<span class="badge" aria-label="${c.unread} непрочитанных">${c.unread>999?'999+':c.unread}</span>`:pinned?tx`<span class="pin-icon" aria-label="Закреплён">${icon('pin')}</span>`:''}</span></span></span></button>`;
}
function renderChats(){
  const target=$('.chat-list');if(!target)return;const q=($('#chat-search')?.value||'').trim().toLowerCase();
  $('.side')?.classList.toggle('searching',!!q);
  if(q){renderSearch(target,q);return;}
  // Folder tabs above the list; inside a folder, pinned chats still come first.
  const bar=$('#folder-bar');if(bar){const html=folderTabsHTML(state);if(bar.dataset.html!==html){bar.dataset.html=html;bar.innerHTML=html;bindFolderTabs($('.side'),state,saveSettings,renderChats);}}
  const pins=state.settings.pins||[];const chats=folderChats(state,[...state.chats]);
  chats.sort((a,b)=>Number(pins.includes(b.id))-Number(pins.includes(a.id)));
  if(chats.length){
    reconcileChatList(target,chats.map(c=>({id:c.id,html:chatItem(c,pins)})),el=>{el.onclick=guard(()=>el.dataset.chat===state.chat?openChat(el.dataset.chat):morphOpenChat(el,()=>openChat(el.dataset.chat)));});
    // Only the official chat (and Saved) so far: suggest bringing friends, under the list.
    const lonely=!state.user?.guest&&state.chats.every(c=>c.kind==='saved'||c.kind==='direct'&&chatPeer(c)?.official);
    let cta=target.parentElement?.querySelector(':scope > .growth-list-cta');
    if(lonely&&!cta){cta=document.createElement('div');cta.className='growth-list-cta';cta.innerHTML=tx`<p>Здесь пока тихо. Позовите друзей — каждый сразу попадёт в чат с вами.</p>${inviteCTA()}`;target.after(cta);}
    else if(!lonely)cta?.remove();
  }else{
    target.innerHTML=state.chats.length?tx`<div class="empty-list">${icon('chat')}В этой папке пока нет чатов</div>`:tx`<div class="empty-list">${icon('chat')}Здесь появятся ваши разговоры.<br>Нажмите на карандаш, чтобы начать.${state.user?.guest?'':inviteCTA()}</div>`;
  }
}
// ---------- Global search: chats & people, messages, media, links ----------
const searchTabs=[['chats',tr('Чаты')],['messages',tr('Сообщения')],['media',tr('Медиа')],['links',tr('Ссылки')]];
function searchInput(){
  const q=($('#chat-search')?.value||'').trim();state.search={...(state.search||{tab:'chats'}),q,people:null,results:{},loading:!!q};
  clearTimeout(searchTimer);renderChats();if(!q)return;
  searchTimer=setTimeout(()=>loadSearch().catch(()=>{}),250);
}
async function loadSearch(){
  const s=state.search,q=s?.q;if(!q)return;const ticket=accountEpoch(),tab=s.tab;
  const request=tab==='chats'?Promise.all([api('/users?q='+encodeURIComponent(q)).then(people=>{s.people=people;}),state.user?.guest?null:searchCatalog(q).then(list=>{s.publics=list;}).catch(()=>{s.publics=[];})]):api(`/search?type=${tab}&q=${encodeURIComponent(q)}`).then(rows=>{s.results[tab]=rows;});
  try{await request;}finally{if(ticket===accountEpoch()&&state.search===s){s.loading=false;renderChats();}}
}
function highlight(text,q){const source=String(text||''),at=source.toLowerCase().indexOf(q.toLowerCase());if(at<0)return esc(source.slice(0,140));const from=Math.max(0,at-40);return (from?'…':'')+esc(source.slice(from,at))+'<mark>'+esc(source.slice(at,at+q.length))+'</mark>'+esc(source.slice(at+q.length,at+q.length+100));}
const firstLink=text=>(String(text||'').match(/(?:https?:\/\/|www\.)[^\s<>"']+/i)||[''])[0];
function renderSearch(target,q){
  const s=state.search||(state.search={tab:'chats',q,people:null,results:{},loading:false});const tab=s.tab;
  let body='';
  if(tab==='chats'){
    const chats=state.chats.filter(c=>c.title.toLowerCase().includes(q));
    const known=new Set(state.chats.filter(c=>c.kind==='direct').map(c=>chatPeer(c)?.user_id));
    const people=(s.people||[]).filter(u=>!known.has(u.id));
    const joined=new Set(state.chats.map(c=>c.id)),publics=(s.publics||[]).filter(c=>!joined.has(c.chat));
    body=(chats.length?tx`<div class="search-section">Чаты</div>${chats.map(c=>chatItem(c)).join('')}`:'')
      +(people.length?tx`<div class="search-section">Глобальный поиск</div>${people.map(u=>`<button class="chat-item" data-person="${esc(u.id)}">${avatar(u.name,u.avatar)}<span class="chat-info"><span class="chat-line"><strong class="chat-title"><span class="chat-name">${esc(u.name)}</span>${vipBadge(u)}</strong></span><span class="chat-line"><span class="chat-preview">${u.username?'@'+esc(u.username):''}</span></span></span></button>`).join('')}`:'')
      +(publics.length?tx`<div class="search-section">Публичные каналы и группы</div>${publics.map(publicItemHTML).join('')}`:'')
      +(!chats.length&&!people.length&&!publics.length&&s.people?tx`<div class="empty-list">${icon('search')}Ничего не найдено.<br>Друга ещё нет в Cipherion? Отправьте ему ссылку — чат с вами откроется сразу.${inviteCTA(tr('Пригласить друга'))}</div>`:'');
  }else{
    const rows=s.results[tab];const title=m=>state.chats.find(c=>c.id===m.chat_id);
    if(rows?.length&&tab==='media')body=`<div class="search-media">${rows.map(m=>`<button class="search-thumb" data-hit="${esc(m.id)}" data-hit-chat="${esc(m.chat_id)}" aria-label="${esc(mediaLabel[m.kind]||tr('Медиа'))} · ${esc(title(m)?.title||'')}">${m.kind==='photo'?`<img src="${previewURL(m.media.id)}" alt="" loading="lazy">`:`<video src="${accountURL('/api/media/'+m.media.id)}#t=0.1" ${posterAttrs(m.media)} muted playsinline></video><span class="thumb-badge">${icon('video')}</span>`}</button>`).join('')}</div>`;
    else if(rows?.length)body=rows.map(m=>{const c=title(m),link=tab==='links'?firstLink(m.body):'';return `<button class="chat-item search-hit" data-hit="${esc(m.id)}" data-hit-chat="${esc(m.chat_id)}">${tab==='links'?`<span class="avatar link-avatar">${icon('link')}</span>`:chatAvatar(c)}<span class="chat-info"><span class="chat-line"><strong class="chat-title"><span class="chat-name">${esc(tab==='links'?link.replace(/^https?:\/\//,''):c?.title||tr('Чат'))}</span></strong><span class="chat-meta"><time>${listTime(m.created)}</time></span></span><span class="chat-line"><span class="chat-preview">${tab==='links'?esc(c?.title||'')+' · ':m.user_id===state.user.id?tr('<span class="preview-author">Вы:</span> '):c?.kind==='group'?`<span class="preview-author">${esc(m.author?.name?.split(' ')[0]||'')}:</span> `:''}${highlight(m.body||preview(m),q)}</span></span></span></button>`;}).join('');
    else if(rows)body=tx`<div class="empty-list">${icon('search')}Ничего не найдено</div>`;
  }
  if(s.loading&&!body)body=tr('<div class="search-loading" aria-live="polite">Ищем…</div>');
  target.innerHTML=tx`<div class="search-tabs" role="tablist" aria-label="Разделы поиска">${searchTabs.map(([key,label])=>`<button class="chip ${tab===key?'active':''}" role="tab" aria-selected="${tab===key}" data-search-tab="${key}">${label}</button>`).join('')}</div>${body}`;
  target.querySelectorAll('[data-search-tab]').forEach(el=>el.onclick=()=>{s.tab=el.dataset.searchTab;const cached=s.tab==='chats'?s.people:s.results[s.tab];s.loading=!cached;renderChats();if(!cached)loadSearch().catch(()=>{});});
  target.querySelectorAll('[data-chat]').forEach(el=>el.onclick=guard(()=>openChat(el.dataset.chat)));
  target.querySelectorAll('[data-person]').forEach(el=>el.onclick=guard(async()=>{const chat=await api('/chats','POST',{users:[el.dataset.person]});await refresh();await openChat(chat.id);}));
  target.querySelectorAll('[data-hit]').forEach(el=>el.onclick=guard(()=>openChatAt(el.dataset.hitChat,el.dataset.hit)));
}
async function openChatAt(chatId,messageId){
  if(!state.chats.some(c=>c.id===chatId))await refresh();
  if(state.tab!=='chat')await navigate('chat');
  if(state.chat!==chatId)await openChat(chatId);
  // Older messages arrive in pages of 60; keep paging until the hit is loaded.
  for(let page=0;page<40&&state.chat===chatId&&!state.messages.some(m=>m.id===messageId);page++)if(!await loadOlder())break;
  if(state.chat===chatId)jumpTo(messageId);
}
async function openSaved(){const chat=await api('/chats/saved','POST',{});if(!state.chats.some(c=>c.id===chat.id))await refresh();if(state.tab!=='chat')await navigate('chat');await openChat(chat.id);}
function chatContextMenu(chatId,x,y){
  const c=state.chats.find(c=>c.id===chatId);if(!c)return;const pins=state.settings.pins||[],mine=c.members.find(m=>m.user_id===state.user.id),muted=chatMuted(c);
  const items=[['open','chat',tr('Открыть')],['pin','pin',pins.includes(c.id)?tr('Открепить'):tr('Закрепить')],['mute',muted?'bell':'mute',muted?tr('Включить звук'):tr('Без звука')]];
  if(c.unread&&c.last)items.push(['read','check',tr('Отметить прочитанным')]);
  items.push(['folder','folder',tr('Добавить в папку…')]);
  items.push(['clear','eraser',tr('Очистить историю')]);
  if(['direct','saved'].includes(c.kind))items.push(['delete','trash',tr('Удалить чат')]);
  else items.push(mine?.role==='owner'?['manage','trash',c.kind==='channel'?tr('Удалить канал…'):tr('Удалить группу…')]:['leave','logout',c.kind==='channel'?tr('Покинуть канал'):tr('Покинуть группу')]);
  const el=popover({x,y,className:'chat-ctx',label:tr('Действия с чатом'),html:items.map(([action,ic,label])=>menuItem(`data-chat-action="${action}"`,icon(ic),label,['manage','leave','delete'].includes(action)?'data-danger':'')).join('')});
  el.querySelectorAll('[data-chat-action]').forEach(b=>b.onclick=guard(async()=>{const action=b.dataset.chatAction;closePopover();
    if(action==='open')await openChat(c.id);
    else if(action==='pin'){const values=state.settings.pins||[];state.settings.pins=values.includes(c.id)?values.filter(v=>v!==c.id):[...values,c.id];await saveSettings();renderChats();toast(values.includes(c.id)?tr('Чат откреплён'):tr('Чат закреплён'));}
    else if(action==='mute'){await api('/chat-mute','POST',{chat:c.id,duration:muted?'off':'forever'});await refresh();toast(muted?tr('Уведомления включены'):tr('Уведомления выключены'));}
    else if(action==='read'){await api(`/chats/${c.id}/read`,'POST',{message:c.last.id});await refresh();}
    else if(action==='leave'){if(confirm(tx`Покинуть «${c.title}»?`)){await api('/communities/'+c.id+'/leave','POST',{});await refresh();}}
    else if(action==='manage')await asSheet(()=>groupPanel(c,state,refresh));
    else if(action==='folder')folderMenuDialog(state,saveSettings,renderChats,c);
    else if(action==='clear')clearHistory(c);
    else if(action==='delete')deleteChat(c);}));
}
let prefetchedChats=null;
// A saved copy of the profile and chat list lets the app appear at once on the next start, before the
// server answers. It lives under accounts/<id>/, so logging out removes it. Encrypted previews are
// not stored as text.
const snapshotKey=id=>'accounts/'+id+'/snapshot';let snapshotTimer;
function saveSnapshot(){clearTimeout(snapshotTimer);snapshotTimer=setTimeout(()=>{const id=activeAccount();if(!id||state.user?.id!==id)return;
  const chats=state.chats.map(c=>c.last?.e2e?{...c,last:{...c.last,e2e:undefined,body:tr('🔒 Зашифрованное сообщение')}}:c);
  try{localStorage.setItem(snapshotKey(id),JSON.stringify({v:1,user:state.user,settings:state.settings,halloween:state.halloween,newYear:state.newYear,chats}));}catch{}},800);}
function readSnapshot(id){try{const s=JSON.parse(localStorage.getItem(snapshotKey(id))||'null');return s?.v===1&&s.user?.id===id&&Array.isArray(s.chats)?s:null;}catch{return null;}}
// Sending and calling need the outbox and the call engine, which exist once the start has finished.
let bootDone=Promise.resolve();
const offlineError=()=>new Error(tr('Нет соединения с сервером. Проверьте интернет и повторите попытку.'));
function queueOutgoing(...args){if(args[0]===state.chat&&state.topic&&state.topic!=='general'&&args[1]&&args[1].topic===undefined&&!args[1].forward&&!args[1].sticker)args[1]={...args[1],topic:state.topic};if(outbox)return outbox.enqueue(...args);return bootDone.then(()=>{if(!outbox)throw offlineError();return outbox.enqueue(...args);});}
function startCall(...args){if(calls)return calls.start(...args);return bootDone.then(()=>{if(!calls)throw offlineError();return calls.start(...args);});}
export async function refresh(){const ticket=accountEpoch(),pending=prefetchedChats;prefetchedChats=null;const chats=await (pending||api('/chats'));if(ticket!==accountEpoch())return;for(const chat of chats)for(const member of chat.members){const previous=state.chats.find(c=>c.id===chat.id)?.members.find(m=>m.user_id===member.user_id);member.read_at=Math.max(member.read_at||0,previous?.read_at||0);member.delivered_at=Math.max(member.delivered_at||0,previous?.delivered_at||0);}state.chats=chats;renderChats();saveSnapshot();if(state.chat&&!selected()){state.chat=null;empty();$('.shell')?.classList.remove('show-chat');}else setStatus();}
// On phones the header has no action buttons: name and avatar open the profile, which lists the chat actions.
const pillHeadMode=()=>!!$('.conversation-header.pill-head')&&matchMedia('(max-width:700px)').matches;
function chatStatus(c){if(c.kind==='saved')return tr('заметки и пересылки');if(c.kind==='direct'){const p=chatPeer(c);if(p?.official)return tr('официальный аккаунт');return p?.online?tr('<span class="online">в сети</span>'):esc(lastSeenText(p));}const online=c.members.filter(m=>m.online&&m.user_id!==state.user.id).length;return esc(peopleCount(c.member_count??c.members.length,c.kind==='channel'))+(c.kind==='group'&&online?tx`, ${online} в сети`:'');}
function setStatus(){const t=$('#chat-status'),c=selected();if(t&&c&&!typingNow.has(c.id))t.innerHTML=chatStatus(c);}
async function openTopics(chatId){
  closePopover();flushDrafts();state.chat=chatId;state.tab='chat';markTab('chat');state.messages=[];renderedKeys=null;
  const c=selected();$('.shell').classList.add('show-chat');$('.shell').classList.remove('show-page');renderChats();
  await topicsView(c,{onBack:()=>closeChat(),onInfo:guard(()=>asSheet(()=>groupPanel(c,state,refresh))),onPick:topic=>{state.topic=topic.id;state.topicChat=chatId;state.topicInfo=topic;messagesByChat.delete(chatId);openChat(chatId);}});
}
let mentions=null;
export async function openChat(chatId,fresh=false){
  if(state.recording){toast(tr('Завершите или отмените запись'));return;}
  if(fresh||state.topicChat!==chatId){state.topic=null;state.topicChat=null;}
  {const forum=state.chats.find(c=>c.id===chatId);if(forum?.kind==='group'&&forum.forum&&!state.topic)return openTopics(chatId);}
  closePopover();flushDrafts();flushViews().catch(()=>{});state.stashedDraft=null;pageCache.delete('chat');state.messages=messagesByChat.get(chatId)||[];state.chat=chatId;state.tab='chat';markTab('chat');state.reply=null;state.editing=null;state.selection=null;state.find=null;state.unseen=0;state.ghostMode=false;state.loading=!state.messages.length;renderedKeys=null;const c=selected();if(!c)return;
  $('.shell').classList.add('show-chat');$('.shell').classList.remove('show-page');renderChats();
  const people=c.members.filter(m=>m.user_id!==state.user.id),official=c.kind==='direct'&&!!people[0]?.official;
  $('.workspace').innerHTML=tx`<section class="conversation"><header class="conversation-header pill-head">${button('back',tr('Назад к списку чатов'),'class="icon-button mobile-back" id="chat-back"')}<div class="conversation-peer">${chatAvatar(c)}<div class="conversation-title" role="button" tabindex="0" aria-label="Информация: ${esc(c.title)}"><h3>${esc(c.title)} ${chatVipBadge(c)}</h3><small id="chat-status">${chatStatus(c)}</small></div></div><div class="header-actions">${button('search',tr('Поиск по чату (Ctrl+F)'),'id="chat-find"')}${!['channel','saved'].includes(c.kind)&&!official?button('phone',tr('Аудиозвонок'),'id="audio-call"')+button('video',tr('Видеозвонок'),'id="video-call"'):''}${button('kebab',tr('Действия чата'),'id="chat-menu" aria-haspopup="menu"')}</div><div class="selection-bar" hidden></div></header><div id="chat-find-bar"></div><div id="pinned-bar"></div><div class="messages-wrap"><div class="messages" aria-label="Переписка" role="log"></div><button type="button" class="scroll-down" id="scroll-down" tabindex="-1" aria-hidden="true" aria-label="К последним сообщениям">${icon('down')}<span class="badge" hidden></span></button></div><div class="composer-wrap"><div class="composer-inner"><div id="attach-tray"></div><div id="reply-area"></div><div id="record-area"></div><form class="composer" id="composer">${button('plus',tr('Прикрепить'),'type="button" id="attach" aria-haspopup="menu" aria-expanded="false"')}<div class="composer-field"><textarea id="draft" rows="1" maxlength="4000" placeholder="Сообщение" aria-label="Сообщение" enterkeyhint="send"></textarea><span class="composer-ai-slot"><button type="button" id="composer-ai" class="icon-button" title="AI-помощник" aria-label="Улучшить текст с AI">${icon('sparkles')}</button></span>${button('emoji',tr('Эмодзи, стикеры и GIF'),'type="button" id="emoji" aria-expanded="false"')}</div>${button(recordIcon(),recordTitle(),'type="button" id="record"')}<button class="icon-button send" type="submit" title="Отправить" aria-label="Отправить">${icon('send')}</button></form></div></div></section>`;
  applyChatWallpaper(state,chatId);mountClearGlass($('.conversation'));mountMiniPlayer();
  $('#chat-back').classList.add('mobile-back');$('#emoji').classList.add('emoji-btn');
  $('#chat-back').onclick=()=>closeChat();
  const info=guard(async()=>{const phone=pillHeadMode();if(c.kind==='saved'){if(phone){await asSheet(async()=>modal(c.title,''));chatMenu($('#modal'));}return;}await asSheet(()=>c.kind==='direct'?extendedProfile(people[0]?.user_id||state.user.id):groupPanel(c,state,refresh));if(phone&&$('#modal').open)chatMenu($('#modal'));});
  $('.conversation-title').onclick=info;$('.conversation-title').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();info();}};$('.conversation-header .avatar').onclick=info;
  $('#chat-menu').onclick=()=>chatMenu();$('#chat-find').onclick=()=>openFind();
  if($('#audio-call'))$('#audio-call').onclick=guard(()=>startCall(c,false));
  if($('#video-call'))$('#video-call').onclick=guard(()=>startCall(c,true));
  if(state.topic){const title=state.topicInfo?.title||tr('Общее');$('.conversation-title h3').innerHTML=`${esc(state.topicInfo?.icon||'💬')} ${esc(title)}`;$('#chat-status').textContent=c.title;$('#chat-back').onclick=()=>{state.topic=null;openChat(chatId);};$('.conversation-title').onclick=()=>topicMenu(c,state.topicInfo,async removed=>{if(removed){state.topic=null;await openChat(chatId);}else{await openChat(chatId);}});}
  $('#pinned-bar').insertAdjacentHTML('afterend',`<div id="history-bar"></div><div id="mode-bar">${modeNotice(c)}</div><div id="room-bar"></div>`);
  if(c.kind==='group'||c.kind==='channel')loadRoomBar(c.id);
  mentions?.dispose();mentions=createMentionNavigator({chatId,topic:()=>state.topic,find:id=>state.messages.some(m=>m.id===id),loadOlder,jump:id=>jumpTo(id)});
  bindMessageList();mentions.install();mentions.load();
  // The official Cipherion chat is read-only: only a mute toggle instead of the composer.
  if(official){$('.composer-wrap').remove();$('.conversation').insertAdjacentHTML('beforeend',`<div class="channel-actions"><button class="secondary" id="channel-mute">${c.muted?tr('Включить уведомления'):tr('Выключить уведомления')}</button></div>`);$('#channel-mute').onclick=guard(async()=>{await api('/chat-mute','POST',{chat:c.id,duration:c.muted?'off':'forever'});await refresh();await openChat(c.id);});renderMessages(true);await loadMessages();return;}
  if(c.kind==='channel'&&!c.canPost){$('.composer-wrap').remove();$('.conversation').insertAdjacentHTML('beforeend',tx`<div class="channel-actions"><button class="secondary" id="channel-mute">${c.muted?tr('Включить звук'):tr('Выключить звук')}</button><button class="secondary" id="channel-leave">Покинуть канал</button></div>`);$('#channel-mute').onclick=guard(async()=>{await api('/chat-mute','POST',{chat:c.id,duration:c.muted?'off':'forever'});await refresh();await openChat(c.id);});$('#channel-leave').onclick=guard(async()=>{await api('/communities/'+c.id+'/leave','POST',{});await refresh();});renderMessages(true);await loadMessages();return;}
  if(c.needsVerify){$('.composer-wrap').innerHTML=tx`<div class="channel-actions verify-bar"><button class="primary" id="verify-member">${icon('shield')} Подтвердить, что вы не бот</button></div>`;$('#verify-member').onclick=guard(()=>verifyDialog(c,async()=>{await refresh();await openChat(chatId);}));renderMessages(true);await loadMessages();return;}
  warmKeys(state.user.id,chatId);
  $('#composer').onsubmit=guard(async e=>{e.preventDefault();await sendText();});
  bindEffectPicker($('#composer .send'),{popover,closePopover,canUse:()=>!state.editing&&!!$('#draft')?.value.trim(),send:effect=>{state.sendEffect=effect;$('#composer').requestSubmit();}});decorateComposer(state,c);
  $('#draft').value=chatDraft(c)?.body||'';
  bindFileInput($('.conversation'),$('#draft'),sendFiles);renderTray();
  $('#draft').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!e.repeat&&state.settings.enter!==false){e.preventDefault();guard(sendText)();}else if(e.key==='ArrowUp'&&!e.target.value&&!e.shiftKey&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!state.editing){if(editLast())e.preventDefault();}};
  $('#draft').oninput=e=>{const el=$('#draft');warmKeys(state.user.id,chatId);if(!state.editing&&state.chat===chatId)saveDraft(chatId,el.value);el.style.height='auto';el.style.height=Math.min(el.scrollHeight,200)+'px';if(el.value&&c.kind!=='saved'&&Date.now()-typingAt>2500){typingAt=Date.now();api(`/chats/${chatId}/typing`,'POST',{}).catch(()=>{});}};
  $('#attach').onclick=attachments;$('#emoji').onclick=()=>toggleEmojiPanel(state,saveSettings);
  // A bot with a mini app gets a menu button next to the composer, as in other messengers.
  if(c.botMenu){$('#attach').insertAdjacentHTML('beforebegin',`<button type="button" class="bot-menu-button" id="bot-menu" title="${esc(c.botMenu.text)}">${icon('bot')}<span>${esc(c.botMenu.text)}</span></button>`);$('#bot-menu').onclick=guard(()=>openMiniApp({bot:c.botMenu.bot,chat:c.id}));}
  setupComposerAI();setupStickerSuggestions(state,saveSettings);setupRecorder();setupComposeTools({getChat:selected,me:()=>state.user.id});runSlowCountdown(c);if(state.topicInfo?.closed&&!c.staff){$('#draft').disabled=true;$('#draft').placeholder=tr('Тема закрыта');}renderMessages(true);
  if($('#draft').value){const el=$('#draft');el.style.height=Math.min(el.scrollHeight,200)+'px';}
  if(!mobile())$('#draft').focus({preventScroll:true});
  await loadMessages();
  if(c.kind==='direct'&&c.hasBot&&state.chat===chatId&&!state.messages.length&&$('#composer')&&!$('#bot-start'))showBotStart(chatId);
}
// An empty chat with a bot shows one big «Старт» in place of the composer, in the colour of the
// person's theme; it sends /start and brings the composer back.
function showBotStart(chatId){
  const wrap=$('.composer-wrap'),inner=wrap?.querySelector('.composer-inner');if(!inner)return;
  inner.style.display='none';
  wrap.insertAdjacentHTML('beforeend',tx`<div class="bot-start" id="bot-start-box"><div class="bot-start-hint" role="note">${icon('down')}<span>Чтобы использовать бота, нажмите здесь</span></div><button type="button" class="bot-start-button" id="bot-start">Старт</button></div>`);
  $('#bot-start').onclick=guard(async()=>{
    if(state.chat!==chatId)return;
    $('#bot-start-box')?.remove();inner.style.display='';
    $('#draft').value='/start';await sendText();
  });
}
let quoteCleanup=null;
function bindMessageList(){
  const box=$('.messages');
  quoteCleanup?.();quoteCleanup=setupQuoteSelection(box,{canQuote:id=>{const c=selected(),m=state.messages.find(x=>x.id===id);return !!m&&!m.pending&&!m.deleted&&!!$('#draft')&&(c?.kind!=='channel'||c.canPost)&&!restricted(c);},onQuote:(id,text)=>startQuote(id,text)});
  box.addEventListener('scroll',updateScrollDown,{passive:true});
  $('#scroll-down').onclick=()=>{box.scrollTo({top:box.scrollHeight,behavior:calm()?'auto':'smooth'});state.unseen=0;updateScrollDown();};
  box.oncontextmenu=e=>{const article=e.target.closest('.message[data-id]');if(!article||state.selection||e.target.closest('a[href],video,audio,input,textarea'))return;e.preventDefault();messageMenu(article.dataset.id,{x:e.clientX,y:e.clientY});};
  longPress(box,'.message[data-id] .bubble',(e,bubble)=>{if(!state.selection)messageMenu(bubble.closest('.message').dataset.id,{x:e.clientX,y:e.clientY});});
  bindMessageGestures(box,{
    canReply:id=>{const c=selected(),m=state.messages.find(x=>x.id===id);return !!m&&!m.deleted&&!m.pending&&!!$('#draft')&&(c?.kind!=='channel'||c.canPost);},
    onReply:id=>{const m=state.messages.find(x=>x.id===id);if(m)messageAction('reply',m);},
    onDoubleTap:(id,x,y)=>{const c=selected(),m=state.messages.find(x=>x.id===id);if(!m||m.deleted||m.pending||(c?.kind==='channel'&&!c.reactions_enabled))return;const next=m.myReaction==='❤️'?'':'❤️';if(next)heartBurst(x,y);guard(()=>setReaction(id,next))();}
  });
  box.addEventListener('keydown',e=>{const view=e.target.closest?.('[data-view]');if(view&&!state.selection&&(e.key==='Enter'||e.key===' ')){e.preventDefault();viewMedia(view.dataset.view);}});
  box.addEventListener('click',e=>{
    const replay=e.target.closest('[data-fx-replay]');if(replay){e.preventDefault();playEffect(replay.dataset.fxReplay);return;}
    const jump=e.target.closest('[data-jump]');if(jump){e.preventDefault();jumpTo(jump.dataset.jump);return;}
    const react=e.target.closest('[data-react]');if(react){e.preventDefault();const m=state.messages.find(x=>x.id===react.dataset.message);guard(()=>setReaction(react.dataset.message,m?.myReaction===react.dataset.react?'':react.dataset.react))();return;}
    const sticker=e.target.closest('.sent-sticker');if(sticker&&!state.selection){const m=state.messages.find(x=>x.id===sticker.closest('.message')?.dataset.id);if(m?.sticker)guard(()=>showStickerPreview(state,{...m.sticker,id:m.sticker.id||m.body},{fromChat:true}))();return;}
    const view=e.target.closest('[data-view]');if(view&&!state.selection){e.preventDefault();viewMedia(view.dataset.view);return;}
    if(state.selection){const article=e.target.closest('.message[data-id]');if(article&&!article.dataset.id.startsWith('local:')){e.preventDefault();toggleSelect(article.dataset.id);}}
  });
}
// Opens the full-screen viewer on a photo or video, with every photo and video of the chat around it.
function viewMedia(id){
  const c=selected(),list=state.messages.filter(m=>['photo','video'].includes(m.kind)&&m.media&&!m.deleted&&!m.pending&&(m.media.type!==SEALED_TYPE||m.file));
  const index=list.findIndex(m=>m.id===id);if(index<0)return;
  const channel=c?.kind==='channel',post=!channel||c?.canPost;
  const items=list.map(m=>({id:m.id,kind:m.kind,message:m,author:channel?(c.title||authorName(m)):authorName(m),created:m.created,caption:m.deleted||m.e2e&&m.e2eState!=='ok'?'':plainText(String(m.body||'')).trim(),
    name:m.media.type===SEALED_TYPE?m.file.n:m.media.name,get source(){return this._s??=(m.media.type===SEALED_TYPE?sealedURL(m.media.id,m.file):Promise.resolve(accountURL('/api/media/'+m.media.id)));}}));
  stopRoundNote();
  const thumb=id=>document.querySelector(`.messages .message[data-id="${CSS.escape(String(id))}"] [data-view]`);
  zoomFromThumbnail(thumb(id));
  openMediaViewer(items,{index,locked:restricted(c),zoomBack:(item,media)=>zoomToThumbnail(media,thumb(item.id)),
    canDelete:()=>!channel||!!c?.canDelete,
    onDelete:async item=>{await api('/messages/'+item.id,'DELETE',{});await loadMessages(false);},
    onReply:post&&$('#draft')?item=>messageAction('reply',item.message):null,
    onForward:item=>forwardMessages([item.message]),
    onShow:item=>jumpTo(item.id)});
}
function updateScrollDown(){const box=$('.messages'),btn=$('#scroll-down');if(!box||!btn)return;const distance=box.scrollHeight-box.scrollTop-box.clientHeight;if(distance<80)state.unseen=0;const visible=distance>300;btn.classList.toggle('visible',visible);btn.tabIndex=visible?0:-1;btn.setAttribute('aria-hidden',String(!visible));const badge=btn.querySelector('.badge');badge.hidden=!state.unseen;badge.textContent=state.unseen>99?'99+':String(state.unseen||'');}
function jumpTo(id,flash=true){const el=[...document.querySelectorAll('.messages .message')].find(a=>a.dataset.id===id);if(!el){toast(tr('Сообщение ещё не загружено'));return;}el.scrollIntoView({block:'center',behavior:calm()?'auto':'smooth'});if(!flash)return;el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),1500);}
async function loadMessages(scroll=true){
  const chatId=state.chat;if(!chatId)return;const generation=++chatGeneration;let rows,shownSaved=false;
  // Messages saved on this device appear at once; the server's answer is merged in when it arrives.
  if(state.loading&&state.user)savedMessages(state.user.id,chatId).then(saved=>{if(!saved.length||generation!==chatGeneration||chatId!==state.chat||!state.loading)return;shownSaved=true;state.loading=false;acceptMessages(chatId,saved,scroll);}).catch(()=>{});
  try{rows=await api(`/chats/${chatId}/messages${state.topic?'?topic='+encodeURIComponent(state.topic):''}`);await synchronizer?.write(rows);}
  catch(e){if(e.status){if(generation===chatGeneration&&chatId===state.chat&&state.loading){state.loading=false;renderMessages(false);}throw e;}rows=(await synchronizer?.cached(chatId)||[]).slice(-60);}
  if(generation!==chatGeneration||chatId!==state.chat)return;state.loading=false;acceptMessages(chatId,rows,scroll&&!shownSaved);
  if(rows.length&&navigator.onLine){const last=rows.at(-1).id;if(document.visibilityState==='visible')await api(`/chats/${chatId}/read`,'POST',{message:last});else await api('/receipts','POST',{chat:chatId,message:last});}
}
let renderedKeys=null;
const authorName=m=>m.user_id===state.user.id?state.user.name:selected()?.members.find(p=>p.user_id===m.user_id)?.name||m.author?.name||'';
const sameRun=(a,b)=>a&&b&&a.user_id===b.user_id&&dayKey(a.created)===dayKey(b.created)&&Math.abs(b.created-a.created)<300000;
const skeleton=()=>`<div class="skeleton-list" data-key="skeleton" aria-hidden="true">${[52,34,68,44,28,60,40].map((w,i)=>`<div class="skeleton-msg ${[1,4,5].includes(i)?'own':''}" style="--w:${w}%"></div>`).join('')}</div>`;
function messageHTML(m,{first,last,kind,others}){
  const own=m.user_id===state.user.id,c=selected(),member=c?.members.find(p=>p.user_id===m.user_id),name=authorName(m);let content='';
  const jumbo=m.kind==='text'&&!m.deleted&&!m.media&&!m.poll&&!m.reply_id&&!m.forwarded&&!m.story?jumboSize(m.body):0;
  let card='';const hasText=!jumbo&&!m.deleted&&!['sticker','location'].includes(m.kind)&&!m.poll?.checklist&&!!String(m.body||'').trim();const tail=[];let visual=!!jumbo;
  if(!m.deleted){
    if(m.media&&m.media.type===SEALED_TYPE){visual=['photo','video','round'].includes(m.kind);const f=m.file,id=esc(m.media.id),locked=restricted(c);
      if(!f)content+=tx`<div class="file file-locked">${icon('lock')}<span>Зашифрованное вложение<br><small>Недоступно на этом устройстве</small></span></div>`;
      else if(m.kind==='photo')content+=tx`<div class="media sealed-media" data-view="${esc(m.id)}" role="button" tabindex="0" aria-label="Открыть фотографию"><img data-sealed="${id}" alt="${esc(f.n)}" draggable="false"></div>`;
      else if(m.kind==='round')content+=`<div class="sealed-media"><video class="round" data-sealed="${id}" controls playsinline preload="metadata" disablepictureinpicture></video></div>`;
      else if(m.kind==='video')content+=tx`<div class="media media-video sealed-media" data-view="${esc(m.id)}" role="button" tabindex="0" aria-label="Открыть видео"><video data-sealed="${id}" muted playsinline preload="metadata" disablepictureinpicture></video><span class="play-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg></span></div>`;
      else if(m.kind==='voice')content+=`<div class="sealed-media voice-note">${waveHTML(m)}<audio data-sealed="${id}" controls preload="metadata"${locked?' controlslist="nodownload"':''}></audio><button class="chip audio-speed">1×</button></div>`;
      else if(isMusicMessage(m))content+=musicNoteHTML(m,locked);
      else if(locked)content+=tx`<div class="file file-locked"><span class="file-icon">${icon('file')}</span><span>${esc(f.n)}<br><small>${(f.s/1024/1024).toFixed(2)} МБ · сохранение запрещено</small></span>${icon('lock')}</div>`;
      else content+=tx`<a class="file sealed-media" data-sealed="${id}" href="#" download="${esc(f.n)}"><span class="file-icon">${icon('file')}</span><span>${esc(f.n)}<br><small>${(f.s/1024/1024).toFixed(2)} МБ · ${icon('lock')} зашифровано</small></span>${icon('download')}</a>`;
    }
    else if(m.media){const source=accountURL('/api/media/'+m.media.id),locked=restricted(c);
      if(m.kind==='photo'){visual=true;content+=tx`<div class="media" data-view="${esc(m.id)}" role="button" tabindex="0" aria-label="Открыть фотографию"><img src="${previewURL(m.media.id)}" alt="${esc(m.media.name)}" loading="lazy" draggable="false"></div>`;}
      else if(m.kind==='round'){visual=true;content+=tx`<div class="round-note" role="button" tabindex="0" data-round="${source}" aria-label="Воспроизвести видео-кружок"><video class="round" src="${source}#t=0.001" ${posterAttrs(m.media)} muted loop playsinline webkit-playsinline disablepictureinpicture></video><span class="round-duration"></span><span class="round-muted" aria-hidden="true">${icon('speakeroff')}</span></div>`;}
      else if(m.kind==='video'){visual=true;content+=tx`<div class="media media-video" data-view="${esc(m.id)}" role="button" tabindex="0" aria-label="Открыть видео"><video src="${source}#t=0.1" ${posterAttrs(m.media)} muted playsinline disablepictureinpicture></video><span class="play-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg></span></div>`;}
      else if(m.kind==='voice')content+=`${waveHTML(m)}<audio src="${source}" controls preload="metadata"${locked?' controlslist="nodownload"':''}></audio><button class="chip audio-speed">1×</button>`;
      else if(isMusicMessage(m))content+=musicNoteHTML(m,locked);
      else if(locked)content+=tx`<div class="file file-locked" title="Сохранение запрещено защитой контента"><span class="file-icon">${icon('file')}</span><span>${esc(m.media.name)}<br><small>${(m.media.size/1024/1024).toFixed(2)} МБ · сохранение запрещено</small></span>${icon('lock')}</div>`;
      else content+=tx`<a class="file" href="${source}" download="${esc(m.media.name)}"><span class="file-icon">${icon('file')}</span><span>${esc(m.media.name)}<br><small>${(m.media.size/1024/1024).toFixed(2)} МБ</small></span>${icon('download')}</a>`;
    }
    if(m.reply_id){const original=state.messages.find(r=>r.id===m.reply_id);const who=original?authorName(original):'';content=`<button type="button" class="reply-preview${m.quote?' with-quote':''}" data-jump="${esc(m.reply_id)}" data-tone="${tone(who)}"><b>${esc(who||tr('Ответ'))}</b><span>${m.quote?`${icon('quote')} ${esc(m.quote)}`:esc(original?preview(original):tr('Сообщение недоступно'))}</span></button>`+content;}
    if(m.forwarded)content=tx`<div class="forward-label">Переслано от <b>${esc(m.forwarded)}</b></div>`+content;
    if(m.pending&&m.kind!=='text'&&m.kind!=='sticker')content+=`<div class="attachment-pending">${esc(m.attachmentName||mediaLabel[m.kind]||tr('Вложение'))}</div>`;
    if(m.kind==='sticker'){visual=true;content+=`<img class="sent-sticker" src="${esc(accountURL(m.sticker?.poster||'/api/stickers/'+encodeURIComponent(m.body)+'/file'))}" ${m.sticker?.animated?`data-motion="${esc(accountURL(m.sticker.url))}" data-poster="${esc(accountURL(m.sticker.poster))}"`:""} alt="${esc(m.sticker?.label||tr('Стикер'))}" loading="lazy">`;}
    if(m.poll)tail.push(m.poll.checklist?checklistCard(m,state.user.id):pollCard(m));
    if(m.kind==='location'){visual=true;tail.push(locationCard(m,state.user.id));}
    if(m.kind==='treat'){visual=true;tail.push(treatCard(m,state.user.id));}
    if(m.ghost)tail.push(ghostLine(m));
    if(m.story)content='<div class="reply-preview story-reply">'+(m.story.unavailable?tr('История недоступна'):tr('Ответ на историю: ')+esc(m.story.caption||m.story.kind))+'</div>'+content;
    if(!m.pending&&['voice','round'].includes(m.kind))tail.push(`<button class="chip transcribe" data-message="${m.id}">${m.transcript?tr('Показать / скрыть текст'):tr('Расшифровать')}</button>${m.transcript?`<div class="transcript hidden">${esc(m.transcript)}</div>`:''}`);
  }
  const read=others.length&&others.every(p=>p.read_at>=m.created);const delivered=others.length&&others.every(p=>p.delivered_at>=m.created);
  m.status=m.pending?(m.error?'failed':'sending'):read?'read':delivered?'delivered':'sent';
  const status=m.pending?tx`<span class="send-status ${m.error?'failed':''}" title="${esc(m.error||tr('Отправляется'))}">${m.error?tr('<b aria-hidden="true">!</b> Не отправлено'):tx`${icon('clock')}<span class="sr-only">Отправляется…</span>`}</span>${m.error?tx`<button class="chip retry-send" data-client-id="${esc(m.clientMessageId)}">Повторить</button>`:''}<button class="chip cancel-send" data-client-id="${esc(m.clientMessageId)}" aria-label="Отменить отправку">Удалить</button>`:own&&others.length?ticks(m.status):'';
  const mediaOnly=visual&&!hasText&&!m.reply_id&&!m.forwarded&&!m.story&&(!tail.length||m.kind==='round')&&(!m.pending||!!jumbo||m.kind==='round');
  const footer=`<span class="message-footer${mediaOnly?' overlay':''}">${viewsHTML(m)}${m.pinned?tx`<span class="footer-pin" aria-label="Закреплено">${icon('pin')}</span>`:''}${m.e2eState==='ok'?tx`<span class="footer-e2e" title="Сквозное шифрование" aria-label="Зашифровано">${icon('lock')}</span>`:''}${m.expires_at&&!m.deleted?tx`<span class="footer-timer" title="Удалится ${esc(new Date(m.expires_at).toLocaleString('ru'))}" aria-label="Сообщение с таймером">${icon('timer')}</span>`:''}${m.effect&&!m.pending?tx`<button type="button" class="fx-replay" data-fx-replay="${esc(m.effect)}" aria-label="Повторить эффект" title="Повторить эффект">✨</button>`:''}${m.edited&&m.kind!=='location'?tr('<span class="edited">изменено</span>'):''}<time datetime="${new Date(m.created).toISOString()}">${time(m.created)}</time>${status}</span>`;
  const reactions=!m.deleted&&m.reactions?.length?`<div class="message-reactions">${m.reactions.map(r=>tx`<button type="button" class="reaction${r.emoji===m.myReaction?' mine':''}" data-react="${esc(r.emoji)}" data-message="${m.id}" aria-label="Реакция ${esc(r.emoji)}: ${r.count}">${renderCustom(r.emoji)}<span>${r.count}</span></button>`).join('')}${footer}</div>`:'';
  if(m.deleted)content=tx`<div class="body deleted">${icon('trash')}<span>Сообщение удалено</span>${footer}</div>`;
  else if(m.kind==='vip_gift'){
    content+=`<div class="body"><div style="text-align:center;padding:12px 8px;overflow-wrap:anywhere"><div aria-hidden="true" style="font-size:52px;line-height:1.25">🎁</div><strong>Cipherion VIP</strong><div>${esc(m.body)}</div></div>${!reactions&&!tail.length?footer:''}</div>`;
  }
  else if(jumbo)content+=`<div class="jumbo-emoji jumbo-${jumbo}">${renderCustom(m.body.trim())}</div>`;
  else if(m.kind!=='sticker'&&m.kind!=='location'&&!m.poll?.checklist){card=hasText&&!m.pending&&state.settings.linkPreviews!==false&&m.kind==='text'?linkCard(firstURL(m.body)):'';content+=hasText||!visual?`<div class="body">${richText(m.body,{emoji:emojiHTML})}${!reactions&&!tail.length&&!card&&hasText?footer:''}</div>`:'';content+=card;}
  if(hasText&&!m.pending&&m.kind!=='vip_gift'){const t=translationHTML(m);if(t)tail.unshift(t);else if(!own&&state.settings.ai?.enabled&&state.settings.translateChip!==false&&looksForeign(m.body,state))tail.unshift(tx`<button type="button" class="chip translate-chip" data-translate="${esc(m.id)}">${icon('language')} Перевести</button>`);}
  content+=tail.join('');
  if(!m.deleted){if(reactions)content+=reactions;else if(!hasText||tail.length||card)content+=footer;}
  content+=botKeyboard(m);
  if(c?.kind==='channel')content+=commentButton(m,c);
  const showAuthor=!['direct','saved'].includes(c?.kind)&&first&&!(mediaOnly&&m.kind==='sticker')&&(!own||state.user.vip);
  const author=showAuthor?`<button class="author profile-name" data-open-profile="${m.user_id}" data-tone="${tone(name)}">${esc(name)} ${vipBadge(own?state.user:member||m.author)}${member?.tag?`<span class="member-tag">${esc(member.tag)}</span>`:''}</button>`:'';
  const side=kind==='group'&&!own?(last?tx`<button type="button" class="msg-avatar" data-open-profile="${m.user_id}" aria-label="Профиль: ${esc(name)}">${avatar(name,member?.avatar||m.author?.avatar)}</button>`:'<span class="msg-avatar"></span>'):'';
  const picked=state.selection?.has(m.id),found=state.find?.ids.includes(m.id),current=found&&state.find.ids[state.find.index]===m.id;
  return `<article class="message ${own?'own':''} ${m.mentioned?'mentioned':''} ${m.ghost&&!m.deleted?'ghost-message':''} ${first?'first':''} ${last?'last':''} ${picked?'picked':''} ${found?'found':''} ${current?'found-current':''}" data-key="${esc(messageKey(m))}" data-id="${m.id}">${state.selection?`<span class="select-mark" aria-hidden="true">${icon('check')}</span>`:''}${side}<div class="bubble ${mediaOnly?'media-only':''} ${mediaOnly&&(jumbo||['sticker','round'].includes(m.kind))?'bare':''} ${m.kind==='sticker'?'sticker-bubble':''}">${author}${content}</div>${!m.deleted&&!m.pending&&!state.selection?tx`<button class="message-menu" data-message="${m.id}" aria-label="Действия сообщения">${icon('kebab')}</button>`:''}</article>`;
}
function renderMessages(scroll){
  const box=$('.messages');if(!box)return;syncProtection(selected(),state.user);const nearBottom=box.scrollHeight-box.scrollTop-box.clientHeight<120;const previous=box.scrollTop;
  const c=selected(),kind=c?.kind||'direct',others=(c?.members||[]).filter(p=>p.user_id!==state.user.id);
  if(renderedKeys&&!scroll&&!nearBottom)for(const m of state.messages)if(!renderedKeys.has(messageKey(m))&&m.user_id!==state.user.id)state.unseen=(state.unseen||0)+1;
  renderedKeys=new Set(state.messages.map(messageKey));
  let html=state.messages.length>=60?tr('<button class="chip older" id="older">Загрузить предыдущие</button>'):'';
  // Deleted messages simply disappear from the history (no "message deleted" placeholder).
  const shown=state.messages.filter(m=>!m.deleted&&inTopic(m));
  if(!shown.length)html+=state.loading?skeleton():`<div class="chat-empty" data-key="chat-empty"><span>${kind==='channel'?tr('Здесь пока нет публикаций'):kind==='saved'?tr('Сохраняйте здесь заметки, файлы и пересланные сообщения — они доступны на всех ваших устройствах'):tr('Сообщений пока нет — напишите первым 👋')}</span></div>`;
  let lastDay='';
  shown.forEach((m,i)=>{const day=dayKey(m.created);if(day!==lastDay){html+=`<div class="date-divider" data-key="day:${day}"><span>${dayLabel(m.created)}</span></div>`;lastDay=day;}html+=messageHTML(m,{first:!sameRun(shown[i-1],m),last:!sameRun(m,shown[i+1]),kind,others});});
  reconcileMessages(box,html);
  box.querySelectorAll('.retry-send').forEach(el=>el.onclick=guard(()=>outbox.retry(el.dataset.clientId)));
  // A message stuck in the outbox can always be removed, even while it is still being sent.
  box.querySelectorAll('.cancel-send').forEach(el=>el.onclick=guard(async()=>{const id=el.dataset.clientId;await outbox.remove(id);const keep=m=>!(m.pending&&m.clientMessageId===id);for(const [chat,list] of messagesByChat)messagesByChat.set(chat,list.filter(keep));state.messages=state.messages.filter(keep);renderMessages();}));
  if(scroll||nearBottom)box.scrollTop=box.scrollHeight;else box.scrollTop=previous;
  bindPolls(box,state,loadMessages);bindHalloween(box,loadMessages);bindStickerEffects(box,state.messages,state.settings);
  hydrateSealed(box,state.messages);bindLocations(box);bindBotButtons(box);bindWaves(box,state.messages);bindMusicNotes(box,state.messages,state.chat);mountMiniPlayer();mentions?.watch();watchMessageViews(box,state.chat,state.messages);
  box.querySelectorAll('[data-translate]').forEach(el=>el.onclick=guard(async e=>{e.stopPropagation();const m=state.messages.find(x=>x.id===el.dataset.translate);if(m)await translateMessage(m,state,()=>renderMessages(false));}));
  bindChecklists(box,state,(m,poll)=>{m.poll=poll;acceptMessages(m.chat_id,[{...m,poll}]);});
  box.querySelectorAll('[data-comments]').forEach(el=>el.onclick=guard(async()=>{const m=state.messages.find(x=>x.id===el.dataset.comments);if(!m)return;await openComments(m,selected(),richText(m.body||'',{emoji:emojiHTML}));}));
  box.querySelectorAll('.message-menu').forEach(el=>el.onclick=()=>messageMenu(el.dataset.message,{anchor:el}));
  box.querySelectorAll('[data-vote]').forEach(el=>el.onclick=guard(async()=>{const m=state.messages.find(m=>m.id===el.dataset.message);const choice=Number(el.dataset.vote);const choices=m.poll.multiple?(m.poll.mine.includes(choice)?m.poll.mine.filter(c=>c!==choice):[...m.poll.mine,choice]):[choice];await api(`/messages/${m.id}/vote`,'POST',{choices});await loadMessages(false);}));
  box.querySelectorAll('.transcribe').forEach(el=>el.onclick=guard(async()=>{const m=state.messages.find(m=>m.id===el.dataset.message);if(m.transcript){el.nextElementSibling.classList.toggle('hidden');return;}if(!confirm(tr('Отправить запись в подключённый сервис распознавания речи?')))return;el.disabled=true;el.textContent=tr('Распознаём…');try{await api(`/messages/${m.id}/transcribe`,'POST',{consent:true});await loadMessages(false);}finally{el.disabled=false;el.textContent=tr('Расшифровать');}}));
  box.querySelectorAll('audio').forEach(audio=>{audio.onplay=()=>audio.closest('.bubble').classList.add('playing');audio.onpause=()=>audio.closest('.bubble').classList.remove('playing');const speed=audio.nextElementSibling;speed.onclick=()=>{audio.playbackRate=audio.playbackRate===1?1.5:audio.playbackRate===1.5?2:1;speed.textContent=audio.playbackRate+'×';};});
  if($('#older'))$('#older').onclick=guard(loadOlder);
  renderPinned();renderHistoryBanner();updateScrollDown();
  const fresh=afterMessagesRender(box);if(fresh.some(el=>!el.classList.contains('own')))pulseBackdrop();
  bindJumbo(box);trackBubbleGradient(box);watchEffects(box,()=>state.messages,state.user.id);
}
async function loadOlder(){
  const box=$('.messages'),chat=state.chat,first=state.messages.find(m=>!m.pending&&inTopic(m)),generation=chatGeneration;if(!box||!first)return 0;
  const rows=await api(`/chats/${chat}/messages?before=${first.created}&beforeId=${encodeURIComponent(first.id)}${state.topic?'&topic='+encodeURIComponent(state.topic):''}`);if(chat!==state.chat||generation!==chatGeneration)return 0;
  if(!rows.length){$('#older')?.remove();return 0;}
  const height=box.scrollHeight;acceptMessages(chat,rows);box.scrollTop=box.scrollHeight-height;return rows.length;
}
// Voice room of a group: a bar above the messages while it is open.
const rooms=new Map();
function roomBar(chatId){
  const bar=$('#room-bar');if(!bar||state.chat!==chatId)return;const r=rooms.get(chatId),mine=calls?.current?.()?.id===r?.id;
  if(!r){bar.innerHTML='';return;}
  const names=r.participants.map(id=>selected()?.members.find(m=>m.user_id===id)?.name?.split(' ')[0]).filter(Boolean);
  const live=selected()?.kind==='channel';bar.innerHTML=`<div class="room-bar">${icon('headphones')}<span><b>${live?tr('Идёт трансляция'):tr('Голосовая комната')}</b><small>${r.participants.length?esc(names.length?names.slice(0,3).join(', ')+(names.length>3?tx` и ещё ${names.length-3}`:''):peopleCount(r.participants.length)):tr('Пока никого нет')}</small></span>${mine?tr('<span class="room-here">Вы здесь</span>'):`<button class="primary" id="room-join">${live?tr('Слушать'):tr('Войти')}</button>`}</div>`;
  $('#room-join')?.addEventListener('click',guard(()=>joinRoom(selected())));
}
async function loadRoomBar(chatId){const active=await api('/calls/active').catch(()=>[]);const r=active.find(c=>c.chat===chatId&&c.room);if(r)rooms.set(chatId,r);else rooms.delete(chatId);roomBar(chatId);}
async function joinRoom(c){if(!c)return;if(calls)await calls.room(c);else{await bootDone;await calls?.room(c);}}
window.addEventListener('voice-room',e=>{const r=e.detail;if(['ended'].includes(r.state))rooms.delete(r.chat);else rooms.set(r.chat,r);roomBar(r.chat);});
// Several messages can be pinned. The bar shows one of them; a tap jumps to it and moves on to the
// next older one (as in Telegram), the list button shows all of them.
const pinCache=new Map();
async function loadPins(chatId){const entry=pinCache.get(chatId)||{list:[],index:0};pinCache.set(chatId,entry);entry.loading=true;try{const rows=await api('/chats/'+encodeURIComponent(chatId)+'/pinned');entry.list=await Promise.all(rows.map(m=>openSealed(state.user.id,m).catch(()=>m)));entry.index=Math.min(entry.index,Math.max(0,entry.list.length-1));}finally{entry.loading=false;entry.fetched=true;}if(state.chat===chatId){const bar=$('#pinned-bar');if(bar)bar.dataset.key='';renderPinned();}}
function pinnedList(chatId){const entry=pinCache.get(chatId);if(!entry)return [];const loaded=new Map(state.messages.map(m=>[m.id,m]));return entry.list.map(m=>loaded.get(m.id)||m).filter(m=>m.pinned&&!m.deleted);}
function renderPinned(){const bar=$('#pinned-bar'),chatId=state.chat;if(!bar||!chatId)return;
  const sig=state.messages.filter(x=>x.pinned&&!x.deleted).map(x=>x.id).join(','),entry=pinCache.get(chatId);
  if(!entry||entry.sig!==sig&&!entry.loading){const e=entry||{list:[],index:0};e.sig=sig;pinCache.set(chatId,e);loadPins(chatId).catch(()=>{});}
  const list=pinnedList(chatId),e=pinCache.get(chatId),index=Math.min(e.index||0,Math.max(0,list.length-1)),m=list[index];
  const key=m?list.map(x=>x.id).join(',')+':'+index+':'+preview(m):'';if(bar.dataset.key===key)return;bar.dataset.key=key;if(!m){bar.innerHTML='';return;}
  const marks=list.length>1?`<span class="pin-marks" aria-hidden="true">${list.slice(0,Math.min(list.length,4)).map((_,i)=>`<i class="${i===Math.min(index,3)?'on':''}"></i>`).join('')}</span>`:'';
  bar.innerHTML=tx`<div class="pinned-wrap ${marks?'multi':''}"><button type="button" class="pinned-bar">${marks}<span class="pinned-text"><b>Закреплённое сообщение${list.length>1?` <span class="pin-number">#${list.length-index}</span>`:''}</b><span>${esc(preview(m))}</span></span>${list.length>1?'':icon('pin')}</button>${list.length>1?tx`<button type="button" class="icon-button pinned-all" aria-label="Все закреплённые (${list.length})" title="Все закреплённые">${icon('pin')}<small>${list.length}</small></button>`:''}</div>`;
  bar.querySelector('.pinned-bar').onclick=guard(async()=>{const target=m.id;e.index=list.length>1?(index+1)%list.length:0;bar.dataset.key='';renderPinned();if(state.messages.some(x=>x.id===target))jumpTo(target);else await openChatAt(chatId,target);});
  const all=bar.querySelector('.pinned-all');if(all)all.onclick=()=>pinnedDialog(chatId);}
function pinnedDialog(chatId){const list=pinnedList(chatId),c=selected();if(!list.length)return;
  modal(tr('Закреплённые сообщения · ')+list.length,`<div class="pinned-list">${list.map(m=>`<button type="button" class="chat-item pinned-item" data-pinned-open="${esc(m.id)}"><span class="chat-info"><span class="chat-line"><strong class="chat-title"><span class="chat-name">${esc(authorName(m)||tr('Сообщение'))}</span></strong><span class="chat-meta"><time>${listTime(m.created)}</time></span></span><span class="chat-line"><span class="chat-preview">${esc(preview(m))}</span></span></span>${c?.canPin?tx`<span class="pinned-unpin" role="button" tabindex="0" data-pinned-off="${esc(m.id)}" aria-label="Открепить">${icon('close')}</span>`:''}</button>`).join('')}</div>${c?.canPin&&list.length>1?tr('<button type="button" class="secondary danger" id="unpin-all">Открепить все</button>'):''}`);
  document.querySelectorAll('[data-pinned-open]').forEach(b=>b.onclick=guard(async e=>{const off=e.target.closest('[data-pinned-off]');if(off){await api('/messages/'+encodeURIComponent(off.dataset.pinnedOff),'PATCH',{pinned:false});await loadMessages(false);await loadPins(chatId);if(pinnedList(chatId).length)pinnedDialog(chatId);else $('#modal').close();return;}$('#modal').close();await openChatAt(chatId,b.dataset.pinnedOpen);}));
  if($('#unpin-all'))$('#unpin-all').onclick=guard(async()=>{if(!confirm(tr('Открепить все сообщения в этом чате?')))return;await api('/chats/'+encodeURIComponent(chatId)+'/pinned','DELETE',{});$('#modal').close();await loadMessages(false);await loadPins(chatId);toast(tr('Все сообщения откреплены'));});}
async function sendText(){
 const input=$('#draft'),text=input.value.trim(),chat=state.chat,effect=state.sendEffect;state.sendEffect=null;const files=!state.editing&&trayItems().length>0;if(!text&&!files||!chat)return;
 const editing=state.editing,current=selected();if(!editing&&!slowGuard(current))return;
 if(!editing)launchSend($('#composer'));
 const mentioned=mentionIds(text,current,state.user.id),payload={...(effect&&!editing?{effect}:{}),body:text,reply:state.reply,...(state.reply&&state.quote?{quote:state.quote}:{}),...(mentioned.length?{mentions:mentioned}:{}),...(state.ghostMode&&!state.editing?{ghost:true}:{})};
 // Capture and clear before the first await: Enter + submit cannot send twice.
 input.value='';input.dispatchEvent(new Event('input'));if(!editing)forgetDraft(chat);// the server drops the saved draft when the message arrives
 state.reply=null;state.quote=null;state.editing=null;$('#reply-area').innerHTML='';
 if(!editing&&files){markSent(current);const {body,reply,effect:_effect,ghost,...extra}=payload;await sendTray(text,reply,extra);return;}
 if(!editing){markSent(current);if(effect)playEffect(effect);await queueOutgoing(chat,payload);return;}
 restoreStashedDraft();
 try{const original=state.messages.find(m=>m.id===editing),envelope=original?.e2e?await seal(state.user.id,chat,text):null;if(original?.e2e&&!envelope)throw new Error(tr('Не удалось зашифровать изменённое сообщение для всех участников'));await api('/messages/'+editing,'PATCH',envelope?{e2e:envelope,emoji:emojiKeys(text)}:{body:text});const updated=await api('/messages/'+editing);acceptMessages(chat,[updated]);}
 catch(error){if(state.chat===chat){state.stashedDraft=input.value;input.value=text;state.editing=editing;replyBar(tr('Редактирование'),text,'edit');input.dispatchEvent(new Event('input'));}throw error;}
}

function replyBar(title,text='',kind='reply'){$('#reply-area').innerHTML=`<div class="reply-bar ${kind}">${icon(kind==='edit'?'edit':kind==='quote'?'quote':'reply')}<div class="reply-bar-text"><b>${esc(title)}</b><span>${esc(text)}</span></div>${button('close',tr('Отменить'),'id="cancel-reply"')}</div>`;$('#cancel-reply').onclick=cancelReply;$('#draft').focus();}
function restoreStashedDraft(){const input=$('#draft'),text=state.stashedDraft||'';state.stashedDraft=null;if(!input)return;input.value=text;input.dispatchEvent(new Event('input'));}
function startQuote(id,text){const m=state.messages.find(x=>x.id===id);if(!m||!$('#draft'))return;state.reply=id;state.quote=text;state.editing=null;replyBar(authorName(m)||tr('Ответ'),quoteLabel(text),'quote');}
function cancelReply(){const editing=state.editing;state.reply=null;state.quote=null;state.editing=null;if($('#reply-area'))$('#reply-area').innerHTML='';if(editing&&$('#draft'))restoreStashedDraft();}
function startEdit(m){const input=$('#draft');if(!input)return;if(!state.editing)state.stashedDraft=input.value;state.editing=m.id;state.reply=null;input.value=m.body;input.dispatchEvent(new Event('input'));replyBar(tr('Редактирование'),preview(m),'edit');input.setSelectionRange(input.value.length,input.value.length);}
function editLast(){const c=selected();if(c?.kind==='channel'&&!c.canEdit)return false;const m=[...state.messages].reverse().find(x=>x.user_id===state.user.id&&!x.deleted&&!x.pending&&x.kind==='text'&&x.body);if(!m)return false;startEdit(m);return true;}
async function copyText(text){try{await navigator.clipboard.writeText(text);}catch{const area=document.createElement('textarea');area.value=text;area.style.cssText='position:fixed;opacity:0';document.body.append(area);area.select();document.execCommand?.('copy');area.remove();}}
async function setReaction(id,emoji){
  const chat=state.chat,m=state.messages.find(x=>x.id===id);
  if(m){const previous={reactions:m.reactions,myReaction:m.myReaction};const counts=new Map((m.reactions||[]).map(r=>[r.emoji,r.count]));if(m.myReaction)counts.set(m.myReaction,(counts.get(m.myReaction)||1)-1);if(emoji)counts.set(emoji,(counts.get(emoji)||0)+1);
    m.reactions=[...counts].filter(([,n])=>n>0).map(([emoji,count])=>({emoji,count}));m.myReaction=emoji||null;renderMessages(false);
    try{await api('/reactions','POST',{message:id,emoji});}catch(error){Object.assign(m,previous);if(state.chat===chat)renderMessages(false);throw error;}}
  else await api('/reactions','POST',{message:id,emoji});
  if(state.chat===chat)await loadMessages(false);
}
const quickReactions=['👍','❤️','🔥','😂','🙏','🎉','✨','💎','🚀','🌟'];
function messageMenu(messageId,at={}){
  const m=state.messages.find(m=>m.id===messageId);if(!m||m.pending||m.deleted)return;
  const c=selected(),channel=c?.kind==='channel',post=!channel||c.canPost,own=m.user_id===state.user.id,reactions=!channel||c.reactions_enabled;
  const items=[];
  if(post)items.push(['reply','reply',tr('Ответить')]);
  const locked=restricted(c);
  if(m.body&&m.kind!=='sticker'&&!locked)items.push(['copy','copy',tr('Копировать текст')]);
  if(m.kind==='sticker'&&m.sticker)items.push(['sticker-favorite','star',tr('Стикер в избранное')],['sticker-pack','image',tr('Открыть набор стикеров')]);
  if(!locked&&m.kind!=='vip_gift')items.push(['forward','forward',tr('Переслать')]);
  if(isMusicMessage(m)&&!locked)items.push(['save-music','music',tr('Добавить в профиль')]);
  if(!channel||c.canPin)items.push(['pin','pin',m.pinned?tr('Открепить'):tr('Закрепить')]);
  if(m.kind!=='vip_gift'&&(channel?c.canEdit:own))items.push(['edit','edit',tr('Изменить')]);
  if(!channel||c.canDelete)items.push(['delete','trash',tr('Удалить')]);
  const article=[...document.querySelectorAll('.messages .message')].find(a=>a.dataset.id===m.id);
  const quote=post?selectedQuote(article):'';if(quote)items.unshift(['quote','quote',tr('Ответить с цитатой')]);
  if(own&&c?.kind==='group'&&!m.pending)items.push(['readers','eye',tr('Кто прочитал')]);
  items.push(['select','select',tr('Выбрать')],['sep'],['ai','sparkles',tr('Ответить с AI')]);
  if(String(m.body||'').trim()&&!['sticker','location'].includes(m.kind))items.push(['translate','language',translationOf(m.id)?tr('Показать оригинал'):tr('Перевести')]);
  items.push(['summarize','file',tr('Резюме с AI')]);
  article?.classList.add('menu-open');m.menuQuote=quote;
  const el=popover({...at,align:'end',className:'message-ctx',label:tr('Действия с сообщением'),onClose:()=>article?.classList.remove('menu-open'),html:`${reactions?tx`<div class="ctx-reactions" role="group" aria-label="Реакции">${quickReactions.map((e,i)=>tx`<button type="button" data-quick-reaction="${e}" aria-label="Реакция ${e}" ${i>5?'class="extra"':''}>${e}</button>`).join('')}<button type="button" class="extra" data-quick-reaction="" aria-label="Убрать реакцию" title="Убрать реакцию">${icon('close')}</button><button type="button" class="more-reactions" aria-label="Все реакции" aria-expanded="false">${icon('down')}</button></div>`:''}${items.map(([action,ic,label])=>action==='sep'?'<div class="ctx-sep" role="separator"></div>':menuItem(`data-action="${action}"`,icon(ic),label,action==='delete'?'data-danger':'')).join('')}`});
  el.querySelector('.more-reactions')?.addEventListener('click',e=>{const row=el.querySelector('.ctx-reactions');row.classList.toggle('expanded');e.currentTarget.setAttribute('aria-expanded',String(row.classList.contains('expanded')));});
  el.querySelectorAll('[data-quick-reaction]').forEach(b=>b.onclick=guard(async()=>{const emoji=b.dataset.quickReaction,from=b.getBoundingClientRect(),adding=!!emoji&&m.myReaction!==emoji;closePopover();const done=setReaction(m.id,emoji);if(adding)flyReaction(from,emoji,m.id);await done;}));
  el.querySelectorAll('[data-action]').forEach(b=>b.onclick=guard(async()=>{closePopover();await messageAction(b.dataset.action,m);}));
}
async function messageAction(action,m){
  const channel=selected()?.kind==='channel';
  if(action==='translate')await translateMessage(m,state,()=>renderMessages(false));
  else if(['ai','summarize'].includes(action)){await aiPage(state,saveSettings,openChat,{compact:true,chat:state.chat});$('#ai-text').value=(action==='summarize'?tr('Сделай резюме сообщения и доступной расшифровки '):tr('Помоги ответить на сообщение '))+m.id+tr('. Используй только разрешённые данные. Для записи без расшифровки объясни, что сначала нужна расшифровка. Ничего не отправляй.');}
  else if(action==='readers')await readersDialog(m);
  else if(action==='quote')startQuote(m.id,m.menuQuote);
  else if(action==='reply'){state.reply=m.id;state.quote=null;state.editing=null;replyBar(authorName(m)||tr('Ответ'),preview(m));}
  else if(action==='copy'){await copyText(m.body);toast(tr('Текст скопирован'));}
  else if(action==='select')enterSelection(m.id);
  else if(action==='edit'&&channel){modal(tr('Редактировать публикацию'),tx`<textarea id="edit-post">${esc(m.body)}</textarea><button class="primary" id="save-post">Сохранить</button>`);$('#save-post').onclick=saveAction(async()=>{await api('/messages/'+m.id,'PATCH',{body:$('#edit-post').value});await loadMessages(false);});}
  else if(action==='edit')startEdit(m);
  else if(action==='delete'){if(confirm(tr('Удалить сообщение для всех участников?'))){await api('/messages/'+m.id,'DELETE',{});await loadMessages(false);}}
  else if(action==='pin'){await api('/messages/'+m.id,'PATCH',{pinned:!m.pinned});await loadMessages(false);await loadPins(state.chat);toast(m.pinned?tr('Сообщение откреплено'):tr('Сообщение закреплено'));}
  else if(action==='forward')forwardMessages([m]);
  else if(action==='save-music')await addMessageToProfile(m);
  else if(action==='sticker-favorite'){await api('/stickers/favorites','POST',{id:m.sticker?.id||m.body});toast(tr('Добавлено в избранные стикеры'));}
  else if(action==='sticker-pack'){if(m.sticker?.pack_id)await stickerPanel(state,saveSettings,async()=>{},{pack:m.sticker.pack_id});else await showStickerPreview(state,{...m.sticker,id:m.sticker?.id||m.body},{fromChat:true});}
}
// Text shared from another app (the Android app passes it as #share-text=…): pick a chat, the text waits in its composer.
function shareIntoChat(text){
  text=String(text||'').slice(0,4096);if(!text.trim())return;
  modal(tr('Поделиться'),tx`<div class="search">${icon('search')}<input id="forward-search" type="search" placeholder="Поиск чата" aria-label="Поиск чата"></div><div class="forward-list">${state.chats.some(c=>c.kind==='saved')?'':tx`<button class="forward-item" data-forward="saved">${savedAvatar()}<span>Избранное</span></button>`}${[...state.chats].sort((a,b)=>Number(b.kind==='saved')-Number(a.kind==='saved')).filter(c=>c.kind!=='channel'||c.canPost).map(c=>`<button class="forward-item" data-forward="${c.id}">${chatAvatar(c)}<span>${esc(c.title)}</span></button>`).join('')}</div>`);
  $('#forward-search').oninput=e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('[data-forward]').forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(q));};
  document.querySelectorAll('[data-forward]').forEach(btn=>btn.onclick=guard(async()=>{if(btn.disabled)return;btn.disabled=true;const target=btn.dataset.forward==='saved'?(await api('/chats/saved','POST',{})).id:btn.dataset.forward;if(btn.dataset.forward==='saved')scheduleChatRefresh();$('#modal').close();await openChat(target);const input=$('#draft');if(input){input.value=input.value?input.value+'\n'+text:text;input.dispatchEvent(new Event('input'));input.focus();}}));
}
function forwardMessages(list){
  if(list.some(m=>m.kind==='vip_gift'))return toast(tr('Подарок VIP нельзя пересылать'));
  if(!list.length)return;
  modal(list.length>1?tx`Переслать ${list.length} сообщ.`:tr('Переслать'),tx`<div class="search">${icon('search')}<input id="forward-search" type="search" placeholder="Поиск чата" aria-label="Поиск чата"></div><div class="forward-list">${state.chats.some(c=>c.kind==='saved')?'':tx`<button class="forward-item" data-forward="saved">${savedAvatar()}<span>Избранное</span></button>`}${[...state.chats].sort((a,b)=>Number(b.kind==='saved')-Number(a.kind==='saved')).filter(c=>c.kind!=='channel'||c.canPost).map(c=>`<button class="forward-item" data-forward="${c.id}">${chatAvatar(c)}<span>${esc(c.title)}</span></button>`).join('')}</div>`);
  $('#forward-search').oninput=e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('[data-forward]').forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(q));};
  document.querySelectorAll('[data-forward]').forEach(btn=>btn.onclick=guard(async()=>{if(btn.disabled)return;btn.disabled=true;const target=btn.dataset.forward==='saved'?(await api('/chats/saved','POST',{})).id:btn.dataset.forward;if(btn.dataset.forward==='saved')scheduleChatRefresh();for(const m of list)await queueOutgoing(target,{forward:m.id,body:m.e2e&&m.e2eState!=='ok'?'':m.body,kind:m.kind,forwarded:m.forwarded||m.author?.name,...(m.file&&m.media?.type===SEALED_TYPE?{sealedFile:m.file}:{})});$('#modal').close();exitSelection();toast(list.length>1?tr('Сообщения пересланы'):tr('Сообщение переслано'));}));
}
function enterSelection(id){state.selection=new Set(id?[id]:[]);$('.conversation')?.classList.add('selecting');renderMessages(false);renderSelectionBar();}
function exitSelection(){if(!state.selection)return;state.selection=null;$('.conversation')?.classList.remove('selecting');renderMessages(false);renderSelectionBar();}
function toggleSelect(id){const s=state.selection;if(s.has(id))s.delete(id);else s.add(id);renderMessages(false);renderSelectionBar();}
function renderSelectionBar(){
  const bar=$('.selection-bar');if(!bar)return;const s=state.selection;bar.hidden=!s;if(!s){bar.innerHTML='';return;}
  const c=selected(),none=!s.size,chosen=()=>state.messages.filter(m=>s.has(m.id));
  bar.innerHTML=`${button('close',tr('Отменить выбор (Esc)'),'id="selection-cancel"')}<strong aria-live="polite">${none?tr('Выберите сообщения'):tr('Выбрано: ')+s.size}</strong><span class="spacer"></span>${restricted(c)?'':button('copy',tr('Копировать'),'id="selection-copy"')+button('forward',tr('Переслать'),'id="selection-forward"')}${c?.kind!=='channel'||c.canDelete?button('trash',tr('Удалить'),'id="selection-delete"'):''}`;
  bar.querySelectorAll('#selection-copy,#selection-forward,#selection-delete').forEach(b=>b.disabled=none);
  $('#selection-cancel').onclick=exitSelection;
  if($('#selection-copy'))$('#selection-copy').onclick=guard(async()=>{await copyText(chosen().map(m=>m.body||preview(m)).join('\n\n'));toast(tr('Скопировано'));exitSelection();});
  if($('#selection-forward'))$('#selection-forward').onclick=()=>forwardMessages(chosen());
  if($('#selection-delete'))$('#selection-delete').onclick=guard(async()=>{const list=chosen();if(!confirm(tx`Удалить выбранные сообщения (${list.length}) для всех участников?`))return;let failed=0;for(const m of list){try{await api('/messages/'+m.id,'DELETE',{});}catch{failed++;}}exitSelection();await loadMessages(false);if(failed)toast(tx`Не удалось удалить: ${failed}`);});
}
function openFind(){
  const bar=$('#chat-find-bar');if(!bar)return;
  if(!state.find){state.find={q:'',ids:[],index:0};bar.innerHTML=tx`<div class="find-bar"><div class="search">${icon('search')}<input id="find-input" type="search" placeholder="Поиск в чате" aria-label="Поиск в чате" autocomplete="off"></div><span class="find-count" aria-live="polite"></span>${button('up',tr('Предыдущее (Enter)'),'id="find-prev"')}${button('down',tr('Следующее (Shift+Enter)'),'id="find-next"')}${button('close',tr('Закрыть поиск'),'id="find-close"')}</div>`;
    const input=$('#find-input');input.oninput=()=>runFind(input.value);input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();stepFind(e.shiftKey?1:-1);}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeFind();}};
    $('#find-prev').onclick=()=>stepFind(-1);$('#find-next').onclick=()=>stepFind(1);$('#find-close').onclick=closeFind;}
  $('#find-input').focus();$('#find-input').select();
}
function runFind(q){q=q.trim().toLowerCase();Object.assign(state.find,{q,ids:q?state.messages.filter(m=>!m.deleted&&String(m.body||'').toLowerCase().includes(q)).map(m=>m.id):[]});state.find.index=state.find.ids.length-1;renderMessages(false);showFound();}
function stepFind(d){const f=state.find;if(!f?.ids.length)return;f.index=(f.index+d+f.ids.length)%f.ids.length;renderMessages(false);showFound();}
function showFound(){const f=state.find,count=$('.find-count');if(count)count.textContent=f.q?(f.ids.length?tx`${f.index+1} из ${f.ids.length}`:tr('Нет совпадений')):'';const id=f.ids[f.index];if(id)jumpTo(id,false);}
function closeFind(){if(!state.find)return;state.find=null;if($('#chat-find-bar'))$('#chat-find-bar').innerHTML='';renderMessages(false);$('#draft')?.focus({preventScroll:true});}
function markTab(tab){document.querySelectorAll('[data-tab]').forEach(el=>{const on=el.dataset.tab===tab;el.classList.toggle('active',on);if(on)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});}
// Keyboard: Esc closes menus/search/selection/reply and then the chat; Ctrl+F searches.
document.addEventListener('keydown',e=>{
  if(!state.user||!$('.shell'))return;const dialogOpen=document.querySelector('dialog[open]');
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.code==='KeyF'){if(dialogOpen)return;e.preventDefault();if(state.chat&&state.tab==='chat')openFind();else openSearch();return;}
  if(e.key!=='Escape'||e.defaultPrevented||dialogOpen||popoverOpen()||state.recording||$('.composer-ai-panel'))return;
  if(emojiPanelOpen()){closeEmojiPanel();$('#emoji')?.focus();return;}
  if(state.find){closeFind();return;}
  if(state.selection){exitSelection();return;}
  if(state.reply||state.editing){cancelReply();return;}
  if(e.target.matches?.('input,textarea')&&e.target.value)return;
  if(state.chat&&state.tab==='chat')closeChat();
});
// Attach menu: the plus turns into a cross while the menu is open.
function attachments(){
  const btn=$('#attach');
  if(btn.classList.contains('open')){closePopover();return;}
  const setOpen=open=>{btn.classList.toggle('open',open);btn.setAttribute('aria-expanded',String(open));};
  const treat=treatMenuButton(state,selected())?menuItem('data-attach="treat"','<span class="hw-menu-emoji" aria-hidden="true">🍬</span>',tr('Сладость или гадость')):'';
  setOpen(true);
  popover({anchor:btn,className:'attach-menu',label:tr('Прикрепить'),onClose:()=>setOpen(false),html:menuItem('data-attach="photo"',icon('image'),tr('Фото или видео'))+menuItem('data-attach="file"',icon('file'),tr('Файл'))+menuItem('data-attach="poll"',icon('poll'),tr('Опрос'))+(selected()?.kind!=='channel'||selected()?.canPost?menuItem('data-attach="checklist"',icon('checklist'),tr('Чек-лист')):'')+menuItem('data-attach="location"',icon('location'),tr('Геопозиция'))+treat});
  document.querySelectorAll('.attach-menu [data-attach]').forEach(el=>el.onclick=guard(async()=>{
    const action=el.dataset.attach;closePopover();
    if(action==='photo')pickFile('image/*,video/*');
    else if(action==='file')pickFile('*/*');
    else if(action==='poll')createPoll();
    else if(action==='checklist')checklistEditor(payload=>queueOutgoing(state.chat,payload));
    else if(action==='location')locationDialog(state,()=>loadMessages(false));
    else if(action==='treat')await queueOutgoing(state.chat,{kind:'treat'});
  }));
}
// Chosen photos and files wait above the composer: the typed text goes out with them as the caption,
// in the same message, instead of as a separate one.
let tray={chat:null,items:[]};
function trayItems(){return tray.chat===state.chat?tray.items:[];}
function clearTray(){for(const it of tray.items)if(it.url)URL.revokeObjectURL(it.url);tray={chat:state.chat,items:[]};renderTray();}
function addToTray(files,asFile){if(tray.chat!==state.chat)clearTray();const room=10-tray.items.length;if(room<=0){toast(tr('Не больше 10 вложений в одном сообщении'));return;}
  for(const file of [...files].filter(f=>f&&f.size>0).slice(0,room)){const type=imageType(file),kind=asFile?'file':type.startsWith('image/')?'photo':type.startsWith('video/')?'video':'file';tray.items.push({file,kind,url:kind==='photo'||kind==='video'?URL.createObjectURL(file):''});}
  renderTray();$('#draft')?.focus({preventScroll:true});}
function renderTray(){const box=$('#attach-tray'),items=trayItems();$('#composer')?.classList.toggle('has-files',items.length>0);if(!box)return;
  if(!items.length){box.innerHTML='';return;}
  box.innerHTML=tx`<div class="attach-tray" role="list" aria-label="Вложения">${items.map((it,i)=>tx`<div class="tray-item ${it.kind}" role="listitem">${it.kind==='photo'?`<img src="${it.url}" alt="">`:it.kind==='video'?`<video src="${it.url}#t=0.1" muted playsinline preload="metadata"></video><i>${icon('video')}</i>`:`<span class="tray-file">${icon('file')}<small>${esc(it.file.name||tr('Файл'))}</small></span>`}<button type="button" class="tray-remove" data-tray-remove="${i}" aria-label="Убрать вложение">${icon('close')}</button></div>`).join('')}${items.length<10?tx`<button type="button" class="tray-add" id="tray-add" aria-label="Добавить ещё">${icon('plus')}</button>`:''}</div><p class="tray-hint">${items.length>1?items.length+tr(' вложения · '):''}Текст сообщения станет подписью</p>`;
  box.querySelectorAll('[data-tray-remove]').forEach(b=>b.onclick=()=>{const it=tray.items.splice(Number(b.dataset.trayRemove),1)[0];if(it?.url)URL.revokeObjectURL(it.url);renderTray();});
  const more=$('#tray-add');if(more)more.onclick=()=>pickFile(items.some(it=>it.kind==='file')?'*/*':'image/*,video/*');}
async function sendTray(text,reply,extra={}){const chat=state.chat,items=trayItems().slice();if(!items.length)return false;tray={chat,items:[]};renderTray();
  try{for(const [i,it] of items.entries())await queueOutgoing(chat,{kind:it.kind,reply,...(i===0?extra:{}),...(i===0&&text?{body:text}:{})},it.file);}
  finally{setTimeout(()=>items.forEach(it=>it.url&&URL.revokeObjectURL(it.url)),60000);}
  return true;}
function pickFile(accept,capture){const input=document.createElement('input');input.type='file';input.accept=accept;input.multiple=!capture;if(capture)input.capture=capture;input.onchange=()=>{if(!input.files.length)return;if($('#modal').open)$('#modal').close();addToTray(input.files,accept==='*/*');};input.click();}
async function sendFiles(list){const chat=state.chat;if(!chat)return;const reply=state.reply;if(reply)cancelReply();for(const {file,kind,caption}of list)await queueOutgoing(chat,{kind,reply,...(caption?{body:caption}:{})},file);}
function createPoll(){pollEditor(state.chat,loadMessages).catch(e=>toast(e.message));}
export function newChat(defaultKind='direct'){return createChatDialog(defaultKind,{refresh,openChat});}

// sheet: the profile/info sheet that lists these actions on phones instead of a popover.
function chatMenu(sheet){
  const c=selected();if(!c)return;const mine=c.members.find(m=>m.user_id===state.user.id),pinned=(state.settings.pins||[]).includes(c.id),anchor=$('#chat-menu'),saved=c.kind==='saved';
  const items=[];
  if(!saved)items.push(['extended-view','info',c.kind==='direct'?tr('Профиль'):tr('Статистика сообщества')],['mute-chat',chatMuted(c)?'bell':'mute',tr('Уведомления…')]);
  items.push(['pin-chat','pin',pinned?tr('Открепить чат'):tr('Закрепить чат')]);
  if(!(c.kind==='channel'&&!c.canPost))items.push(['schedule-chat','clock',tr('Запланировать сообщение')]);
  items.push(['find-in-chat','search',tr('Поиск по чату')],['select-messages','select',tr('Выбрать сообщения')]);
  items.push(['chat-wallpaper','image',tr('Обои чата')]);
  const staff=['owner','admin'].includes(mine?.role);
  if(['direct','saved'].includes(c.kind)||staff)items.push(['chat-ttl','timer',c.ttl?tr('Автоудаление: вкл.'):tr('Автоудаление…')]);
  if(c.kind==='group')items.push(['voice-room','headphones',tr('Голосовая комната')]);
  if(c.kind==='group'&&staff)items.push(['chat-slow','clock',c.slow_mode?tr('Медленный режим: вкл.'):tr('Медленный режим…')],['chat-forum','topics',c.forum?tr('Выключить темы'):tr('Включить темы')]);
  if(c.kind==='channel'&&mine?.role==='owner')items.push(['chat-comments','comment',c.comments?tr('Выключить комментарии'):tr('Включить комментарии')]);
  if(!restricted(c))items.push(['export-chat','export',tr('Экспорт чата')]);
  if(c.kind!=='channel')items.push(['e2e-info','shield',tr('Шифрование')]);
  if(c.kind==='direct'||(!saved&&mine?.role==='owner'))items.push(['protect-content','lock',isProtected(c)?tr('Защита контента: вкл.'):tr('Защита контента…')]);
  if(c.kind==='direct')items.push(['block-user','lock',tr('Заблокировать собеседника')]);
  else if(!saved)items.push(['group-manage','settings',['owner','admin'].includes(mine?.role)?(c.kind==='channel'?tr('Настройки канала'):tr('Настройки группы')):tr('Участники')]);
  items.push(['sep'],['clear-history','eraser',tr('Очистить историю')]);
  if(['direct','saved'].includes(c.kind))items.push(['delete-chat','trash',tr('Удалить чат')]);
  else if(mine?.role==='owner')items.push(['delete-community','trash',c.kind==='channel'?tr('Удалить канал…'):tr('Удалить группу…')]);
  else items.push(['leave-community','logout',c.kind==='channel'?tr('Покинуть канал'):tr('Покинуть группу')]);
  const danger=['block-user','delete-chat','delete-community','leave-community'];
  if(sheet){
    // Skip what the profile or group panel already offers.
    const skip=['group-manage',...(c.kind==='direct'?['extended-view','mute-chat','find-in-chat','block-user']:[])];
    const rows=items.filter(([id])=>id!=='sep'&&!skip.includes(id)&&!sheet.querySelector('#'+id));
    const list=document.createElement('div');list.className='chat-sheet-actions';
    list.innerHTML=rows.map(([id,ic,label])=>`<button type="button" class="pe-link${danger.includes(id)?' danger':''}" data-chat-action="${id}"><i>${icon(ic)}</i><span><b>${esc(label)}</b></span></button>`).join('');
    (sheet.querySelector('.modal-body')||sheet).append(list);
  }
  const menu=sheet?$('.chat-sheet-actions',sheet):popover({anchor,align:'end',className:'chat-menu',label:tr('Действия чата'),html:items.map(([id,ic,label])=>id==='sep'?'<div class="ctx-sep" role="separator"></div>':menuItem(`id="${id}"`,icon(ic),label,danger.includes(id)?'data-danger':'')).join('')});
  const on=(id,fn)=>{const b=menu?.querySelector(sheet?`[data-chat-action="${id}"]`:'#'+id);if(b)b.onclick=guard(async()=>{if(sheet)sheet.close();else closePopover();await fn();});};
  on('extended-view',async()=>{if(c.kind==='direct')await asSheet(()=>extendedProfile(c.members.find(m=>m.user_id!==state.user.id).user_id));else{const data=await api('/statistics?chat='+c.id);modal(tr('Статистика сообщества'),tx`<h3>${data.members} участников · ${data.messages} сообщений</h3>${data.days.map(d=>`<p>${esc(d.day)}: ${d.count}</p>`).join('')}`);}});
  on('schedule-chat',()=>schedulePage(c.id,$('#draft')?.value||''));
  on('chat-wallpaper',()=>wallpaperPicker(state,saveSettings,{chat:c,onApplied:()=>{if(state.chat===c.id)applyChatWallpaper(state,c.id);}}));
  for(const [el,key]of [['pin-chat','pins']])on(el,async()=>{const values=state.settings[key]||[];state.settings[key]=values.includes(c.id)?values.filter(v=>v!==c.id):[...values,c.id];await saveSettings();renderChats();});
  on('mute-chat',()=>muteChat(c.id,c.title));
  on('find-in-chat',()=>openFind());
  on('voice-room',()=>joinRoom(c));
  on('e2e-info',()=>encryptionInfo(state.user.id,c));
  on('protect-content',()=>protectionDialog(c));
  on('select-messages',()=>enterSelection(null));
  const reopen=async()=>{await refresh();if(state.chat===c.id)await openChat(c.id);};
  on('chat-ttl',()=>ttlDialog(c,reopen));
  on('chat-slow',()=>slowDialog(c,reopen));
  on('chat-forum',()=>toggleFeature(c,'forum',async()=>{state.topic=null;await refresh();await openChat(c.id,true);}));
  on('chat-comments',()=>toggleFeature(c,'comments',reopen));
  on('export-chat',()=>exportDialog(c,state));
  on('group-manage',()=>asSheet(()=>groupPanel(c,state,refresh)));
  on('delete-community',()=>asSheet(()=>groupPanel(c,state,refresh)));
  on('leave-community',async()=>{if(confirm(tx`Покинуть «${c.title}»?`)){await api('/communities/'+c.id+'/leave','POST',{});await refresh();}});
  on('clear-history',()=>clearHistory(c));
  on('delete-chat',()=>deleteChat(c));
  on('block-user',async()=>{if(confirm(tr('Заблокировать пользователя? Он не сможет отправлять вам сообщения и звонить.'))){await api('/blocks','POST',{target:c.members.find(m=>m.user_id!==state.user.id).user_id});toast(tr('Пользователь заблокирован'));}});
}
function protectionDialog(c){
  const on=isProtected(c);
  modal(tr('Защита контента'),`<p>${protectionText(c)}</p><p class="note">${on?tr('Сейчас защита включена.'):tr('Сейчас защита выключена.')}</p><button class="primary" id="protect-toggle">${on?tr('Выключить защиту'):tr('Включить защиту')}</button>`);
  $('#protect-toggle').onclick=saveAction(async()=>{await api(`/chats/${c.id}/protection`,'POST',{enabled:!on});await refresh();$('#modal').close();toast(on?tr('Защита контента выключена'):tr('Защита контента включена'));});
}
// Clearing hides the history only for you unless "also for <name>" is ticked in a private chat.
function historyDialog(c,remove){
  const peer=chatPeer(c),both=c.kind==='direct'&&peer;
  const text=remove?(c.kind==='saved'?tr('Удалить «Избранное»? Все сохранённые сообщения исчезнут из этого списка.'):tx`Удалить чат с ${esc(c.title)}?`):tx`Очистить историю${c.kind==='saved'?tr(' «Избранного»'):tx` чата «${esc(c.title)}»`}? Это действие нельзя отменить.`;
  const note=c.kind==='group'||c.kind==='channel'?tr('<p class="note">Сообщения исчезнут только у вас, у остальных участников история сохранится.</p>'):'';
  modal(remove?tr('Удалить чат'):tr('Очистить историю'),tx`<p>${text}</p>${note}${both?tr(tx`<label class="check-row"><input type="checkbox" id="history-both"> Также удалить у собеседника</label>`):''}<div class="row-actions"><button class="secondary" type="button" id="history-cancel">Отмена</button><button class="primary danger" type="button" id="history-ok">${remove?tr('Удалить'):tr('Очистить')}</button></div>`);
  $('#history-cancel').onclick=()=>$('#modal').close();
  $('#history-ok').onclick=guard(async()=>{const forEveryone=!!$('#history-both')?.checked;$('#history-ok').disabled=true;const r=await api(`/chats/${c.id}/${remove?'hide':'clear'}`,'POST',{forEveryone});$('#modal').close();applyCleared(c.id,r.clearedAt,remove);toast(remove?tr('Чат удалён'):tr('История очищена'));});
}
const clearHistory=c=>historyDialog(c,false),deleteChat=c=>historyDialog(c,true);
function applyCleared(chatId,at,hidden){
  const c=state.chats.find(x=>x.id===chatId);if(c){c.cleared_at=Math.max(c.cleared_at||0,at||0);c.unread=0;if(c.last&&c.last.created<=c.cleared_at)c.last=null;}
  const kept=(messagesByChat.get(chatId)||[]).filter(m=>m.pending||m.created>(at||0));messagesByChat.set(chatId,kept);
  if(hidden){forgetDraft(chatId);state.chats=state.chats.filter(x=>x.id!==chatId);pageCache.delete('chat');if(state.chat===chatId){state.chat=null;state.messages=[];$('.shell')?.classList.remove('show-chat');empty();}}
  else if(state.chat===chatId){state.messages=kept;renderMessages(true);}
  renderChats();scheduleChatRefresh(hidden?undefined:chatId);
}
const callStatus={missed:tr('Пропущен'),declined:tr('Отклонён'),active:tr('Активен'),ringing:tr('Вызов'),ended:tr('Завершён'),room:tr('Голосовая комната')};
async function navigate(tab){
  if(state.recording){toast(tr('Завершите или отмените запись'));return;}
  const previous=state.tab,workspace=$('.workspace');
  if(previous===tab)return;
  closePopover();
  // Only completed pages can be restored. A pending request owns its placeholder.
  if(workspace.childElementCount&&!workspace.querySelector(':scope > .tab-pending')){
    pageCache.set(previous,{nodes:[...workspace.childNodes],chat:state.chat,scroll:workspace.scrollTop});
  }
  workspace.replaceChildren();
  const cached=pageCache.get(tab);
  pageCache.delete(tab);
  state.tab=tab;
  state.chat=null;
  state.selection=null;
  state.find=null;
  markTab(tab);
  const shell=$('.shell');
  shell.classList.toggle('ai-wide',tab==='ai');
  shell.classList.remove('show-chat');
  shell.classList.toggle('show-page',tab!=='chat');
  if(cached&&tab!=='settings'){
    workspace.replaceChildren(...cached.nodes);
    mountClearGlass(workspace.querySelector('.conversation'));
    workspace.scrollTop=cached.scroll;
    state.chat=cached.chat;
    if(tab==='chat'&&state.chat)shell.classList.add('show-chat');
    if(tab==='chat'||previous==='chat')renderChats();
    if(tab==='chat'&&state.chat)await loadMessages(false);
    mountMiniPlayer();
    return;
  }
  if(tab==='chat'){renderChats();empty();return;}
  if(previous==='chat')renderChats();
  mountMiniPlayer();
  if(tab==='ai'||tab==='phone'){
    const pending=document.createElement('section');
    pending.className='panel-page tab-pending';
    pending.innerHTML='<header><h1>'+(tab==='ai'?'Cypher':tr('Звонки'))+tr('</h1><p role="status">Загрузка…</p></header>');
    workspace.append(pending);
    const load=async()=>{
      try{
        if(tab==='ai')await aiPage(state,saveSettings,openChat);
        else await callsPage(pending);
      }catch(error){
        if(!pending.isConnected)return;
        pending.querySelector('p').textContent=tr('Не удалось загрузить страницу');
        const retry=document.createElement('button');
        retry.className='primary';
        retry.textContent=tr('Повторить');
        retry.onclick=guard(()=>{retry.remove();pending.querySelector('p').textContent=tr('Загрузка…');return load();});
        pending.append(retry);
        throw error;
      }
    };
    return load();
  }
  if(tab==='settings'){settingsPage(state,saveSettings,()=>guard(()=>accountManager.logout())());mountMiniPlayer();return;}
  $('.workspace').innerHTML=tx`<section class="panel-page"><header><span class="eyebrow">ВАШ КРУГ ОБЩЕНИЯ</span><h1>${tab==='people'?tr('Контакты'):tr('Каналы')}</h1><p>${tab==='people'?tr('Найдите своих людей.'):tr('Объединяйте людей вокруг ваших идей.')}</p></header><button class="primary" id="new-contact">${icon('plus')}${tab==='people'?tr('Найти человека'):tr('Создать канал')}</button><div id="contacts">${state.chats.filter(c=>tab==='people'?c.kind==='direct':c.kind==='channel').map(c=>`<button class="chat-item" data-open="${c.id}">${avatar(c.title,c.avatar)}<strong>${esc(c.title)} ${chatVipBadge(c)}</strong></button>`).join('')}</div></section>`;$('#new-contact').onclick=()=>newChat(tab==='people'?'direct':'channel');document.querySelectorAll('[data-open]').forEach(el=>el.onclick=guard(()=>openChat(el.dataset.open)));mountMiniPlayer();
}
async function callsPage(pending){
  const history=await api('/calls');if(state.tab!=='phone'||!pending.isConnected)return;
  const rows=history.map(c=>{const chat=state.chats.find(ch=>ch.id===c.chat_id),title=chat?.title||c.name,outgoing=c.user_id===state.user.id,missed=!outgoing&&['missed','declined'].includes(c.status);return `<div class="history-row ${missed?'missed':''}">${chat?chatAvatar(chat):avatar(title)}<div><h3>${esc(title)}</h3><small>${icon(missed?'missed':c.video?'video':'phone')}${outgoing?tr('Исходящий'):tr('Входящий')} · ${callStatus[c.status]||''} · ${new Date(c.created).toLocaleString('ru',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></div>${chat?button(c.video?'video':'phone',tr('Перезвонить'),`data-recall="${c.chat_id}" data-video="${c.video?1:0}"`):''}</div>`;}).join('');
  $('.workspace').innerHTML=tx`<section class="panel-page calls-page"><header><span class="eyebrow">ГОЛОСОМ — БЛИЖЕ</span><h1>Звонки</h1><p>Разговоры, которые хочется продолжить.</p></header><button class="primary" id="new-call">${icon('phone')} Новый звонок</button>${history.length?`<div class="call-history">${rows}</div>`:tx`<div class="empty-list">${icon('phone')}Здесь будет история ваших звонков.<br>Нажмите «Новый звонок» и выберите контакт.</div>`}</section>`;
  $('#new-call').onclick=()=>newCallDialog();
  document.querySelectorAll('[data-recall]').forEach(el=>el.onclick=guard(()=>startCall(state.chats.find(c=>c.id===el.dataset.recall),el.dataset.video==='1')));
}
// Pick a contact (or find anyone by username) and start an audio or video call.
function newCallDialog(){
  const callable=()=>state.chats.filter(c=>['direct','group'].includes(c.kind)).sort((a,b)=>Number(b.kind==='direct')-Number(a.kind==='direct')||a.title.localeCompare(b.title,'ru'));
  const row=(key,value,title,avatarHTML,sub)=>`<div class="call-pick"><span class="call-pick-who">${avatarHTML}<span><b>${esc(title)}</b><small>${esc(sub)}</small></span></span>${button('phone',tr('Аудиозвонок'),`data-${key}="${esc(value)}" data-video="0"`)}${button('video',tr('Видеозвонок'),`data-${key}="${esc(value)}" data-video="1"`)}</div>`;
  modal(tr('Новый звонок'),tx`<div class="search">${icon('search')}<input id="call-search" type="search" placeholder="Поиск контактов и людей" aria-label="Поиск контактов" autocomplete="off"></div><div class="call-picks" id="call-picks"></div>`);
  let timer,ticket=0;
  const draw=(people=[])=>{
    const q=$('#call-search').value.trim().toLowerCase(),chats=callable().filter(c=>c.title.toLowerCase().includes(q));
    const known=new Set(state.chats.filter(c=>c.kind==='direct').map(c=>chatPeer(c)?.user_id));
    const extra=people.filter(u=>!known.has(u.id));
    $('#call-picks').innerHTML=(chats.length?`<div class="search-section">${q?tr('Контакты'):tr('Недавние контакты')}</div>${chats.map(c=>row('call-chat',c.id,c.title,chatAvatar(c),c.kind==='group'?peopleCount(c.member_count??c.members.length):chatPeer(c)?.online?tr('в сети'):chatPeer(c)?.lastSeen?lastSeenText(chatPeer(c)):(chatPeer(c)?.username?'@'+chatPeer(c).username:''))).join('')}`:'')
      +(extra.length?tx`<div class="search-section">Глобальный поиск</div>${extra.map(u=>row('call-user',u.id,u.name,avatar(u.name,u.avatar),u.username?'@'+u.username:'')).join('')}`:'')
      +(!chats.length&&!extra.length?`<div class="empty-list">${icon('search')}${q?tr('Никого не найдено'):tr('Найдите человека по имени или username')}</div>`:'');
    document.querySelectorAll('[data-call-chat]').forEach(b=>b.onclick=guard(async()=>{$('#modal').close();await startCall(state.chats.find(c=>c.id===b.dataset.callChat),b.dataset.video==='1');}));
    document.querySelectorAll('[data-call-user]').forEach(b=>b.onclick=guard(async()=>{const chat=await api('/chats','POST',{users:[b.dataset.callUser]});await refresh();$('#modal').close();await startCall(state.chats.find(c=>c.id===chat.id)||chat,b.dataset.video==='1');}));
  };
  $('#call-search').oninput=()=>{draw();clearTimeout(timer);const q=$('#call-search').value.trim(),mine=++ticket;if(!q)return;timer=setTimeout(guard(async()=>{const people=await api('/users?q='+encodeURIComponent(q));if(mine===ticket&&$('#call-search'))draw(people);}),250);};
  draw();setTimeout(()=>$('#call-search')?.focus(),0);
}
// Record button: hold to record, tap to switch between voice and round video.
function recordIcon(){return state.mode==='voice'?'mic':'round';}
function recordTitle(){return state.mode==='voice'?tr('Голосовое: удерживайте для записи, нажмите — кружок'):tr('Кружок: удерживайте для записи, нажмите — голосовое');}
function switchRecordMode(control){
  state.mode=state.mode==='voice'?'round':'voice';
  control.innerHTML=icon(recordIcon());control.title=recordTitle();control.setAttribute('aria-label',recordTitle());
  control.classList.remove('mode-switch');void control.offsetWidth;control.classList.add('mode-switch');
  toast(state.mode==='voice'?tr('🎤 Голосовое — удерживайте для записи'):tr('⚪ Кружок — удерживайте для записи'));
}
function setupRecorder(){
  const control=$('#record');control.oncontextmenu=e=>e.preventDefault();let timer,startX=0,startY=0,started=false,pending=false,released=false;
  control.onpointerdown=e=>{if(state.recording)return;e.preventDefault();released=false;started=false;startX=e.clientX;startY=e.clientY;control.setPointerCapture(e.pointerId);timer=setTimeout(guard(async()=>{started=true;pending=true;await beginRecording();pending=false;if(released && state.recording)state.recording.locked=true;}),350);};
  control.onpointermove=e=>{if(!state.recording)return;if(startX-e.clientX>95){finishRecording(false);started=true;}else if(startY-e.clientY>65){state.recording.locked=true;$('#record-label').textContent=tr('Запись закреплена');state.recording.overlay?.classList.add('locked');}};
  control.onpointerup=()=>{clearTimeout(timer);released=true;if(!started)switchRecordMode(control);else if(!pending && state.recording&&!state.recording.locked)finishRecording(true);};
  control.onpointercancel=()=>{clearTimeout(timer);released=true;if(state.recording)finishRecording(false);};
}
async function beginRecording(){
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error(tr('Запись требует HTTPS и браузер с поддержкой MediaRecorder'));
  const round=state.mode==='round';const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:round?{width:{ideal:480},height:{ideal:480},aspectRatio:1,facingMode:'user'}:false});
  const types=round?['video/mp4;codecs=avc1,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm']:['audio/webm;codecs=opus','audio/mp4'];const type=types.find(t=>MediaRecorder.isTypeSupported(t));
  // Browsers default to 2.5+ Mbit/s; a round video is shown ~300 px wide and voice needs far less.
  const bitrate=round?{videoBitsPerSecond:700_000,audioBitsPerSecond:64_000}:{audioBitsPerSecond:32_000};
  let recorder;try{recorder=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),...bitrate});}catch(e){stream.getTracks().forEach(t=>t.stop());throw e;}
  const rec={recorder,stream,kind:state.mode,chunks:[],started:Date.now(),locked:false,chat:state.chat,send:false};state.recording=rec;
  const limit=state.user.vip?600:180;
  if(round){rec.overlay=document.createElement('div');rec.overlay.className='round-recorder';rec.overlay.setAttribute('role','dialog');rec.overlay.setAttribute('aria-label',tr('Запись видео-кружка'));rec.overlay.innerHTML=tx`<div class="round-stage"><video class="round-live" autoplay playsinline muted></video><svg class="round-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" pathLength="100"></circle><circle class="round-progress" cx="50" cy="50" r="48" pathLength="100"></circle></svg></div><div class="round-info"><span class="record-time">0:00</span><small id="record-label">Отпустите, чтобы отправить · Влево — отмена · Вверх — закрепить</small></div><div class="round-actions">${button('close',tr('Отменить запись'),'id="cancel-record"')}${button('lock',tr('Закрепить запись'),'id="lock-record"')}${button('send',tr('Отправить запись'),'id="send-record"')}</div>`;document.body.append(rec.overlay);document.body.classList.add('round-recording');rec.overlay.querySelector('.round-live').srcObject=stream;rec.onkey=e=>{if(e.key==='Escape')finishRecording(false);};addEventListener('keydown',rec.onkey);}
  else $('#record-area').innerHTML=tx`<div class="record-bar"><span class="dot"></span><span class="record-time">0:00</span><small id="record-label">Влево — отмена · Вверх — закрепить</small><span class="spacer"></span>${button('lock',tr('Закрепить запись'),'id="lock-record"')}${button('close',tr('Отменить запись'),'id="cancel-record"')}${button('send',tr('Отправить запись'),'id="send-record"')}</div>`;
  $('#cancel-record').onclick=()=>finishRecording(false);$('#send-record').onclick=()=>finishRecording(true);$('#lock-record').onclick=()=>{rec.locked=true;$('#record-label').textContent=tr('Запись закреплена');rec.overlay?.classList.add('locked');};
  recorder.ondataavailable=e=>{if(e.data.size)rec.chunks.push(e.data);};
  recorder.onstop=guard(async()=>{stream.getTracks().forEach(t=>t.stop());clearInterval(rec.timer);state.recording=null;$('#record-area').innerHTML='';rec.overlay?.remove();document.body.classList.remove('round-recording');if(rec.onkey)removeEventListener('keydown',rec.onkey);if(!rec.send)return;const blob=new Blob(rec.chunks,{type:recorder.mimeType});if(blob.size<100 || Date.now()-rec.started<350){toast(tr('Слишком короткая запись'));return;}toast(tr('Отправляем запись…'));const extension=recorder.mimeType.includes('mp4')?'mp4':'webm';const file=new File([blob],`${rec.kind}-${Date.now()}.${extension}`,{type:recorder.mimeType});const wave=rec.kind==='voice'?await waveformOf(blob):null;await queueOutgoing(rec.chat,{kind:rec.kind,...(wave?{wave}:{})},file);});
  recorder.start(1000);navigator.vibrate?.(20);rec.timer=setInterval(()=>{const seconds=Math.floor((Date.now()-rec.started)/1000);if($('.record-time'))$('.record-time').textContent=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;rec.overlay?.querySelector('.round-progress')?.style.setProperty('stroke-dashoffset',String(100-Math.min(100,(Date.now()-rec.started)/10/limit)));if(seconds>=limit)finishRecording(true);},250);
}
function finishRecording(send){const rec=state.recording;if(!rec||rec.recorder.state==='inactive')return;rec.send=send;rec.recorder.stop();}
function connectEvents(){state.events?.close();const events=new EventSource(accountURL('/api/events'));state.events=events;const ticket=accountEpoch();const listen=(name,fn)=>events.addEventListener(name,e=>{if(accountEpoch()===ticket)fn(e);});listen('profile-updated',()=>{refresh().then(()=>{renderMessages(false);const c=selected();if(c&&$('.conversation-title h3'))$('.conversation-title h3').innerHTML=esc(c.title)+' '+chatVipBadge(c);}).catch(()=>{});});listen('stories',()=>refreshStories().catch(()=>{}));listen('story-notification',()=>{toast(tr('Новое событие в историях'));refreshStories().catch(()=>{});});listen('poll',()=>toast(tr('Новый ответ на ваш опрос')));listen('miniapp',e=>{try{window.dispatchEvent(new CustomEvent('miniapp-event',{detail:JSON.parse(e.data)}));}catch{}});listen('settings',()=>{api('/me').then(r=>{state.settings=r.settings;state.user=r.user;refreshNav();state.halloween=r.halloween||state.halloween;state.newYear=r.newYear||state.newYear;applyTheme(state.settings);if(state.chat)applyChatWallpaper(state,state.chat);syncHalloween(state,saveSettings);syncNewYear(state,saveSettings);if(state.tab==='settings')settingsPage(state,saveSettings,()=>guard(()=>accountManager.logout())());}).catch(()=>{});});listen('family',()=>location.reload());// After a short drop (a proxy closing the stream, a network blip) the missed messages come from the
// sync cursor alone; the whole chat list and the open chat are fetched again only after a longer gap.
  let droppedAt=0;listen('ready',()=>{window.dispatchEvent(new CustomEvent('miniapp-resync'));const brief=droppedAt&&Date.now()-droppedAt<15000;droppedAt=0;if(brief)catchingUp++;const pulled=synchronizer?.pull().catch(()=>{});if(brief)Promise.resolve(pulled).finally(()=>catchingUp--);outbox?.flush();calls?.reconnect().catch(()=>{});setConnection(true);if(brief)return;refresh().catch(()=>{});if(state.chat)loadMessages(false).catch(()=>{});});events.onerror=()=>{if(!droppedAt)droppedAt=Date.now();setConnection(false);};
  listen('message',e=>{const data=JSON.parse(e.data);void (async()=>{
    const message=data.message?await openSealed(state.user.id,data.message):await api('/messages/'+encodeURIComponent(data.id));
    if(message.kind==='vip_gift'&&message.user_id!==state.user.id){
      api('/vip').then(v=>{if(ticket===accountEpoch())state.user.vip=v.active;}).catch(()=>{});
    }
    acceptMessages(message.chat_id,[message]);synchronizer?.write([message]).catch(()=>{});scheduleChatRefresh(message.chat_id);
    if(message.user_id!==state.user.id){
      // Reading also marks the message delivered, so the open chat sends one request, not two.
      if(state.chat===message.chat_id&&document.visibilityState==='visible')await api(`/chats/${message.chat_id}/read`,'POST',{message:message.id});
      else await api('/receipts','POST',{chat:message.chat_id,message:message.id});
      if(state.settings.notifications!==false&&!(state.settings.muted||[]).includes(message.chat_id)&&state.chat!==message.chat_id&&!document.hidden){const from=state.chats.find(c=>c.id===message.chat_id)?.title||message.name||message.username||'';toast(from?tr('Новое сообщение: ')+from:tr('Новое сообщение'));}
    }
  })().catch(()=>{});});
  listen('chat-deleted',e=>{const d=JSON.parse(e.data);messagesByChat.delete(d.chat);pageCache.delete('chat');state.chats=state.chats.filter(c=>c.id!==d.chat);if(state.chat===d.chat){state.chat=null;state.messages=[];empty();$('.shell')?.classList.remove('show-chat');}renderChats();});listen('chat-cleared',e=>{const d=JSON.parse(e.data);applyCleared(d.chat,d.clearedAt,d.hidden);});listen('draft',e=>{const d=JSON.parse(e.data),c=state.chats.find(x=>x.id===d.chat);if(!c)return;(String(d.body||'').startsWith('e2d1:')?openDraft(state.user.id,d.body):Promise.resolve(d.body)).then(body=>{c.draft=body?{body,updated:d.updated}:null;if(state.chat!==d.chat)renderChats();});});listen('refresh',e=>{let d={};try{d=JSON.parse(e.data)||{};}catch{}scheduleChatRefresh(typeof d.chat==='string'?d.chat:undefined,true);});
  listen('receipt',e=>{const data=JSON.parse(e.data);const member=state.chats.find(c=>c.id===data.chat)?.members.find(m=>m.user_id===data.user);if(member){if(data.read)member.read_at=Math.max(member.read_at||0,data.read);if(data.delivered)member.delivered_at=Math.max(member.delivered_at||0,data.delivered);}const messagesById=new Map(state.messages.map(m=>[m.id,m]));const people=(selected()?.members||[]).filter(p=>p.user_id!==state.user.id);document.querySelectorAll('.message.own').forEach(el=>{const m=messagesById.get(el.dataset.id);const marker=el.querySelector('.message-footer .tick');if(marker&&m&&!m.pending){const read=people.length&&people.every(p=>p.read_at>=m.created);const delivered=people.length&&people.every(p=>p.delivered_at>=m.created);const status=read?'read':delivered?'delivered':'sent';marker.innerHTML=tickSVG(status);marker.classList.toggle('read',!!read);marker.classList.toggle('ticks',!!read);marker.title=read?tr('Прочитано'):delivered?tr('Доставлено'):tr('Отправлено');m.status=status;}});renderChats();});
  listen('typing',e=>{const d=JSON.parse(e.data);if(d.user===state.user.id)return;const chat=state.chats.find(c=>c.id===d.chat);if(!chat)return;const label=chat.kind==='direct'?tr('печатает'):tx`${String(d.name||tr('Кто-то')).split(' ')[0]} печатает`;typingNow.set(d.chat,label+'…');clearTimeout(typingTimers.get(d.chat));typingTimers.set(d.chat,setTimeout(()=>{typingNow.delete(d.chat);renderChats();if(state.chat===d.chat)setStatus();},3000));renderChats();const target=$('#chat-status');if(state.chat===d.chat&&target)target.innerHTML=`<span class="typing-status">${esc(label)}<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span></span>`;});
  listen('mention',e=>{const d=JSON.parse(e.data);if(state.chat===d.chat)mentions?.add(d.message);else if(state.settings.notifications!==false&&!document.hidden)toast(tx`${d.from} упоминает вас${d.title?tr(' в «')+d.title+'»':''}`);scheduleChatRefresh(d.chat);});
  listen('comment',e=>{const d=JSON.parse(e.data);if(!document.hidden)toast(tx`${d.from} прокомментировал вашу публикацию`);});
  listen('views',e=>{const d=JSON.parse(e.data);if(!d?.chat||!Array.isArray(d.views))return;const list=d.chat===state.chat?state.messages:messagesByChat.get(d.chat);applyViewCounts(d.chat,d.views,list||[]);});
  listen('topics',e=>{const d=JSON.parse(e.data);if(state.chat===d.chat&&$('.topics-view'))openTopics(d.chat).catch(()=>{});});
  listen('call',e=>{const data=JSON.parse(e.data);calls.event(data);if(['ended','declined','missed'].includes(data.state))afterCall();});listen('signal',e=>calls.signal(JSON.parse(e.data)));
  listen('password-recovery',()=>showPendingRecovery().catch(()=>{}));
}
async function openNotificationLink(href){
 const url=new URL(href,location.origin);if(url.origin!==location.origin)return;
 const link=new URLSearchParams(url.hash.slice(1));
 if(link.get('qr-login')){history.replaceState(null,'',location.pathname+location.search);await approveDevice(link.get('qr-login'),link.get('k'),state.user.id);return;}
 if(link.get('tab')==='ai'){history.replaceState(null,'',location.pathname+location.search);await navigate('ai');return;}
 if(link.get('cypher-link')){history.replaceState(null,'',location.pathname+location.search);await approveCypher(link.get('cypher-link'));return;}
 if(link.get('share-text')!==null){history.replaceState(null,'',location.pathname+location.search);shareIntoChat(link.get('share-text'));return;}
 if(link.get('e2e-transfer')){history.replaceState(null,'',location.pathname+location.search);await sendTransfer(state,link.get('e2e-transfer'),link.get('k'));return;}
 if(link.get('account')&&link.get('account')!==state.user.id){await accountManager.switchTo(link.get('account'));}
 if(link.get('story')){
   const story=await api('/stories/'+encodeURIComponent(link.get('story')));
   history.replaceState(null,'',location.pathname+location.search);
   showStories([story]);return;
 }
 if(await growthLink(link))return;
 const uname=link.get('username')||(url.hash.startsWith('#@')?decodeURIComponent(url.hash.slice(2)):null);
 if(uname){history.replaceState(null,'',location.pathname+location.search);await openUsername(uname);return;}
 if(link.get('community')){const cid=link.get('community'),invite=link.get('invite'),c=await api('/communities/'+encodeURIComponent(cid)+'?invite='+encodeURIComponent(invite||''));if(c.subscribed){await refresh();await openChat(cid);return;}modal(c.title,tx`<p>${peopleCount(c.count,c.kind==='channel')}</p><button class="primary" id="join-community">Присоединиться</button>`);$('#join-community').onclick=guard(async()=>{await api('/communities/'+cid+'/join','POST',{invite});$('#modal').close();await refresh();await openChat(cid);});return;}
 const chat=link.get('chat');if(!chat)return;
 await refresh();if(state.tab!=='chat')await navigate('chat');await openChat(chat);
 if(link.get('call')){
  const active=await api('/calls/active');const call=active.find(c=>c.id===link.get('call'));
  if(call){await calls.event(call);if(link.get('answer')==='1')$('#accept-call')?.click();}else toast(tr('Этот звонок уже завершён'));
  return;
 }
 const key=link.get('message');if(!key)return;
 if(!state.messages.some(m=>m.id===key)){const m=await api('/messages/'+encodeURIComponent(key));if(m.chat_id===state.chat){acceptMessages(m.chat_id,[m]);}}
 const target=document.querySelector('[data-id="'+CSS.escape(key)+'"]');target?.scrollIntoView({block:'center'});
}
// The history key is created (or checked) at start, and recent history is wrapped for transfer
// in the background at most once a day, so a new phone can read messages from today.
function scheduleHistory(user){
 historyKey(user).then(h=>{
  if(!h)return;
  const key='accounts/'+user+'/history-prepared';let last=0;try{last=Number(localStorage.getItem(key)||0);}catch{}
  // Grants must exist before another phone asks for a transfer, including messages from today.
  if(Date.now()-last<86400000)return;
  setTimeout(()=>{if(state.user?.id!==user)return;prepareHistory(user).then(()=>{try{localStorage.setItem(key,String(Date.now()));}catch{}}).catch(()=>{});},8000);
 }).catch(()=>{});
}
function renderHistoryBanner(){
  const bar=$('#history-bar');if(!bar)return;
  const locked=state.messages.some(m=>m.e2e&&(m.e2eState==='locked'||m.e2eState==='unavailable'));
  if(!locked){bar.innerHTML='';return;}
  bar.innerHTML=tx`<button type="button" class="history-lock-bar" id="history-lock-bar">${icon('lock')}<span><b>Часть сообщений недоступна на этом устройстве</b><small>Safari и приложение с экрана «Домой» хранят разные ключи. Перенесите историю с устройства, где переписка открывается.</small></span></button>`;
  $('#history-lock-bar').onclick=guard(()=>historyPage(state));
}
window.addEventListener('folders-changed',()=>renderChats());
window.addEventListener('e2e-history',e=>{if(e.detail?.user!==state.user?.id)return;messagesByChat.clear();refresh().catch(()=>{});if(state.chat)loadMessages(false).catch(()=>{});});
let notificationLinksReady=false;
function setupNotificationLinks(){if(notificationLinksReady)return;notificationLinksReady=true;
 if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{
  if(e.data?.type==='notification-open')openNotificationLink(e.data.url).catch(err=>toast(err.message));
 });
 window.addEventListener('hashchange',()=>openNotificationLink(location.href).catch(err=>toast(err.message)));
}
window.addEventListener('profile-saved',()=>guard(async()=>{const r=await api('/me');state.user=r.user;document.querySelectorAll('.account').forEach(el=>el.innerHTML=avatar(state.user.name,state.user.avatar));await refresh();pageCache.delete('settings');if(state.tab==='settings')settingsPage(state,saveSettings,()=>guard(()=>accountManager.logout())());})());
function blockedScreen(message){
  applyTheme({theme:'Emerald'});
  app.innerHTML=tx`<main class="auth blocked-screen"><section class="blocked-card glass"><div class="blocked-icon">${icon('shield-alert')}</div><h1>Аккаунт заблокирован</h1><p>${esc(message||tr('Доступ к этому аккаунту ограничен администратором Cipherion.'))}</p></section><div class="blocked-actions"><button class="secondary" id="blocked-logout">${icon('logout')} Выйти</button></div></main>`;
  $('#blocked-logout').onclick=guard(async()=>{try{await api('/logout','POST',{});}finally{location.reload();}});
}
async function boot(){
  // The chat list is requested together with the profile instead of after it: one round trip less before the app appears.
  const head=early&&early.epoch===accountEpoch()?early:null;early=null;
  prefetchedChats=head?.chats||api('/chats');prefetchedChats.catch(()=>{});let result;try{result=await (head?.me||api('/me'));}catch(e){if(e.status===403&&e.need==='blocked'){blockedScreen(e.message);return;}throw e;}state.user=result.user;state.settings=result.settings;state.family=result.family;state.rtcDebug=result.rtcDebug===true;state.halloween=result.halloween||null;state.newYear=result.newYear||null;applyTheme(state.settings);{const before=language();syncLanguageFromSettings(state.settings,state.user.id);if(language()!==before){location.reload();return;}}if(result.family&&!result.family.linked){app.innerHTML=tr('<main class="auth"><section class="auth-card glass"><h1>Привяжите родителя</h1><p>Детский аккаунт создан. До привязки обычные функции закрыты.</p><button class="primary" id="pending-family">Получить код для родителя</button><button class="secondary" id="pending-refresh">Проверить привязку</button><button class="secondary" id="pending-logout">Выйти</button></section></main>');$('#pending-family').onclick=guard(()=>familyPage(state));$('#pending-refresh').onclick=()=>location.reload();$('#pending-logout').onclick=guard(async()=>{await api('/logout','POST',{});location.reload();});return;}try{await refresh();}catch(e){if(!result.family)throw e;toast(e.message);}bootStarted=true;
  if(shownAccount===state.user.id){const me=avatar(state.user.name,state.user.avatar);document.querySelectorAll('.account').forEach(el=>el.innerHTML=me);refreshNav();}else shell();shownAccount=null;syncHalloween(state,saveSettings);syncNewYear(state,saveSettings);if(!state.user.guest){maybeWhatsNew(state,saveSettings);maybeNewYearNews(state,saveSettings);}synchronizer=createSync(state.user.id,rows=>{for(const chat of new Set(rows.map(m=>m.chat_id))){if(messagesByChat.has(chat)||state.chat===chat)acceptMessages(chat,rows.filter(m=>m.chat_id===chat));if(catchingUp)scheduleChatRefresh(chat);}});ensureDevice(state.user.id).then(()=>scheduleHistory(state.user.id)).catch(()=>{});outbox=createOutbox(state.user.id,outboxChanged,async(chat,text,file,extra)=>{const envelope=await seal(state.user.id,chat,text,file,extra);return envelope&&{e2e:envelope,emoji:emojiKeys(text)};},chat=>canSeal(state.user.id,chat));onPreviewsReady(()=>{if(state.chat)renderMessages(false);});await outbox.list();state.sendSticker=async(sticker)=>queueOutgoing(state.chat,{sticker});state.openSaved=openSaved;state.openBotChat=async(id,fresh)=>{await refresh();if(state.tab!=='chat')await navigate('chat');await openChat(id,fresh);};state.saveSettings=saveSettings;state.openChatAt=(id,message)=>message?openChatAt(id,message):state.openBotChat(id);state.joinRoom=c=>joinRoom(c);preparePush().catch(()=>{});calls=createCalls(state,result.iceServers);connectEvents();configureProfiles({state,save:saveSettings,refresh,openChat,call:(chat,video)=>startCall(chat,video)});setVipPageOpener(()=>asSheet(()=>vipPage(state,saveSettings)));initStories(state,openChat,refresh);initRoundVideos({canOpen:()=>!state.selection});initGrowth({state,refresh,openChat,save:saveSettings,startCall:(chatId,video)=>startCall(state.chats.find(c=>c.id===chatId),video)});setupNotificationLinks();connectBackgroundAccounts().catch(()=>{});const link=new URLSearchParams(location.hash.slice(1));const quietStart=!!location.hash;openNotificationLink(location.href).catch(e=>toast(e.message)).finally(()=>growthAfterBoot({quiet:quietStart}).catch(()=>{}));setTimeout(()=>{if(!location.hash)promptNotifications().catch(()=>{});},1800);setTimeout(()=>{showPendingRecovery().then(()=>promptRecoveryEmail(state.user)).catch(()=>{});},2400);if(link.get('profile'))extendedProfile(link.get('profile')).catch(e=>toast(e.message));}
// Coming back to the screen. A phone freezes a background app and its live connection may be
// silently dead, so after a pause the connection is reopened at once instead of after the browser's
// own retry; its "ready" event then catches up on everything missed.
let hiddenAt=0,updateReady=false;
const canRestart=()=>!calls?.busy()&&!state.recording;
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){hiddenAt=Date.now();return;}
  const away=hiddenAt?Date.now()-hiddenAt:0;hiddenAt=0;
  // A new version waits for a long pause: the app then starts it at once from the saved chats.
  if(updateReady&&away>=600000&&canRestart()){location.reload();return;}
  if(away>=300000)navigator.serviceWorker?.controller?.postMessage({type:'check-update'});
  // During a call the stream is reopened only if it really closed: a reconnect restarts the call's links.
  if(state.events&&bootStarted&&(state.events.readyState===2||away>=20000&&canRestart())){connectEvents();return;}
  if(state.chat)loadMessages(false).catch(()=>{});
});
window.addEventListener('online',()=>{if(state.events&&bootStarted&&state.events.readyState!==1)connectEvents();});
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='app-updated')updateReady=true;});
window.addEventListener('beforeunload',()=>{state.recording?.stream.getTracks().forEach(t=>t.stop());});
// The account opened last time starts loading at once, together with the account list. If the list
// picks another account, switching aborts these requests and boot() asks again. Its saved chat list
// is drawn right away and refreshed when the server answers.
let early=null,shownAccount=null,bootStarted=false;
try{const remembered=localStorage.getItem('cipherion-active-account');if(remembered){setActiveAccount(remembered);early={epoch:accountEpoch(),me:api('/me'),chats:api('/chats')};early.me.catch(()=>{});early.chats.catch(()=>{});
  const snap=readSnapshot(remembered);if(snap){Object.assign(state,{user:snap.user,settings:snap.settings||{},halloween:snap.halloween||null,newYear:snap.newYear||null,chats:snap.chats});applyTheme(state.settings);shell();setConnection(false);shownAccount=remembered;let finish;bootDone=new Promise(r=>finish=r);bootDone.finish=finish;const launch=document.getElementById('launch');if(launch){launch.dataset.quick='1';launch.remove();}}}}catch{shownAccount=null;}
// The passcode screen covers the app before anything is drawn. Forgetting the code signs every
// account out of this device.
initPasscode(async()=>{for(let i=0;i<10;i++){const list=await accountManager.refresh().catch(()=>[]);if(!list.length)break;await accountManager.logout().catch(()=>{});}try{indexedDB.deleteDatabase('cipherion-e2e');}catch{}try{for(const key of Object.keys(localStorage))if(key.startsWith('cipherion-e2e-pub:'))localStorage.removeItem(key);}catch{}location.reload();});
function start(){
  accountManager.initialize().then(async id=>{if(shownAccount&&id!==shownAccount){shownAccount=null;await resetAccount();}return id?boot():auth();}).catch(error=>{
    if(error.status===401){shownAccount=null;resetAccount().finally(auth);return;}
    // Offline with a saved list: keep showing it and try again when the connection returns.
    if(shownAccount&&!bootStarted&&$('.shell')){setConnection(false);toast(tr('Нет соединения — показаны сохранённые чаты'));const again=()=>{window.removeEventListener('online',again);clearTimeout(timer);start();},timer=setTimeout(again,8000);window.addEventListener('online',again);return;}
    app.innerHTML=tr('<main class="auth"><section class="auth-card glass"><img src="/brand/icon-192-1f66c49421df.png" width="100" alt="Cipherion"><h2>Не удалось подключиться</h2><p>Проверьте соединение и повторите попытку.</p><button class="primary" id="retry-boot">Повторить</button></section></main>');$('#retry-boot').onclick=()=>location.reload();
  }).finally(()=>{document.getElementById('launch')?.remove();if(!shownAccount||bootStarted)bootDone.finish?.();});
}
start();





// A tap on @username in a message opens the chat with that person or bot, or the public channel/group.
async function openUsername(name){const r=await api('/resolve?username='+encodeURIComponent(name));if($('#modal').open)$('#modal').close();
  if(r.type==='public'){await openPublic(r.slug);return;}
  if(r.self){await openSaved();return;}
  const c=await api('/chats','POST',{users:[r.id]});await refresh();if(state.tab!=='chat')await navigate('chat');await openChat(c.id);}
document.addEventListener('click',e=>{const m=e.target.closest?.('.mention[data-mention]');if(!m||m.closest('#composer')||state.selection||!state.user)return;e.preventDefault();e.stopPropagation();openUsername(m.dataset.mention).catch(error=>toast(error.message));},true);
document.addEventListener('click',guard(async e=>{const el=e.target.closest('[data-open-profile]');if(el){e.preventDefault();e.stopPropagation();await extendedProfile(el.dataset.openProfile);}}));
// New stories from contacts are not pushed live: poll rarely, and catch up when the app is reopened.
// New stories of other people are not pushed, so an open app checks for them now and then. Each check is
// an empty 304 when nothing changed; coming back to the app checks at most once in half a minute.
let storiesCheckedAt=0;const checkStories=(gap)=>{if(document.hidden||!state.user||Date.now()-storiesCheckedAt<gap)return;storiesCheckedAt=Date.now();refreshStories().catch(()=>{});};
setInterval(()=>checkStories(240000),300000);
document.addEventListener('visibilitychange',()=>checkStories(30000));
async function newContact(){modal(tr('Новый контакт'),tr('<form id="find-contact" class="row"><input name="q" required placeholder="Username"><button class="primary">Найти</button></form><div id="new-contact-results"></div>'));$('#find-contact').onsubmit=guard(async e=>{e.preventDefault();const users=await api('/users?q='+encodeURIComponent(new FormData(e.currentTarget).get('q')));$('#new-contact-results').innerHTML=users.map(u=>tx`<div class="person"><button class="profile-name" data-open-profile="${u.id}">${esc(u.name)} @${esc(u.username)}</button><button class="chip" data-save-contact="${u.id}">Добавить</button></div>`).join('')||tx`<p>Пользователь не найден. Пригласите друга — после регистрации вы сразу окажетесь в контактах.</p>${inviteCTA(tr('Пригласить друга'))}`;document.querySelectorAll('[data-save-contact]').forEach(b=>b.onclick=guard(async()=>{await api('/contacts','POST',{target:b.dataset.saveContact});toast(tr('Контакт добавлен'));b.disabled=true;}));});}




