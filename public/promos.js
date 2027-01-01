import {statisticsPage} from './statistics.js';
import {t as tr,tx} from './i18n.js';
import {$,esc,api,modal,guard,toast,verifiedBadge} from './ui.js';
const giftPath='/admin/vip/gift';
export async function giftVIP(){
 const gifts=await api(giftPath);
 giftEditor(gifts);
}
function giftEditor(gifts,selected=null){
 const label=g=>g.username?'@'+g.username:g.name;
 const history=gifts.map((g,i)=>tx`<section class="stack">
   <b>${esc(label(g))} · ${g.days===null?tr('Бессрочно'):tx`${g.days} дн.`}</b>
   <small>${new Date(g.starts).toLocaleString('ru')} · ${g.revoked?tr('Отменён'):g.expires===null?tr('Бессрочно'):tx`До ${new Date(g.expires).toLocaleString('ru')}`}</small>
   ${g.revoked?'':tx`<div class="row"><button class="secondary" data-edit-gift="${i}">Изменить срок</button><button class="secondary" data-cancel-gift="${i}">Отменить подарок</button></div>`}
 </section>`).join('');

 const dialog=modal(selected?tr('Изменить срок VIP'):tr('Подарить VIP'),tx`
   <form id="vip-gift" class="stack">
     <label class="field">Получатель<input name="username" placeholder="@username" autocapitalize="none" autocomplete="off" spellcheck="false" maxlength="33" required></label>
     <label class="field">Срок в днях<input name="days" type="number" value="30" min="1" max="36500" required></label>
     <label><input name="lifetime" type="checkbox"> Бессрочно</label>
     <p class="note">${selected?tr('Новый срок считается от первоначальной выдачи с учётом предыдущих подписок.'):tr('VIP активируется сразу. Получатель увидит подарок в личном чате с вами.')}</p>
     <button class="primary" type="submit">${selected?tr('Сохранить срок'):tr('🎁 Подарить VIP')}</button>
   </form>
   ${selected?tr('<button class="secondary" id="gift-back">Назад</button>'):history?tx`<h3>Отправленные подарки</h3><div class="stack">${history}</div>`:''}`);
 dialog.querySelectorAll('[data-edit-gift]').forEach(btn=>btn.onclick=()=>giftEditor(gifts,gifts[btn.dataset.editGift]));
 dialog.querySelectorAll('[data-cancel-gift]').forEach(btn=>btn.onclick=guard(async()=>{
   const g=gifts[btn.dataset.cancelGift];
   if(btn.disabled||!confirm(tx`Отменить подарок VIP для ${label(g)} от ${new Date(g.starts).toLocaleString('ru')}?`))return;
   btn.disabled=true;
   try{
     await api(giftPath,'DELETE',{id:g.id});
     toast(tr('Подарок отменён'));
     if(btn.isConnected&&dialog.open)await giftVIP();
   }finally{btn.disabled=false;}
 }));
 const form=$('#vip-gift'),fields=form.elements,submit=form.querySelector('button');
 fields.lifetime.onchange=()=>{fields.days.disabled=fields.lifetime.checked;};
 if(selected){
   fields.username.value=label(selected);
   fields.username.disabled=true;
   fields.days.value=selected.days??30;
   fields.lifetime.checked=selected.days===null;
   fields.lifetime.onchange();
   $('#gift-back').onclick=()=>giftEditor(gifts);
 }
 form.onsubmit=guard(async event=>{
   event.preventDefault();
   if(submit.disabled)return;
   const username=fields.username.value.trim().replace(/^@/,'').toLowerCase();
   if(!selected&&!/^[a-z0-9_]{3,32}$/.test(username))return toast(tr('Введите @username получателя'));
   const lifetime=fields.lifetime.checked,days=fields.days.valueAsNumber;
   const duration=lifetime?tr('навсегда'):tx`на ${days} дн.`;
   if(!confirm(selected?tx`Изменить срок VIP для ${label(selected)} — ${duration}?`:tx`Подарить VIP @${username} ${duration}?`))return;
   submit.disabled=true;
   try{
     await api(giftPath,selected?'PATCH':'POST',{id:selected?.id,username,lifetime,days:lifetime?null:days});
     toast(selected?tr('Срок изменён'):tx`🎁 VIP подарен @${username}`);
     if(form.isConnected&&dialog.open)await giftVIP();
   }finally{submit.disabled=false;}
 });
}

