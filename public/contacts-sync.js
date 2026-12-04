// Phone book sync, as in mobile messengers: once per account on this device Cipherion asks whether to
// look for friends among the phone's contacts. The phone's own contact picker shows the permission
// prompt; the chosen numbers are only compared on the server with the numbers people allowed to be
// found by, and the matches become Cipherion contacts.
import {$,esc,avatar,api,modal,guard,toast} from './ui.js';

const askedKey=user=>'accounts/'+user+'/contacts-sync-asked';
export const contactPickerSupported=()=>typeof navigator!=='undefined'&&!!navigator.contacts?.select&&typeof window!=='undefined'&&'ContactsManager' in window;

// Numbers from a .vcf file (iPhone: Contacts → select → Share → Save to Files).
export function phonesFromVCard(text){
  const phones=[];for(const line of String(text||'').split(/\r?\n/)){const m=/^(?:item\d+\.)?TEL[^:]*:(.+)$/i.exec(line.trim());if(m)phones.push(m[1].trim());}
  return phones;
}
async function pickPhones(){
  if(contactPickerSupported()){
    const people=await navigator.contacts.select(['name','tel'],{multiple:true});
    return people.flatMap(p=>p.tel||[]);
  }
  return new Promise((resolve,reject)=>{const input=document.createElement('input');input.type='file';input.accept='.vcf,text/vcard,text/x-vcard';
    input.onchange=async()=>{try{const file=input.files[0];if(!file){resolve([]);return;}if(file.size>5*1024*1024)throw new Error('Файл контактов больше 5 МБ');resolve(phonesFromVCard(await file.text()));}catch(e){reject(e);}};
    input.addEventListener('cancel',()=>resolve([]));input.click();});
}
async function runSync(openChat){
  const phones=(await pickPhones()).slice(0,3000);
  if(!phones.length){toast('Контакты не выбраны');return;}
  const r=await api('/contacts/sync','POST',{phones});
  if(!r.users.length){modal('Контакты',`<p>Среди ${r.checked} номеров пока нет людей в Cipherion, которые разрешили находить себя по номеру.</p><p class="note">Пригласите друзей — они появятся в ваших контактах сами.</p>`);return;}
  modal('Друзья в Cipherion',`<p class="note">${r.added?`Добавлено в контакты: ${r.added}.`:'Все уже в ваших контактах.'}</p><div class="contacts-found">${r.users.map(u=>`<div class="person">${avatar(u.name,u.avatar)}<div><strong>${esc(u.name)}</strong><small>${u.username?'@'+esc(u.username):''}</small></div><button type="button" class="secondary" data-sync-write="${esc(u.id)}">Написать</button></div>`).join('')}</div>`);
  document.querySelectorAll('[data-sync-write]').forEach(b=>b.onclick=guard(async()=>{const c=await api('/chats','POST',{users:[b.dataset.syncWrite]});$('#modal').close();await openChat?.(c.id);}));
}
export function contactsSyncDialog({openChat}={}){
  modal('Найти друзей из контактов',`<div class="contacts-ask"><div class="contacts-ask-icon" aria-hidden="true">👥</div>
    <p>Cipherion найдёт среди ваших контактов тех, кто уже пользуется приложением, и добавит их в контакты.</p>
    <p class="note">Номера только сравниваются и не сохраняются. Находятся лишь люди, разрешившие поиск по номеру.${contactPickerSupported()?'':' Если телефон не показывает список контактов, выберите файл .vcf (Контакты → Поделиться → Сохранить в Файлы).'}</p>
    <div class="row-actions"><button type="button" class="secondary" id="contacts-later">Не сейчас</button><button type="button" class="primary" id="contacts-allow">${contactPickerSupported()?'Разрешить доступ':'Выбрать контакты'}</button></div></div>`);
  $('#contacts-later').onclick=()=>$('#modal').close();
  $('#contacts-allow').onclick=guard(async()=>{$('#modal').close();await runSync(openChat);});
}
// Called after sign-in: asks once per account on this device, when no other dialog is open.
export function maybeAskContacts(state,{openChat}={},tries=0){
  const user=state.user?.id;if(!user||state.user.guest)return;
  try{if(localStorage.getItem(askedKey(user)))return;}catch{return;}
  setTimeout(()=>{try{if(state.user?.id!==user||!$('#modal'))return;
    if($('#modal').open||$('#call-root')?.childElementCount||document.visibilityState!=='visible'){if(tries<20)maybeAskContacts(state,{openChat},tries+1);return;}
    try{localStorage.setItem(askedKey(user),String(Date.now()));}catch{}
    contactsSyncDialog({openChat});}catch{}},tries?15000:6000);
}
