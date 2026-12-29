import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
const dom=new JSDOM('<div id="toast"></div><dialog id="modal"></dialog><main id="auth"></main>',{url:'https://cipherion.example'});
for(const k of ['window','document','navigator','Event','FormData','HTMLElement','localStorage','sessionStorage','location'])Object.defineProperty(globalThis,k,{configurable:true,value:dom.window[k]});
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
after(()=>dom.window.close());const tick=()=>new Promise(r=>setTimeout(r,0));
const {saveAction,modal,peopleCount,api}=await import('../public/ui.js');const {setActiveAccount,accountURL,draftKey}=await import('../public/account-context.js');
test('shared save waits, rejects duplicate submits, retains input on failure and closes only on success',async()=>{
 modal('Edit','<form><input value="retained"><button>Сохранить</button></form>');let resolve,calls=0;const button=document.querySelector('button:not(#modal-close)'),form=document.querySelector('form');const event={currentTarget:form,preventDefault(){}};const handler=saveAction(()=>{calls++;return new Promise(r=>resolve=r);});const pending=handler(event);await handler(event);assert.equal(calls,1);assert.equal(button.disabled,true);assert.equal(document.querySelector('dialog').open,true);resolve();await pending;assert.equal(document.querySelector('dialog').open,false);
 modal('Edit','<form><input value="retained"><button>Сохранить</button></form>');const failed=saveAction(async()=>{throw Error('Server unavailable');});await failed({currentTarget:document.querySelector('form'),preventDefault(){}});assert.equal(document.querySelector('dialog').open,true);assert.equal(document.querySelector('input').value,'retained');assert.match(document.querySelector('[role=alert]').textContent,/Server unavailable/);assert.equal(document.querySelector('form button').disabled,false);
});
test('late responses and save completions cannot repaint another account; media and drafts are scoped',async()=>{
 setActiveAccount('a');let finish;globalThis.fetch=async()=>new Promise(r=>finish=r);const pending=api('/me');setActiveAccount('b');finish({ok:true,json:async()=>({user:{id:'a'}})});await assert.rejects(pending,{name:'AbortError'});assert.equal(accountURL('/api/media/id'),'/api/media/id?account=b');assert.equal(draftKey('chat'),'accounts/b/draft:chat');
 modal('A','<button id="save">Сохранить</button>');let saved;const save=saveAction(()=>new Promise(r=>saved=r));const saving=save({currentTarget:document.querySelector('#save'),preventDefault(){}});setActiveAccount('c');modal('B','<input value="other-account">');saved();await saving;assert.equal(document.querySelector('dialog').open,true);assert.equal(document.querySelector('input').value,'other-account');setActiveAccount(null);
});
test('email registration goes email → name and photo → cloud password → code and greets the user',async()=>{
 setActiveAccount(null);const {emailAuthView,splashTiming}=await import('../public/email-auth.js');splashTiming.hold=0;let completed=null,posts=[];globalThis.fetch=async(url,options)=>{if(url.endsWith('/auth/config'))return {ok:true,json:async()=>({email:true})};posts.push({url,data:JSON.parse(options.body)});return {ok:true,json:async()=>url.endsWith('/start')?{challengeId:'challenge',email:'s•••••@example.test',retryAfter:60}:{user:{id:'new',name:'Серафим',username:null}}};};
 const submit=async()=>{document.querySelector('#email-form').dispatchEvent(new Event('submit',{cancelable:true}));await tick();};
 await emailAuthView(document.querySelector('#auth'),{complete:r=>completed=r});assert.ok(document.querySelector('.intro-stage'));document.querySelector('[data-mode=register]').click();
 document.querySelector('[name=email]').value='serafim@example.test';await submit();
 assert.ok(document.querySelector('#flow-photo'));document.querySelector('[name=firstName]').value='Серафим';document.querySelector('[name=lastName]').value='Миронов';
 document.querySelector('#email-back').click();assert.equal(document.querySelector('[name=email]').value,'serafim@example.test');await submit();assert.equal(document.querySelector('[name=firstName]').value,'Серафим');await submit();
 assert.ok(document.querySelector('#flow-skip'));document.querySelector('[name=cloud]').value='secret1';document.querySelector('[name=cloudRepeat]').value='other12';await submit();assert.match(document.querySelector('[role=alert]').textContent,/не совпадают/);assert.equal(posts.length,0);
 document.querySelector('[name=cloudRepeat]').value='secret1';await submit();assert.equal(posts[0].data.firstName,'Серафим');assert.equal(posts[0].data.lastName,'Миронов');assert.equal(posts[0].data.purpose,'register');
 document.querySelector('[name=code]').value='123456';await submit();await tick();assert.equal(completed.user.id,'new');assert.equal(posts[1].data.challengeId,'challenge');assert.equal(posts[1].data.cloudPassword,'secret1');
 assert.match(document.querySelector('.auth-splash').textContent,/Добро пожаловать/);document.querySelector('.auth-splash').remove();
});
test('email login asks for the cloud password only when the account has one',async()=>{
 setActiveAccount(null);const {emailAuthView}=await import('../public/email-auth.js');let completed=null,posts=[];
 globalThis.fetch=async(url,options)=>{if(url.endsWith('/auth/config'))return {ok:true,json:async()=>({email:true})};const data=JSON.parse(options.body);posts.push(data);if(url.endsWith('/start'))return {ok:true,json:async()=>({challengeId:'c',email:'a•••••@example.test',retryAfter:60})};if(data.cloudPassword!=='cloud-pass')return {ok:false,status:401,json:async()=>({error:data.cloudPassword?'Неверный облачный пароль':'Введите облачный пароль',need:'cloudPassword'})};return {ok:true,json:async()=>({user:{id:'old',name:'Алиса'}})};};
 const submit=async()=>{document.querySelector('#email-form').dispatchEvent(new Event('submit',{cancelable:true}));await tick();};
 await emailAuthView(document.querySelector('#auth'),{complete:r=>completed=r});document.querySelector('[data-mode=login]').click();document.querySelector('[name=email]').value='alice@example.test';await submit();
 document.querySelector('[name=code]').value='123456';await submit();assert.equal(completed,null);assert.ok(document.querySelector('[name=cloud]'));
 document.querySelector('[name=cloud]').value='wrong-pass';await submit();assert.match(document.querySelector('[role=alert]').textContent,/Неверный/);
 document.querySelector('[name=cloud]').value='cloud-pass';await submit();await tick();assert.equal(completed.user.id,'old');assert.equal(posts.at(-1).code,'123456');
 assert.match(document.querySelector('.auth-splash').textContent,/С возвращением!/);document.querySelector('.auth-splash').remove();
});
test('subscriber count uses Russian plural rules',()=>{assert.deepEqual([1,2,5,11,21,22,25,111].map(n=>peopleCount(n,true)),['1 подписчик','2 подписчика','5 подписчиков','11 подписчиков','21 подписчик','22 подписчика','25 подписчиков','111 подписчиков']);});