const sizeText=b=>b>=1e9?(b/1e9).toFixed(2)+tr(' ГБ'):b>=1e6?(b/1e6).toFixed(1)+tr(' МБ'):Math.round(b/1e3)+tr(' КБ');
const dayText=t=>new Date(t).toLocaleDateString('ru',{day:'numeric',month:'long'});
const trafficLabels={media:tr('Фото и видео'),app:tr('Загрузка приложения'),api:tr('Сообщения и данные'),events:tr('Живые обновления'),stickers:tr('Стикеры')};
export function trafficCard(t){
 const level=t.percent>=90?'danger':t.percent>=70?'warn':'ok';
 const forecast=t.runsOutAt?tx`<p class="note traffic-${level}">⚠️ При таком расходе лимит закончится примерно ${esc(dayText(t.runsOutAt))}.</p>`:t.projected!==null?tx`<p class="note">Прогноз на месяц: ${esc(sizeText(t.projected))} — в пределах лимита.</p>`:tr('<p class="note">Прогноз появится через несколько часов работы.</p>');
 return tx`<section class="traffic-card" aria-label="Трафик сервера"><h3>Трафик за месяц</h3><p><b>${esc(sizeText(t.bytes))}</b> из ${esc(sizeText(t.limit))} · ${t.percent}%</p><progress max="100" value="${Math.min(100,t.percent)}" aria-label="Израсходовано ${t.percent}%"></progress>${forecast}<table><tbody>${t.categories.map(c=>`<tr><td>${esc(trafficLabels[c.category]||c.category)}</td><td>${esc(sizeText(c.bytes))}</td></tr>`).join('')}</tbody></table><p class="note">Лимит обновится ${esc(dayText(t.resetsAt))}. Счётчик приблизительный: точные данные — в панели хостинга.</p></section>`;
}
export async function adminAccessPage(){const access=await api('/admin/access');if(!access.admin){toast(tr('Нет доступа к администрированию'));return;}
 const traffic=await api('/admin/traffic').catch(()=>null);
 modal(tr('Администрирование'),tx`<button class="primary" id="admin-statistics">Статистика</button>${traffic?trafficCard(traffic):tr('<p class="note">Не удалось загрузить данные о трафике.</p>')}<button class="primary" id="admin-gift">🎁 Подарить VIP</button><button class="primary" id="admin-block">Блокировка аккаунтов</button><button class="primary" id="admin-verify">Галочки верификации</button>`);
 $('#admin-statistics').onclick=guard(()=>statisticsPage(adminAccessPage));
 $('#admin-gift').onclick=guard(giftVIP);
 $('#admin-block').onclick=guard(()=>blockAdmin());
 $('#admin-verify').onclick=guard(()=>verifyAdmin());
}
export async function blockAdmin(q=''){
 const query=String(q||'').trim();
 const rows=await api('/admin/users'+(query?'?q='+encodeURIComponent(query):''));
 modal(tr('Блокировка аккаунтов'),tx`<form id="block-search" class="stack"><label class="field">Найти аккаунт по @username, имени или ID<input name="q" value="${esc(query)}" placeholder="@username" autocomplete="off" autocapitalize="off" spellcheck="false"></label></form><div class="table-scroll"><table><thead><tr><th>Аккаунт</th><th>Статус</th><th>Действие</th></tr></thead><tbody>${rows.length?rows.map((u,i)=>`<tr><td><b>${u.username?'@'+esc(u.username):esc(u.name||u.id)}</b><br><small>${esc(u.name||'')}${u.owner?tr(' · владелец'):''}</small></td><td>${u.blocked?tr('<span class="block-flag">Заблокирован</span>'):tr('Активен')}</td><td>${u.owner?'<span class="muted">—</span>':`<button class="chip ${u.blocked?'':'danger'}" data-block-toggle="${i}">${u.blocked?tr('Разблокировать'):tr('Заблокировать')}</button>`}</td></tr>`).join(''):`<tr><td colspan="3" class="muted">${query?tr('Ничего не найдено'):tr('Начните вводить @username, имя или ID')}</td></tr>`}</tbody></table></div><p class="note">Заблокированный пользователь при входе видит экран «Аккаунт заблокирован» и может только выйти. Владельца заблокировать нельзя.</p>`,true);
 const field=$('#block-search')?.elements.q;
 if(field){field.focus();field.setSelectionRange(field.value.length,field.value.length);}
 let timer;const rerun=value=>{clearTimeout(timer);timer=setTimeout(()=>blockAdmin(value).catch(e=>toast(e.message)),300);};
 if(field)field.oninput=()=>rerun(field.value);
 const form=$('#block-search');if(form)form.onsubmit=e=>{e.preventDefault();clearTimeout(timer);blockAdmin(field.value).catch(e=>toast(e.message));};
 document.querySelectorAll('[data-block-toggle]').forEach(btn=>btn.onclick=guard(async()=>{
  const u=rows[Number(btn.getAttribute('data-block-toggle'))];
  const who=u.username?'@'+u.username:(u.name||u.id);
  if(u.blocked){if(!confirm(tx`Разблокировать ${who}? Аккаунт снова получит полный доступ.`))return;await api('/admin/unblock','POST',{user:u.id});toast(tr('Аккаунт разблокирован'));}
  else{if(!confirm(tx`Заблокировать ${who}?\n\nПользователь сразу потеряет доступ: при входе он увидит экран «Аккаунт заблокирован» и сможет только выйти.`))return;const reason=prompt(tr('Причина блокировки (необязательно, покажем только в журнале):'),'');if(reason===null)return;await api('/admin/block','POST',{user:u.id,reason});toast(tr('Аккаунт заблокирован'));}
  await blockAdmin(query);
 }));
}

