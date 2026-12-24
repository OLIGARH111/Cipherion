// Mini app host: opens a bot's web app in a sandboxed frame above Cipherion and answers its
// requests over postMessage (the other side is public/miniapps/sdk.js). Apps bundled with
// Cipherion run without access to Cipherion's origin; https apps keep their own origin.
import {t as tr,tx} from './i18n.js';
import {esc,api,toast,icon} from './ui.js';

const VERSION='1.0';
let current=null;

const css=(name,fallback)=>{try{return getComputedStyle(document.body||document.documentElement).getPropertyValue(name).trim()||fallback;}catch{return fallback;}};
function solid(value,fallback){
  // Theme variables may be gradients or rgba; apps need plain colours.
  const probe=document.createElement('span');probe.style.color=value;document.body.append(probe);
  const rgb=getComputedStyle(probe).color;probe.remove();
  const m=/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(rgb);if(!m||m[4]==='0')return fallback;
  return '#'+[m[1],m[2],m[3]].map(n=>Number(n).toString(16).padStart(2,'0')).join('');
}
export function themeParams(){
  // Cipherion marks its light themes with body.light (settings.js → applyTheme).
  const dark=document.body?!document.body.classList.contains('light'):!matchMedia('(prefers-color-scheme: light)').matches;
  const bg=solid(css('--bg',''),dark?'#0b1220':'#f4f6fb'),text=solid(css('--text',''),dark?'#eef2f8':'#111827');
  return {color_scheme:dark?'dark':'light',bg_color:bg,secondary_bg_color:solid(css('--surface',''),dark?'#121b2c':'#ffffff'),text_color:text,
    hint_color:solid(css('--muted',''),dark?'#8b98ad':'#6b7280'),link_color:solid(css('--accent',''),'#3b82f6'),button_color:solid(css('--accent',''),'#3b82f6'),
    button_text_color:solid(css('--on-accent',''),'#ffffff'),header_bg_color:bg,destructive_text_color:'#ef4444'};
}
const VIBRATE={light:12,medium:20,heavy:35,rigid:16,soft:10,error:[30,60,30,60,40],success:[18,40,26],warning:[26,50,26],selection:8};
const validColor=v=>/^#[0-9a-f]{6}$/i.test(String(v||''))?v:null;
const consentKey=bot=>'cipherion-miniapp-ok:'+bot;
const consented=bot=>{try{return localStorage.getItem(consentKey(bot))==='1';}catch{return false;}};
const remember=bot=>{try{localStorage.setItem(consentKey(bot),'1');}catch{}};

export function closeMiniApp(force=false){
  if(!current)return true;
  if(!force&&current.confirmClose&&!confirm(tr('Закрыть мини-приложение? Несохранённые изменения могут пропасть.')))return false;
  const app=current;current=null;
  removeEventListener('message',app.listener);removeEventListener('miniapp-event',app.events);removeEventListener('miniapp-resync',app.resync);removeEventListener('keydown',app.keys,true);removeEventListener('resize',app.resize);
  app.layer.classList.add('closing');setTimeout(()=>app.layer.remove(),180);
  return true;
}