test('without email the intro and step-by-step username flow are used, including child and 2FA',async()=>{
 setActiveAccount(null);const {emailAuthView,splashTiming}=await import('../public/email-auth.js');splashTiming.hold=0;let completed,posts=[];
 globalThis.fetch=async(path,options)=>{if(path.endsWith('/auth/config'))return {ok:true,json:async()=>({email:false,passwordRegistration:true})};const data=JSON.parse(options.body);posts.push({path,data});if(path.endsWith('/auth')&&!data.register&&!data.code)return {ok:false,status:401,json:async()=>({error:'Введите код',need:'secondFactor'})};return {ok:true,json:async()=>({user:{id:'password-user',name:'Alice'},...(data.child?{familyCode:'abc123'}:{})})};};
 const target=document.querySelector('#auth'),submit=async()=>{target.querySelector('#email-form').dispatchEvent(new Event('submit',{cancelable:true}));await tick();await tick();};
 await emailAuthView(target,{complete:r=>completed=r});assert.ok(target.querySelector('.intro-stage'));
 target.querySelector('[data-mode=register]').click();assert.ok(target.querySelector('#flow-photo'));target.querySelector('[name=firstName]').value='Alice';target.querySelector('[name=lastName]').value='Smith';await submit();
 target.querySelector('[name=username]').value='ab';await submit();assert.match(target.querySelector('[role=alert]').textContent,/от 5 до 32/);
 target.querySelector('[name=username]').value='alice_new';await submit();target.querySelector('[name=password]').value='strong-password';target.querySelector('[name=passwordRepeat]').value='strong-password';await submit();
 assert.deepEqual(posts[0].data,{register:true,name:'Alice',username:'alice_new',password:'strong-password'});assert.equal(posts[1].path,'/api/profile/details');assert.equal(posts[1].data.surname,'Smith');assert.equal(completed.user.id,'password-user');
 assert.match(document.querySelector('.auth-splash').textContent,/Добро пожаловать/);document.querySelectorAll('.auth-splash').forEach(e=>e.remove());completed=null;
 await emailAuthView(target,{complete:r=>completed=r});target.querySelector('[data-mode=login]').click();target.querySelector('[name=username]').value='old';await submit();target.querySelector('[name=password]').value='strong-password';await submit();
 assert.equal(completed,null);target.querySelector('[name=secondFactor]').value='123456';await submit();assert.equal(posts.at(-1).data.code,'123456');assert.equal(posts.at(-1).data.username,'old');assert.equal(completed.user.id,'password-user');
 assert.match(document.querySelector('.auth-splash').textContent,/С возвращением/);document.querySelectorAll('.auth-splash').forEach(e=>e.remove());
 completed=null;await emailAuthView(target,{complete:r=>completed=r});target.querySelector('#intro-child').click();assert.match(target.textContent,/Только одобренные контакты|Под присмотром родителя/);assert.ok(target.querySelector('.intro-badge'));
 target.querySelector('[data-child="1"]').click();assert.match(target.textContent,/Как зовут ребёнка/);target.querySelector('[name=firstName]').value='Kid';target.querySelector('[name=lastName]').value='Smith';await submit();
 target.querySelector('[name=birth]').value='1990-01-01';await submit();assert.match(target.querySelector('[role=alert]').textContent,/младше 18/);target.querySelector('[name=birth]').value='2015-05-05';await submit();
 target.querySelector('[name=username]').value='kid_smith';await submit();target.querySelector('[name=password]').value='strong-password';target.querySelector('[name=passwordRepeat]').value='strong-password';await submit();
 const childPost=posts.find(p=>p.data.username==='kid_smith');assert.equal(childPost.data.child,true);assert.equal(childPost.data.birth,'2015-05-05');
 assert.match(target.querySelector('.family-code').textContent,/abc123/);assert.equal(completed,null);target.querySelector('#family-done').click();await tick();await tick();assert.equal(completed.user.id,'password-user');document.querySelectorAll('.auth-splash').forEach(e=>e.remove());
 await emailAuthView(target,{complete:r=>completed=r});target.querySelector('#intro-child').click();target.querySelector('[data-mode=register]:not([data-child])').click();assert.match(target.textContent,/Как вас зовут/);
 await emailAuthView(target,{changeEmail:true,complete(){}});assert.equal(target.querySelector('form'),null);assert.match(target.textContent,/пока недоступно/);
});

