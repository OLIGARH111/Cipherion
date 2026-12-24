// Growth in the client: invite links and rewards, the first-run tour, achievements, public channels,
// the catalog in search and guest calls by link. The server decides everything that matters
// (who invited whom, rewards, what is public); this module only shows it.
import {t as tr,tx} from './i18n.js';
import {api,esc,modal,toast,guard,$,icon,avatar,upload,peopleCount,asSheet,verifiedBadge} from './ui.js';
import {prepareAvatar} from './media-compress.js';

let ctx=null;
const plural=(n,one,few,many)=>{const m=n%10,h=n%100;return m===1&&h!==11?one:m>=2&&m<=4&&(h<12||h>14)?few:many;};
const friendsWord=n=>n+' '+plural(n,tr('друг'),tr('друга'),tr('друзей'));
async function copy(text,button){try{await navigator.clipboard.writeText(text);if(button)button.textContent=tr('Скопировано');else toast(tr('Ссылка скопирована'));}catch{toast(tr('Выделите ссылку и скопируйте вручную'));}}
async function share(link,text){
  if(navigator.share){try{await navigator.share({title:'Cipherion',text,url:link});return;}catch(e){if(e.name==='AbortError')return;}}
  await copy(link);
}
const inviteText=name=>tx`${name?name+tr(' зовёт'):tr('Зову')} тебя в Cipherion — мессенджер с шифрованием и без номера телефона. Переходи по ссылке, чат со мной откроется сразу:`;

// ---------- Invite dialog ----------
export function rewardsHTML(g){
  const next=g.next?`<p class="growth-next">${g.next.left?tx`Ещё ${friendsWord(g.next.left)} — и вы получите <b>${esc(g.next.title)}</b>.`:tx`Награда «${esc(g.next.title)}» уже в пути.`}</p>`:tr('<p class="growth-next">Все награды получены. Спасибо, что зовёте друзей! 💚</p>');
  const goal=g.next?.friends||g.active||1,progress=Math.min(100,Math.round(g.active/goal*100));
  return tx`<div class="growth-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${g.active}" aria-label="Активные друзья"><span style="width:${progress}%"></span></div>${next}<ol class="growth-milestones">${g.milestones.map(m=>`<li class="${m.reached?'done':''}"><span class="growth-dot">${m.reached?'✓':m.friends}</span><span><b>${esc(m.title)}</b><small>${friendsWord(m.friends)}</small></span></li>`).join('')}</ol><p class="note">Друг считается активным через ${g.rule.hours} ч после регистрации, когда отправит ${g.rule.messages} сообщений.</p>`;
}
export async function inviteDialog(){
  const g=await api('/growth/me');
  modal(tr('Пригласить друзей'),tx`<div class="growth-invite"><div class="growth-hero">${icon('people')}<h3>Друг сразу попадёт в чат с вами</h3><p>Отправьте личную ссылку. После регистрации вы окажетесь в контактах друг у друга, а за активных друзей Cipherion дарит награды.</p></div>
  ${g.season?tr('<p class="growth-season">🎄 Позовите друзей к Новому году: первый активный друг откроет эксклюзивный набор стикеров «Друзья».</p>'):''}
  <div class="growth-link"><input readonly value="${esc(g.link)}" aria-label="Ваша ссылка-приглашение" id="growth-link"><button class="primary" id="growth-share">${icon('share')} Поделиться</button></div>
  <div class="row-actions"><button class="secondary" id="growth-copy">${icon('copy')} Скопировать</button><button class="secondary" id="growth-qr">${icon('qr')} QR-код</button><button class="secondary" id="growth-reset" title="Старая ссылка перестанет работать">Новая ссылка</button></div>
  <h3>Награды · активных друзей: ${g.active}</h3>${rewardsHTML(g)}
  ${g.friends.length?tx`<h3>По вашей ссылке</h3><div class="growth-friends">${g.friends.map(f=>`<div class="person">${avatar(f.name,'')}<span><b>${esc(f.name)}</b><small>${f.active?tr('активен(на) ✓'):tr('ещё осваивается')}${f.source==='call'?tr(' · пришёл(ла) после звонка'):''}</small></span></div>`).join('')}</div>`:''}
  <h3>Ссылка-звонок</h3><p class="note">Любой человек позвонит вам из браузера без регистрации. После звонка ему предложат создать аккаунт — и он тоже станет вашим приглашённым другом.</p><div id="growth-call"></div></div>`);
  const link=g.link;
  $('#growth-share').onclick=guard(()=>share(link,inviteText(ctx.state.user.name)));
  $('#growth-copy').onclick=e=>copy(link,e.currentTarget);
  $('#growth-link').onclick=e=>e.currentTarget.select();
  $('#growth-qr').onclick=guard(async()=>{const {qrSVG}=await import('./qr.js').catch(()=>({}));if(!qrSVG){await copy(link);return;}modal(tr('QR-код приглашения'),tx`<div class="growth-qr">${qrSVG(link)}</div><p class="note">Друг наводит камеру телефона — и попадает на страницу приглашения.</p><button class="secondary" id="growth-back">Назад</button>`);$('#growth-back').onclick=guard(inviteDialog);});
  $('#growth-reset').onclick=guard(async()=>{if(!confirm(tr('Создать новую ссылку? Старая перестанет работать.')))return;await api('/growth/invite/reset','POST',{});await inviteDialog();toast(tr('Ссылка обновлена'));});
  renderCallLink(g.callLink);
}
function renderCallLink(link){
  const box=$('#growth-call');if(!box)return;
  box.innerHTML=link?tx`<div class="growth-link"><input readonly value="${esc(link)}" aria-label="Ссылка-звонок"><button class="primary" id="call-share">${icon('share')} Поделиться</button></div><div class="row-actions"><button class="secondary" id="call-rotate">Новая ссылка</button><button class="secondary danger" id="call-off">Отключить</button></div>`:tx`<button class="secondary" id="call-on">${icon('phone')} Создать ссылку-звонок</button>`;
  if(link){
    $('#call-share').onclick=guard(()=>share(link,tr('Позвони мне в Cipherion прямо из браузера, без регистрации:')));
    $('#call-rotate').onclick=guard(async()=>{const r=await api('/growth/call-link','POST',{rotate:true});renderCallLink(r.link);toast(tr('Старая ссылка больше не работает'));});
    $('#call-off').onclick=guard(async()=>{await api('/growth/call-link','DELETE',{});renderCallLink(null);});
  }else $('#call-on').onclick=guard(async()=>{const r=await api('/growth/call-link','POST',{});renderCallLink(r.link);});
}

