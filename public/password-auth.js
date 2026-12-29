import {t as tr,tx} from './i18n.js';
import {api,esc} from './ui.js';
export {passwordResetView} from './password-recovery.js';

// Shown once after registration or a reset: the only way back in without email.
export function recoveryKeyView(target,key,done,{title=tr('Сохраните ключ восстановления')}={}) {
 target.innerHTML=tx`<section class="auth-card glass"><span class="eyebrow">CIPHERION</span><h2>${esc(title)}</h2><p>Это запасной ключ на случай, если не будет доступа к устройствам, где выполнен вход. Обычно пароль восстанавливают кодом с такого устройства. Если на сервере включена почта, код можно получить и письмом. Ключ показывается один раз.</p><code class="recovery-key" aria-label="Ключ восстановления">${esc(key)}</code><div class="row-actions"><button class="secondary" type="button" id="recovery-copy">Скопировать</button><button class="secondary" type="button" id="recovery-download">Сохранить файлом</button></div><label class="check-row"><input type="checkbox" id="recovery-saved"> Я сохранил(а) ключ в надёжном месте</label><button class="primary" type="button" id="recovery-done" disabled>Продолжить</button><button class="secondary" type="button" id="recovery-later">Сохранить позже</button><small class="note">Когда на сервере включена отправка писем, почту можно добавить в «Настройки» → «Конфиденциальность».</small></section>`;
 target.querySelector('#recovery-saved').onchange=e=>{target.querySelector('#recovery-done').disabled=!e.target.checked;};
 target.querySelector('#recovery-copy').onclick=async e=>{try{await navigator.clipboard.writeText(key);e.target.textContent=tr('Скопировано');}catch{e.target.textContent=tr('Выделите и скопируйте вручную');}};
 target.querySelector('#recovery-download').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([tx`Ключ восстановления Cipherion\n\n${key}\n\nХраните его отдельно от пароля. После использования ключ заменяется новым.\n`],{type:'text/plain'}));a.download='cipherion-recovery-key.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
 target.querySelector('#recovery-done').onclick=done;
 target.querySelector('#recovery-later').onclick=done;
}

// Keep existing password accounts and registration usable until mail is ready.
export function passwordAuthView(target,{complete,cancel,allowRegistration=true,register:startRegister=false,child:startChild=false,back}) {
 let register=startRegister,child=startChild,busy=false;
 const draft={name:'',username:'',password:'',birth:''};
 const remember=()=>{for(const input of target.querySelectorAll('input[name]'))if(input.name in draft)draft[input.name]=input.value;};
 function draw(){
  target.innerHTML=tx`<section class="auth-card glass"><span class="eyebrow">CIPHERION</span><h2>${register?tr('Создать аккаунт'):tr('С возвращением')}</h2><form class="stack" id="password-form">${register?tx`<label class="field">Имя<input name="name" value="${esc(draft.name)}" required maxlength="80" autocomplete="name"></label>`:''}<label class="field">Username<input name="username" value="${esc(draft.username)}" required pattern="[a-zA-Z0-9_]{${register?'5':'3'},32}" autocomplete="username"></label><label class="field">Пароль<input name="password" type="password" value="${esc(draft.password)}" required minlength="10" maxlength="256" autocomplete="${register?'new-password':'current-password'}"></label>${register&&child?tx`<label class="field">Дата рождения ребёнка<input name="birth" type="date" value="${esc(draft.birth)}" required></label><p class="note">После регистрации необходима привязка родителя.</p>`:''}${!register?tr('<label class="field">Код 2FA, если включён<input name="code" autocomplete="one-time-code"></label>'):''}<p role="alert"></p><button class="primary" type="submit">${register?tr('Создать аккаунт'):tr('Войти')}</button></form>${!register?tr('<button class="link-button" type="button" id="password-forgot">Забыли пароль?</button>'):''}${allowRegistration?`<button class="secondary" id="password-switch">${register?tr('Уже есть аккаунт? Войти'):tr('Создать аккаунт')}</button>`:''}${register?`<button class="secondary" id="password-child">${child?tr('Обычная регистрация'):tr('Создать детский аккаунт')}</button>`:''}${back?tr('<button class="secondary" id="password-back">Назад</button>'):cancel?tr('<button class="secondary" id="password-cancel">Назад к аккаунту</button>'):''}</section>`;
  target.querySelector('#password-switch')?.addEventListener('click',()=>{if(busy)return;remember();register=!register;draw();});
  target.querySelector('#password-child')?.addEventListener('click',()=>{if(busy)return;remember();child=!child;draw();});
  target.querySelector('#password-cancel')?.addEventListener('click',()=>{if(!busy)cancel();});
  target.querySelector('#password-back')?.addEventListener('click',()=>{if(!busy)back();});
  target.querySelector('#password-forgot')?.addEventListener('click',async()=>{if(busy)return;remember();const {passwordResetView}=await import('./password-recovery.js');passwordResetView(target,{complete,back:draw});const input=target.querySelector('input[name=login]');if(input)input.value=draft.username;});
  target.querySelector('form').onsubmit=async event=>{
   event.preventDefault();if(busy)return;busy=true;remember();
   const form=event.currentTarget,values=Object.fromEntries(new FormData(form));
   const buttons=[...target.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
   const error=form.querySelector('[role="alert"]');error.textContent='';
   try{const result=await api('/auth','POST',{...values,register,child:register&&child});draft.password='';if(register&&result.recoveryKey)recoveryKeyView(target,result.recoveryKey,()=>complete(result));else await complete(result);}
   catch(e){if(form.isConnected&&e.name!=='AbortError')error.textContent=e.message;}
   finally{busy=false;buttons.forEach(b=>b.disabled=false);}
  };
 }
 draw();
}