// Blue checks for accounts, bots and channels/groups. The server keeps the list; this page only toggles it.
const VERIFY_TABS=[['users',tr('Аккаунты')],['bots',tr('Боты')],['chats',tr('Каналы и группы')]];
export async function verifyAdmin(tab='users',q=''){
 const query=String(q||'').trim();
 const rows=tab==='chats'?await api('/admin/chats'+(query?'?q='+encodeURIComponent(query):'')):await api('/admin/users?'+(tab==='bots'?'kind=bots&':'')+(query?'q='+encodeURIComponent(query):''));
 const kindLabel=r=>tab==='chats'?(r.kind==='channel'?tr('Канал'):tr('Группа'))+' · '+r.count:r.bot?tr('Бот'):tr('Аккаунт');
 const title=r=>tab==='chats'?esc(r.title||r.id):r.username?'@'+esc(r.username):esc(r.name||r.id);
 const sub=r=>tab==='chats'?(r.slug?'@'+esc(r.slug):tr('Приватный')):esc(r.name||'');
 const empty=query?tr('Ничего не найдено'):tab==='chats'?tr('Публичные и подтверждённые каналы появятся здесь — или найдите канал по названию, @username или ID'):tr('Начните вводить @username, имя или ID');
 modal(tr('Галочки верификации'),tx`<div class="chips verify-tabs" role="tablist">${VERIFY_TABS.map(([id,label])=>`<button type="button" role="tab" class="chip ${id===tab?'active':''}" aria-selected="${id===tab}" data-verify-tab="${id}">${label}</button>`).join('')}</div><form id="verify-search" class="stack"><label class="field">Найти по @username, ${tab==='chats'?tr('названию'):tr('имени')} или ID<input name="q" value="${esc(query)}" placeholder="@username" autocomplete="off" autocapitalize="off" spellcheck="false"></label></form><div class="table-scroll"><table><thead><tr><th>${tab==='chats'?tr('Канал / группа'):tr('Аккаунт')}</th><th>Статус</th><th>Действие</th></tr></thead><tbody>${rows.length?rows.map((r,i)=>`<tr><td><b>${title(r)}</b>${verifiedBadge({verified:r.verified,chat:tab==='chats'?r.kind:undefined,bot:r.bot})}<br><small>${sub(r)} · ${kindLabel(r)}</small></td><td>${r.verified?tr('Подтверждён'):'—'}</td><td><button class="chip ${r.verified?'danger':''}" data-verify-toggle="${i}">${r.verified?tr('Снять галочку'):tr('Выдать галочку')}</button></td></tr>`).join(''):`<tr><td colspan="3" class="muted">${empty}</td></tr>`}</tbody></table></div><p class="note">Синяя галочка видна всем рядом с именем в чатах, профиле, поиске и каталоге каналов. Официальный аккаунт Cipherion подтверждён всегда.</p>`,true);
 document.querySelectorAll('[data-verify-tab]').forEach(b=>b.onclick=guard(()=>verifyAdmin(b.dataset.verifyTab)));
 const field=$('#verify-search')?.elements.q;
 if(field){field.focus();field.setSelectionRange(field.value.length,field.value.length);}
 let timer;if(field)field.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>verifyAdmin(tab,field.value).catch(e=>toast(e.message)),300);};
 const form=$('#verify-search');if(form)form.onsubmit=e=>{e.preventDefault();clearTimeout(timer);verifyAdmin(tab,field.value).catch(e=>toast(e.message));};
 document.querySelectorAll('[data-verify-toggle]').forEach(btn=>btn.onclick=guard(async()=>{
  const r=rows[Number(btn.dataset.verifyToggle)],target=tab==='chats'?{chat:r.id}:{user:r.id};
  if(r.verified&&!confirm(tx`Снять галочку у ${tab==='chats'?r.title||r.id:r.username?'@'+r.username:r.name||r.id}?`))return;
  await api('/admin/verify',r.verified?'DELETE':'POST',target);toast(r.verified?tr('Галочка снята'):tr('Галочка выдана'));
  await verifyAdmin(tab,query);
 }));
}