// ---------- Achievements ----------
export async function achievementsDialog(){
  const list=await api('/growth/achievements'),got=list.filter(a=>a.earned).length;
  modal(tr('Достижения'),tx`<p class="note">Получено ${got} из ${list.length}. Достижения видите только вы.</p><div class="growth-badges">${list.map(a=>`<div class="growth-badge${a.earned?' earned':''}${a.fresh?' fresh':''}"><span class="growth-badge-icon" aria-hidden="true">${a.icon}</span><b>${esc(a.title)}</b><small>${esc(a.detail)}</small>${a.earned?`<time>${new Date(a.at).toLocaleDateString('ru')}</time>`:''}</div>`).join('')}</div>`,true);
  if(list.some(a=>a.fresh))api('/growth/achievements/seen','POST',{}).catch(()=>{});
}
async function announceAchievements(){
  const list=await api('/growth/achievements'),fresh=list.filter(a=>a.fresh);
  if(!fresh.length)return;
  const first=fresh[0];
  toast(tx`${first.icon} Новое достижение: «${first.title}»${fresh.length>1?tx` и ещё ${fresh.length-1}`:''}`);
  api('/growth/achievements/seen','POST',{}).catch(()=>{});
}

// ---------- Public channels: catalog, preview, settings ----------
export const publicItemHTML=c=>`<button class="chat-item" data-public="${esc(c.slug)}">${avatar(c.title,'')}<span class="chat-info"><span class="chat-line"><strong class="chat-title"><span class="chat-name">${esc(c.title)}</span>${verifiedBadge({verified:c.verified===true,chat:c.kind})}</strong></span><span class="chat-line"><span class="chat-preview">${c.kind==='channel'?tr('Канал'):tr('Группа')} · ${esc(peopleCount(c.count,c.kind==='channel'))}${c.about?' · '+esc(c.about):''}</span></span></span></button>`;
export async function searchCatalog(q){return api('/growth/catalog?q='+encodeURIComponent(q||''));}
export async function openPublic(slug){
  const c=await api('/growth/c/'+encodeURIComponent(slug));
  if(c.joined){await ctx.refresh();await ctx.openChat(c.chat);return;}
  modal(c.title,tx`<div class="row">${avatar(c.title,'','large')}<div><h2>${esc(c.title)}${verifiedBadge({verified:c.verified===true,chat:c.kind})}</h2><small>${c.kind==='channel'?tr('Канал'):tr('Группа')} · ${esc(peopleCount(c.count,c.kind==='channel'))}</small></div></div>${c.about?`<p>${esc(c.about)}</p>`:''}<button class="primary" id="public-join">${c.kind==='channel'?tr('Подписаться'):tr('Вступить')}</button><a class="secondary button-link" href="/c/${esc(c.slug)}" target="_blank" rel="noopener">Открыть страницу в браузере</a>`);
  $('#public-join').onclick=guard(async()=>{const chat=await api('/growth/c/'+encodeURIComponent(slug)+'/join','POST',{});$('#modal').close();await ctx.refresh();await ctx.openChat(chat.id);toast(c.kind==='channel'?tr('Вы подписались'):tr('Вы в группе'));});
}
// Owner settings: a public address /c/<slug>, a short description and listing in the catalog.
export async function publicCommunityDialog(chat){
  const p=await api('/growth/public/'+encodeURIComponent(chat.id)),what=chat.kind==='channel'?tr('канал'):tr('группу');
  modal(tr('Публичная страница'),tx`<p class="note">Публичный ${chat.kind==='channel'?tr('канал читают'):tr('группу видят')} без регистрации по адресу вида <b>/c/имя</b>, его находят поисковики и каталог. Вступить можно в один клик.${chat.kind==='group'?tr(' Переписка зашифрованной группы на странице не показывается.'):''}</p>
  <form id="public-form" class="stack"><label class="field">Username — обязателен для публичного ${chat.kind==='channel'?tr('канала'):tr('чата')}<input name="slug" required pattern="@?[a-zA-Z][a-zA-Z0-9_]{4,31}" maxlength="33" value="${esc(p?.slug||'')}" placeholder="moy_kanal" autocapitalize="off" spellcheck="false"></label><label class="field">Описание<textarea name="about" maxlength="300" rows="3" placeholder="О чём этот ${chat.kind==='channel'?tr('канал'):tr('чат')}">${esc(p?.about||'')}</textarea></label><label class="check-row"><input type="checkbox" name="listed" ${p?.listed===false?'':'checked'}> Показывать в каталоге и поиске</label><div role="alert" class="form-error"></div><button class="primary">${p?tr('Сохранить'):tr('Сделать публичным')}</button></form>
  ${p?tx`<div class="growth-link"><input readonly value="${esc(p.link)}" aria-label="Публичная ссылка"><button class="secondary" id="public-copy">${icon('copy')}</button></div><button class="secondary danger" id="public-off">Сделать ${esc(what)} закрытым</button>`:''}`);
  $('#public-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,err=form.querySelector('[role="alert"]');err.textContent='';try{const r=await api('/growth/public/'+encodeURIComponent(chat.id),'POST',{slug:form.elements.slug.value.trim().replace(/^@/,'').toLowerCase(),about:form.elements.about.value,listed:form.elements.listed.checked});toast(tr('Публичная страница готова'));await publicCommunityDialog(chat);await copy(r.link);}catch(error){err.textContent=error.message;}};
  if($('#public-copy'))$('#public-copy').onclick=e=>copy(p.link,e.currentTarget);
  if($('#public-off'))$('#public-off').onclick=guard(async()=>{await api('/growth/public/'+encodeURIComponent(chat.id),'POST',{enabled:false});$('#modal').close();toast(tr('Страница закрыта'));});
}

// ---------- First run: photo, friends, channels ----------
async function onboarding(g){
  const state=ctx.state;let step=0;
  const finish=async()=>{state.settings.onboarded=true;try{await ctx.save();}catch{}$('#modal').close();if(g.welcomeChat){await ctx.refresh();await ctx.openChat(g.welcomeChat);}};
  const draw=async()=>{
    const dots=`<div class="growth-dots" aria-hidden="true">${[0,1,2].map(i=>`<span class="${i===step?'on':''}"></span>`).join('')}</div>`;
    if(step===0){
      modal(tr('Добро пожаловать!'),tx`${dots}<div class="growth-step"><div class="growth-avatar">${avatar(state.user.name,state.user.avatar,'large')}</div><h3>Добавьте фото профиля</h3><p>Так друзья сразу узнают вас в списке чатов.</p><button class="primary" id="ob-photo">${icon('image')} Выбрать фото</button><button class="secondary" id="ob-next">${state.user.avatar?tr('Дальше'):tr('Пропустить')}</button></div>`);
      $('#ob-photo').onclick=()=>{const input=document.createElement('input');input.type='file';input.accept='image/png,image/jpeg,image/webp,image/gif';input.onchange=guard(async()=>{const file=input.files[0];if(!file)return;const media=await upload(await prepareAvatar(file));await api('/me','PATCH',{avatar:media.id});state.user.avatar=media.id;window.dispatchEvent(new Event('profile-saved'));step=1;await draw();});input.click();};
    }else if(step===1){
      modal(tr('Позовите друзей'),tx`${dots}<div class="growth-step">${g.invitedBy?tx`<p class="growth-season">💬 ${esc(g.invitedBy.name)} уже ждёт вас — чат откроется в конце.</p>`:''}<h3>Общаться веселее вместе</h3><p>Отправьте ссылку — друг попадёт в чат с вами сразу после регистрации. За активных друзей — стикеры и Cipherion VIP.</p><div class="growth-link"><input readonly value="${esc(g.link)}" aria-label="Ваша ссылка-приглашение"><button class="primary" id="ob-share">${icon('share')} Отправить</button></div><button class="secondary" id="ob-next">Дальше</button></div>`);
      $('#ob-share').onclick=guard(()=>share(g.link,inviteText(state.user.name)));
    }else{
      const list=await searchCatalog('').catch(()=>[]);
      modal(tr('Интересные каналы'),tx`${dots}<div class="growth-step"><h3>Подпишитесь на каналы</h3><p>${list.length?tr('Новости, юмор и полезное — выберите, что нравится.'):tr('Каналы появятся здесь, как только авторы откроют их. А пока загляните в чат «Cipherion» — там новости обновлений.')}</p><div class="growth-catalog">${list.slice(0,6).map(c=>`<div class="person">${avatar(c.title,'')}<span><b>${esc(c.title)}</b><small>${esc(peopleCount(c.count,c.kind==='channel'))}</small></span><button class="chip" data-ob-join="${esc(c.slug)}">${c.kind==='channel'?tr('Подписаться'):tr('Вступить')}</button></div>`).join('')}</div><button class="primary" id="ob-next">Начать общение</button></div>`);
      document.querySelectorAll('[data-ob-join]').forEach(b=>b.onclick=guard(async()=>{await api('/growth/c/'+encodeURIComponent(b.dataset.obJoin)+'/join','POST',{});b.textContent='✓';b.disabled=true;}));
    }
    $('#ob-next').onclick=guard(async()=>{if(step<2){step++;await draw();}else await finish();});
    // Closing the window counts as "seen": the tour is not forced on anyone twice.
    $('#modal').addEventListener('close',()=>{if(!state.settings.onboarded){state.settings.onboarded=true;ctx.save().catch(()=>{});}},{once:true});
  };
  await draw();
}

// ---------- Guests (call link) ----------
function guestBanner(g){
  if($('.guest-banner'))return;
  const bar=document.createElement('div');bar.className='guest-banner glass';
  bar.innerHTML=tx`<span>${icon('user')} Вы гость. Создайте аккаунт, чтобы сохранить переписку и звонить снова.</span><button class="primary" id="guest-upgrade">Создать аккаунт</button>`;
  document.body.append(bar);$('#guest-upgrade').onclick=()=>upgradeDialog();
}
function upgradeDialog(){
  const state=ctx.state;
  modal(tr('Сохраните аккаунт'),tx`<p>Придумайте username и пароль — переписка и контакт останутся с вами, а войти можно будет с любого устройства.</p><form id="guest-form" class="stack"><label class="field">Имя<input name="name" value="${esc(state.user.name)}" maxlength="80" required></label><label class="field">Username<input name="username" required minlength="5" maxlength="32" pattern="[a-zA-Z0-9_]{5,32}" autocomplete="username" autocapitalize="off"></label><label class="field">Пароль<input name="password" type="password" required minlength="10" maxlength="256" autocomplete="new-password"></label><div role="alert" class="form-error"></div><button class="primary">Создать аккаунт</button></form>`);
  $('#guest-form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,err=f.querySelector('[role="alert"]');err.textContent='';try{const r=await api('/growth/guest/upgrade','POST',{name:f.elements.name.value,username:f.elements.username.value,password:f.elements.password.value});state.user={...state.user,...r.user,guest:false};$('.guest-banner')?.remove();$('#modal').close();toast(tr('Аккаунт создан. Добро пожаловать в Cipherion!'));window.dispatchEvent(new Event('profile-saved'));}catch(error){err.textContent=error.message;}};
}
async function guestMode(g){
  guestBanner(g);
  const chat=g.guestChat?{id:g.guestChat}:null;
  if(chat){await ctx.refresh();await ctx.openChat(chat.id);}
  const pending=sessionStorage.getItem('cipherion-guest-call');sessionStorage.removeItem('cipherion-guest-call');
  // The call window asks for confirmation itself, which also gives the browser a user gesture for the microphone.
  if(pending&&chat)await ctx.startCall(chat.id,pending==='video');
}
// Shown after a guest's call ends: the moment they are most likely to keep the account.
let offered=false;
export function afterCall(){if(ctx?.state.user?.guest&&!offered){offered=true;setTimeout(()=>upgradeDialog(),600);}}

// ---------- Auth screen: invitation banner and the guest call form ----------
export async function authGrowth(mount,{done}){
  const link=new URLSearchParams(location.hash.slice(1)),code=link.get('guest-call');
  if(code){
    let host;try{host=(await api('/growth/call?code='+encodeURIComponent(code))).host;}catch(e){toast(e.message);return false;}
    mount.innerHTML=tx`<section class="auth-card glass growth-guest"><span class="eyebrow">ЗВОНОК БЕЗ РЕГИСТРАЦИИ</span>${avatar(host.name,'','large')}<h2>Позвонить: ${esc(host.name)}</h2><p>Представьтесь — ${esc(host.name)} увидит ваше имя. Аккаунт можно создать после звонка.</p><form id="guest-call-form" class="stack"><label class="field">Ваше имя<input name="name" required minlength="2" maxlength="40" autocomplete="name"></label><div class="row-actions"><button class="primary" name="mode" value="audio">${icon('phone')} Аудио</button><button class="primary" name="mode" value="video">${icon('video')} Видео</button></div><div role="alert" class="form-error"></div></form><button class="secondary" id="guest-have">У меня есть аккаунт</button></section>`;
    $('#guest-call-form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,err=f.querySelector('[role="alert"]');err.textContent='';try{const r=await api('/growth/guest','POST',{code,name:f.elements.name.value});sessionStorage.setItem('cipherion-guest-call',e.submitter?.value==='video'?'video':'audio');history.replaceState(null,'',location.pathname+location.search);await done(r);}catch(error){err.textContent=error.message;}};
    // Signing in keeps the hash, so the call link opens the chat with the host after login.
    $('#guest-have').onclick=()=>{location.hash='call-link='+encodeURIComponent(code);location.reload();};
    return true;
  }
  try{
    const {inviter}=await api('/growth/invite');
    if(inviter&&mount.isConnected){const note=document.createElement('div');note.className='growth-invited glass';note.innerHTML=tx`${avatar(inviter.name,'')}<span><b>${esc(inviter.name)} приглашает вас</b><small>После регистрации чат с другом откроется сразу</small></span>`;mount.before(note);}
  }catch{}
  return false;
}

// ---------- Links inside the app: #join=<slug>, #call-link=<code> ----------
export async function growthLink(link){
  const slug=link.get('join');
  if(slug){history.replaceState(null,'',location.pathname+location.search);await openPublic(slug);return true;}
  const call=link.get('call-link')||link.get('guest-call');
  if(call){history.replaceState(null,'',location.pathname+location.search);const r=await api('/growth/call-link/open','POST',{code:call});await ctx.refresh();await ctx.openChat(r.chat);await ctx.startCall(r.chat,false);return true;}
  return false;
}

export const inviteCTA=(text=tr('Пригласить друзей'))=>`<button class="secondary growth-cta" data-growth="invite">${icon('people')} ${esc(text)}</button>`;

// Called once per boot of an account.
export async function growthAfterBoot({quiet=false}={}){
  const state=ctx.state;
  let g;try{g=await api('/growth/me');}catch{return;}
  if(state.user?.guest||g.guest){await guestMode(g);return;}
  // A link opened at start (a channel, a call) has its own window; the tour waits for the next start.
  if(g.fresh&&!state.settings.onboarded&&!quiet){await onboarding(g);return;}
  announceAchievements().catch(()=>{});
}

export function initGrowth(options){
  ctx=options;
  if(initGrowth.ready)return;initGrowth.ready=true;
  document.addEventListener('click',e=>{
    const el=e.target.closest('[data-growth],[data-public]');if(!el)return;
    e.preventDefault();
    if(el.dataset.public){guard(()=>openPublic(el.dataset.public))();return;}
    const action=el.dataset.growth;
    if(action==='invite')guard(()=>asSheet(inviteDialog))();
    else if(action==='achievements')guard(()=>asSheet(achievementsDialog))();
  });
  window.addEventListener('account-change',()=>$('.guest-banner')?.remove());
}