// source: {bot, message, url} for a button under a bot message, or {bot, chat} for the menu button.
export async function openMiniApp(source){
  if(current)closeMiniApp(true);
  const launch=await api('/miniapps/launch','POST',source);
  if(!consented(launch.bot.id)){
    if(!confirm(tx`Открыть мини-приложение «${launch.bot.name}»?\n\nБот @${launch.bot.username} узнает ваше имя и username. Приложение работает на ${launch.builtin?'Cipherion':new URL(launch.url).host}.`))return;
    remember(launch.bot.id);
  }
  const address=new URL(launch.url,location.origin),theme=themeParams();
  const target=launch.builtin?'*':address.origin;
  address.hash=new URLSearchParams({cipherionWebAppData:launch.init_data,cipherionWebAppVersion:VERSION,cipherionWebAppPlatform:/Android|iPhone|iPad/i.test(navigator.userAgent)?'mobile_web':'web',cipherionWebAppThemeParams:JSON.stringify(theme)}).toString();

  const layer=document.createElement('div');layer.className='miniapp-layer';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label',launch.bot.name);
  layer.innerHTML=tx`<div class="miniapp-sheet" style="--mini-bg:${esc(theme.bg_color)}"><header class="miniapp-head"><button type="button" class="miniapp-icon" data-mini="close" aria-label="Закрыть">${icon('close')}</button><button type="button" class="miniapp-icon" data-mini="back" aria-label="Назад" hidden>${icon('back')}</button><div class="miniapp-title"><b>${esc(launch.bot.name)}</b><small>мини-приложение · @${esc(launch.bot.username)}</small></div><button type="button" class="miniapp-icon" data-mini="menu" aria-label="Меню" aria-haspopup="menu">${icon('kebab')}</button><div class="miniapp-menu" role="menu" hidden><button type="button" role="menuitem" data-mini="reload">Перезагрузить</button>${launch.builtin?'':tr(tx`<button type="button" role="menuitem" data-mini="browser">Открыть в браузере</button>`)}<button type="button" role="menuitem" data-mini="close-menu">Закрыть</button></div></header><div class="miniapp-body"><div class="miniapp-loading" aria-hidden="true"><span></span></div><iframe title="${esc(launch.bot.name)}" referrerpolicy="no-referrer" allow="autoplay; fullscreen; clipboard-write" sandbox="allow-scripts allow-forms allow-popups${launch.builtin?'':' allow-same-origin allow-popups-to-escape-sandbox'}"></iframe><div class="miniapp-popup" hidden></div></div><button type="button" class="miniapp-main" hidden></button></div>`;
  document.body.append(layer);
  const frame=layer.querySelector('iframe'),main=layer.querySelector('.miniapp-main'),back=layer.querySelector('[data-mini=back]'),close=layer.querySelector('[data-mini=close]'),menu=layer.querySelector('.miniapp-menu'),popup=layer.querySelector('.miniapp-popup'),sheet=layer.querySelector('.miniapp-sheet');
  const app={layer,frame,launch,confirmClose:false,budget:0,budgetAt:0};current=app;
  const send=(event,payload={})=>{if(current===app)frame.contentWindow?.postMessage({cipherion:'webapp',event,payload},target);};
  const viewport=()=>send('viewport_changed',{height:frame.clientHeight,width:frame.clientWidth,is_expanded:true,is_state_stable:true});

  frame.src=address.href;
  frame.onload=()=>{setTimeout(()=>layer.querySelector('.miniapp-loading')?.remove(),1500);};
  main.onclick=()=>send('main_button_pressed');
  back.onclick=()=>send('back_button_pressed');
  close.onclick=()=>closeMiniApp();
  layer.querySelector('[data-mini=menu]').onclick=e=>{e.stopPropagation();menu.hidden=!menu.hidden;};
  menu.onclick=e=>{
    const action=e.target.closest('[data-mini]')?.dataset.mini;menu.hidden=true;
    if(action==='reload'){layer.querySelector('.miniapp-body').insertAdjacentHTML('afterbegin','<div class="miniapp-loading" aria-hidden="true"><span></span></div>');frame.src='about:blank';requestAnimationFrame(()=>{frame.src=address.href;});}
    if(action==='browser')window.open(new URL(launch.url).href,'_blank','noopener');
    if(action==='close-menu')closeMiniApp();
  };
  layer.addEventListener('click',e=>{if(!e.target.closest('.miniapp-menu,[data-mini=menu]'))menu.hidden=true;if(e.target===layer)closeMiniApp();});
  app.keys=e=>{if(current!==app||e.key!=='Escape')return;if(!popup.hidden)return;e.preventDefault();e.stopPropagation();if(!back.hidden)send('back_button_pressed');else closeMiniApp();};
  app.resize=()=>viewport();
  addEventListener('keydown',app.keys,true);addEventListener('resize',app.resize);

  function showPopup({title,message,buttons}){
    const list=(Array.isArray(buttons)&&buttons.length?buttons:[{id:'ok',type:'ok'}]).slice(0,3);
    const label=b=>b.type==='ok'?'OK':b.type==='close'?tr('Закрыть'):b.type==='cancel'?tr('Отмена'):String(b.text||'').slice(0,64)||'OK';
    popup.innerHTML=`<div class="miniapp-popup-card" role="alertdialog" aria-label="${esc(title||launch.bot.name)}"><small>${esc(launch.bot.name)}</small>${title?`<b>${esc(String(title).slice(0,64))}</b>`:''}<p>${esc(String(message||'').slice(0,256))}</p><div>${list.map((b,i)=>`<button type="button" class="${b.type==='destructive'?'danger':b.type==='cancel'||b.type==='close'?'secondary':'primary'}" data-i="${i}">${esc(label(b))}</button>`).join('')}</div></div>`;
    popup.hidden=false;popup.querySelector('button')?.focus();
    popup.onclick=e=>{const b=e.target.closest('[data-i]');if(!b)return;popup.hidden=true;popup.innerHTML='';send('popup_closed',{button_id:String(list[Number(b.dataset.i)].id??'')});};
  }

  async function handle(type,p,req){
    switch(type){
      case 'ready':layer.querySelector('.miniapp-loading')?.remove();send('theme_changed',{theme_params:themeParams()});viewport();return;
      case 'expand':case 'request_viewport':viewport();return;
      case 'request_theme':send('theme_changed',{theme_params:themeParams()});return;
      case 'close':closeMiniApp(true);return;
      case 'closing_behavior':app.confirmClose=!!p.need_confirmation;return;
      case 'main_button':
        main.hidden=!p.is_visible||!String(p.text||'').trim();main.disabled=p.is_active===false;
        main.textContent=String(p.text||'').slice(0,64);main.classList.toggle('progress',!!p.is_progress_visible);
        main.style.background=validColor(p.color)||'';main.style.color=validColor(p.text_color)||'';viewport();return;
      case 'back_button':back.hidden=!p.is_visible;close.hidden=!!p.is_visible;return;
      case 'header_color':{const c=validColor(p.color);layer.querySelector('.miniapp-head').style.background=c||'';return;}
      case 'background_color':{const c=validColor(p.color);sheet.style.setProperty('--mini-bg',c||theme.bg_color);return;}
      case 'haptic':{const v=VIBRATE[p.style||p.type];if(v&&navigator.vibrate)try{navigator.vibrate(v);}catch{}return;}
      case 'popup':showPopup(p);return;
      case 'open_link':{
        let url;try{url=new URL(String(p.url));}catch{return;}
        if(!['https:','http:'].includes(url.protocol))return;
        if(confirm(tx`Мини-приложение «${launch.bot.name}» открывает ${url.host}. Открыть?`))window.open(url.href,'_blank','noopener');return;
      }
      case 'send_data':
        try{await api('/miniapps/data','POST',{query_id:launch.query_id,data:String(p.data??'')});closeMiniApp(true);}
        catch(error){toast(error.message);}
        return;
      case 'invoke':
        try{const r=await api('/miniapps/invoke','POST',{query_id:launch.query_id,method:p.method,params:p.params});send('invoke_result',{req,result:r.result});}
        catch(error){send('invoke_result',{req,error:error.message});}
        return;
      case 'storage':
        try{const r=await api('/miniapps/storage','POST',{query_id:launch.query_id,op:p.op,key:p.key,keys:p.keys,value:p.value});send('storage_result',{req,result:r.result});}
        catch(error){send('storage_result',{req,error:error.message});}
        return;
    }
  }
  app.listener=e=>{
    if(current!==app||e.source!==frame.contentWindow)return;
    if(!launch.builtin&&e.origin!==address.origin)return;
    const d=e.data;if(!d||d.cipherion!=='webapp'||typeof d.type!=='string')return;
    // A misbehaving app cannot flood the host.
    const t=performance.now();if(t-app.budgetAt>1000){app.budgetAt=t;app.budget=0;}if(++app.budget>120)return;
    handle(d.type,d.payload&&typeof d.payload==='object'?d.payload:{},d.req);
  };
  addEventListener('message',app.listener);
  // Events the bot sends to this person over the live stream reach the open app of that bot.
  app.events=e=>{if(current===app&&e.detail?.bot===launch.bot.id)send('bot_event',{data:e.detail.data});};
  app.resync=()=>{if(current===app)send('reconnected');};
  addEventListener('miniapp-event',app.events);addEventListener('miniapp-resync',app.resync);
  return app;
}
