// Growth: personal invite links and rewards, public channel pages and the catalog, guest call links,
// achievements and the server-rendered public pages (/welcome, /explore, /i/…, /c/…, /call/…).
// Everything here is opt-in for the owner of the data: a channel is public only when its owner says so,
// achievements are shown only to their owner, and an invite link reveals just the inviter's name.
import {randomBytes,scryptSync} from 'node:crypto';
import {findUserByUsername,usernameTaken,claimPrimary} from './usernames.js';

export const INVITE_COOKIE='cipherion_invite';
// Rewards for friends who joined by your link and became active.
export const MILESTONES=[
  {key:'friends-pack',friends:1,title:'Набор стикеров «Друзья»',detail:'Эксклюзивные анимированные стикеры'},
  {key:'vip-30',friends:3,days:30,title:'Месяц Cipherion VIP',detail:'30 дней VIP'},
  {key:'vip-90',friends:10,days:90,title:'3 месяца VIP и значок «Амбассадор»',detail:'90 дней VIP'},
  {key:'vip-365',friends:25,days:365,title:'Год Cipherion VIP',detail:'365 дней VIP'}
];
// An invited friend counts once they wrote this many messages and the account is a day old.
export const ACTIVE_MESSAGES=5,ACTIVE_AGE=86400_000;
export const ACHIEVEMENTS=[
  ['first-message','✉️','Первое сообщение','Отправьте первое сообщение'],
  ['talker','💬','Собеседник','100 сообщений'],
  ['chatterbox','🗣️','Душа компании','1000 сообщений'],
  ['first-call','📞','На связи','Позвоните кому-нибудь'],
  ['storyteller','📸','Рассказчик','Опубликуйте историю'],
  ['founder','🏛️','Основатель','Создайте группу или канал'],
  ['public','🌍','Открытый мир','Сделайте канал или группу публичными'],
  ['artist','🎨','Художник','Создайте свой набор стикеров'],
  ['streak-7','🔥','Неделя на связи','Пишите 7 дней подряд'],
  ['first-friend','🤝','Первый друг','Пригласите друга, который стал активным'],
  ['ambassador','🏅','Амбассадор','10 активных друзей по вашей ссылке'],
  ['veteran','🌳','Старожил','100 дней в Cipherion']
];
const SLUG=/^[a-z][a-z0-9_]{4,31}$/;
const RESERVED=new Set(['cipherion','admin','support','official','settings','explore','welcome','search']);
const code=(n=10)=>{const alphabet='abcdefghjkmnpqrstuvwxyz23456789',bytes=randomBytes(n);return [...bytes].map(b=>alphabet[b%alphabet.length]).join('');};
export const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function readCookie(req,name){for(const part of String(req.headers.cookie||'').split(';')){const at=part.indexOf('=');if(at>0&&part.slice(0,at).trim()===name)return decodeURIComponent(part.slice(at+1).trim());}return '';}
// Longest run of consecutive days in a sorted list of 'YYYY-MM-DD' strings.
export function longestStreak(days){let best=0,run=0,prev=null;for(const d of days){const t=Date.parse(d+'T00:00:00Z');run=prev!==null&&t-prev===86400_000?run+1:1;best=Math.max(best,run);prev=t;}return best;}
// Plain text of a post for a public page: formatting marks and custom emoji tokens are dropped.
export function plainPost(text){return String(text||'').replace(/:ce\[[a-zA-Z0-9-]+\]/g,'').replace(/\|\|(.+?)\|\|/gs,'$1').replace(/\*\*(.+?)\*\*/gs,'$1').replace(/__(.+?)__/gs,'$1').replace(/~~(.+?)~~/gs,'$1').replace(/`([^`]+)`/g,'$1').trim();}

export function createGrowth({db,one,all,run,fail,now,id,clean,rate,accounts,vip,official,privacy,family,stickers,publicUser,emit,broadcast,chatView,notifyUser=()=>{},season=()=>false}){
  db.exec(`CREATE TABLE IF NOT EXISTS invite_codes(user_id TEXT PRIMARY KEY REFERENCES users(id),code TEXT UNIQUE NOT NULL,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS referrals(user_id TEXT PRIMARY KEY REFERENCES users(id),inviter TEXT NOT NULL REFERENCES users(id),source TEXT NOT NULL DEFAULT 'link',created INTEGER NOT NULL,qualified INTEGER);
    CREATE INDEX IF NOT EXISTS referrals_inviter ON referrals(inviter,qualified);
    CREATE TABLE IF NOT EXISTS growth_rewards(user_id TEXT NOT NULL REFERENCES users(id),reward TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(user_id,reward));
    CREATE TABLE IF NOT EXISTS achievements(user_id TEXT NOT NULL REFERENCES users(id),key TEXT NOT NULL,created INTEGER NOT NULL,seen INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user_id,key));
    CREATE TABLE IF NOT EXISTS public_chats(chat_id TEXT PRIMARY KEY REFERENCES chats(id),slug TEXT UNIQUE NOT NULL,about TEXT NOT NULL DEFAULT '',listed INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS call_links(code TEXT PRIMARY KEY,user_id TEXT UNIQUE NOT NULL REFERENCES users(id),created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS guest_accounts(user_id TEXT PRIMARY KEY REFERENCES users(id),host_id TEXT NOT NULL REFERENCES users(id),created INTEGER NOT NULL);`);
  const isGuest=userId=>!!userId&&!!one('SELECT user_id FROM guest_accounts WHERE user_id=?',userId);
  const usable=u=>u&&!official.isBot(u.id)&&!String(u.password||'').startsWith('bot:')&&!isGuest(u.id);

  function inviteCode(userId){
    const existing=one('SELECT code FROM invite_codes WHERE user_id=?',userId)?.code;if(existing)return existing;
    let value;do value=code(8);while(one('SELECT code FROM invite_codes WHERE code=?',value));
    run('INSERT INTO invite_codes(user_id,code,created) VALUES(?,?,?)',userId,value,now());return value;
  }
  // An invite link may also carry the username, so a printed @name still works as a link.
  function inviterByCode(value){
    const key=String(value||'').trim().toLowerCase().slice(0,40);if(!key)return null;
    const owner=one('SELECT u.* FROM invite_codes i JOIN users u ON u.id=i.user_id WHERE i.code=?',key)||findUserByUsername(one,key);
    return usable(owner)?owner:null;
  }
  const findDirect=(a,b)=>one("SELECT c.id FROM chats c JOIN members x ON x.chat_id=c.id JOIN members y ON y.chat_id=c.id WHERE c.kind='direct' AND x.user_id=? AND y.user_id=?",a,b)?.id||null;
  // A direct chat between two people, reused (and shown again) when it already exists.
  function directChat(a,b){
    const existing=findDirect(a,b)&&{id:findDirect(a,b)};
    if(existing){run('UPDATE members SET hidden=0 WHERE chat_id=? AND user_id IN (?,?)',existing.id,a,b);return existing.id;}
    const chatId=id();
    run("INSERT INTO chats(id,kind,title,permissions,created) VALUES(?,'direct','','{}',?)",chatId,now());
    run("INSERT INTO members(chat_id,user_id,role) VALUES(?,?,'member')",chatId,a);
    run("INSERT INTO members(chat_id,user_id,role) VALUES(?,?,'member')",chatId,b);
    broadcast(chatId,'refresh',{chat:chatId});return chatId;
  }
  const befriend=(a,b)=>{run('INSERT OR IGNORE INTO contacts(user_id,target) VALUES(?,?)',a,b);run('INSERT OR IGNORE INTO contacts(user_id,target) VALUES(?,?)',b,a);};
  const notice=(userId,text)=>{try{const chatId=official.ensure(userId);if(!chatId)return;official.notify(userId,text);const last=one('SELECT id FROM messages WHERE chat_id=? ORDER BY created DESC LIMIT 1',chatId);if(last)notifyUser(userId,last.id);}catch{}};

  // Called right after an account is created. The invite comes from the cookie set by /i/<code>.
  function registered(req,res,userId,source='link'){
    const value=readCookie(req,INVITE_COOKIE);
    if(res&&value&&!res.headersSent){const prior=res.getHeader('Set-Cookie');const clear=`${INVITE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;res.setHeader('Set-Cookie',prior?[].concat(prior,clear):clear);}
    const inviter=inviterByCode(value);
    if(!inviter||inviter.id===userId||one('SELECT user_id FROM referrals WHERE user_id=?',userId))return null;
    return attach(userId,inviter,source);
  }
  function attach(userId,inviter,source){
    run('INSERT OR IGNORE INTO referrals(user_id,inviter,source,created) VALUES(?,?,?,?)',userId,inviter.id,source,now());
    befriend(userId,inviter.id);
    const chatId=directChat(userId,inviter.id);
    const name=one('SELECT name FROM users WHERE id=?',userId)?.name||'Ваш друг';
    notice(inviter.id,`🎉 ${name} теперь в Cipherion по вашему приглашению. Напишите первым — чат уже открыт.\n\nКогда друг станет активным, вы приблизитесь к награде: «Настройки» → «Пригласить друзей».`);
    emit(inviter.id,'refresh',{chat:chatId});
    return chatId;
  }

  // Friends become "active" after a day and a few messages; each milestone is granted once.
  function qualify(limit=200){
    const cutoff=now()-ACTIVE_AGE;
    for(const r of all('SELECT r.user_id,r.inviter FROM referrals r JOIN users u ON u.id=r.user_id WHERE r.qualified IS NULL AND u.created<=? LIMIT ?',cutoff,limit)){
      const sent=one("SELECT COUNT(*) n FROM messages m WHERE m.user_id=? AND m.deleted=0 AND m.chat_id NOT IN (SELECT chat_id FROM official_chats)",r.user_id).n;
      if(sent<ACTIVE_MESSAGES)continue;
      run('UPDATE referrals SET qualified=? WHERE user_id=? AND qualified IS NULL',now(),r.user_id);
      reward(r.inviter);
    }
  }
  function reward(userId){
    const friends=one('SELECT COUNT(*) n FROM referrals WHERE inviter=? AND qualified IS NOT NULL',userId).n;
    for(const m of MILESTONES){
      if(friends<m.friends||one('SELECT reward FROM growth_rewards WHERE user_id=? AND reward=?',userId,m.key))continue;
      run('INSERT OR IGNORE INTO growth_rewards(user_id,reward,created) VALUES(?,?,?)',userId,m.key,now());
      if(m.days)vip.grant(userId,userId,m.days,'referral');
      if(m.key==='friends-pack')stickers.grantPack(userId,'v6-friends');
      notice(userId,`🎁 Награда за приглашения: ${m.title}! Активных друзей по вашей ссылке: ${friends}. Спасибо, что зовёте друзей в Cipherion.`);
    }
    achievements(userId);
  }
  function summary(user,origin){
    qualify();
    const code=inviteCode(user.id),rows=all('SELECT r.user_id,r.created,r.qualified,r.source,u.name FROM referrals r JOIN users u ON u.id=r.user_id WHERE r.inviter=? ORDER BY r.created DESC LIMIT 100',user.id);
    const active=rows.filter(r=>r.qualified).length,got=new Set(all('SELECT reward FROM growth_rewards WHERE user_id=?',user.id).map(r=>r.reward));
    const next=MILESTONES.find(m=>!got.has(m.key));
    const invitedBy=one('SELECT r.inviter,r.created,u.name FROM referrals r JOIN users u ON u.id=r.inviter WHERE r.user_id=?',user.id);
    const call=one('SELECT code FROM call_links WHERE user_id=?',user.id)?.code;
    const created=Number(one('SELECT created FROM users WHERE id=?',user.id)?.created)||0;
    return {code,link:origin+'/i/'+code,callLink:call?origin+'/call/'+call:null,
      friends:rows.map(r=>({name:r.name,created:r.created,active:!!r.qualified,source:r.source})),active,
      milestones:MILESTONES.map(m=>({...m,reached:got.has(m.key)})),next:next?{...next,left:Math.max(0,next.friends-active)}:null,
      rule:{messages:ACTIVE_MESSAGES,hours:ACTIVE_AGE/3600_000},season:!!season(),
      fresh:now()-created<3*86400_000,guest:isGuest(user.id),guestChat:(()=>{const g=one('SELECT host_id FROM guest_accounts WHERE user_id=?',user.id);return g?findDirect(user.id,g.host_id):null;})(),
      welcomeChat:invitedBy?findDirect(user.id,invitedBy.inviter):null,invitedBy:invitedBy?{name:invitedBy.name}:null};
  }

  // ---------- Achievements ----------
  function achievements(userId){
    const count=sql=>one(sql,userId)?.n||0;
    const messages=count('SELECT COUNT(*) n FROM messages WHERE user_id=? AND deleted=0');
    const days=all("SELECT DISTINCT date(created/1000,'unixepoch') d FROM messages WHERE user_id=? AND created>? ORDER BY d",userId,now()-120*86400_000).map(r=>r.d);
    const friends=count('SELECT COUNT(*) n FROM referrals WHERE inviter=? AND qualified IS NOT NULL');
    const hasStories=!!one("SELECT name FROM sqlite_master WHERE type='table' AND name='stories'");
    const owned=count("SELECT COUNT(*) n FROM members m JOIN chats c ON c.id=m.chat_id WHERE m.user_id=? AND m.role='owner' AND c.kind IN ('group','channel')");
    const age=now()-(Number(one('SELECT created FROM users WHERE id=?',userId)?.created)||now());
    const earned={
      'first-message':messages>=1,talker:messages>=100,chatterbox:messages>=1000,
      'first-call':count('SELECT COUNT(*) n FROM calls WHERE user_id=?')>=1,
      storyteller:hasStories&&count('SELECT COUNT(*) n FROM stories WHERE user_id=?')>=1,
      founder:owned>=1,
      public:count("SELECT COUNT(*) n FROM public_chats p JOIN members m ON m.chat_id=p.chat_id WHERE m.user_id=? AND m.role='owner'")>=1,
      artist:count('SELECT COUNT(*) n FROM sticker_packs WHERE author=?')>=1,
      'streak-7':longestStreak(days)>=7,'first-friend':friends>=1,ambassador:friends>=10,veteran:age>=100*86400_000
    };
    for(const [key,ok] of Object.entries(earned))if(ok)run('INSERT OR IGNORE INTO achievements(user_id,key,created) VALUES(?,?,?)',userId,key,now());
    const got=new Map(all('SELECT key,created,seen FROM achievements WHERE user_id=?',userId).map(r=>[r.key,r]));
    return ACHIEVEMENTS.map(([key,icon,title,detail])=>({key,icon,title,detail,earned:got.has(key),at:got.get(key)?.created||null,fresh:got.has(key)&&!got.get(key).seen}));
  }

  // ---------- Public channels and groups ----------
  const publicOf=chatId=>one('SELECT * FROM public_chats WHERE chat_id=?',chatId);
  const bySlug=slug=>one('SELECT p.*,c.title,c.kind,c.avatar,c.protect_content FROM public_chats p JOIN chats c ON c.id=p.chat_id WHERE p.slug=?',String(slug||'').toLowerCase());
  const members=chatId=>one("SELECT COUNT(*) n FROM members WHERE chat_id=? AND role!='banned'",chatId).n;
  function card(p){return {slug:p.slug,title:p.title,kind:p.kind,about:p.about,count:members(p.chat_id),chat:p.chat_id,verified:!!official.isVerifiedChat?.(p.chat_id)};}
  // SQLite's lower() knows only ASCII, so the Cyrillic-aware match happens here.
  function catalog(q='',limit=24){
    const term=String(q||'').trim().toLocaleLowerCase('ru').slice(0,60),max=Math.min(50,Math.max(1,limit));
    const rows=all("SELECT p.*,c.title,c.kind,c.avatar,(SELECT COUNT(*) FROM members m WHERE m.chat_id=p.chat_id AND m.role!='banned') n FROM public_chats p JOIN chats c ON c.id=p.chat_id WHERE p.listed=1 ORDER BY n DESC,p.created ASC LIMIT 5000");
    return (term?rows.filter(r=>[r.title,r.slug,r.about].some(v=>String(v||'').toLocaleLowerCase('ru').includes(term))):rows).slice(0,max).map(card);
  }
  // Only posts readable without keys are shown, and none when the owner protects the content.
  function posts(p,limit=20){
    if(p.protect_content)return [];
    return all("SELECT m.id,m.kind,m.body,m.created,m.media_id FROM messages m WHERE m.chat_id=? AND m.deleted=0 AND m.e2e IS NULL AND (m.topic_id IS NULL OR m.topic_id='') AND m.kind IN ('text','photo','video','file','voice','poll') ORDER BY m.created DESC LIMIT ?",p.chat_id,limit)
      .map(m=>({id:m.id,kind:m.kind,text:plainPost(m.body).slice(0,4000),created:m.created})).filter(m=>m.text||m.kind!=='text');
  }
  // The username of a public channel or group: one namespace with people and bots.
  function checkSlug(value,chatId){
    const slug=String(value||'').trim().replace(/^@/,'').toLowerCase();
    if(!slug)fail(400,'Укажите username — по нему публичный канал находят и открывают по ссылке');
    if(!SLUG.test(slug))fail(400,'Username: 5–32 латинские буквы, цифры или _, начиная с буквы');
    if(RESERVED.has(slug))fail(409,'Этот username зарезервирован');
    const taken=one('SELECT chat_id FROM public_chats WHERE slug=?',slug);if(taken&&taken.chat_id!==chatId)fail(409,'Этот username уже занят');
    if(usernameTaken(one,slug))fail(409,'Этот username уже занят');
    return slug;
  }
  function setPublic(user,chatId,b){
    const chat=one("SELECT * FROM chats WHERE id=? AND kind IN ('group','channel')",chatId);if(!chat)fail(404,'Сообщество не найдено');
    if(one('SELECT role FROM members WHERE chat_id=? AND user_id=?',chatId,user.id)?.role!=='owner')fail(403,'Только владелец');
    if(b.enabled===false){run('DELETE FROM public_chats WHERE chat_id=?',chatId);return null;}
    const slug=checkSlug(b.slug,chatId);
    const about=clean(b.about,300),listed=b.listed===false?0:1;
    run('INSERT INTO public_chats(chat_id,slug,about,listed,created) VALUES(?,?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET slug=excluded.slug,about=excluded.about,listed=excluded.listed',chatId,slug,about,listed,now());
    achievements(user.id);
    return publicOf(chatId);
  }
  function joinPublic(user,slug){
    const p=bySlug(slug);if(!p)fail(404,'Сообщество не найдено');
    const member=one('SELECT role FROM members WHERE chat_id=? AND user_id=?',p.chat_id,user.id);
    if(member?.role==='banned')fail(403,'Доступ закрыт');
    family.group(user.id,p.chat_id);
    if(!member){
      run('INSERT INTO members(chat_id,user_id,role) VALUES(?,?,?)',p.chat_id,user.id,p.kind==='channel'?'subscriber':'member');
      for(const m of all("SELECT user_id FROM members WHERE chat_id=? AND role!='banned'",p.chat_id))emit(m.user_id,'refresh',{chat:p.chat_id});
    }
    return chatView(one('SELECT * FROM chats WHERE id=?',p.chat_id),user.id);
  }

  // ---------- Guest calls ----------
  function callLink(userId,rotate=false){
    const existing=one('SELECT code FROM call_links WHERE user_id=?',userId)?.code;if(existing&&!rotate)return existing;
    let value;do value=code(12);while(one('SELECT code FROM call_links WHERE code=?',value));
    run('INSERT INTO call_links(code,user_id,created) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET code=excluded.code,created=excluded.created',value,userId,now());return value;
  }
  const hostOf=value=>{const row=one('SELECT u.* FROM call_links l JOIN users u ON u.id=l.user_id WHERE l.code=?',String(value||'').slice(0,40));return usable(row)?row:null;};
  // A guest is a real account without a username or password: it lives in this browser's session only.
  function createGuest(req,res,b){
    const host=hostOf(b.code);if(!host)fail(404,'Ссылка недействительна или отключена');
    rate('guest:'+req.socket.remoteAddress,5,3600_000);
    const name=clean(b.name,40);if(name.length<2)fail(400,'Представьтесь: от 2 до 40 символов');
    accounts.assertCapacity(req,null);
    const userId=id();
    run('INSERT INTO users(id,username,name,password,bio,created) VALUES(?,?,?,?,?,?)',userId,null,name,'guest:!','Гость по ссылке-звонку',now());
    run('INSERT INTO guest_accounts(user_id,host_id,created) VALUES(?,?,?)',userId,host.id,now());
    befriend(userId,host.id);
    const chatId=directChat(userId,host.id);
    const account=one('SELECT * FROM users WHERE id=?',userId);
    accounts.create(req,res,account);
    return {user:publicUser(account,userId),settings:{},chat:chatId,host:{id:host.id,name:host.name}};
  }
  // Keeping the account: the guest picks a username and password and becomes an invited friend of the host.
  function upgradeGuest(req,user,b){
    const guest=one('SELECT * FROM guest_accounts WHERE user_id=?',user.id);if(!guest)fail(400,'Аккаунт уже создан');
    const username=String(b.username??'').trim().toLowerCase(),password=String(b.password||'');
    if(!/^[a-z0-9_]{5,32}$/.test(username))fail(400,'Username: от 5 до 32 латинских букв, цифр или _');
    if(password.length<10||password.length>256)fail(400,'Пароль: 10–256 символов');
    if(usernameTaken(one,username)||one('SELECT chat_id FROM public_chats WHERE slug=?',username))fail(409,'Этот username уже занят');
    const salt=randomBytes(16).toString('hex'),hash=scryptSync(password,salt,64).toString('hex');
    const name=clean(b.name,80)||user.name;
    run("UPDATE users SET username=?,password=?,name=?,bio='' WHERE id=?",username,salt+':'+hash,name,user.id);
    claimPrimary(run,user.id,username,now());
    run('DELETE FROM guest_accounts WHERE user_id=?',user.id);
    const host=one('SELECT * FROM users WHERE id=?',guest.host_id);
    if(host&&!one('SELECT user_id FROM referrals WHERE user_id=?',user.id))attach(user.id,host,'call');
    return one('SELECT * FROM users WHERE id=?',user.id);
  }
  // Guests can talk and call inside the chat they came for; everything that reaches other people is closed.
  const GUEST_WRITE=/^\/api\/(?:me|auth(?:\/[a-z-]+)*|logout|activity|calls|call-action|media|receipts|reactions|sync|link-preview|chat-mute|notification-settings|e2e\/.+|push\/.+|chats\/[^/]+\/(?:messages|read|typing)|messages\/[^/]+(?:\/[a-z-]+)?|growth\/guest\/upgrade|growth\/achievements\/seen)$/;
  const GUEST_READ_CLOSED=/^\/api\/(?:users|search|growth\/catalog|packs|stickers\/gifs|ai(?:\/.*)?)$/;
  function guestGate(user,path,method){
    if(!isGuest(user.id))return;
    if(['GET','HEAD'].includes(method)?GUEST_READ_CLOSED.test(path):!GUEST_WRITE.test(path))fail(403,'Создайте аккаунт, чтобы пользоваться этой функцией');
  }

  async function route({path,req,res,b,user,json,url,origin}){
    if(!path.startsWith('/api/growth/'))return false;
    const sub=path.slice('/api/growth/'.length);
    // ----- open to visitors -----
    if(sub==='invite'&&req.method==='GET'){const inviter=inviterByCode(readCookie(req,INVITE_COOKIE)||url.searchParams.get('code'));json({inviter:inviter?{name:inviter.name}:null});return true;}
    if(sub==='catalog'&&req.method==='GET'){if(!user)rate('catalog:'+req.socket.remoteAddress,120);json(catalog(url.searchParams.get('q')));return true;}
    if(sub==='call'&&req.method==='GET'){const host=hostOf(url.searchParams.get('code'));if(!host)fail(404,'Ссылка недействительна или отключена');json({host:{name:host.name}});return true;}
    if(sub==='guest'&&req.method==='POST'){json(createGuest(req,res,b));return true;}
    if(!user)fail(401,'Войдите в аккаунт');
    // ----- signed in -----
    if(sub==='guest/upgrade'&&req.method==='POST'){const account=upgradeGuest(req,user,b);json({user:publicUser(account,account.id)});return true;}
    if(sub==='me'&&req.method==='GET'){json(summary(user,origin));return true;}
    if(sub==='invite/reset'&&req.method==='POST'){if(isGuest(user.id))fail(403,'Создайте аккаунт');run('DELETE FROM invite_codes WHERE user_id=?',user.id);json({code:inviteCode(user.id),link:origin+'/i/'+inviteCode(user.id)});return true;}
    if(sub==='call-link'&&['POST','DELETE'].includes(req.method)){
      if(isGuest(user.id))fail(403,'Создайте аккаунт');
      if(req.method==='DELETE'){run('DELETE FROM call_links WHERE user_id=?',user.id);json({link:null});return true;}
      json({link:origin+'/call/'+callLink(user.id,b.rotate===true)});return true;
    }
    // Opened by someone who is already signed in: just the direct chat with the host.
    if(sub==='call-link/open'&&req.method==='POST'){
      const host=hostOf(b.code);if(!host)fail(404,'Ссылка недействительна или отключена');if(host.id===user.id)fail(400,'Это ваша ссылка-звонок');
      family.contact(user.id,host.id);
      if(one('SELECT * FROM blocks WHERE (user_id=? AND target=?) OR (user_id=? AND target=?)',host.id,user.id,user.id,host.id))fail(403,'Звонок недоступен');
      run('INSERT OR IGNORE INTO contacts(user_id,target) VALUES(?,?)',host.id,user.id);
      json({chat:directChat(user.id,host.id),host:{name:host.name}});return true;
    }
    if(sub==='achievements'&&req.method==='GET'){json(achievements(user.id));return true;}
    if(sub==='achievements/seen'&&req.method==='POST'){run('UPDATE achievements SET seen=1 WHERE user_id=?',user.id);json({ok:true});return true;}
    const pub=/^public\/([^/]+)$/.exec(sub);
    if(pub&&req.method==='GET'){const p=publicOf(pub[1]);json(p?{slug:p.slug,about:p.about,listed:!!p.listed,link:origin+'/c/'+p.slug}:null);return true;}
    if(pub&&req.method==='POST'){const p=setPublic(user,pub[1],b);json(p?{slug:p.slug,about:p.about,listed:!!p.listed,link:origin+'/c/'+p.slug}:null);return true;}
    const at=/^c\/([a-z0-9_]+)(\/join)?$/.exec(sub);
    if(at&&!at[2]&&req.method==='GET'){const p=bySlug(at[1]);if(!p)fail(404,'Сообщество не найдено');const member=one('SELECT role FROM members WHERE chat_id=? AND user_id=?',p.chat_id,user.id);json({...card(p),joined:!!member&&member.role!=='banned'});return true;}
    if(at&&at[2]&&req.method==='POST'){json(joinPublic(user,at[1]));return true;}
    fail(404,'Не найдено');
  }

  // ---------- Server-rendered public pages ----------
  const ICON='/brand/icon-192-1f66c49421df.png';
  function page({title,description,canonical,body,origin,noindex=false,image=ICON}){
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${escapeHTML(title)}</title><meta name="description" content="${escapeHTML(description)}">${noindex?'<meta name="robots" content="noindex">':''}<link rel="canonical" href="${escapeHTML(origin+canonical)}"><meta property="og:type" content="website"><meta property="og:site_name" content="Cipherion"><meta property="og:title" content="${escapeHTML(title)}"><meta property="og:description" content="${escapeHTML(description)}"><meta property="og:url" content="${escapeHTML(origin+canonical)}"><meta property="og:image" content="${escapeHTML(origin+image)}"><meta name="twitter:card" content="summary"><meta name="theme-color" content="#0b1716"><link rel="icon" href="${ICON}"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/landing.css"></head><body><header class="lp-top"><a class="lp-brand" href="/welcome"><img src="${ICON}" alt="" width="32" height="32">Cipherion</a><nav><a href="/explore">Каналы</a><a class="lp-btn small" href="/">Открыть</a></nav></header><main>${body}</main><footer class="lp-foot"><span>Cipherion — мессенджер со сквозным шифрованием</span><span><a href="/welcome">О мессенджере</a> · <a href="/explore">Каталог каналов</a></span></footer></body></html>`;
  }
  const initials=t=>escapeHTML([...String(t||'?').trim()][0]?.toUpperCase()||'?');
  const count=(n,channel)=>{const m=n%10,h=n%100,form=m===1&&h!==11?0:m>=2&&m<=4&&(h<12||h>14)?1:2;return n+' '+(channel?['подписчик','подписчика','подписчиков']:['участник','участника','участников'])[form];};
  const cards=list=>list.length?`<div class="lp-grid">${list.map(c=>`<a class="lp-card" href="/c/${escapeHTML(c.slug)}"><span class="lp-avatar">${initials(c.title)}</span><span><b>${escapeHTML(c.title)}</b><small>${c.kind==='channel'?'Канал':'Группа'} · ${count(c.count,c.kind==='channel')}</small>${c.about?`<em>${escapeHTML(c.about)}</em>`:''}</span></a>`).join('')}</div>`:'<p class="lp-muted">Пока здесь пусто. Сделайте свой канал публичным — он появится первым.</p>';
  const time=t=>new Date(t).toLocaleString('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'});
  const kindLabel={photo:'📷 Фото',video:'🎬 Видео',file:'📎 Файл',voice:'🎙 Голосовое сообщение',poll:'📊 Опрос'};
  const postHTML=m=>`<article class="lp-post">${m.kind!=='text'?`<span class="lp-chip">${kindLabel[m.kind]||''}</span>`:''}${m.text?`<p>${escapeHTML(m.text).replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" rel="nofollow noopener noreferrer" target="_blank">$1</a>').replace(/\n/g,'<br>')}</p>`:''}<time>${escapeHTML(time(m.created))}</time></article>`;

  function welcomePage(origin){
    const top=catalog('',6);
    return page({origin,canonical:'/welcome',title:'Cipherion — приватный мессенджер со сквозным шифрованием',description:'Чаты, звонки, каналы и истории без номера телефона. Сквозное шифрование, красивое оформление Liquid Glass и AI-помощник. Работает в браузере и на телефоне.',body:`
<section class="lp-hero"><span class="lp-eyebrow">БЕЗ НОМЕРА ТЕЛЕФОНА · СКВОЗНОЕ ШИФРОВАНИЕ</span><h1>Мессенджер, где переписка принадлежит только вам</h1><p>Сервер Cipherion хранит лишь шифротекст: ключи создаются на вашем устройстве и не покидают его. А ещё здесь самое красивое оформление, которое вы видели в мессенджере.</p><div class="lp-actions"><a class="lp-btn" href="/">Создать аккаунт бесплатно</a><a class="lp-btn ghost" href="/explore">Смотреть каналы</a></div><small class="lp-muted">Работает в браузере. На телефоне — «Поделиться» → «На экран Домой».</small></section>
<section class="lp-pillars">
<div class="lp-pillar"><span>🔐</span><h2>Приватность по умолчанию</h2><p>Сквозное шифрование текста, фото и голосовых. Регистрация по username — без номера телефона и привязки к SIM. Защита от скриншотов и пересылки в личных чатах.</p></div>
<div class="lp-pillar"><span>✨</span><h2>Красиво до мелочей</h2><p>Интерфейс Liquid Glass, Profile Studio с обложками и рамками, анимированные стикеры, обои по описанию через ИИ и десятки тем.</p></div>
<div class="lp-pillar"><span>📞</span><h2>Всё в одном</h2><p>Звонки и видеозвонки, голосовые комнаты, каналы с комментариями, истории, кружочки, боты и AI-помощник, который ничего не отправляет без вас.</p></div>
</section>
<section class="lp-shots"><picture><source srcset="/landing/chats.webp" type="image/webp"><img src="/landing/chats.jpg" alt="Список чатов Cipherion" width="780" height="1560" loading="lazy" decoding="async"></picture><picture><source srcset="/landing/chat.webp" type="image/webp"><img src="/landing/chat.jpg" alt="Личный чат в Cipherion" width="780" height="1560" loading="lazy" decoding="async"></picture><picture><source srcset="/landing/channel.webp" type="image/webp"><img src="/landing/channel.jpg" alt="Канал с комментариями в Cipherion" width="780" height="1560" loading="lazy" decoding="async"></picture></section>
<section class="lp-section"><h2>Позовите друзей — получите награды</h2><p>У каждого аккаунта есть личная ссылка-приглашение. Друг сразу попадает в чат с вами, а за активных друзей вы получаете эксклюзивные стикеры и Cipherion VIP.</p><ol class="lp-steps">${MILESTONES.map(m=>`<li><b>${m.friends} ${m.friends===1?'друг':m.friends<5?'друга':'друзей'}</b> — ${escapeHTML(m.title)}</li>`).join('')}</ol></section>
<section class="lp-section"><h2>Популярные каналы</h2>${cards(top)}<p><a href="/explore">Весь каталог →</a></p></section>
<section class="lp-hero lp-bottom"><h2>Начните разговор за минуту</h2><a class="lp-btn" href="/">Открыть Cipherion</a></section>`});
  }
  function explorePage(origin,q){
    const list=catalog(q,50);
    return page({origin,canonical:'/explore',title:'Каналы и группы Cipherion',description:'Каталог публичных каналов и групп в мессенджере Cipherion: читайте без регистрации, подписывайтесь в один клик.',body:`<section class="lp-section"><h1>Каналы и группы</h1><form class="lp-search" action="/explore" method="get"><input type="search" name="q" value="${escapeHTML(q||'')}" placeholder="Поиск по каналам" aria-label="Поиск по каналам" maxlength="60"><button class="lp-btn small">Найти</button></form>${cards(list)}</section>`});
  }
  function channelPage(origin,slug){
    const p=bySlug(slug);if(!p)return null;
    const list=posts(p),n=members(p.chat_id),channel=p.kind==='channel';
    const description=(p.about||list.find(m=>m.text)?.text||`${channel?'Канал':'Группа'} в Cipherion`).slice(0,180);
    const note=p.protect_content?'<p class="lp-muted">Владелец защитил публикации: читать их можно только в приложении.</p>':!list.length?`<p class="lp-muted">${channel?'Публикаций пока нет.':'Переписка группы зашифрована и видна только участникам.'}</p>`:'';
    return page({origin,canonical:'/c/'+p.slug,title:`${p.title} — ${channel?'канал':'группа'} в Cipherion`,description,body:`<section class="lp-channel"><span class="lp-avatar big">${initials(p.title)}</span><h1>${escapeHTML(p.title)}</h1><p class="lp-muted">${channel?'Канал':'Группа'} · ${count(n,channel)} · cipherion/c/${escapeHTML(p.slug)}</p>${p.about?`<p>${escapeHTML(p.about)}</p>`:''}<div class="lp-actions"><a class="lp-btn" href="/#join=${escapeHTML(p.slug)}">${channel?'Подписаться':'Вступить'} в Cipherion</a></div><small class="lp-muted">Чтобы ${channel?'комментировать и получать уведомления':'писать в группе'}, войдите или создайте аккаунт — это бесплатно и без номера телефона.</small></section><section class="lp-feed">${note}${list.map(postHTML).join('')}${list.length?`<div class="lp-more"><a class="lp-btn ghost" href="/#join=${escapeHTML(p.slug)}">Читать дальше в приложении</a></div>`:''}</section>`});
  }
  function invitePage(origin,value){
    const inviter=inviterByCode(value);
    if(!inviter)return page({origin,canonical:'/welcome',noindex:true,title:'Приглашение в Cipherion',description:'Приватный мессенджер со сквозным шифрованием.',body:`<section class="lp-hero"><h1>Ссылка устарела</h1><p>Но Cipherion открыт для всех: создайте аккаунт и найдите друга по username.</p><div class="lp-actions"><a class="lp-btn" href="/">Создать аккаунт</a></div></section>`});
    const name=escapeHTML(inviter.name);
    return page({origin,canonical:'/welcome',noindex:true,title:`${inviter.name} приглашает вас в Cipherion`,description:`${inviter.name} уже общается в Cipherion — приватном мессенджере со сквозным шифрованием. Присоединяйтесь: чат с другом откроется сразу.`,body:`<section class="lp-hero"><span class="lp-avatar big">${initials(inviter.name)}</span><span class="lp-eyebrow">ПРИГЛАШЕНИЕ</span><h1>${name} зовёт вас в Cipherion</h1><p>Создайте аккаунт — и чат с ${name} откроется сразу, контакты добавятся сами. Без номера телефона, с шифрованием переписки.</p><div class="lp-actions"><a class="lp-btn" href="/?invited=1">Принять приглашение</a><a class="lp-btn ghost" href="/welcome">Что такое Cipherion?</a></div></section>`});
  }
  function callPage(origin,value){
    const host=hostOf(value);
    if(!host)return page({origin,canonical:'/welcome',noindex:true,title:'Ссылка-звонок Cipherion',description:'Ссылка недействительна.',body:'<section class="lp-hero"><h1>Ссылка не работает</h1><p>Владелец отключил или заменил её. Попросите новую ссылку.</p><div class="lp-actions"><a class="lp-btn" href="/welcome">О Cipherion</a></div></section>'});
    const name=escapeHTML(host.name);
    return page({origin,canonical:'/welcome',noindex:true,title:`Позвонить: ${host.name} — Cipherion`,description:`Позвоните ${host.name} прямо из браузера, без установки и регистрации.`,body:`<section class="lp-hero"><span class="lp-avatar big">${initials(host.name)}</span><span class="lp-eyebrow">ЗВОНОК БЕЗ РЕГИСТРАЦИИ</span><h1>Позвонить: ${name}</h1><p>Аудио- или видеозвонок прямо в браузере. Достаточно представиться — аккаунт можно создать потом, чтобы не потерять переписку.</p><div class="lp-actions"><a class="lp-btn" href="/#guest-call=${escapeHTML(value)}">Позвонить</a></div><small class="lp-muted">Нужен доступ к микрофону, для видео — к камере.</small></section>`});
  }
  function sitemap(origin){
    const urls=[['/welcome','weekly','1.0'],['/explore','daily','0.8'],...all('SELECT slug FROM public_chats WHERE listed=1 ORDER BY created DESC LIMIT 5000').map(r=>['/c/'+r.slug,'daily','0.6'])];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([loc,freq,prio])=>`  <url><loc>${escapeHTML(origin+loc)}</loc><changefreq>${freq}</changefreq><priority>${prio}</priority></url>`).join('\n')}\n</urlset>\n`;
  }
  // Returns true when the request was one of the public pages.
  function pages({req,res,path,url,origin}){
    const send=(html,status=200,extra={})=>{const body=Buffer.from(html);res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','Content-Length':body.length,...extra});res.end(req.method==='HEAD'?undefined:body);return true;};
    if(path==='/welcome')return send(welcomePage(origin));
    if(path==='/explore')return send(explorePage(origin,url.searchParams.get('q')||''));
    if(path==='/sitemap.xml'){const body=Buffer.from(sitemap(origin));res.writeHead(200,{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=3600','Content-Length':body.length});res.end(req.method==='HEAD'?undefined:body);return true;}
    let m=/^\/i\/([a-z0-9_]{3,40})\/?$/i.exec(path);
    if(m){
      const value=m[1].toLowerCase(),ok=!!inviterByCode(value);
      // The cookie travels to the registration request, which credits the inviter.
      const secure=process.env.COOKIE_SECURE==='1'?'; Secure':'';
      return send(invitePage(origin,value),ok?200:404,ok?{'Set-Cookie':`${INVITE_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${30*86400}; SameSite=Lax; HttpOnly${secure}`}:{});
    }
    m=/^\/c\/([a-z0-9_]{5,32})\/?$/i.exec(path);
    if(m){const html=channelPage(origin,m[1].toLowerCase());return html?send(html):send(page({origin,canonical:'/explore',noindex:true,title:'Канал не найден — Cipherion',description:'Канал не найден.',body:'<section class="lp-hero"><h1>Канал не найден</h1><p>Возможно, владелец сделал его закрытым.</p><div class="lp-actions"><a class="lp-btn" href="/explore">Каталог каналов</a></div></section>'}),404);}
    m=/^\/call\/([a-z0-9]{6,40})\/?$/i.exec(path);
    if(m){const ok=!!hostOf(m[1]);return send(callPage(origin,m[1]),ok?200:404);}
    return false;
  }

  return {route,pages,checkSlug,setPublic,registered,qualify,achievements,catalog,isGuest,guestGate,inviteCode,directChat,summary};
}