test('push subscription is independently registered for every authorized account',async()=>{
 setActiveAccount('push-a');const calls=[];globalThis.fetch=async(path,options)=>{calls.push({path,account:options.headers['X-Cipherion-Account']});return {ok:true,json:async()=>path==='/api/accounts'?[{user:{id:'push-a'}},{user:{id:'push-b'}}]:{ok:true}};};
 const {registerDevicePush}=await import('../public/notifications.js');await registerDevicePush({endpoint:'test'});assert.deepEqual(calls.filter(c=>c.path==='/api/push/subscriptions').map(c=>c.account),['push-a','push-b']);
});
test('callbacks retained by an old file picker cannot act as the new account',async()=>{
 const {guard}=await import('../public/ui.js');setActiveAccount('picker-a');let calls=0;const callback=guard(()=>calls++);setActiveAccount('picker-b');await callback();assert.equal(calls,0);
});

test('recovery email prompt stays hidden while mail is off and appears when mail is ready',async()=>{
 setActiveAccount('recover-ui');
 const {promptRecoveryEmail,recoveryEmailPage}=await import('../public/password-recovery.js');
 const modal=document.querySelector('#modal');modal.close();
 globalThis.fetch=async(path,options)=>{
  if(String(path).endsWith('/recovery-email')&&(!options||options.method==='GET'||!options.method))return {ok:true,json:async()=>({email:'',verified:false,mailReady:false,passwordAccount:true})};
  if(String(path).endsWith('/recovery-email/start'))return {ok:false,status:503,json:async()=>({error:'Отправка писем ещё не настроена'})};
  return {ok:true,json:async()=>({})};
 };
 await promptRecoveryEmail({id:'recover-ui'});
 assert.equal(modal.open,false);
 await recoveryEmailPage();
 assert.ok(document.querySelector('#recovery-email-form'));
 document.querySelector('#recovery-email-form').dispatchEvent(new Event('submit',{cancelable:true}));
 await tick();
 modal.close();
 globalThis.fetch=async(path,options)=>{
  if(String(path).endsWith('/recovery-email')&&(!options||options.method==='GET'||!options.method))return {ok:true,json:async()=>({email:'',verified:false,mailReady:true,passwordAccount:true})};
  return {ok:true,json:async()=>({})};
 };
 await promptRecoveryEmail({id:'recover-ui-mail'});
 assert.match(document.querySelector('#modal').textContent,/Добавьте почту для восстановления/);
 document.querySelector('#recovery-email-later').click();
 assert.equal(document.querySelector('#modal').open,false);
});

