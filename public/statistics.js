import {api,esc,guard,modal} from './ui.js';
import {accountEpoch} from './account-context.js';

const charts={total:'Пользователи',registrations:'Регистрации',active:'Активность',messages:'Сообщения',cypher:'Cypher'};
const periods=[['24h','24 ч'],['7','7 дн'],['30','30 дн'],['90','90 дн'],['all','Всё время']];
const groups=[
  ['Регистрации',['today','Сегодня'],['week','7 дней'],['month','30 дней']],
  ['Активные',['dau','DAU'],['wau','WAU'],['mau','MAU']],
  ['Чаты',['direct','Личные'],['groups','Группы'],['channels','Каналы']]
];
const format=n=>n==null?'—':n.toLocaleString('ru-RU');
const date=t=>t?new Date(t).toLocaleString('ru-RU',{timeZone:'UTC',dateStyle:'short',timeStyle:'short'}):'—';
const smallDate=(t,hours)=>new Date(t).toLocaleString('ru-RU',hours?
  {hour:'2-digit',minute:'2-digit',timeZone:'UTC'}:{month:'short',day:'numeric',timeZone:'UTC'});
const counter=(key,label)=>`<div><span>${label}</span><strong data-count="${key}">—</strong></div>`;
const tabs=(key,choices)=>choices.map(([v,label])=>`<button data-${key}="${v}">${label}</button>`).join('');

function animate(el,value){
  if(el.dataset.value===String(value))return;
  const from=Number(el.dataset.value)||0;
  el.dataset.value=String(value);
  const start=performance.now();
  function frame(t){
    if(!el.isConnected||el.dataset.value!==String(value))return;
    const k=Math.min(1,Math.max(0,(t-start)/650));
    el.textContent=format(Math.round(value+(from-value)*(1-k)**3));
    if(k<1)requestAnimationFrame(frame);
  }
  if(value==null||matchMedia('(prefers-reduced-motion: reduce)').matches)el.textContent=format(value);
  else requestAnimationFrame(frame);
}

function plot(box,points,key,hours){
  const values=points.map(p=>p[key]);
  const max=Math.max(1,...values);
  const x=i=>points.length===1?500:10+980*i/(points.length-1);
  const y=i=>166-150*values[i]/max;
  let path='',first=values.findIndex(v=>v!=null);
  const end=points.length-1;
  for(let i=first;i<=end&&first>=0;i++){
    const mid=(x(i-1)+x(i))/2;
    path+=i===first?`M${x(i)} ${y(i)}`:` C${mid} ${y(i-1)},${mid} ${y(i)},${x(i)} ${y(i)}`;
  }
  box.innerHTML=`<output></output><div class="st-field" role="slider" tabindex="0" aria-label="${charts[key]}" aria-valuemin="0" aria-valuemax="${end}">
    <svg viewBox="0 0 1000 180" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="st-fill" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity=".02"/></linearGradient></defs>
      ${[16,91,166].map(v=>`<path d="M10 ${v} H990" stroke="currentColor" opacity=".22" stroke-dasharray="5 6"/>`).join('')}
      ${path?`<path fill="url(#st-fill)" d="${path} L${x(end)} 180 H${x(first)} Z"/><path class="st-line" d="${path}" pathLength="1" vector-effect="non-scaling-stroke" stroke="currentColor" stroke-width="3" fill="none"/>`:''}
    </svg><i></i><small>${format(max)}</small></div>
    <div class="st-axis">${points.filter((_,i)=>i===0||i===end||end>2&&i===Math.floor(end/2)).map(p=>`<span>${smallDate(p.t,hours)}</span>`).join('')}</div>`;
  const field=box.querySelector('.st-field'),dot=field.querySelector('i');
  let selected=end;
  function show(i){
    selected=Math.max(0,Math.min(end,i));
    const value=values[selected];
    const label=date(points[selected].t)+' · '+(value==null?'Нет данных':format(value));
    box.querySelector('output').textContent=label;
    field.setAttribute('aria-valuenow',selected);
    field.setAttribute('aria-valuetext',label);
    dot.hidden=value==null;
    dot.style.left=x(selected)/10+'%';
    dot.style.top=y(selected)/1.8+'%';
  }
  field.onpointermove=field.onpointerdown=e=>{
    const rect=field.getBoundingClientRect();
    show(Math.round(((e.clientX-rect.left)/rect.width-.01)*end/.98));
  };
  field.onkeydown=e=>{
    if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();show(selected+(e.key==='ArrowRight'?1:-1));}
  };
  show(end);
}

