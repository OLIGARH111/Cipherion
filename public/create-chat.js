import {t as tr,tx} from './i18n.js';
import {$,esc,icon,avatar,vipBadge,api,upload,modal,guard,toast} from './ui.js';
export function createChatDialog(defaultKind='direct',{refresh,openChat}){
 const types=[['direct',tr('Личный чат')],['group',tr('Группа')],['channel',tr('Канал')]];
 let kind=types.some(([id])=>id===defaultKind)?defaultKind:'direct',serial=0,timer,pending=false;
 const users=new Map(),titles={group:'',channel:''};
 let photo=null,photoURL='';
 const dialog=modal(tr('Новый разговор'),tx`<div class="create-chat-tabs" role="radiogroup" aria-label="Тип разговора">${types.map(([id,label])=>`<label><input type="radio" name="chat-kind" value="${id}" ${kind===id?'checked':''}><span>${label}</span></label>`).join('')}</div><form id="create-chat-form" class="stack"><div class="create-chat-head" id="chat-title-field"><button type="button" class="create-chat-photo" id="create-chat-photo" aria-label="Выбрать фото">${icon('image')}</button><label class="field">Название<input id="group-title" maxlength="80"></label></div><div class="create-chat-access" id="chat-access"><div class="create-chat-tabs" role="radiogroup" aria-label="Доступ"><label><input type="radio" name="chat-access" value="private" checked><span>Частный</span></label><label><input type="radio" name="chat-access" value="public"><span>Публичный</span></label></div><label class="field" id="chat-slug-field" hidden>Username<span class="slug-input"><b>@</b><input id="chat-slug" maxlength="33" pattern="@?[a-zA-Z][a-zA-Z0-9_]{4,31}" placeholder="moy_kanal" autocapitalize="off" autocomplete="off" spellcheck="false"></span><small class="note" id="chat-slug-hint">Публичный канал находят в поиске и открывают по ссылке /c/username или упоминанию @username.</small></label></div><p class="note" id="chat-kind-help"></p><div class="search">${icon('search')}<input id="user-search" placeholder="Найти по username или имени" autocomplete="off" aria-label="Поиск пользователей"></div><div id="user-results" aria-live="polite"></div><div id="chosen-users" class="muted"></div><button type="submit" class="primary" id="create-chat"></button><p id="create-chat-error" role="alert"></p></form>`);
 const form=$('#create-chat-form'),search=$('#user-search'),results=$('#user-results'),title=$('#group-title'),submit=$('#create-chat');
 const alive=()=>form.isConnected&&dialog.open;
 // The photo of a new group or channel is chosen together with its name.
 const showPhoto=()=>{const b=$('#create-chat-photo');b.innerHTML=photoURL?`<img src="${photoURL}" alt="">`:icon('image');b.classList.toggle('chosen',!!photoURL);};
 $('#create-chat-photo').onclick=()=>{const input=document.createElement('input');input.type='file';input.accept='image/png,image/jpeg,image/webp,image/gif';input.onchange=()=>{const file=input.files[0];if(!file)return;if(photoURL)URL.revokeObjectURL(photoURL);photo=file;photoURL=URL.createObjectURL(file);showPhoto();};input.click();};
 function update(){
  $('#chat-access').hidden=kind==='direct';$('#chat-slug-field').hidden=!isPublic();$('#chat-slug').required=isPublic();$('#chat-slug-hint').textContent=kind==='channel'?tr('Публичный канал находят в поиске и открывают по ссылке /c/username или упоминанию @username.'):tr('Публичную группу находят в поиске и открывают по ссылке /c/username или упоминанию @username.');
  $('#chat-title-field').hidden=kind==='direct';title.required=kind!=='direct';title.value=titles[kind]||'';
  title.placeholder=kind==='channel'?tr('Название канала'):tr('Название группы');
  $('#chat-kind-help').textContent={direct:tr('Выберите человека, чтобы начать переписку.'),group:tr('Участники группы могут общаться между собой.'),channel:tr('Публикуют владелец и администраторы. Подписчики читают.')}[kind];
  submit.textContent={direct:tr('Начать разговор'),group:tr('Создать группу'),channel:tr('Создать канал')}[kind];
  results.innerHTML='<p class="muted">'+(kind==='direct'?tr('Найдите собеседника.'):tr('Можно добавить людей сейчас или после создания.'))+'</p>';
  $('#chosen-users').textContent='';search.value='';$('#create-chat-error').textContent='';
 }
 const isPublic=()=>kind!=='direct'&&dialog.querySelector('[name="chat-access"]:checked')?.value==='public';
 dialog.querySelectorAll('[name="chat-access"]').forEach(r=>r.onchange=()=>{const on=isPublic();$('#chat-slug-field').hidden=!on;$('#chat-slug').required=on;if(on)$('#chat-slug').focus();});
 dialog.querySelectorAll('[name="chat-kind"]').forEach(r=>r.onchange=()=>{if(pending)return;titles[kind]=title.value;kind=r.value;users.clear();serial++;clearTimeout(timer);update();});
 search.oninput=()=>{const ticket=++serial;clearTimeout(timer);timer=setTimeout(guard(async()=>{
  const q=search.value.trim();if(!q){results.innerHTML='';return;}
  const found=await api('/users?q='+encodeURIComponent(q));if(!alive()||ticket!==serial)return;
  results.innerHTML=found.length?found.map(u=>`<label class="person">${avatar(u.name,u.avatar)}<div><strong>${esc(u.name)} ${vipBadge(u)}</strong><small>${u.username?'@'+esc(u.username):''}</small></div><input type="${kind==='direct'?'radio':'checkbox'}" name="recipient" value="${esc(u.id)}" aria-label="${esc(u.name)}" ${users.has(u.id)?'checked':''}></label>`).join(''):tr('<p class="muted">Пользователи не найдены</p>');
  results.querySelectorAll('input').forEach(input=>input.onchange=()=>{if(kind==='direct')users.clear();if(input.checked)users.set(input.value,found.find(u=>u.id===input.value));else users.delete(input.value);$('#chosen-users').textContent=[...users.values()].map(u=>u.name).join(', ');});
 }),250);};
 form.onsubmit=guard(async e=>{e.preventDefault();if(pending)return;const error=$('#create-chat-error');if(kind==='direct'&&users.size!==1){error.textContent=tr('Выберите собеседника.');return;}if(kind!=='direct'&&!title.value.trim()){error.textContent=tr('Введите название.');return;}const slug=$('#chat-slug').value.trim().replace(/^@/,'').toLowerCase();if(isPublic()&&!/^[a-z][a-z0-9_]{4,31}$/.test(slug)){error.textContent=slug?tr('Username: 5–32 латинские буквы, цифры или _, начиная с буквы.'):tr('Для публичного ')+(kind==='channel'?tr('канала'):tr('группы'))+tr(' укажите username.');$('#chat-slug').focus();return;}
  pending=true;submit.disabled=true;dialog.querySelectorAll('[name="chat-kind"]').forEach(r=>r.disabled=true);error.textContent='';
  try{const c=await api('/chats','POST',{kind,title:kind==='direct'?'':title.value.trim(),users:[...users.keys()],...(isPublic()?{public:true,slug}:{})});if(kind!=='direct'&&photo){try{const media=await upload(photo);await api('/chats/'+c.id,'PATCH',{avatar:media.id});}catch(e){toast(tr('Фото не загрузилось: ')+e.message);}}if(alive())dialog.close();await refresh();await openChat(c.id);}
  catch(e){if(alive())error.textContent=e.message;}
  finally{pending=false;submit.disabled=false;dialog.querySelectorAll('[name="chat-kind"]').forEach(r=>r.disabled=false);}
 });
 dialog.addEventListener('close',()=>{serial++;clearTimeout(timer);if(photoURL)URL.revokeObjectURL(photoURL);},{once:true});update();
}
