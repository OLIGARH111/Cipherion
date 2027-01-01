#!/usr/bin/env bash
# Cipherion 470ed60 (PR 91). Run from /opt/cipherion/current. No Git required.
set -Eeuo pipefail
umask 077
die(){ echo "STOP: $*" >&2; exit 1; }
release=$PWD
cd -P .
app=$PWD
exec 8<.
flock -n 8 || die "Update already running"
files=(server/ai.js public/cypher-ui.js public/cypher-ui.css)
for d in server public; do [[ -d $d && ! -L $d ]] || die "$d directory"; done
for f in "${files[@]}"; do
  [[ -f $f && ! -L $f && $(stat -c %h "$f") == 1 ]] || die "$f"
done
old=d155bc1febbf7b585dce1e5231022362ec44b15b9065fe50db5d9223ebdb2cd0
new=cafa745010591fec3efb0f08aae2ee2cf8bbcadf86af989bf60ea322c8484991
digest(){ cat "${files[@]}" | sha256sum | cut -d' ' -f1; }
get(){ curl -fsS --compressed --max-time 10 -H 'Cache-Control: no-cache' "https://cipherion.ru$1"; }
healthy(){
  local h
  h=$(get /health) || return 1
  [[ $h == *'"ok":true'* && $h == *'"database":"up"'* ]]
}
site(){
  local html v
  healthy || return 1
  html=$(get "/?check=chats91-$RANDOM") || return 1
  [[ $html =~ /v/([a-f0-9]+)/boot.js ]] || return 1
  v=${BASH_REMATCH[1]}
  get "/v/$v/bundle.js" | grep -F 'data-threads' >/dev/null || return 1
  echo "OK: $v (chats91)"
}
current=$(digest)
compatible=5638a71f71ad0856901eb584e289059cc1698cd62c2a8a638ccccd954190a71c
if [[ $current == "$compatible" ]]; then old=$compatible; fi
if [[ $current == "$new" ]]; then site || die "Files installed, check service and cache"; exit 0; fi
[[ $current == "$old" ]] || die "Different release: $current. No changes."
healthy || die "Site unavailable before update"
if systemctl is-active --quiet cipherion 2>/dev/null; then
  manager=systemd
  getpid(){ systemctl show cipherion -p MainPID --value; }
  restart(){ if (( EUID == 0 )); then systemctl restart cipherion; else sudo -n systemctl restart cipherion; fi; }
elif command -v pm2 >/dev/null; then
  manager=pm2
  getpid(){ pm2 pid cipherion; }
  restart(){ pm2 restart cipherion >/dev/null; }
