import {isBadge,isCustomBadge} from '../public/vip-badges.js';
import {randomInt,createHash,timingSafeEqual} from 'node:crypto';
import {usernameTaken} from './usernames.js';
export function createProfiles({db,one,all,run,fail,now,id,rate,privacy,family,vip,emit,social,stickers,isAdmin,usernames}) {
  db.exec(`CREATE TABLE IF NOT EXISTS profile_details(user_id TEXT PRIMARY KEY,surname TEXT DEFAULT '',email TEXT DEFAULT '',phone_verified INTEGER DEFAULT 0,email_verified INTEGER DEFAULT 0,pinned TEXT DEFAULT '',pinned_channel TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS profile_verifications(user_id TEXT,kind TEXT,value TEXT,hash TEXT,expires INTEGER,attempts INTEGER DEFAULT 0,PRIMARY KEY(user_id,kind));
    CREATE TABLE IF NOT EXISTS user_reports(id TEXT PRIMARY KEY,reporter TEXT,target TEXT,reason TEXT,created INTEGER);`);
  if(!all('PRAGMA table_info(profile_details)').some(c=>c.name==='pinned_channel'))db.exec("ALTER TABLE profile_details ADD COLUMN pinned_channel TEXT DEFAULT ''");
  const details=u=>one('SELECT * FROM profile_details WHERE user_id=?',u)||{};
  const staffRole=(chatId,userId)=>one("SELECT role FROM members WHERE chat_id=? AND user_id=? AND role IN ('owner','admin')",chatId,userId)?.role||null;
  function pinableChannels(userId){
    return all(`SELECT c.id,c.title,c.avatar,m.role,
      (SELECT COUNT(*) FROM members x WHERE x.chat_id=c.id AND x.role!='banned') AS subscribers
      FROM chats c JOIN members m ON m.chat_id=c.id
      WHERE m.user_id=? AND c.kind='channel' AND m.role IN ('owner','admin')
      ORDER BY c.title`,userId);
  }
  function channelCard(chatId,ownerId,viewerId){
    if(!chatId)return null;
    const chat=one("SELECT * FROM chats WHERE id=? AND kind='channel'",chatId);if(!chat)return null;
    if(!staffRole(chatId,ownerId))return null;
    const member=one("SELECT role FROM members WHERE chat_id=? AND user_id=? AND role!='banned'",chatId,viewerId);
    const pub=one('SELECT slug FROM public_chats WHERE chat_id=?',chatId);
    if(!member&&!pub&&viewerId!==ownerId)return null;
    const last=chat.protect_content&&!member?null:one("SELECT id,kind,body,media_id,created FROM messages WHERE chat_id=? AND deleted=0 AND kind!='event' ORDER BY created DESC,id DESC LIMIT 1",chatId);
    const preview=last?(String(last.body||'').trim()||({photo:'Фото',video:'Видео',file:'Файл',voice:'Голосовое сообщение',round:'Видеосообщение',poll:'Опрос',sticker:'Стикер'}[last.kind]||'Сообщение')):'';
    return {id:chat.id,title:chat.title||'Канал',avatar:chat.avatar||'',subscribers:one("SELECT COUNT(*) n FROM members WHERE chat_id=? AND role!='banned'",chatId).n,slug:pub?.slug||null,member:!!member,latest:last?{id:last.id,kind:last.kind,body:preview.slice(0,180),created:last.created,media:last.media_id||null}:null};
  }
  async function route({path,req,b,user,json,url}) {
    if(path==='/api/profile/verify'&&req.method==='POST'){
      if(b.kind==='email')fail(410,'Используйте подтверждение email в настройках аккаунта');
      rate('verify:'+user.id,5,3600000);const kind=b.kind,value=String(b.value||'').trim();if(!['phone','email'].includes(kind)||!(kind==='phone'?/^\+[1-9]\d{6,14}$/:/^[^\s@]+@[^\s@]+\.[^\s@]+$/).test(value)||value.length>254)fail(400,'Проверьте номер или email');
      const endpoint=process.env[kind==='phone'?'SMS_VERIFICATION_URL':'EMAIL_VERIFICATION_URL'];if(!endpoint)fail(503,'Отправка кодов подтверждения ещё не настроена администратором');const code=String(randomInt(100000,1000000));const hash=createHash('sha256').update(user.id+code).digest('hex');
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(process.env.VERIFICATION_TOKEN||'')},body:JSON.stringify({to:value,code,kind,expiresIn:600}),signal:AbortSignal.timeout(15000)});if(!response.ok)fail(502,'Не удалось отправить код');run('INSERT INTO profile_verifications VALUES(?,?,?,?,?,0) ON CONFLICT(user_id,kind) DO UPDATE SET value=excluded.value,hash=excluded.hash,expires=excluded.expires,attempts=0',user.id,kind,value,hash,now()+600000);json({ok:true});return true;
    }
    if(path==='/api/profile/confirm'&&req.method==='POST'){if(b.kind==='email')fail(410,'Используйте подтверждение email в настройках аккаунта');rate('confirm:'+user.id,10,600000);const r=one('SELECT * FROM profile_verifications WHERE user_id=? AND kind=?',user.id,String(b.kind));if(!r||r.expires<=now()||r.attempts>=5)fail(400,'Код истёк');run('UPDATE profile_verifications SET attempts=attempts+1 WHERE user_id=? AND kind=?',user.id,r.kind);if(!timingSafeEqual(Buffer.from(r.hash,'hex'),createHash('sha256').update(user.id+String(b.code)).digest()))fail(400,'Неверный код');run('INSERT OR IGNORE INTO profile_details(user_id) VALUES(?)',user.id);db.exec('BEGIN');try{if(r.kind==='email')run('UPDATE profile_details SET email=?,email_verified=1 WHERE user_id=?',r.value,user.id);else{run("INSERT INTO private_profiles(user_id,phone) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone",user.id,r.value);run('UPDATE profile_details SET phone_verified=1 WHERE user_id=?',user.id);}run('DELETE FROM profile_verifications WHERE user_id=? AND kind=?',user.id,r.kind);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}emit(user.id,'settings',{});json({ok:true});return true;}
    if(path==='/api/profile/details'&&req.method==='PATCH'){
      const username=String(b.username===undefined?user.username||'':b.username||'').trim().toLowerCase()||null;if(username!==null&&username!==user.username&&!/^[a-z0-9_]{5,32}$/.test(username))fail(400,'Username: 5–32 латинских букв, цифр или _');if(username===null&&user.username&&!user.email_verified)fail(400,'Сначала добавьте и подтвердите email для входа без username');if(username&&usernameTaken(one,username,user.id)||username&&username!==user.username&&one('SELECT chat_id FROM public_chats WHERE slug=?',username))fail(409,'Username уже занят');const p=details(user.id),surname=String(b.surname??p.surname??'').trim();if(surname.length>80)fail(400,'Фамилия до 80 символов');const birthday=String(b.birthday??one('SELECT birthday FROM private_profiles WHERE user_id=?',user.id)?.birthday??'');if(birthday&&(!/^\d{4}-\d{2}-\d{2}$/.test(birthday)||!Number.isFinite(Date.parse(birthday))||new Date(birthday).toISOString().slice(0,10)!==birthday||Date.parse(birthday)>now()||Number(birthday.slice(0,4))<1900))fail(400,'Проверьте дату рождения');if(family.child(user.id)&&birthday&&birthday!==family.child(user.id).birth)fail(403,'Дата рождения ребёнка задаётся при регистрации');
      let pinnedChannel=p.pinned_channel||'';
      if(b.pinnedChannel!==undefined){pinnedChannel=String(b.pinnedChannel||'').trim();if(pinnedChannel&&!staffRole(pinnedChannel,user.id))fail(403,'Закрепить можно только канал, которым вы владеете или администрируете');if(pinnedChannel&&!one("SELECT id FROM chats WHERE id=? AND kind='channel'",pinnedChannel))fail(404,'Канал не найден');}
      const name=String(b.name??user.name).trim(),bio=b.bio===undefined?user.bio:String(b.bio).trim(),avatar=String(b.avatar??user.avatar??'');
      if(!name||name.length>80)fail(400,'Имя: от 1 до 80 символов');
      if(bio!==user.bio&&bio.length>(vip.active(user.id)?500:300))fail(400,'Слишком длинное описание');
      if(avatar&&!one("SELECT id FROM media WHERE id=? AND user_id=? AND type IN ('image/png','image/jpeg','image/webp','image/gif')",avatar,user.id))fail(400,'Недопустимый аватар');
      const appearance=social.profile(user.id);
      if(b.badge!==undefined){if(!isBadge(b.badge))fail(400,'Выберите один эмодзи или стикер');if(isCustomBadge(b.badge)&&b.badge!==appearance.badge)stickers.item(b.badge.slice(4,-1),user.id);if(!vip.active(user.id))fail(403,'Значок доступен с VIP');appearance.badge=b.badge;}
      if(b.bio!==undefined)appearance.description=bio;
      if(b.avatar!==undefined&&avatar!==user.avatar)appearance.videoAvatar='';
      db.exec('BEGIN');try{run('UPDATE users SET username=?,name=?,bio=?,avatar=? WHERE id=?',username,name,bio,avatar,user.id);
      if(usernames)usernames.remember(user.id,username,{primary:true});
      if(b.badge!==undefined||b.bio!==undefined||b.avatar!==undefined)run('INSERT INTO profiles VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data',user.id,JSON.stringify(appearance));run('INSERT INTO profile_details(user_id,surname,pinned,pinned_channel) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET surname=excluded.surname,pinned=excluded.pinned,pinned_channel=excluded.pinned_channel',user.id,surname,String(b.pinned??p.pinned??'').slice(0,1000),pinnedChannel);run('INSERT INTO private_profiles(user_id,birthday) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET birthday=excluded.birthday',user.id,birthday);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}emit(user.id,'settings',{});for(const peer of all("SELECT DISTINCT b.user_id FROM members a JOIN members b ON b.chat_id=a.chat_id WHERE a.user_id=? AND a.role!='banned' AND b.role!='banned'",user.id))emit(peer.user_id,'profile-updated',{user:user.id});json({ok:true});return true;
    }
    if(path==='/api/reports'&&req.method==='POST'){rate('report:'+user.id,5,3600000);if(!one('SELECT id FROM users WHERE id=?',b.target)||!String(b.reason||'').trim())fail(400,'Укажите пользователя и причину');run('INSERT INTO user_reports VALUES(?,?,?,?,?)',id(),user.id,b.target,String(b.reason).slice(0,2000),now());json({ok:true});return true;}
    if(path==='/api/admin/reports'&&req.method==='GET'){if(!isAdmin(user.id))fail(403,'Только администратор');json(all('SELECT * FROM user_reports ORDER BY created DESC LIMIT 200'));return true;}
    if(path!=='/api/profile'||req.method!=='GET')return false;
    const target=url.searchParams.get('user')||user.id;if(target!==user.id)family.contact(user.id,target);const u=one('SELECT * FROM users WHERE id=?',target);if(!u)fail(404,'Профиль не найден');const p=details(target),own=target===user.id;
    const shared=all("SELECT c.id,c.title,c.kind FROM chats c JOIN members a ON a.chat_id=c.id JOIN members b ON b.chat_id=c.id WHERE a.user_id=? AND b.user_id=? AND a.role!='banned' AND b.role!='banned' AND c.kind!='direct'",target,user.id).filter(c=>{try{family.chatAccess(c.id,user.id);return true;}catch{return false;}});
    const chat=one("SELECT c.id FROM chats c JOIN members a ON a.chat_id=c.id JOIN members b ON b.chat_id=c.id WHERE c.kind='direct' AND a.user_id=? AND b.user_id=?",target,user.id)?.id;
    if(chat)family.chatAccess(chat,user.id);
    if(p.pinned_channel&&!staffRole(p.pinned_channel,target)){run("UPDATE profile_details SET pinned_channel='' WHERE user_id=?",target);p.pinned_channel='';}
    const names=usernames?usernames.list(target,own):(u.username?[{username:u.username,primary:true,hidden:false}]:[]);
    json({...privacy.project(u,user.id),surname:p.surname||'',pinned:privacy.permits(target,user.id,'bio')?p.pinned||'':'',usernames:names,pinnedChannel:channelCard(p.pinned_channel,target,user.id),...(own?{pinableChannels:pinableChannels(target),usernameTransfers:usernames?.pendingFor(target)}:{}),...(privacy.permits(target,user.id,'email')?{email:p.email||'',emailVerified:!!p.email_verified}:{}),...(privacy.permits(target,user.id,'phone')?{phoneVerified:!!p.phone_verified}:{}),own,savedProfile:own?social.profile(target):undefined,vip:vip.active(target),profile:privacy.profile((()=>{const p={...social.profile(target)};if(!vip.active(target)){p.motion='off';p.patternMotion=false;p.frame='None';p.effect='None';p.nameStyle='plain';delete p.videoAvatar;}delete p.emoji;if(p.statusExpires&&p.statusExpires<=now())p.status='';return p;})(),target,user.id),shared,chat,media:chat?all("SELECT id,kind,body,media_id,created FROM messages WHERE chat_id=? AND deleted=0 AND (media_id IS NOT NULL OR instr(body,'http')>0) ORDER BY created DESC LIMIT 100",chat):[],verification:own?{email:!!process.env.EMAIL_VERIFICATION_URL,phone:!!process.env.SMS_VERIFICATION_URL}:undefined});return true;
  }
  return {route};
}


