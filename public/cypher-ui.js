// The AI tab in the look of the Cypher desktop app: the same emerald HUD, orb, home screen, chat and PC control.
// Answers come from the server's AI (/api/ai/chat) or, for «💻 Компьютер», from Cypher on a linked PC.
import {t as tr,tx} from './i18n.js';
import {accountFetch,draftKey} from './account-context.js';
import {$,esc,api,upload,guard,toast,modal} from './ui.js';
import {createOrb} from './cypher-orb.js';
import {preparePhoto,imageType} from './media-compress.js';
import {runOnPC,approveCypher,cypherComputers} from './cypher-link.js';

const ICONS={
  home:'<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  chat:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  pc:'<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
  memory:'<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M12 5v13"/>',
  settings:'<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  mic:'<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
  up:'<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  stop:'<rect width="14" height="14" x="5" y="5" rx="2"/>',
  clip:'<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  stopwatch:'<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  wave:'<path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/>',
  camera:'<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  close:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  micoff:'<path d="m2 2 20 20"/><path d="M18.89 13.23A7 7 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M12 19v3"/>',
  phone:'<path d="M10.7 13.3a16 16 0 0 0 4.2 2.9l1.6-1.6a1 1 0 0 1 1-.25 11 11 0 0 0 3.5.56 1 1 0 0 1 1 1V19a1 1 0 0 1-1 1A17 17 0 0 1 4 3a1 1 0 0 1 1-1h3.1a1 1 0 0 1 1 1c0 1.2.2 2.4.56 3.5a1 1 0 0 1-.25 1L7.8 9.1a16 16 0 0 0 2.9 4.2z"/>',
};
const svg=(name,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
const NAV=[['home',tr('Главная')],['chat',tr('Чат')],['pc',tr('Управление ПК')],['memory',tr('Память')],['settings',tr('Настройки')]];
const STATUS={idle:tr('Ожидание'),listening:tr('Слушаю'),thinking:tr('Думаю'),responding:tr('Отвечаю'),executing:tr('Выполняю на ПК'),error:tr('Ошибка'),offline:tr('Не в сети')};
const greeting=h=>h>=5&&h<12?tr('Доброе утро'):h>=12&&h<18?tr('Добрый день'):h>=18&&h<23?tr('Добрый вечер'):tr('Доброй ночи');
const QUICK=[[tr('Браузер'),tr('открой браузер')],['YouTube',tr('открой YouTube')],['Telegram',tr('открой телеграм')],['Discord',tr('открой дискорд')],['Spotify',tr('открой спотифай')],['Steam',tr('открой стим')],[tr('Проводник'),tr('открой проводник')],[tr('Загрузки'),tr('открой загрузки')],[tr('Блокнот'),tr('открой блокнот')],[tr('Калькулятор'),tr('открой калькулятор')],[tr('Диспетчер задач'),tr('открой диспетчер задач')],[tr('Параметры'),tr('открой параметры windows')],[tr('Что на экране?'),tr('что сейчас на экране?')],[tr('⏯ Пауза / Play'),tr('пауза')],[tr('⏭ Следующий трек'),tr('следующий трек')],[tr('Свернуть все окна'),tr('сверни все окна')],[tr('Заблокировать ПК'),tr('заблокируй компьютер')]];
const ring=(label,value,detail,pct,go)=>{const l=2*Math.PI*26,p=Math.max(0,Math.min(100,pct??0));const inner=`<svg width="64" height="64" viewBox="0 0 64 64" class="cy-gauge"><circle cx="32" cy="32" r="26" fill="none" style="stroke:color-mix(in srgb,var(--cy-arc) 12%,transparent)" stroke-width="5"/><circle cx="32" cy="32" r="26" fill="none" stroke-width="5" stroke-linecap="round" stroke-dasharray="${l}" stroke-dashoffset="${l-l*p/100}" style="stroke:var(--cy-arc);filter:drop-shadow(0 0 4px var(--cy-arc))"/></svg><div class="cy-card-text"><div class="hud-label">${esc(label)}</div><div class="cy-card-value">${esc(value)}</div>${detail?`<div class="cy-card-detail">${esc(detail)}</div>`:''}</div>`;return go?`<button type="button" class="cy-card holo holo-edge" data-go="${go}">${inner}</button>`:`<div class="cy-card holo holo-edge">${inner}</div>`;};

export async function cypherPage(state,save,openChat,{aiSettings,cypherDesktop}){
  const pending=$('.workspace > .tab-pending');
  const [config,history,links,memory]=await Promise.all([api('/ai/config'),api('/ai/history'),api('/cypher/links').then(d=>d.links).catch(()=>[]),api('/ai/memory').catch(()=>[])]);
  if(state.tab!=='ai'||(pending&&!pending.isConnected))return;
  const persona=config.settings.assistant!=='cipherion',name=persona?'Cypher':'Cipherion AI';
  let view=sessionStorage.getItem('cypher-view')||'home',orb=null,status='idle',controller=null,recognition=null,attachments=[],voice=null,pcTarget=links[0]?.id||'';
  const root=document.createElement('div');root.className='cy-app';$('.workspace').replaceChildren(root);document.querySelector('.shell')?.classList.add('ai-wide');
  root.innerHTML=tx`<header class="cy-top"><div class="cy-brand"><span class="cy-dot"></span><span class="cy-logo">Cypher</span><span class="cy-ver">web</span><span class="cy-status"><i></i><b>${STATUS.idle}</b></span></div><button class="btn cy-stop" type="button">${svg('stopwatch',16)} Остановить</button></header><div class="cy-body"><nav class="cy-nav">${NAV.map(([id,label])=>`<button type="button" data-cy-view="${id}" title="${label}">${svg(id)}<span>${label}</span></button>`).join('')}</nav><main class="cy-main grid-bg-wrap"><div class="cy-grid" aria-hidden="true"></div><div class="cy-view"></div></main></div>`;
  const q=s=>$(s,root),setStatus=next=>{status=next;q('.cy-status b').textContent=STATUS[next]||STATUS.idle;q('.cy-status').dataset.state=next;orb?.set(next==='executing'?'executing':next);const label=q('.cy-orb-label');if(label)label.textContent=(STATUS[next]||'').toUpperCase();};
  const stop=()=>{controller?.abort();recognition?.stop();window.speechSynthesis?.cancel();voice?.end();setStatus('idle');};
  q('.cy-stop').onclick=stop;window.addEventListener('account-change',stop,{once:true});
  const speak=text=>{if(!config.settings.speak||!window.speechSynthesis)return;const s=new SpeechSynthesisUtterance(text);s.voice=speechSynthesis.getVoices().find(v=>v.name===config.settings.voiceName)||null;s.lang='ru-RU';s.onstart=()=>setStatus('responding');s.onend=()=>setStatus('idle');speechSynthesis.speak(s);};
  const listen=input=>{const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){toast(tr('Распознавание речи недоступно в этом браузере. Используйте диктовку клавиатуры.'));return;}
    if(status==='listening'){recognition?.stop();return;}window.speechSynthesis?.cancel();recognition=new R();recognition.lang='ru-RU';recognition.interimResults=true;
    recognition.onstart=()=>setStatus('listening');recognition.onend=()=>{if(status==='listening')setStatus('idle');if(input.value.trim())input.form?.requestSubmit();};recognition.onerror=e=>{toast(tr('Микрофон: ')+e.error);setStatus('idle');};
    recognition.onresult=e=>input.value=[...e.results].map(r=>r[0].transcript).join(' ');recognition.start();};

  // ---- conversation -------------------------------------------------------------------------
  function splitHistory(rows){
    const chat=[],pc=[];
    for(let i=0;i<rows.length;i++){
      const m=rows[i];
      if(m.scope==='pc'){pc.push(m);continue;}
      if(m.role==='user'&&String(m.body).startsWith('💻 ')){
        pc.push(m);
        const next=rows[i+1];
        if(next&&next.role==='assistant'&&!next.scope){pc.push(next);i++;}
        continue;
      }
      chat.push(m);
    }
    return {chat,pc};
  }
  const split=splitHistory(history);
  let thread=crypto.randomUUID(),messages=[],switching=false;
  function switchChat(id=crypto.randomUUID(),rows=[]){
    stop();
    for(const f of [...attachments,...messages.flatMap(m=>m.files||[])])if(f.url)URL.revokeObjectURL(f.url);
    attachments=[];
    thread=id;
    messages=rows.map(m=>({role:m.role,text:m.body}));
    render();
  }
  async function showChats(){
    const items=await api('/ai/threads');
    if(!root.isConnected||view!=='chat')return;
    const dialog=modal(tr('Мои чаты'),items.length?items.map(item=>
      `<button class="btn cy-thread" type="button" data-thread="${esc(item.thread)}" aria-current="${thread===item.thread}">
        <span>${esc(item.thread==='legacy'?tr('Прежняя переписка'):item.title)}</span>
        <small>${esc(new Date(item.updated).toLocaleString())}</small></button>`).join(''):tx`<p>Здесь появятся ваши разговоры с Cypher.</p>`);
    dialog.querySelectorAll('[data-thread]').forEach(button=>button.onclick=guard(async()=>{
      if(switching||controller||voice)return;
      const id=button.dataset.thread;
      if(id===thread){dialog.close();return;}
      switching=true;
      try{
        const rows=await api('/ai/threads/'+id);
        if(dialog.open&&button.isConnected&&root.isConnected){dialog.close();switchChat(id,rows);}
      }finally{switching=false;}
    }));
  }
  const pcLog=split.pc;
  const pcText=row=>String(row?.body||'').replace(/^💻 [^:]+:\s*/,'');
  const bubble=m=>`<article class="cy-msg ${m.role==='user'?'user':'assistant'}"><small>${m.role==='user'?esc(m.label||tr('Вы')):esc(m.label||name)}${m.voice?' · 🎙':''}</small>${m.files?.length?`<div class="cy-msg-media">${m.files.map(f=>f.url?`<img src="${esc(f.url)}" alt="${esc(f.name)}">`:`<span class="cy-msg-doc">📄 ${esc(f.name)}</span>`).join('')}</div>`:''}<div class="cy-msg-text">${esc(m.text)}</div></article>`;
  // opts.voice: the question came from voice mode; opts.onDelta gets the answer as it streams. Returns the answer.
  async function ask(text,context,opts={}){
    if((!text&&!attachments.length)||controller||switching)return '';
    const pc=context?.startsWith('pc:')?links.find(l=>'pc:'+l.id===context):null;
    if(pc){pcTarget=pc.id;view='pc';render();await command(text);return;}
    if(!config.configured){view='chat';render();return;}
    if(view!=='chat'){view='chat';render();}
    const list=q('.cy-messages');if(!list)return;
    const sent=attachments.splice(0);drawAttachments();list.querySelector('.cy-empty')?.remove();
    messages.push({role:'user',text:text||(sent.some(f=>f.url)?tr('Реши задание на фото'):tr('Посмотри файл')),label:tr('Вы'),files:sent,voice:!!opts.voice});list.insertAdjacentHTML('beforeend',bubble(messages.at(-1)));
    const reply={role:'assistant',text:'',label:name};messages.push(reply);list.insertAdjacentHTML('beforeend',bubble(reply));
    const out=list.lastElementChild.querySelector('.cy-msg-text');list.scrollTop=list.scrollHeight;
    controller=new AbortController();setStatus('thinking');
    try{
      if(context&&!confirm(tr('Передать разрешённые сообщения выбранного чата AI-провайдеру для этого запроса?')))throw Object.assign(new Error(tr('Запрос отменён')),{name:'AbortError'});
      const r=await accountFetch('/api/ai/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({thread,text,chat:context||undefined,media:sent.length?sent.map(f=>f.id):undefined}),signal:controller.signal});
      if(!r.ok)throw new Error((await r.json()).error);const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='',done=false;
      while(true){const part=await reader.read();if(part.done)break;buffer+=decoder.decode(part.value,{stream:true});let index;
        while((index=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,index);buffer=buffer.slice(index+2);const line=block.split('\n').find(l=>l.startsWith('data:'));if(!line)continue;
          const d=JSON.parse(line.slice(5)),event=block.split('\n').find(l=>l.startsWith('event:'))?.slice(6).trim();
          if(event==='delta'){if(status!=='responding')setStatus('responding');reply.text+=d.text;out.textContent=reply.text;list.scrollTop=list.scrollHeight;opts.onDelta?.(d.text);}
          if(event==='error')throw new Error(d.error);if(event==='done')done=true;
          if(event==='action'){const b=document.createElement('button');b.className='btn cy-action';b.textContent=d.action==='draft'?tr('Просмотреть черновик'):d.action==='open_chat'?tr('Открыть чат'):d.action==='calls'?tr('Показать звонки'):tr('Открыть настройки');
            b.onclick=guard(async()=>{if(d.action==='open_chat')await openChat(d.chat);else if(d.action==='draft'){modal(tr('Черновик — проверьте перед отправкой'),tx`<textarea id="cy-draft" rows="6">${esc(d.text)}</textarea><button class="primary" id="cy-use-draft">Перенести в поле ввода</button>`);$('#cy-use-draft').onclick=guard(async()=>{const draft=$('#cy-draft').value;$('#modal').close();await openChat(d.chat);$('#draft').value=draft;sessionStorage.setItem(draftKey(d.chat),draft);});}else toast(tr('Откройте «Настройки» в нижнем меню'));});out.after(b);}}}
      if(!done)throw new Error(tr('Соединение прервано. Повторите запрос.'));if(!opts.voice)speak(reply.text);
    }catch(error){reply.text=reply.text||'';opts.onError?.(error);const note=document.createElement('p');note.className='cy-note';note.textContent=error.name==='AbortError'?tr('Остановлено.'):error.message;out.after(note);if(error.name!=='AbortError'){setStatus('error');setTimeout(()=>status==='error'&&setStatus('idle'),2500);}}
    finally{controller=null;if(status!=='responding'&&status!=='error')setStatus('idle');if(!window.speechSynthesis?.speaking&&status==='responding')setStatus('idle');}
    return reply.text;
  }

  // ---- attachments: photos of a task, PDFs and text files go with the next question ---------------
  function pickFiles(capture){const input=document.createElement('input');input.type='file';input.multiple=true;input.accept='image/*,application/pdf,text/plain';if(capture)input.capture='environment';input.onchange=()=>addFiles([...input.files]);input.click();}
  async function addFiles(files){
    const target=thread,note=q('.cy-file');
    for(const file of files){
      if(attachments.length>=4){toast(tr('Можно прикрепить до 4 файлов'));break;}
      const image=/^image\//.test(imageType(file)||file.type),type=file.type;
      if(!image&&type!=='application/pdf'&&!type.startsWith('text/')){toast(tr('Прикрепите фото, PDF или текстовый файл'));continue;}
      try{
        if(note)note.textContent=image?tr('Загружаю фото…'):tr('Загружаю файл…');
        const ready=image?await preparePhoto(file):file,media=await upload(ready);
        if(thread!==target)return;
        attachments.push({id:media.id,name:file.name||media.name||tr('Фото'),type:ready.type,url:image?URL.createObjectURL(ready):''});
      }catch(error){toast(error.message||tr('Не удалось загрузить файл'));}
    }
    if(note)note.textContent='';drawAttachments();
  }
  function drawAttachments(){
    const row=q('.cy-attach-row'),area=q('.cy-composer textarea');if(!row)return;
    row.hidden=!attachments.length;
    row.innerHTML=attachments.map((f,i)=>tx`<span class="cy-chip">${f.url?`<img src="${esc(f.url)}" alt="">`:`<b>📄</b>`}<em>${esc(f.name)}</em><button type="button" data-unattach="${i}" aria-label="Убрать">${svg('close',14)}</button></span>`).join('')+(attachments.some(f=>f.url)?tr(tx`<button type="button" class="btn cy-chip-ask" data-solve>Реши задание</button><button type="button" class="btn cy-chip-ask" data-explain>Объясни</button>`):'');
    row.querySelectorAll('[data-unattach]').forEach(b=>b.onclick=()=>{const [f]=attachments.splice(Number(b.dataset.unattach),1);if(f?.url)URL.revokeObjectURL(f.url);drawAttachments();});
    const send=text=>guard(async()=>{const context=q('.cy-context');await ask(text,context&&!context.value.startsWith('pc:')?context.value:'');});
    const solve=row.querySelector('[data-solve]');if(solve)solve.onclick=send(tr('Реши задание на фото по шагам и дай ответ.'));
    const explain=row.querySelector('[data-explain]');if(explain)explain.onclick=send(tr('Объясни, что на фото, простыми словами.'));
    if(area)area.placeholder=attachments.length?tr('Что сделать с фото?'):tr('Сообщение…');
  }

  // ---- voice mode: a spoken conversation — listen, answer aloud, listen again --------------------
  const forSpeech=text=>String(text).replace(/```[\s\S]*?```/g,tr(' фрагмент кода ')).replace(/`([^`]*)`/g,'$1').replace(/\\[()[\]]/g,' ').replace(/[*_#>~|]+/g,' ').replace(/https?:\/\/\S+/g,tr(' ссылка ')).replace(/\s+/g,' ').trim();
  function ruVoice(){const voices=window.speechSynthesis?.getVoices()||[];return voices.find(v=>v.name===config.settings.voiceName)||voices.find(v=>/^ru/i.test(v.lang)&&/google|natural|neural|milena|online/i.test(v.name))||voices.find(v=>/^ru/i.test(v.lang))||null;}
  function voiceMode(){
    if(voice)return;
    if(!config.configured){toast(tr('Модель AI ещё не подключена на сервере'));return;}
    const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
    const canRecord=!!(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder&&config.transcription);
    if(!Recognition&&!canRecord){toast(tr('Голосовой режим недоступен в этом браузере. Откройте Cipherion в Chrome, Edge или Safari.'));return;}
    if(view!=='chat'){view='chat';render();}
    recognition?.stop();window.speechSynthesis?.cancel();
    const layer=document.createElement('div');layer.className='cy-app cy-voice';layer.setAttribute('role','dialog');layer.setAttribute('aria-label',tr('Голосовой режим'));
    layer.innerHTML=tx`<div class="cy-voice-top"><span class="hud-label">Голосовой режим · ${esc(name)}</span><button type="button" class="cy-icon-btn" data-v-close aria-label="Закрыть">${svg('close')}</button></div>
      <div class="cy-voice-center"><button type="button" class="cy-voice-orb" data-v-orb aria-label="Перебить и говорить"><canvas class="cy-orb"></canvas></button><div class="cy-voice-state" aria-live="polite">Подключаю микрофон…</div><p class="cy-voice-you"></p><p class="cy-voice-ai"></p></div>
      <div class="cy-voice-files"></div>
      <div class="cy-voice-bar"><button type="button" class="cy-voice-round" data-v-mute aria-label="Выключить микрофон">${svg('mic',22)}</button><button type="button" class="cy-voice-round" data-v-photo aria-label="Показать фото">${svg('camera',22)}</button><button type="button" class="cy-voice-round end" data-v-end aria-label="Завершить">${svg('phone',22)}</button></div>
      <p class="cy-voice-hint">Говорите — ${esc(name)} ответит голосом. Нажмите на сферу, чтобы перебить.</p>`;
    document.body.append(layer);
    const $v=sel=>layer.querySelector(sel),stateEl=$v('.cy-voice-state'),youEl=$v('.cy-voice-you'),aiEl=$v('.cy-voice-ai');
    const vorb=createOrb($v('.cy-orb'),{size:Math.min(260,Math.max(180,innerWidth-120))});
    let active=true,muted=false,phase='',turn=0,rec=null,stream=null,media=null,queue=0,spoken='',buffer='',lastUtterance=null;
    const LABEL={listening:tr('Слушаю…'),hearing:tr('Слушаю…'),thinking:tr('Думаю…'),speaking:tr('Отвечаю…'),paused:tr('Микрофон выключен — нажмите 🎙'),sending:tr('Распознаю…')};
    const setPhase=p=>{phase=p;layer.dataset.phase=p;stateEl.textContent=LABEL[p]||'';vorb.set(p==='speaking'?'responding':p==='paused'?'idle':p==='sending'?'thinking':p==='hearing'?'listening':p);setStatus(p==='speaking'?'responding':p==='paused'||p==='sending'?(p==='sending'?'thinking':'idle'):p==='hearing'?'listening':p);};
    const drawFiles=()=>{$v('.cy-voice-files').innerHTML=attachments.map(f=>f.url?`<img src="${esc(f.url)}" alt="">`:`<span>📄 ${esc(f.name)}</span>`).join('');};drawFiles();
    // iOS lets a page speak only after a tap: this one opened voice mode.
    try{const warm=new SpeechSynthesisUtterance(' ');warm.volume=0;speechSynthesis.speak(warm);}catch{}
    function say(text){
      const clean=forSpeech(text);if(!clean||!window.speechSynthesis)return;
      const u=new SpeechSynthesisUtterance(clean);u.voice=ruVoice();u.lang=u.voice?.lang||'ru-RU';u.rate=1.05;queue++;lastUtterance=u;
      u.onend=u.onerror=()=>{queue=Math.max(0,queue-1);if(!queue&&phase==='speaking'&&!controller)afterSpeech();};
      speechSynthesis.speak(u);
    }
    // Speak finished sentences while the answer is still streaming.
    function feed(delta){buffer+=delta;let m;while((m=buffer.match(/^[\s\S]*?[.!?…:;\n](\s|$)/))&&m[0].trim().length>1){const part=m[0];buffer=buffer.slice(part.length);if(phase!=='speaking')setPhase('speaking');spoken+=part;say(part);}}
    function afterSpeech(){if(!active)return;aiEl.classList.add('done');setTimeout(listen,350);}
    function recognize(){return new Promise(resolve=>{
      let finalText='',interim='';rec=new Recognition();rec.lang='ru-RU';rec.interimResults=true;rec.continuous=false;rec.maxAlternatives=1;
      rec.onresult=e=>{finalText='';interim='';for(const r of e.results){if(r.isFinal)finalText+=r[0].transcript;else interim+=r[0].transcript;}if(phase==='listening')setPhase('hearing');youEl.textContent=(finalText+' '+interim).trim();};
      rec.onerror=e=>{if(e.error==='not-allowed'||e.error==='service-not-allowed'){toast(tr('Разрешите доступ к микрофону в настройках браузера'));end();}};
      rec.onend=()=>{rec=null;resolve((finalText||interim).trim());};
      try{rec.start();}catch{rec=null;resolve('');}
    });}
    // Browsers without speech recognition: record until a pause and let the server turn it into text.
    async function record(){
      stream??=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
      const audio=new (window.AudioContext||window.webkitAudioContext)(),analyser=audio.createAnalyser();audio.createMediaStreamSource(stream).connect(analyser);analyser.fftSize=1024;
      const data=new Uint8Array(analyser.fftSize),chunks=[];media=new MediaRecorder(stream);media.ondataavailable=e=>e.data.size&&chunks.push(e.data);
      const started=Date.now();let heard=0,quietSince=0;media.start(250);
      await new Promise(resolve=>{const tick=()=>{
        if(!active||!media||media.state!=='recording')return resolve();
        analyser.getByteTimeDomainData(data);let sum=0;for(const v of data)sum+=(v-128)**2;const level=Math.sqrt(sum/data.length);
        if(level>9){heard||=Date.now();quietSince=0;if(phase==='listening')setPhase('hearing');}else if(heard&&!quietSince)quietSince=Date.now();
        if((heard&&quietSince&&Date.now()-quietSince>1100)||Date.now()-started>30000||(!heard&&Date.now()-started>9000))return resolve();
        requestAnimationFrame(tick);};tick();});
      const blob=await new Promise(resolve=>{if(!media||media.state!=='recording')return resolve(null);media.onstop=()=>resolve(new Blob(chunks,{type:media.mimeType||'audio/webm'}));media.stop();});
      media=null;audio.close();if(!active||!blob||!heard||blob.size<2000)return '';
      setPhase('sending');
      const file=new File([blob],'voice.'+(blob.type.includes('mp4')?'m4a':'webm'),{type:blob.type.split(';')[0]||'audio/webm'});
      const uploaded=await upload(file);return (await api('/ai/transcribe','POST',{media:uploaded.id})).text||'';
    }
    async function listen(){
      if(!active)return;const my=++turn;if(muted){setPhase('paused');return;}
      youEl.textContent='';setPhase('listening');
      let text='';try{text=Recognition?await recognize():await record();}catch(error){if(!active)return;toast(error.message||tr('Микрофон недоступен'));setPhase('paused');muted=true;layer.classList.add('muted');return;}
      if(!active||muted||my!==turn)return;
      if(!text){setTimeout(()=>my===turn&&listen(),250);return;}
      if(/^(стоп|хватит|пока|закончить|выход)[.!]?$/i.test(text)){end();return;}
      youEl.textContent=text;aiEl.textContent='';aiEl.classList.remove('done');spoken='';buffer='';queue=0;setPhase('thinking');
      const answer=await ask(text,'',{voice:true,onDelta:d=>{aiEl.textContent+=d;feed(d);},onError:error=>{if(error.name!=='AbortError')say(error.message);}});
      drawFiles();if(!active||my!==turn)return;
      const rest=forSpeech(buffer);buffer='';if(rest){setPhase('speaking');say(rest);}
      if(!answer&&!rest&&!queue){afterSpeech();return;}
      if(phase!=='speaking'&&!queue)afterSpeech();
      else if(phase==='speaking'&&!queue&&!window.speechSynthesis?.speaking)afterSpeech();
    }
    function interrupt(){if(phase==='speaking'||phase==='thinking'){turn++;setPhase('listening');queue=0;window.speechSynthesis?.cancel();controller?.abort();aiEl.classList.add('done');setTimeout(listen,200);}else if(phase==='paused'){muted=false;layer.classList.remove('muted');listen();}}
    function end(){
      if(!active)return;active=false;voice=null;
      try{rec?.abort();}catch{}try{if(media?.state==='recording')media.stop();}catch{}stream?.getTracks().forEach(t=>t.stop());
      window.speechSynthesis?.cancel();controller?.abort();vorb.stop();layer.classList.add('closing');setTimeout(()=>layer.remove(),200);setStatus('idle');
      window.removeEventListener('account-change',end);
    }
    voice={end};window.addEventListener('account-change',end);
    $v('[data-v-close]').onclick=end;$v('[data-v-end]').onclick=end;$v('[data-v-orb]').onclick=interrupt;
    $v('[data-v-mute]').onclick=()=>{muted=!muted;layer.classList.toggle('muted',muted);$v('[data-v-mute]').innerHTML=svg(muted?'micoff':'mic',22);
      if(muted){try{rec?.abort();}catch{}try{if(media?.state==='recording')media.stop();}catch{}if(phase==='listening'||phase==='hearing')setPhase('paused');}else if(phase==='paused')listen();};
    $v('[data-v-photo]').onclick=()=>{const input=document.createElement('input');input.type='file';input.accept='image/*';input.onchange=async()=>{await addFiles([...input.files]);drawFiles();if(attachments.length)toast(tr('Фото прикреплено — задайте вопрос голосом'));};input.click();};
    if(window.speechSynthesis&&!speechSynthesis.getVoices().length)speechSynthesis.addEventListener?.('voiceschanged',()=>{},{once:true});
    listen();
  }

  // ---- views ---------------------------------------------------------------------------------
  const contextSelect=()=>tx`<select class="field cy-context" aria-label="Контекст"><option value="">Только вопрос, без чатов</option>${links.length?tx`<optgroup label="Cypher на компьютере — выполнить на ПК">${links.map(l=>`<option value="pc:${esc(l.id)}">💻 ${esc(l.device)}${l.online?'':tr(' · не в сети')}</option>`).join('')}</optgroup>`:''}<optgroup label="Чаты (разрешённые в настройках AI)">${state.chats.map(c=>`<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('')}</optgroup></select>`;
  function homeView(){
    const now=new Date(),pc=links.find(l=>l.online)||links[0];
    const last=pcText([...pcLog].reverse().find(m=>m.role==='user'));
    const lastMem=memory[0];
    const sub=config.configured?tr('Вопросы — во вкладке «Чат».'):links.length?tr('Модель не подключена. Компьютером можно управлять во вкладке рядом.'):tr('Модель не подключена. Подключите компьютер в «Настройках».');
    const modelValue=config.configured?(config.settings.model||config.models[0]||tr('Подключена')):tr('Не подключена');
    return `<section class="cy-home"><div class="hud-label">${esc(now.toLocaleDateString('ru',{weekday:'long',day:'numeric',month:'long'}))}</div><h1 class="cy-hello">${greeting(now.getHours())}</h1><p class="cy-sub">${sub}</p>
      <div class="cy-orb-wrap"><canvas class="cy-orb" aria-label="Cypher" role="img"></canvas><div class="cy-orb-label">${STATUS[status].toUpperCase()}</div></div>
      <div class="cy-cards">${ring(tr('Компьютер'),pc?pc.device:tr('Не подключён'),pc?(last||(pc.online?tr('в сети'):tr('не в сети'))):tr('Настройки → подключить'),pc?(pc.online?100:30):0,'pc')}${ring(tr('Модель'),modelValue,config.configured?tr('открыть чат'):tr('не подключена'),config.configured?100:0,'chat')}${ring(tr('Память'),lastMem?String(lastMem.body).slice(0,42):(config.settings.memory?tr('Пусто'):tr('Выключена')),lastMem?tr('открыть'):tr('добавить'),memory.length?Math.min(100,memory.length*8):0,'memory')}</div>
      ${last?tx`<button type="button" class="btn cy-repeat" data-repeat="${esc(last)}">Повторить: ${esc(last)}</button>`:''}</section>`;
  }
  function chatView(){
    if(!config.configured)return tr(tx`<section class="cy-page"><h1>Чат</h1><p class="cy-sub">Модель не подключена.</p><button type="button" class="btn btn-primary" data-go="pc">К компьютеру</button></section>`);
    return tx`<section class="cy-chat"><div class="cy-chat-head"><div><h2>Чат</h2><small>${esc(name)} отвечает на вопросы. Команды компьютера — во вкладке «Управление ПК».</small></div><div class="cy-row"><button type="button" class="btn btn-primary" data-new>+ Новый чат</button><button type="button" class="btn" data-threads>Мои чаты</button><button type="button" class="btn" data-clear>Удалить</button>${contextSelect()}</div></div>
      <div class="cy-messages" aria-live="polite">${messages.length?messages.map(bubble).join(''):tx`<div class="cy-empty"><canvas class="cy-orb cy-orb-small"></canvas><p>Начните разговор. ${esc(name)} запоминает историю этого чата.</p><div class="cy-tips"><button type="button" class="btn" data-attach>${svg('camera',16)} Фото задания — решу</button><button type="button" class="btn" data-voice>${svg('wave',16)} Поговорить голосом</button></div></div>`}</div>
      <div class="cy-attach-row" hidden></div>
      <form class="cy-composer holo holo-edge"><button type="button" class="cy-icon-btn" data-attach title="Прикрепить фото или файл" aria-label="Прикрепить фото или файл">${svg('clip')}</button><textarea name="text" rows="1" maxlength="8000" placeholder="Сообщение…"></textarea><button type="button" class="cy-icon-btn" data-mic title="Диктовка" aria-label="Диктовка">${svg('mic')}</button><button type="button" class="cy-icon-btn cy-voice-btn" data-voice title="Голосовой режим: разговор с ${esc(name)}" aria-label="Голосовой режим">${svg('wave')}</button><button class="cy-icon-btn cy-send" title="Отправить" aria-label="Отправить">${svg('up')}</button></form><small class="cy-file"></small></section>`;
  }
  function pcView(){
    if(!links.length)return tr(tx`<section class="cy-page"><h1>Управление ПК</h1><p class="cy-sub">Подключите Cypher на компьютере, и управляйте им отсюда: программы, звук, музыка, окна.</p><div class="holo holo-edge cy-panel"><div class="hud-label">Как подключить</div><ol class="cy-steps"><li>Установите Cypher для Windows (Настройки → «Cypher для Windows»).</li><li>В Cypher нажмите «Войти через Cipherion» или вкладку «Cipherion» → «Подключить».</li><li>Нажмите кнопку ниже и введите код с экрана компьютера.</li></ol><button class="btn btn-primary" data-link-pc>Подключить по коду</button></div></section>`);
    const pc=links.find(l=>l.id===pcTarget)||links[0];
    const pairs=[];
    for(let i=0;i<pcLog.length;i++){const m=pcLog[i];if(m.role!=='user'){pairs.push({cmd:null,reply:m});continue;}const next=pcLog[i+1];if(next&&next.role==='assistant'){pairs.push({cmd:m,reply:next});i++;}else pairs.push({cmd:m,reply:null});}
    const logHtml=pairs.length?pairs.reverse().map(p=>`<div class="cy-log-row">${p.cmd?`<b>${esc(pcText(p.cmd))}</b>`:''}${p.reply?`<span>${esc(p.reply.body)}</span>`:tr('<span>Ждёт ответа…</span>')}</div>`).join(''):tr('<p class="cy-note">Здесь появятся ответы Cypher.</p>');
    return tx`<section class="cy-page"><div class="cy-chat-head"><div><h1>Управление ПК</h1><p class="cy-sub">Команды выполняет Cypher на компьютере. Опасные действия он сначала подтвердит.</p></div>${links.length>1?`<select class="field cy-pc-select">${links.map(l=>`<option value="${esc(l.id)}" ${l.id===pc.id?'selected':''}>💻 ${esc(l.device)}</option>`).join('')}</select>`:''}</div>
      <div class="holo holo-edge cy-panel"><div class="hud-label">${esc(pc.device)} · ${pc.online?tr('в сети'):tr('не в сети')}</div><div class="cy-row"><button class="btn" data-cmd="выключи звук">🔇 Выключить звук</button><input type="range" min="0" max="100" step="5" value="50" class="cy-volume" aria-label="Громкость"><span class="cy-volume-value">50%</span></div></div>
      <div class="holo holo-edge cy-panel"><div class="hud-label">Быстрый запуск</div><div class="cy-chips">${QUICK.map(([label,cmd])=>`<button class="btn" data-cmd="${esc(cmd)}">${esc(label)}</button>`).join('')}</div></div>
      <form class="holo holo-edge cy-panel cy-launch"><div class="hud-label">Команда для компьютера</div><div class="cy-row"><input class="field" name="text" placeholder="телеграм, дискорд, фотошоп, загрузки, путь к exe… или любая просьба"><button class="btn btn-primary">Выполнить</button></div></form>
      <div class="holo holo-edge cy-panel"><div class="hud-label">Питание</div><div class="cy-row"><button class="btn" data-cmd="переведи компьютер в спящий режим">Сон</button><button class="btn" data-cmd="перезагрузи компьютер" data-danger>Перезагрузка</button><button class="btn" data-cmd="выключи компьютер" data-danger>Выключение</button></div></div>
      <div class="holo holo-edge cy-panel"><div class="hud-label">Ответы компьютера</div><div class="cy-log">${logHtml}</div></div></section>`;
  }
  function memoryView(){
    const on=!!config.settings.memory;
    return tx`<section class="cy-page"><h1>Память</h1><p class="cy-sub">Долговременная память ${esc(name)}. Общая с Cypher на компьютере, если он подключён.</p>
      <div class="holo holo-edge cy-panel"><label class="cy-switch"><input type="checkbox" data-memory-toggle ${on?'checked':''}> <span>Помнить и использовать в ответах</span></label><p class="cy-note">Один выключатель: что запомнили, можно сказать в ответе.</p></div>
      ${on?tr('<form class="holo holo-edge cy-panel cy-mem-add"><div class="hud-label">Новая запись</div><div class="cy-row"><input class="field" name="text" maxlength="2000" placeholder="Например: день рождения мамы — 12 марта"><button class="btn btn-primary">Запомнить</button></div></form>'):tr('<p class="cy-note">Пока выключено, новые записи не сохраняются и в ответы не попадают.</p>')}
      <div class="holo holo-edge cy-panel"><input class="field cy-mem-search" placeholder="Поиск по памяти"><div class="cy-mem-list">${memory.length?'':tr('<p class="cy-note">Память пуста. Скажите «Сайфер, запомни, что…» или добавьте запись выше.</p>')}</div></div></section>`;
  }
  function settingsView(){
    return tx`<section class="cy-page"><h1>Настройки</h1><p class="cy-sub">Разрешения AI, характер ассистента, компьютеры и приложение для Windows.</p>
      <div class="holo holo-edge cy-panel"><div class="hud-label">Ассистент</div><p>Сейчас: <b>${esc(name)}</b>${config.configured?tr(' · модель ')+esc(config.models[0]||''):tr(' · модель на сервере не подключена')}</p><button class="btn btn-primary" data-ai-settings>Разрешения, память и характер</button></div>
      <aside class="cypher-pc cy-legacy" hidden></aside><aside class="cypher-desktop cy-legacy" hidden></aside></section>`;
  }
  function drawMemory(filter=''){const box=q('.cy-mem-list');if(!box)return;const f=filter.toLowerCase();
    const rows=memory.filter(m=>m.body.toLowerCase().includes(f));
    if(!rows.length){box.innerHTML=memory.length?tr('<p class="cy-note">Ничего не найдено.</p>'):tr('<p class="cy-note">Память пуста. Скажите «Сайфер, запомни, что…» или добавьте запись выше.</p>');return;}
    const row=m=>tx`<div class="cy-mem-row"><span>${esc(m.body)}</span>${m.used?tx`<small>всплывала ${esc(new Date(m.used).toLocaleString('ru'))}</small>`:''}<button class="btn" data-forget="${esc(m.id)}">Забыть</button></div>`;
    const used=rows.filter(m=>m.used),idle=rows.filter(m=>!m.used);
    box.innerHTML=`${used.map(row).join('')}${idle.length?tx`<details class="cy-unused" ${used.length?'':'open'}><summary>Не используется · ${idle.length}</summary>${idle.map(row).join('')}</details>`:''}`;
    box.querySelectorAll('[data-forget]').forEach(b=>b.onclick=guard(async()=>{await api('/ai/memory','DELETE',{id:b.dataset.forget});memory.splice(memory.findIndex(m=>m.id===b.dataset.forget),1);drawMemory(q('.cy-mem-search')?.value||'');}));}

  async function command(text,danger){
    const pc=links.find(l=>l.id===pcTarget)||links[0];if(!pc||!text||controller)return;
    if(danger&&!confirm(tx`«${text}» на компьютере «${pc.device}»?`))return;
    const log=q('.cy-log');if(!log)return;log.querySelector('.cy-note')?.remove();const row=document.createElement('div');row.className='cy-log-row';row.innerHTML=tx`<b>${esc(text)}</b><span>Отправлено…</span>`;log.prepend(row);
    pcLog.push({role:'user',body:'💻 '+pc.device+': '+text,scope:'pc',created:Date.now()});
    controller=new AbortController();setStatus('executing');
    try{const reply=await runOnPC({link:pc.id,text:danger?text+tr('. Подтверждаю.'):text,signal:controller.signal,status:t=>{row.querySelector('span').textContent=t;}});row.querySelector('span').textContent=reply;pcLog.push({role:'assistant',body:reply,scope:'pc',created:Date.now()});}
    catch(error){const note=error.name==='AbortError'?tr('Остановлено.'):error.message;row.querySelector('span').textContent=note;row.classList.add('error');pcLog.push({role:'assistant',body:note,scope:'pc',created:Date.now()});}
    finally{controller=null;setStatus('idle');}
  }

  function render(){
    orb?.stop();orb=null;sessionStorage.setItem('cypher-view',view);
    root.querySelectorAll('[data-cy-view]').forEach(b=>b.classList.toggle('active',b.dataset.cyView===view));
    root.classList.toggle('cy-chat-mode',view==='chat'&&!!config.configured);root.scrollTop=0;
    const box=q('.cy-view');box.innerHTML=view==='chat'?chatView():view==='pc'?pcView():view==='memory'?memoryView():view==='settings'?settingsView():homeView();
    const canvas=q('.cy-orb');if(canvas){const small=canvas.classList.contains('cy-orb-small');orb=createOrb(canvas,{size:small?150:Math.min(400,Math.max(240,box.clientWidth-32))});orb.set(status);}
    const ask_=q('.cy-ask');if(ask_)ask_.onsubmit=guard(async e=>{e.preventDefault();const input=ask_.elements.text,text=input.value.trim();input.value='';await ask(text,'');});
    const composer=q('.cy-composer');if(composer){const area=composer.elements.text,context=q('.cy-context');
      if(pcTarget&&sessionStorage.getItem('cypher-context')?.startsWith('pc:'))context.value=sessionStorage.getItem('cypher-context');
      context.onchange=()=>{sessionStorage.setItem('cypher-context',context.value);area.placeholder=context.value.startsWith('pc:')?tr('Команда для компьютера…'):tr('Сообщение…');};context.onchange();
      area.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();composer.requestSubmit();}};area.oninput=()=>{area.style.height='auto';area.style.height=Math.min(area.scrollHeight,160)+'px';};
      composer.onsubmit=guard(async e=>{e.preventDefault();if(controller||switching)return;const text=area.value.trim();area.value='';area.oninput();await ask(text,context.value);});
      area.addEventListener('paste',e=>{const files=[...(e.clipboardData?.files||[])];if(files.length){e.preventDefault();addFiles(files);}});
      const chat=q('.cy-chat');chat.addEventListener('dragover',e=>{if([...(e.dataTransfer?.types||[])].includes('Files')){e.preventDefault();chat.classList.add('cy-drop');}});
      chat.addEventListener('dragleave',e=>{if(!chat.contains(e.relatedTarget))chat.classList.remove('cy-drop');});
      chat.addEventListener('drop',e=>{e.preventDefault();chat.classList.remove('cy-drop');addFiles([...(e.dataTransfer?.files||[])]);});
      drawAttachments();
      const busy=()=>{if(controller||voice||switching){toast(tr('Сначала завершите текущий запрос'));return true;}return false;};
      q('[data-new]').onclick=()=>{if(!busy())switchChat();};
      q('[data-threads]').onclick=guard(async()=>{if(!busy())await showChats();});
      q('[data-clear]').onclick=guard(async()=>{
        if(busy()||!messages.length||!confirm(tr('Удалить этот чат?')))return;
        switching=true;
        try{await api('/ai/threads/'+thread,'DELETE',{});switchChat();}
        finally{switching=false;}
      });
      const list=q('.cy-messages');list.scrollTop=list.scrollHeight;}
    root.querySelectorAll('[data-mic]').forEach(b=>b.onclick=()=>listen(b.closest('form').elements.text));
    root.querySelectorAll('[data-attach]').forEach(b=>b.onclick=()=>pickFiles());
    root.querySelectorAll('[data-voice]').forEach(b=>b.onclick=()=>voiceMode());
    root.querySelectorAll('[data-cmd]').forEach(b=>b.onclick=guard(()=>command(b.dataset.cmd,b.hasAttribute('data-danger'))));
    const volume=q('.cy-volume');if(volume){volume.oninput=()=>q('.cy-volume-value').textContent=volume.value+'%';volume.onchange=guard(()=>command(tr('громкость ')+volume.value));}
    const launch=q('.cy-launch');if(launch)launch.onsubmit=guard(async e=>{e.preventDefault();const text=launch.elements.text.value.trim();launch.elements.text.value='';await command(text);});
    const select=q('.cy-pc-select');if(select)select.onchange=()=>{pcTarget=select.value;render();};
    const link=q('[data-link-pc]');if(link)link.onclick=guard(()=>approveCypher('',()=>location.reload()));
    const add=q('.cy-mem-add');if(add)add.onsubmit=guard(async e=>{e.preventDefault();const text=add.elements.text.value.trim();if(!text)return;await api('/ai/memory','POST',{body:text});add.elements.text.value='';memory.splice(0,memory.length,...await api('/ai/memory'));drawMemory();toast(tr('Запомнил'));});
    const search=q('.cy-mem-search');if(search){search.oninput=()=>drawMemory(search.value);drawMemory();}
    const memoryToggle=q('[data-memory-toggle]');if(memoryToggle)memoryToggle.onchange=guard(async()=>{const on=memoryToggle.checked;state.settings.ai={...(state.settings.ai||{}),memory:on,personalization:on};await save();config.settings.memory=on;config.settings.personalization=on;render();});
    const repeat=q('[data-repeat]');if(repeat)repeat.onclick=guard(async()=>{view='pc';render();await command(repeat.dataset.repeat);});
    root.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{view=b.dataset.go;render();});
    const prefs=q('[data-ai-settings]');if(prefs)prefs.onclick=guard(()=>aiSettings(state,save));
    if(view==='settings'){cypherComputers(q('.cypher-pc'),id=>{pcTarget=id;sessionStorage.setItem('cypher-context','pc:'+id);view='chat';render();});cypherDesktop(q('.cypher-desktop'));}
  }
  root.querySelectorAll('[data-cy-view]').forEach(b=>b.onclick=()=>{if(b.dataset.cyView===view)return;view=b.dataset.cyView;render();});
  render();setStatus(status);
}