else die "Cannot find cipherion service"; fi
pid=$(getpid)
[[ $pid =~ ^[1-9][0-9]*$ && $(readlink -f "/proc/$pid/cwd") == "$app" ]] || die "Check $manager service path"
[[ -r /proc/$pid/environ ]] || die "Cannot check service environment"
nodebin=$(readlink -f "/proc/$pid/exe")
[[ ${nodebin##*/} == node ]] || nodebin=$(command -v node)
backup=$(mktemp -d "$(dirname "$release")/backup-chats91.XXXXXXXX")
echo "Backup: $backup"
cp -a --parents "${files[@]}" "$backup/"
work=$(mktemp -d "$app/.chats91.XXXXXXXX")
mkdir "$work/restore" "$work/update"
for d in restore update; do cp -a --parents "${files[@]}" "$work/$d/"; done
# Old six-column inserts need explicit column names after the additive migration.
sed 's/INSERT INTO ai_history VALUES/INSERT INTO ai_history(id,user_id,role,body,created,scope) VALUES/g' server/ai.js > "$work/restore/server/ai.js"
(
 cd "$work/update"
 if command -v patch >/dev/null; then
   apply_diff(){ patch -s -f -F0 -p1; }
 else
   apply_diff(){ GIT_CEILING_DIRECTORIES="$work" git apply --whitespace=nowarn -; }
 fi
 if [[ $current == "$compatible" ]]; then sed -i "s/INSERT INTO ai_history(id,user_id,role,body,created,scope) VALUES/INSERT INTO ai_history VALUES/g" server/ai.js; fi
 apply_diff <<'DIFF91'
diff --git a/public/cypher-ui.css b/public/cypher-ui.css
index 25d79ff..4e1ad89 100644
--- a/public/cypher-ui.css
+++ b/public/cypher-ui.css
@@ -193,3 +193,13 @@
 .cy-voice.muted [data-v-mute]{background:color-mix(in srgb,var(--cy-ice) 85%,transparent);color:var(--cy-void)}
 .cy-voice-hint{margin:12px 0 0;font-size:12px;color:color-mix(in srgb,var(--cy-ice) 45%,transparent);text-align:center}
 @media (prefers-reduced-motion:reduce){.cy-voice,.cy-voice-orb{animation:none!important}}
+.cy-thread.btn{padding:12px 14px;border:1px solid color-mix(in srgb,var(--accent) 25%,transparent);border-radius:14px;background:color-mix(in srgb,var(--accent) 7%,transparent);color:var(--text);cursor:pointer;display:flex;width:100%;align-items:flex-start;flex-direction:column;text-align:left;white-space:normal;overflow-wrap:anywhere;gap:4px;margin-bottom:8px}
+.cy-thread.btn small{color:inherit;opacity:.72}
+.cy-thread.btn:hover{background:color-mix(in srgb,var(--accent) 15%,transparent)}
+.cy-thread[aria-current=true]{border-color:currentColor}
+.cy-chat-head .cy-row{max-width:100%}
+@media(max-width:700px){
+  .cy-chat-head .cy-row{width:100%;gap:6px}
+  .cy-chat-head .btn{flex:auto;font-size:13px;padding:8px 5px}
+  .cy-chat-head .cy-context{flex-basis:100%}
+}
diff --git a/public/cypher-ui.js b/public/cypher-ui.js
index 19a136c..17cd732 100644
--- a/public/cypher-ui.js
+++ b/public/cypher-ui.js
@@ -65,13 +65,39 @@ export async function cypherPage(state,save,openChat,{aiSettings,cypherDesktop})
     return {chat,pc};
   }
   const split=splitHistory(history);
-  const messages=split.chat.map(m=>({role:m.role,text:m.body}));
+  let thread=crypto.randomUUID(),messages=[],switching=false;
+  function switchChat(id=crypto.randomUUID(),rows=[]){
+    stop();
+    for(const f of [...attachments,...messages.flatMap(m=>m.files||[])])if(f.url)URL.revokeObjectURL(f.url);
+    attachments=[];
+    thread=id;
+    messages=rows.map(m=>({role:m.role,text:m.body}));
+    render();
+  }
+  async function showChats(){
+    const items=await api('/ai/threads');
+    if(!root.isConnected||view!=='chat')return;
+    const dialog=modal(tr('Мои чаты'),items.length?items.map(item=>
+      `<button class="btn cy-thread" type="button" data-thread="${esc(item.thread)}" aria-current="${thread===item.thread}">
+        <span>${esc(item.thread==='legacy'?tr('Прежняя переписка'):item.title)}</span>
+        <small>${esc(new Date(item.updated).toLocaleString())}</small></button>`).join(''):tx`<p>Здесь появятся ваши разговоры с Cypher.</p>`);
+    dialog.querySelectorAll('[data-thread]').forEach(button=>button.onclick=guard(async()=>{
+      if(switching||controller||voice)return;
+      const id=button.dataset.thread;
+      if(id===thread){dialog.close();return;}
+      switching=true;
+      try{
+        const rows=await api('/ai/threads/'+id);
+        if(dialog.open&&button.isConnected&&root.isConnected){dialog.close();switchChat(id,rows);}
+      }finally{switching=false;}
+    }));
+  }
   const pcLog=split.pc;
   const pcText=row=>String(row?.body||'').replace(/^💻 [^:]+:\s*/,'');
   const bubble=m=>`<article class="cy-msg ${m.role==='user'?'user':'assistant'}"><small>${m.role==='user'?esc(m.label||tr('Вы')):esc(m.label||name)}${m.voice?' · 🎙':''}</small>${m.files?.length?`<div class="cy-msg-media">${m.files.map(f=>f.url?`<img src="${esc(f.url)}" alt="${esc(f.name)}">`:`<span class="cy-msg-doc">📄 ${esc(f.name)}</span>`).join('')}</div>`:''}<div class="cy-msg-text">${esc(m.text)}</div></article>`;
   // opts.voice: the question came from voice mode; opts.onDelta gets the answer as it streams. Returns the answer.
   async function ask(text,context,opts={}){
-    if((!text&&!attachments.length)||controller)return '';
+    if((!text&&!attachments.length)||controller||switching)return '';
     const pc=context?.startsWith('pc:')?links.find(l=>'pc:'+l.id===context):null;
     if(pc){pcTarget=pc.id;view='pc';render();await command(text);return;}
     if(!config.configured){view='chat';render();return;}
@@ -84,7 +110,7 @@ export async function cypherPage(state,save,openChat,{aiSettings,cypherDesktop})
     controller=new AbortController();setStatus('thinking');
     try{
       if(context&&!confirm(tr('Передать разрешённые сообщения выбранного чата AI-провайдеру для этого запроса?')))throw Object.assign(new Error(tr('Запрос отменён')),{name:'AbortError'});
-      const r=await accountFetch('/api/ai/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,chat:context||undefined,media:sent.length?sent.map(f=>f.id):undefined}),signal:controller.signal});
+      const r=await accountFetch('/api/ai/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({thread,text,chat:context||undefined,media:sent.length?sent.map(f=>f.id):undefined}),signal:controller.signal});
       if(!r.ok)throw new Error((await r.json()).error);const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='',done=false;
       while(true){const part=await reader.read();if(part.done)break;buffer+=decoder.decode(part.value,{stream:true});let index;
         while((index=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,index);buffer=buffer.slice(index+2);const line=block.split('\n').find(l=>l.startsWith('data:'));if(!line)continue;
@@ -102,7 +128,7 @@ export async function cypherPage(state,save,openChat,{aiSettings,cypherDesktop})
   // ---- attachments: photos of a task, PDFs and text files go with the next question ---------------
   function pickFiles(capture){const input=document.createElement('input');input.type='file';input.multiple=true;input.accept='image/*,application/pdf,text/plain';if(capture)input.capture='environment';input.onchange=()=>addFiles([...input.files]);input.click();}
   async function addFiles(files){
-    const note=q('.cy-file');
+    const target=thread,note=q('.cy-file');
     for(const file of files){
       if(attachments.length>=4){toast(tr('Можно прикрепить до 4 файлов'));break;}
       const image=/^image\//.test(imageType(file)||file.type),type=file.type;
@@ -110,6 +136,7 @@ export async function cypherPage(state,save,openChat,{aiSettings,cypherDesktop})
       try{
         if(note)note.textContent=image?tr('Загружаю фото…'):tr('Загружаю файл…');
         const ready=image?await preparePhoto(file):file,media=await upload(ready);
+        if(thread!==target)return;
         attachments.push({id:media.id,name:file.name||media.name||tr('Фото'),type:ready.type,url:image?URL.createObjectURL(ready):''});
       }catch(error){toast(error.message||tr('Не удалось загрузить файл'));}
     }
@@ -232,7 +259,7 @@ export async function cypherPage(state,save,openChat,{aiSettings,cypherDesktop})
   }
   function chatView(){
     if(!config.configured)return tr(tx`<section class="cy-page"><h1>Чат</h1><p class="cy-sub">Модель не подключена.</p><button type="button" class="btn btn-primary" data-go="pc">К компьютеру</button></section>`);
-    return tx`<section class="cy-chat"><div class="cy-chat-head"><div><h2>Чат</h2><small>${esc(name)} отвечает на вопросы. Команды компьютера — во вкладке «Управление ПК».</small></div><div class="cy-row">${contextSelect()}<button type="button" class="btn" data-clear>Очистить</button></div></div>
+    return tx`<section class="cy-chat"><div class="cy-chat-head"><div><h2>Чат</h2><small>${esc(name)} отвечает на вопросы. Команды компьютера — во вкладке «Управление ПК».</small></div><div class="cy-row"><button type="button" class="btn btn-primary" data-new>+ Новый чат</button><button type="button" class="btn" data-threads>Мои чаты</button><button type="button" class="btn" data-clear>Удалить</button>${contextSelect()}</div></div>
       <div class="cy-messages" aria-live="polite">${messages.length?messages.map(bubble).join(''):tx`<div class="cy-empty"><canvas class="cy-orb cy-orb-small"></canvas><p>Начните разговор. ${esc(name)} запоминает историю этого чата.</p><div class="cy-tips"><button type="button" class="btn" data-attach>${svg('camera',16)} Фото задания — решу</button><button type="button" class="btn" data-voice>${svg('wave',16)} Поговорить голосом</button></div></div>`}</div>
       <div class="cy-attach-row" hidden></div>
       <form class="cy-composer holo holo-edge"><button type="button" class="cy-icon-btn" data-attach title="Прикрепить фото или файл" aria-label="Прикрепить фото или файл">${svg('clip')}</button><textarea name="text" rows="1" maxlength="8000" placeholder="Сообщение…"></textarea><button type="button" class="cy-icon-btn" data-mic title="Диктовка" aria-label="Диктовка">${svg('mic')}</button><button type="button" class="cy-icon-btn cy-voice-btn" data-voice title="Голосовой режим: разговор с ${esc(name)}" aria-label="Голосовой режим">${svg('wave')}</button><button class="cy-icon-btn cy-send" title="Отправить" aria-label="Отправить">${svg('up')}</button></form><small class="cy-file"></small></section>`;
@@ -292,13 +319,21 @@ export async function cypherPage(state,save,openChat,{aiSettings,cypherDesktop})
       if(pcTarget&&sessionStorage.getItem('cypher-context')?.startsWith('pc:'))context.value=sessionStorage.getItem('cypher-context');
       context.onchange=()=>{sessionStorage.setItem('cypher-context',context.value);area.placeholder=context.value.startsWith('pc:')?tr('Команда для компьютера…'):tr('Сообщение…');};context.onchange();
       area.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();composer.requestSubmit();}};area.oninput=()=>{area.style.height='auto';area.style.height=Math.min(area.scrollHeight,160)+'px';};
-      composer.onsubmit=guard(async e=>{e.preventDefault();const text=area.value.trim();area.value='';area.oninput();await ask(text,context.value);});
+      composer.onsubmit=guard(async e=>{e.preventDefault();if(controller||switching)return;const text=area.value.trim();area.value='';area.oninput();await ask(text,context.value);});
       area.addEventListener('paste',e=>{const files=[...(e.clipboardData?.files||[])];if(files.length){e.preventDefault();addFiles(files);}});
       const chat=q('.cy-chat');chat.addEventListener('dragover',e=>{if([...(e.dataTransfer?.types||[])].includes('Files')){e.preventDefault();chat.classList.add('cy-drop');}});
       chat.addEventListener('dragleave',e=>{if(!chat.contains(e.relatedTarget))chat.classList.remove('cy-drop');});
       chat.addEventListener('drop',e=>{e.preventDefault();chat.classList.remove('cy-drop');addFiles([...(e.dataTransfer?.files||[])]);});
       drawAttachments();
-      q('[data-clear]').onclick=guard(async()=>{if(!confirm(tr('Очистить историю чата с ')+name+'?'))return;await api('/ai/history','DELETE');messages.length=0;render();});
+      const busy=()=>{if(controller||voice||switching){toast(tr('Сначала завершите текущий запрос'));return true;}return false;};
+      q('[data-new]').onclick=()=>{if(!busy())switchChat();};
+      q('[data-threads]').onclick=guard(async()=>{if(!busy())await showChats();});
+      q('[data-clear]').onclick=guard(async()=>{
+        if(busy()||!messages.length||!confirm(tr('Удалить этот чат?')))return;
+        switching=true;
+        try{await api('/ai/threads/'+thread,'DELETE',{});switchChat();}
+        finally{switching=false;}
+      });
       const list=q('.cy-messages');list.scrollTop=list.scrollHeight;}
     root.querySelectorAll('[data-mic]').forEach(b=>b.onclick=()=>listen(b.closest('form').elements.text));
     root.querySelectorAll('[data-attach]').forEach(b=>b.onclick=()=>pickFiles());
diff --git a/server/ai.js b/server/ai.js
index eaf5739..e635b48 100644
--- a/server/ai.js
+++ b/server/ai.js
@@ -14,6 +14,10 @@ export function createAI({db,one,all,run,fail,now,id,rate,membership,family,vip,
     CREATE TABLE IF NOT EXISTS ai_memory(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),body TEXT,created INTEGER);
     CREATE TABLE IF NOT EXISTS ai_usage(user_id TEXT,day TEXT,n INTEGER,PRIMARY KEY(user_id,day));`);
   if(!all('PRAGMA table_info(ai_history)').some(c=>c.name==='scope'))db.exec("ALTER TABLE ai_history ADD COLUMN scope TEXT DEFAULT ''");
+  if(!all('PRAGMA table_info(ai_history)').some(c=>c.name==='thread'))
+    db.exec("ALTER TABLE ai_history ADD COLUMN thread TEXT NOT NULL DEFAULT 'legacy'");
+  db.exec('CREATE INDEX IF NOT EXISTS ai_history_thread ON ai_history(user_id,thread,created)');
+  const validThread=value=>typeof value==='string'&&/^(legacy|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(value);
   if(!all('PRAGMA table_info(ai_memory)').some(c=>c.name==='used'))db.exec('ALTER TABLE ai_memory ADD COLUMN used INTEGER DEFAULT 0');
   const base=()=>process.env.AI_BASE_URL||'https://api.openai.com/v1';
   const models=()=> (process.env.AI_MODELS||process.env.AI_MODEL||'gpt-4.1-mini').split(',').map(s=>s.trim());
@@ -85,7 +89,28 @@ export function createAI({db,one,all,run,fail,now,id,rate,membership,family,vip,
     }
     // The signed Cypher for Windows release; fetched from the public update channel, never from user input.
     if(path==='/api/ai/cypher'&&req.method==='GET'){const {release,error}=await cypherRelease.get();json({release,error});return true;}
-    if(path==='/api/ai/history'&&req.method==='GET'){json(all("SELECT id,role,body,created,COALESCE(scope,'') scope FROM ai_history WHERE user_id=? ORDER BY created DESC LIMIT 100",user.id).reverse());return true;}
+    if(path==='/api/ai/threads'&&req.method==='GET'){
+      json(all(`WITH titles AS (
+        SELECT thread,substr(body,1,72) title,ROW_NUMBER() OVER(PARTITION BY thread ORDER BY created,id) pos,
+          MAX(created) OVER(PARTITION BY thread) updated
+        FROM ai_history WHERE user_id=? AND role='user' AND COALESCE(scope,'')!='pc'
+      ) SELECT thread,title,updated FROM titles WHERE pos=1 ORDER BY updated DESC`,user.id));
+      return true;
+    }
+    if(path.startsWith('/api/ai/threads/')){
+      const thread=path.slice('/api/ai/threads/'.length);
+      if(!validThread(thread))fail(400,'Некорректный чат');
+      const filter="WHERE user_id=? AND thread=? AND COALESCE(scope,'')!='pc'";
+      if(req.method==='GET'){
+        json(all(`SELECT role,body FROM ai_history ${filter} ORDER BY created,id`,user.id,thread));
+        return true;
+      }
+      if(req.method==='DELETE'){
+        run(`DELETE FROM ai_history ${filter}`,user.id,thread);
+        json({ok:true});return true;
+      }
+    }
+    if(path==='/api/ai/history'&&req.method==='GET'){json(all("SELECT id,role,body,created,COALESCE(scope,'') scope FROM ai_history WHERE user_id=? AND thread='legacy' ORDER BY created DESC LIMIT 100",user.id).reverse());return true;}
     if(path==='/api/ai/history'&&req.method==='DELETE'){run("DELETE FROM ai_history WHERE user_id=? AND COALESCE(scope,'')!='pc'",user.id);json({ok:true});return true;}
     if(path==='/api/ai/memory'){
       if(req.method==='GET')json(all('SELECT id,body,created,COALESCE(used,0) used FROM ai_memory WHERE user_id=? ORDER BY created DESC',user.id));
@@ -136,8 +161,10 @@ export function createAI({db,one,all,run,fail,now,id,rate,membership,family,vip,
     const text=String(b.text||'').trim()||(mediaIds.length?'Посмотри на вложение. Если на нём задание — реши его по шагам и дай ответ.':'');if(!text||text.length>8000)fail(400,'Вопрос должен содержать 1–8000 символов');
     let model=models().includes(s.model)&&(vip.active(user.id)||s.model===models()[0])?s.model:models()[0];
     const chats=(Array.isArray(s.chatIds)?s.chatIds:[]).slice(0,100).flatMap(key=>{try{const c=permitted(user.id,key);return[{id:c.id,title:c.title,kind:c.kind}];}catch{return[];}});
+    const thread=b.thread===undefined?'legacy':b.thread;
+    if(!validThread(thread))fail(400,'Некорректный чат');
     const scope=JSON.stringify({chats:chats.map(c=>c.id).sort(),permissions:s});
-    const input=all('SELECT role,body FROM ai_history WHERE user_id=? AND scope=? ORDER BY created DESC LIMIT 12',user.id,scope).reverse().map(m=>({role:m.role,content:m.body}));
+    const input=all('SELECT role,body FROM ai_history WHERE user_id=? AND thread=? AND scope=? ORDER BY created DESC LIMIT 12',user.id,thread,scope).reverse().map(m=>({role:m.role,content:m.body}));
     // History is only the user's direct AI dialogue; imported chat context is never persisted into user turns.
     // After permissions change, old model answers may contain quoted data, so do not replay them automatically.
     input.push({role:'user',content:text});const questionAt=input.length-1;
@@ -181,7 +208,11 @@ export function createAI({db,one,all,run,fail,now,id,rate,membership,family,vip,
       }}finally{clearInterval(ping);}
       if(!completed)fail(502,'Достигнут лимит инструментов AI');
       if(controller.signal.aborted)fail(409,'Запрос отменён');
-      run('INSERT INTO ai_history VALUES(?,?,?,?,?,?)',id(),user.id,'user',(parts.length?'📎 ':'')+text,now(),scope);run('INSERT INTO ai_history VALUES(?,?,?,?,?,?)',id(),user.id,'assistant',answer,now()+1,scope);
+      const created=now();
+      run(`INSERT INTO ai_history(id,user_id,role,body,created,scope,thread)
+           VALUES(?,?,?,?,?,?,?),(?,?,?,?,?,?,?)`,
+          id(),user.id,'user',(parts.length?'📎 ':'')+text,created,scope,thread,
+          id(),user.id,'assistant',answer,created+1,scope,thread);
       if(memoryRows.length&&answer){const hay=answer.toLowerCase();for(const m of memoryRows){const needle=String(m.body||'').trim().toLowerCase();if(needle.length>=8&&hay.includes(needle))run('UPDATE ai_memory SET used=? WHERE id=? AND user_id=?',now(),m.id,user.id);}}
       send('done',{});
     }catch(error){send('error',{error:error.status?error.message:'AI временно недоступен. Проверьте подключение и повторите запрос.'});}finally{clearTimeout(timeout);active.get(user.id)?.delete(controller);if(!active.get(user.id)?.size)active.delete(user.id);res.end();}return true;
DIFF91
 [[ $(digest) == "$new" ]] || die "Patch mismatch"
 for f in server/ai.js public/cypher-ui.js; do "$nodebin" --input-type=module --check < "$f"; done
)
"$nodebin" --input-type=module - "$pid" "$backup" <<'JS'
import {readFileSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {DatabaseSync,backup} from 'node:sqlite';
const [pid,dir]=process.argv.slice(2);
const vars=readFileSync('/proc/'+pid+'/environ','utf8').split('\0');
const env=k=>vars.find(x=>x.startsWith(k+'='))?.slice(k.length+1);
if(env('TURSO_DATABASE_URL')){
  if(process.env.TURSO_BACKUP_CONFIRMED!=='yes')throw Error('Turso: take a provider backup first. Then run TURSO_BACKUP_CONFIRMED=yes bash "$f"');
}else{
  const path=realpathSync(resolve(env('DATA_DIR')||'data','cipherion.sqlite'));
  const db=new DatabaseSync(path,{readOnly:true});
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='ai_history'").get())throw Error('Unexpected database');
  const dest=resolve(dir,'cipherion.sqlite');
  await backup(db,dest);db.close();
  const copy=new DatabaseSync(dest,{readOnly:true});
  if(copy.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('Backup failed');
  copy.close();
}
JS
[[ $(digest) == "$old" && $(getpid) == "$pid" && $(readlink -f "$release") == "$app" ]] || die "Deployment changed"
restore(){
  trap - EXIT INT TERM HUP
  echo 'Update failed. Restoring compatible code, keeping database and backup.'
  for f in "${files[@]}"; do mv -fT "$work/restore/$f" "$f"; done
  restart || echo "Check $manager restart permissions"
  exit 1
}
trap restore EXIT
trap 'exit 1' INT TERM HUP
for f in "${files[@]}"; do mv -fT "$work/update/$f" "$f"; done
[[ $(digest) == "$new" ]]
restart
for n in {1..8}; do
  sleep 2
  if [[ $(getpid) != "$pid" ]] && site 2>/dev/null; then
    trap - EXIT INT TERM HUP
    for f in "${files[@]}"; do rm -f -- "$work/restore/$f"; done
    rmdir "$work/"{restore,update}/{public,server} "$work/"{restore,update} "$work"
    exit 0
  fi
done
die "New bundle not visible or health check failed"
