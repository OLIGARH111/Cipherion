import {t as tr,tx} from './i18n.js';
import {$,api,esc,modal,toast} from './ui.js';

const laterKey=id=>'cipherion-recovery-email-later:'+id;

export function recoveryResetToken(){
 try{return new URLSearchParams(location.hash.slice(1)).get('password-reset')||'';}catch{return '';}
}

function card(title,body){
 return tx`<section class="auth-card glass"><span class="eyebrow">CIPHERION</span><h2>${title}</h2>${body}</section>`;
}

async function finishReset(target,complete,result){
 const {authSplash,splashTiming}=await import('./email-auth.js');
 const splash=authSplash(tr('Пароль изменён'),result.user?.name||'');
 await new Promise(resolve=>setTimeout(resolve,splashTiming.hold));
 try{await complete(result);}finally{splash.hide();}
}

function bindBusy(target){
 let busy=false;
 return {
  get busy(){return busy;},
  async run(fn){
   if(busy)return;busy=true;
   const buttons=[...target.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
   const error=target.querySelector('[role="alert"]');if(error)error.textContent='';
   try{await fn();}
   catch(e){if(e.name!=='AbortError'){const box=target.querySelector('[role="alert"]');if(box)box.textContent=e.message;else toast(e.message);}}
   finally{busy=false;buttons.forEach(b=>b.disabled=false);}
  }
 };
}

// Standard "forgot password": username or email, then a one-time code from mail or a signed-in device.
export async function passwordResetView(target,{complete,back,hint='',token=''}={}) {
 const state=bindBusy(target);
 let requestId='',login='',needCloud=false,needSecond=false,mailReady=false;
 try{mailReady=!!(await api('/auth/config')).recoveryEmail;}catch{}
 const drawStart=()=>{
  const intro=mailReady?tr('Укажите username или почту для восстановления. Если аккаунт найден, код придёт на подтверждённую почту и на устройства, где вы уже вошли. Запоминать другой пароль или ключ не нужно.'):tr('Укажите username. Если аккаунт открыт на другом устройстве, код появится там. Запоминать другой пароль или ключ не нужно.');
  const label=mailReady?tr('Username или почта'):'Username';
  target.innerHTML=card(tr('Забыли пароль?'),tx`<p>${intro}</p>${hint}<form class="stack" id="recover-start"><label class="field">${label}<input name="login" required autocomplete="username" maxlength="254" value="${esc(login)}"></label><p role="alert"></p><button class="primary" type="submit">Продолжить</button></form><button class="link-button" type="button" id="recover-key">У меня есть ключ восстановления</button><button class="secondary" type="button" id="reset-back">Назад ко входу</button>`);
  target.querySelector('#reset-back').onclick=()=>{if(!state.busy)back();};
  target.querySelector('#recover-key').onclick=()=>{if(!state.busy)legacyKeyView(target,{complete,back:drawStart});};
  target.querySelector('form').onsubmit=event=>{
   event.preventDefault();
   void state.run(async()=>{
    login=new FormData(event.currentTarget).get('login').trim();
    const started=await api('/auth/password-recovery/start','POST',{login});
    requestId=started.requestId;drawCode(started.message);
   });
  };
 };
 const drawCode=(message=mailReady?tr('Если аккаунт существует, мы отправили инструкции на почту и на устройства, где выполнен вход.'):tr('Если аккаунт существует и открыт на другом устройстве, код появится там.'))=>{
  const note=mailReady?tr('Код действует 10 минут. Проверьте почту и Cipherion на другом устройстве, где аккаунт уже открыт.'):tr('Код действует 10 минут. Откройте Cipherion на устройстве, где вход уже выполнен.');
  const codeLabel=mailReady?tr('Код из письма или с другого устройства'):tr('Код с другого устройства');
  target.innerHTML=card(tr('Введите код'),tx`<p>${esc(message)}</p><p class="note">${note}</p><form class="stack" id="recover-confirm"><label class="field">${codeLabel}<input class="email-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" minlength="6" required></label>${needCloud?tr('<label class="field">Облачный пароль<input name="cloudPassword" type="password" required autocomplete="current-password"></label>'):''}${needSecond?tr('<label class="field">Код 2FA или резервный код<input name="secondFactor" autocomplete="one-time-code" required></label>'):''}<label class="field">Новый пароль<input name="password" type="password" required minlength="10" maxlength="256" autocomplete="new-password"></label><label class="field">Повторите пароль<input name="repeat" type="password" required minlength="10" maxlength="256" autocomplete="new-password"></label><p role="alert"></p><button class="primary" type="submit">Сменить пароль и войти</button></form><button class="link-button" type="button" id="recover-resend">Отправить код ещё раз</button><button class="secondary" type="button" id="reset-back">Назад</button>`);
  target.querySelector('#reset-back').onclick=()=>{if(!state.busy)drawStart();};
  target.querySelector('#recover-resend').onclick=()=>void state.run(async()=>{
   const started=await api('/auth/password-recovery/start','POST',{login});
   requestId=started.requestId;drawCode(started.message);
  });
  target.querySelector('form').onsubmit=event=>{
   event.preventDefault();
   const values=Object.fromEntries(new FormData(event.currentTarget));
   void state.run(async()=>{
    if(values.password!==values.repeat)throw new Error(tr('Пароли не совпадают'));
    try{
     const result=await api('/auth/password-recovery/confirm','POST',{requestId,code:values.code,password:values.password,cloudPassword:values.cloudPassword,secondFactor:values.secondFactor});
     await finishReset(target,complete,result);
    }catch(e){
     if(e.need==='cloudPassword'){needCloud=true;drawCode(message);throw e;}
     if(e.need==='secondFactor'){needSecond=true;drawCode(message);throw e;}
     throw e;
    }
   });
  };
 };
 const drawLink=()=>{
  target.innerHTML=card(tr('Новый пароль'),tx`<p>Ссылка из письма подтверждает, что почта ваша. Задайте новый пароль — остальные сеансы будут завершены.</p><form class="stack" id="recover-link"><label class="field">Новый пароль<input name="password" type="password" required minlength="10" maxlength="256" autocomplete="new-password"></label><label class="field">Повторите пароль<input name="repeat" type="password" required minlength="10" maxlength="256" autocomplete="new-password"></label>${needCloud?tr('<label class="field">Облачный пароль<input name="cloudPassword" type="password" required autocomplete="current-password"></label>'):''}${needSecond?tr('<label class="field">Код 2FA или резервный код<input name="secondFactor" autocomplete="one-time-code" required></label>'):''}<p role="alert"></p><button class="primary" type="submit">Сменить пароль и войти</button></form><button class="secondary" type="button" id="reset-back">Назад ко входу</button>`);
  target.querySelector('#reset-back').onclick=()=>{if(!state.busy){history.replaceState(null,'',location.pathname+location.search);back();}};
  target.querySelector('form').onsubmit=event=>{
   event.preventDefault();
   const values=Object.fromEntries(new FormData(event.currentTarget));
   void state.run(async()=>{
    if(values.password!==values.repeat)throw new Error(tr('Пароли не совпадают'));
    try{
     const result=await api('/auth/password-recovery/link','POST',{token,password:values.password,cloudPassword:values.cloudPassword,secondFactor:values.secondFactor});
     history.replaceState(null,'',location.pathname+location.search);
     await finishReset(target,complete,result);
    }catch(e){
     if(e.need==='cloudPassword'){needCloud=true;drawLink();throw e;}
     if(e.need==='secondFactor'){needSecond=true;drawLink();throw e;}
     throw e;
    }
   });
  };
 };
 if(token)drawLink();else drawStart();
}

function legacyKeyView(target,{complete,back}){
 let busy=false;
 const keyHint=mailReady?tr('Этот запасной способ нужен, только если вы заранее сохранили ключ. Обычно пароль восстанавливают по почте или с другого устройства.'):tr('Этот запасной способ нужен, только если вы заранее сохранили ключ. Обычно пароль восстанавливают с устройства, где вход уже выполнен.');
 target.innerHTML=card(tr('Ключ восстановления'),tx`<p>${keyHint}</p><form class="stack" id="reset-form"><label class="field">Username<input name="username" required autocomplete="username"></label><label class="field">Ключ восстановления<input name="key" required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"></label><label class="field">Новый пароль<input name="password" type="password" required minlength="10" maxlength="256" autocomplete="new-password"></label><label class="field">Повторите пароль<input name="repeat" type="password" required minlength="10" maxlength="256" autocomplete="new-password"></label><label class="field">Код 2FA, если включён<input name="code" autocomplete="one-time-code"></label><p role="alert"></p><button class="primary" type="submit">Сменить пароль и войти</button></form><button class="secondary" id="reset-back">Назад</button></section>`);
 target.querySelector('#reset-back').onclick=()=>{if(!busy)back();};
 target.querySelector('form').onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  const form=event.currentTarget,values=Object.fromEntries(new FormData(form)),error=form.querySelector('[role="alert"]');error.textContent='';
  if(values.password!==values.repeat){error.textContent=tr('Пароли не совпадают');return;}
  busy=true;const buttons=[...target.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
  try{const result=await api('/auth/password-reset','POST',{username:values.username,key:values.key,password:values.password,code:values.code});const {recoveryKeyView}=await import('./password-auth.js');recoveryKeyView(target,result.recoveryKey,()=>complete(result),{title:tr('Пароль изменён. Новый ключ восстановления')});}
  catch(e){if(form.isConnected&&e.name!=='AbortError')error.textContent=e.message;}
  finally{busy=false;buttons.forEach(b=>b.disabled=false);}
 };
}

export async function recoveryEmailPage({onSaved}={}){
 const info=await api('/recovery-email');
 if(!info.passwordAccount){modal(tr('Почта для восстановления'),tr('<p>Этот аккаунт входит по электронной почте. Если доступ потеряется, на экране входа выберите «Войти» и подтвердите код из письма.</p>'));return;}
 const status=info.verified?tx`Почта ${esc(info.email)} подтверждена. На неё можно прислать код, если вы забудете пароль.`:tr('Почта для восстановления ещё не подтверждена. Без неё пароль можно вернуть только с устройства, где вы уже вошли.');
 const mailNote=info.mailReady?'':tr('<p class="note">Отправка писем на сервере ещё не настроена. Почту можно будет подтвердить позже. Пока работает восстановление с другого устройства, где выполнен вход.</p>');
 modal(tr('Почта для восстановления'),tx`<p>${status}</p>${mailNote}<form id="recovery-email-form" class="stack"><label class="field">Электронная почта<input name="email" type="email" required maxlength="254" value="${esc(info.email||'')}" autocomplete="email" ${info.mailReady?'':'disabled'}></label><label class="field">Текущий пароль<input name="password" type="password" required autocomplete="current-password" ${info.mailReady?'':'disabled'}></label><button class="primary" ${info.mailReady?'':'disabled'}>Отправить код</button></form><form id="recovery-email-confirm" class="stack" hidden><label class="field">Код из письма<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label><button class="primary">Подтвердить почту</button></form>`);
 let challengeId='';
 const start=$('#recovery-email-form'),confirm=$('#recovery-email-confirm');
 start.onsubmit=async e=>{
  e.preventDefault();const button=start.querySelector('button');button.disabled=true;
  try{const values=Object.fromEntries(new FormData(start));const sent=await api('/recovery-email/start','POST',values);challengeId=sent.challengeId;confirm.hidden=false;toast(tr('Код отправлен на почту'));}
  catch(error){toast(error.message);}
  finally{button.disabled=false;}
 };
 confirm.onsubmit=async e=>{
  e.preventDefault();const button=confirm.querySelector('button');button.disabled=true;
  try{await api('/recovery-email/confirm','POST',{challengeId,code:new FormData(confirm).get('code')});toast(tr('Почта для восстановления подтверждена'));$('#modal').close();onSaved?.();}
  catch(error){toast(error.message);}
  finally{button.disabled=false;}
 };
}

export async function promptRecoveryEmail(user){
 if(!user?.id||user.guest)return;
 if(!user.passwordAccount&&user.emailVerified)return;
 try{
  const info=await api('/recovery-email');
  if(!info.passwordAccount||info.verified||!info.mailReady)return;
  try{if(localStorage.getItem(laterKey(user.id)))return;}catch{}
  modal(tr('Добавьте почту для восстановления'),tx`<p>Если забудете пароль, его можно будет вернуть по коду из письма. Запоминать отдельный ключ не нужно.</p><p class="note">Почту можно добавить позже в «Настройки» → «Конфиденциальность» → «Пароль и восстановление».</p><div class="row-actions"><button class="primary" type="button" id="recovery-email-now">Добавить почту</button><button class="secondary" type="button" id="recovery-email-later">Позже</button></div>`);
  $('#recovery-email-later').onclick=()=>{try{localStorage.setItem(laterKey(user.id),'1');}catch{}$('#modal').close();};
  $('#recovery-email-now').onclick=()=>recoveryEmailPage({onSaved:()=>{user.emailVerified=true;}});
 }catch{}
}

export async function showPendingRecovery(){
 let list=[];
 try{list=await api('/password-recovery/pending');}catch{return;}
 const item=list[0];if(!item)return;
 const agent=item.agent?tx` Запрос пришёл с устройства: ${esc(item.agent)}.`:'';
 modal(tr('Восстановление пароля'),tx`<p>Кто-то запросил сброс пароля вашего аккаунта.${agent} Если это вы, введите код на том устройстве. Если нет — отклоните запрос.</p><code class="recovery-key" aria-label="Код восстановления">${esc(item.code)}</code><div class="row-actions"><button class="primary" type="button" id="recovery-code-copy">Скопировать код</button><button class="secondary danger" type="button" id="recovery-code-deny">Это не я</button></div>`);
 $('#recovery-code-copy').onclick=async e=>{try{await navigator.clipboard.writeText(item.code);e.target.textContent=tr('Скопировано');}catch{e.target.textContent=tr('Выделите и скопируйте вручную');}};
 $('#recovery-code-deny').onclick=async()=>{try{await api('/password-recovery/deny','POST',{requestId:item.requestId});toast(tr('Запрос отклонён'));}catch(e){toast(e.message);} $('#modal').close();};
}
