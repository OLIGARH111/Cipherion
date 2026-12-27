// "Устройства": readable names for sessions instead of raw User-Agent strings.
import {t as tr,tx,locale} from './i18n.js';
import {$,esc,icon,api,modal,guard,toast} from './ui.js';
import {connectDeviceDialog} from './passwordless.js';
import {historyPage} from './key-transfer.js';
import {activeAccount} from './account-context.js';

const version=(ua,re)=>(ua.match(re)||[])[1]||'';
export function describeAgent(agent=''){
  const ua=String(agent);
  let browser=tr('Браузер'),v='';
  for(const [name,re] of [[tr('Яндекс Браузер'),/YaBrowser\/(\d+)/],['Edge',/Edg(?:A|iOS)?\/(\d+)/],['Opera',/(?:OPR|OPT)\/(\d+)/],['Samsung Internet',/SamsungBrowser\/(\d+)/],['Firefox',/(?:Firefox|FxiOS)\/(\d+)/],['Chrome',/(?:Chrome|CriOS)\/(\d+)/],['Safari',/Version\/(\d+(?:\.\d+)?).*Safari/]])if(re.test(ua)){browser=name;v=version(ua,re);break;}
  let os='',type='desktop',model=tr('Компьютер');
  if(/iPad/.test(ua)||(/Macintosh/.test(ua)&&/Mobile\//.test(ua))){type='tablet';model='iPad';os='iPadOS '+version(ua,/OS (\d+(?:_\d+)?)/).replace('_','.');}
  else if(/iPhone|iPod/.test(ua)){type='mobile';model='iPhone';os='iOS '+version(ua,/OS (\d+(?:_\d+)?)/).replace('_','.');}
  else if(/Android/.test(ua)){const mobile=/Mobile/.test(ua);type=mobile?'mobile':'tablet';const name=version(ua,/Android [\d.]+; (?:[a-z]{2}-[a-z]{2}; )?([^;)]+?)(?: Build|\))/i).trim();model=name&&!/^K$/.test(name)?name:(mobile?tr('Android-смартфон'):tr('Android-планшет'));os='Android '+version(ua,/Android (\d+(?:\.\d+)?)/);}
  else if(/Windows/.test(ua)){model=tr('Компьютер Windows');os='Windows'+(/Windows NT 10/.test(ua)?' 10/11':/Windows NT 6\.3/.test(ua)?' 8.1':/Windows NT 6\.1/.test(ua)?' 7':'');}
  else if(/CrOS/.test(ua)){model='Chromebook';os='ChromeOS';}
  else if(/Macintosh|Mac OS X/.test(ua)){model='Mac';os='macOS';}
  else if(/Linux/.test(ua)){model=tr('Компьютер Linux');os='Linux';}
  if(!ua.trim())return {type:'desktop',model:tr('Неизвестное устройство'),app:'',os:''};
  if(/node|curl|bot/i.test(ua)&&browser===tr('Браузер'))return {type:'desktop',model:tr('Другое приложение'),app:ua.slice(0,60),os:''};
  return {type,model,os:os.trim(),app:`${browser}${v?' '+v.split('.')[0]:''}`};
}

const day=t=>new Date(t).toDateString();
export function activityText(t,now=Date.now()){
  const diff=Math.max(0,now-t),min=Math.floor(diff/60000);
  if(min<2)return tr('в сети');if(min<60)return tx`${min} мин. назад`;
  const time=new Date(t).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'});
  if(day(t)===day(now))return tr('сегодня в ')+time;if(day(t)===day(now-86400000))return tr('вчера в ')+time;
  return new Date(t).toLocaleDateString(locale(),{day:'numeric',month:'long',...(new Date(t).getFullYear()!==new Date(now).getFullYear()?{year:'numeric'}:{})});
}
const colors={mobile:'#2b9a5a',tablet:'#d9730d',desktop:'#2f7de1'};
const row=(s,current)=>{const d=describeAgent(s.agent),seen=current?tr('в сети'):activityText(s.active);return tx`<div class="device-row" data-device="${esc(s.id)}"><span class="device-icon" style="--c:${colors[d.type]}">${icon(d.type==='desktop'?'screen':d.type)}</span><div><b>${esc(d.model)}</b><small>${esc([d.app,d.os].filter(Boolean).join(' · ')||'Cipherion')}</small><small class="${seen===tr('в сети')?'online':''}">${current?tr('Это устройство · в сети'):seen===tr('в сети')?tr('в сети'):tr('Активность: ')+esc(seen)}</small><small>Вход: ${esc(new Date(s.created).toLocaleDateString('ru',{day:'numeric',month:'long',year:'numeric'}))}</small></div>${current?'':tx`<button class="chip" data-end-session="${esc(s.id)}">Завершить</button>`}</div>`;};

export async function devicesPage(){
  const sessions=await api('/sessions');const current=sessions.find(s=>s.current),others=sessions.filter(s=>!s.current).sort((a,b)=>b.active-a.active);
  const waitMs=current?Math.max(0,(current.terminateAfter??Number(current.created||0)+86400000)-Date.now()):0;
  const locked=waitMs>0,waitHours=Math.ceil(waitMs/3600000);
  modal(tr('Устройства'),tx`<div class="tg-page"><div class="device-actions"><button class="primary" id="device-connect">${icon('qr')} Подключить устройство</button><button class="secondary" id="device-history">${icon('shield')} Перенос истории</button></div><p class="group-caption">Это устройство</p><div class="settings-group">${current?row(current,true):''}${others.length?tr('<button class="tg-danger" id="end-others">Завершить все другие сеансы</button>'):''}</div><p class="tg-hint">Выход на других устройствах сохранит только этот сеанс.</p>${others.length?tx`<p class="group-caption">Активные сеансы (${others.length})</p><div class="settings-group">${others.map(s=>row(s,false)).join('')}</div><p class="tg-hint">Не узнаёте устройство? Завершите его сеанс и смените пароль.</p>`:tr('<p class="tg-hint">Других активных сеансов нет — аккаунт открыт только здесь.</p>')}</div>`);
  const all=$('#end-others');
  if(locked){
    document.querySelectorAll('[data-end-session], #end-others').forEach(btn=>{btn.disabled=true;});
    if(all){
      const hint=document.createElement('p');
      hint.className='tg-hint';
      hint.textContent=tx`Завершать другие сеансы можно только через 24 часа после входа на этом устройстве (осталось ${waitHours} ч).`;
      all.closest('.settings-group')?.after(hint);
    }
  }
  document.querySelectorAll('[data-end-session]').forEach(btn=>btn.onclick=guard(async()=>{const name=btn.closest('.device-row').querySelector('b').textContent;if(!confirm(tx`Завершить сеанс на устройстве «${name}»?`))return;await api('/sessions','DELETE',{id:btn.dataset.endSession});toast(tr('Сеанс завершён'));await devicesPage();}));
  $('#device-connect').onclick=()=>connectDeviceDialog();$('#device-history').onclick=guard(()=>historyPage({user:{id:activeAccount()}}));
  if(all)all.onclick=guard(async()=>{if(!confirm(tr('Завершить все сеансы, кроме этого устройства?')))return;await api('/sessions','DELETE',{id:'all'});toast(tr('Другие сеансы завершены'));await devicesPage();});
}