test('forgot password without mail mentions only a signed-in device',async()=>{
 setActiveAccount(null);const {passwordResetView}=await import('../public/password-recovery.js');const target=document.querySelector('#auth');
 globalThis.fetch=async(path,options)=>{
  if(String(path).endsWith('/auth/config'))return {ok:true,json:async()=>({email:false,recoveryEmail:false})};
  if(String(path).endsWith('/auth/password-recovery/start'))return {ok:true,json:async()=>({requestId:'req-1',retryAfter:60,mailReady:false,message:'Если аккаунт существует и открыт на другом устройстве, код появится там.'})};
  return {ok:true,json:async()=>({})};
 };
 await passwordResetView(target,{complete(){},back(){}});
 assert.match(target.textContent,/Забыли пароль/);assert.ok(target.querySelector('[name=login]'));assert.equal(target.querySelector('[name=key]'),null);
 assert.match(target.textContent,/другом устройстве/);assert.doesNotMatch(target.textContent,/почт/i);
 target.querySelector('[name=login]').value='alice';target.querySelector('#recover-start').dispatchEvent(new Event('submit',{cancelable:true}));await tick();await tick();
 assert.ok(target.querySelector('[name=code]'));assert.match(target.textContent,/Код действует 10 минут/);assert.doesNotMatch(target.textContent,/письм/i);assert.match(target.textContent,/Код с другого устройства/);
});

test('email security approval uses the verified address and completes without creating a session',async()=>{
 setActiveAccount('security-ui');const {emailAuthView}=await import('../public/email-auth.js');const target=document.querySelector('#auth');let completed;
 globalThis.fetch=async(path,options)=>({ok:true,json:async()=>path.endsWith('/auth/config')?{email:true}:path.endsWith('/start')?{challengeId:'security',email:'s•••••@example.test',retryAfter:60}:{approvalToken:'proof'}});
 await emailAuthView(target,{purpose:'security',email:'security@example.test',complete:r=>completed=r});const email=target.querySelector('[name=email]');assert.equal(email.readOnly,true);assert.equal(email.value,'security@example.test');
 target.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true}));await tick();assert.equal(target.querySelector('[name=password]'),null);target.querySelector('[name=code]').value='123456';target.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true}));await tick();assert.deepEqual(completed,{approvalToken:'proof'});
});