export function statisticsPage(back){
  const dialog=modal('Статистика',`<section class="st">
    <div class="st-bar"><button id="st-back">‹ Управление</button><small id="st-status" role="status">Загрузка…</small></div>
    <div class="st-totals">${[['total','Пользователи'],['online','Онлайн'],['messages','Сообщения'],['vip','VIP'],['blocked','Блокировки'],['cypher','Запросы Cypher']].map(args=>counter(...args)).join('')}</div>
    <section class="st-card">
      <div class="st-tabs">${tabs('chart',Object.entries(charts))}</div>
      <div class="st-tabs st-period">${tabs('period',periods)}</div>
      <div id="st-plot"></div><small class="st-warning"></small>
    </section>
    <div class="st-details">${groups.map(([name,...list])=>`<section class="st-card"><h3>${name}</h3><div>${list.map(args=>counter(...args)).join('')}</div></section>`).join('')}</div>
    <details><summary>Как считаются показатели · UTC</summary><p id="st-info"></p></details>
    <section class="st-card"><h3>Пользователи</h3><div class="st-tools"><input type="search" aria-label="Поиск пользователей" placeholder="Имя или @username" maxlength="64">
    <button id="st-sort">Сначала новые ↓</button></div>
    <table><thead><tr><th>Аккаунт</th><th>Регистрация</th><th>Активность</th><th>VIP</th></tr></thead><tbody></tbody></table>
    <div class="st-bar"><button id="st-prev">‹ Назад</button><span id="st-page"></span><button id="st-next">Далее ›</button></div></section>
  </section>`,true);
  dialog.querySelector('.modal-body').scrollTop=0;
  const root=dialog.querySelector('.st'),find=s=>root.querySelector(s),epoch=accountEpoch();
  let period='7',chart='total',offset=0,order='desc',timer,request,data,signature;
  const status=find('#st-status');
  const current=()=>dialog.open&&root.isConnected&&epoch===accountEpoch();
  function stop(){
    clearTimeout(timer);
    request?.abort();
    observer.disconnect();
    dialog.removeEventListener('close',stop);
    document.removeEventListener('visibilitychange',refresh);
  }
  const observer=new MutationObserver(()=>{if(!current())stop();});
  observer.observe(dialog,{childList:true});
  dialog.addEventListener('close',stop);
  document.addEventListener('visibilitychange',refresh);
  find('#st-back').onclick=guard(back);
  function draw(){
    for(const b of root.querySelectorAll('[data-period],[data-chart]'))b.setAttribute('aria-pressed',String(b.dataset.period===period||b.dataset.chart===chart));
    const box=find('#st-plot');
    const since=chart==='cypher'?data?.cypherStarted:chart==='active'?data?.started:null;
    find('.st-warning').textContent=since?'История доступна с '+date(since)+' UTC. До этого данных нет.':'';
    if(!data||chart==='messages'&&data.pending){
      box.textContent=data?'Идёт подсчёт сообщений…':'Загрузка…';
      signature=null;
      return;
    }
    const next=chart+period+JSON.stringify(data.points.map(p=>[p.t,p[chart]]));
    if(next!==signature)plot(box,data.points,chart,period==='24h');
    signature=next;
  }
  function render(){
    root.querySelectorAll('[data-count]').forEach(el=>animate(el,data.summary[el.dataset.count]));
    draw();
    find('#st-info').textContent=`Все аккаунты в базе, включая ботов и гостей. Рост и регистрации рассчитаны по сохранившимся аккаунтам. Сообщения включают сохранённую историю и новые отправки с ${date(data.started)}. Удалённые ранее записи недоступны. Активность — вход или обращение с авторизацией. DAU, WAU и MAU учитывают последние 24 часа, 7 и 30 дней. До ${date(data.started)} доступны только последние отметки сохранённых сессий, истории активности нет. Запросы Cypher считаются с ${date(data.cypherStarted)} UTC. Включены принятые сообщения в чате Cypher и команды на связанный ПК. На графике указано начало интервала, последний интервал ещё не завершён.`;
    find('tbody').innerHTML=data.rows.map(r=>`<tr><td><b>${esc(r.name)}</b><small>${r.username?'@'+esc(r.username):'Без username'}</small></td>
      <td>${date(r.created)}</td><td>${r.online?'<b class="st-live">Онлайн</b>':'Офлайн'}<small>${date(r.last)}</small></td><td>${r.vip?'VIP':'—'}</td></tr>`).join('')||'<tr><td colspan="4">Ничего не найдено</td></tr>';
    find('#st-prev').disabled=!offset;
    find('#st-next').disabled=!data.more;
    find('#st-page').textContent='Стр. '+(1+offset/data.pageSize);
    status.textContent='Обновлено '+new Date().toLocaleTimeString('ru-RU');
  }
  async function refresh(){
    clearTimeout(timer);
    request?.abort();
    if(!current())return stop();
    if(document.hidden)return;
    const controller=request=new AbortController();
    try{
      const result=await api('/admin/statistics?'+new URLSearchParams({period,order,offset,q:find('input').value}),'GET',undefined,controller.signal);
      if(controller.signal.aborted||!current())return;
      data=result;
      render();
    }catch(error){
      if(controller.signal.aborted||!current())return;
      if([401,403].includes(error.status)){dialog.close();return;}
      status.textContent='Ошибка обновления · повтор через 8 с';
    }
    if(current())timer=setTimeout(refresh,8000);
  }
  for(const b of root.querySelectorAll('[data-chart]'))b.onclick=()=>{chart=b.dataset.chart;draw();};
  for(const b of root.querySelectorAll('[data-period]'))b.onclick=()=>{period=b.dataset.period;data=null;draw();refresh();};
  find('input').oninput=()=>{offset=0;request?.abort();clearTimeout(timer);timer=setTimeout(refresh,300);};
  find('#st-sort').onclick=e=>{order=order==='asc'?'desc':'asc';e.target.textContent=order==='asc'?'Сначала старые ↑':'Сначала новые ↓';offset=0;refresh();};
  for(const dir of [-1,1])find(dir===1?'#st-next':'#st-prev').onclick=()=>{if(data){offset=Math.max(0,offset+dir*data.pageSize);refresh();}};
  draw();
  refresh();
}
