import {vipState} from './release.js';
import {capabilities} from './capabilities.js';
import {findUserByUsername} from './usernames.js';
export function createVip({db,one,all,run,fail,now,id,rate,isAdmin,checkRecipient,broadcast,directPermissions}){
  db.exec(`CREATE TABLE IF NOT EXISTS vip(user_id TEXT PRIMARY KEY REFERENCES users(id),active INTEGER DEFAULT 0,created INTEGER);
    CREATE TABLE IF NOT EXISTS cloud(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),title TEXT,body TEXT,media_id TEXT,created INTEGER);`);
  db.exec(`CREATE TABLE IF NOT EXISTS vip_grants(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),source TEXT NOT NULL,starts INTEGER NOT NULL,expires INTEGER,revoked INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS vip_audit(id TEXT PRIMARY KEY,actor TEXT,action TEXT,target TEXT,created INTEGER);
    CREATE TABLE IF NOT EXISTS vip_migrations(name TEXT PRIMARY KEY);`);
  // Preserve pre-existing free VIP entitlements exactly once; future activation is privileged.
  if(!one("SELECT name FROM vip_migrations WHERE name='legacy-grants'")){db.exec("BEGIN; INSERT INTO vip_grants SELECT 'legacy-'||user_id,user_id,'legacy',created,NULL,0 FROM vip WHERE active=1; INSERT INTO vip_migrations VALUES('legacy-grants'); COMMIT;");}
  const active=u=>!!one('SELECT id FROM vip_grants WHERE user_id=? AND revoked=0 AND starts<=? AND (expires IS NULL OR expires>?)',u,(now||Date.now)(),(now||Date.now)());
  const admin=u=>!!isAdmin?.(u);
  const audit=(actor,action,target)=>run('INSERT INTO vip_audit VALUES(?,?,?,?,?)',id(),actor,action,target,now());
  function grant(actor,target,days,source='gift'){if(!one('SELECT id FROM users WHERE id=?',target))fail(404,'Пользователь не найден');if(days!==null&&(!Number.isInteger(days)||days<1||days>36500))fail(400,'Срок: 1–36500 дней');const latest=one('SELECT MAX(expires) n FROM vip_grants WHERE user_id=? AND revoked=0',target)?.n||now();const expires=days===null?null:Math.max(now(),latest)+days*86400000;run('INSERT INTO vip_grants VALUES(?,?,?,?,?,0)',id(),target,source,now(),expires);audit(actor,'grant',target);return expires;}

  function gift(sender,input){
    if(!one('SELECT 1 FROM site_owner WHERE singleton=1 AND user_id=?',sender.id))fail(403,'Только владелец может подарить VIP');
    rate('vip-gift:'+sender.id,20,60000);
    const username=String(input.username||'').trim().replace(/^@/,'').toLowerCase();
    if(!/^[a-z0-9_]{3,32}$/.test(username))fail(400,'Введите @username получателя');
    const days=input.lifetime===true?null:input.days;
    if(days!==null&&(!Number.isInteger(days)||days<1||days>36500))fail(400,'Срок: 1–36500 дней');
    const messageId=id();
    let chat,expires;
    db.exec('BEGIN IMMEDIATE');
    try{
      const target=findUserByUsername(one,username);
      if(!target||target.username?.startsWith('deleted:'))fail(404,'Пользователь не найден');
      if(target.id===sender.id)fail(400,'Нельзя подарить VIP себе');
      checkRecipient(sender.id,target.id);
      if(one('SELECT 1 FROM vip_grants WHERE user_id=? AND revoked=0 AND expires IS NULL AND starts<=?',target.id,now()))
        fail(409,'У получателя уже есть бессрочный VIP');
      chat=one(`SELECT c.id FROM chats c JOIN members a ON a.chat_id=c.id JOIN members b ON b.chat_id=c.id
        WHERE c.kind='direct' AND a.user_id=? AND b.user_id=? AND (SELECT count(*) FROM members WHERE chat_id=c.id)=2`,sender.id,target.id)?.id;
      if(!chat){
        chat=id();
        run("INSERT INTO chats(id,kind,title,permissions,created) VALUES(?,'direct','',?,?)",chat,JSON.stringify(directPermissions),now());
        for(const uid of [sender.id,target.id])run("INSERT INTO members(chat_id,user_id,role) VALUES(?,?,'member')",chat,uid);
      }
      expires=grant(sender.id,target.id,days,'gift');
      const created=Math.max(now(),(one('SELECT MAX(created) n FROM messages WHERE chat_id=?',chat)?.n||0)+1);
      const giver=sender.username?'@'+sender.username:sender.name;
      const body=giver+' подарил VIP '+(days===null?'навсегда':'на '+days+' дн.');
      run("INSERT INTO messages(id,chat_id,user_id,kind,body,created) VALUES(?,?,?,'vip_gift',?,?)",messageId,chat,sender.id,body,created);
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
    broadcast(chat,'message',{chat,id:messageId});
    return {ok:true,username,expires};
  }
  async function route({path,req,b,user,json}){
    if(path==='/api/vip'&&req.method==='GET'){const grants=all('SELECT source,starts,expires,revoked FROM vip_grants WHERE user_id=? ORDER BY starts DESC',user.id);const state=vipState(grants,now()),enabled=state.active;json({...state,autoRenew:false,billingConfigured:false,admin:admin(user.id),grants,capabilities:capabilities(enabled),uploadMB:uploadMB(user.id),uploadLimits:{free:uploadLimit(false),vip:uploadLimit(true)},aiDaily:enabled?100:20});return true;}
    if(path==='/api/vip'&&req.method==='POST')fail(403,'VIP можно получить в подарок');
    if(path.startsWith('/api/admin/vip')){if(!admin(user.id))fail(403,'Только администратор');
      if(path==='/api/admin/vip'&&req.method==='GET')json({grants:all('SELECT g.*,u.username FROM vip_grants g JOIN users u ON u.id=g.user_id ORDER BY starts DESC LIMIT 500'),audit:all('SELECT * FROM vip_audit ORDER BY created DESC LIMIT 100')});
      else if(path==='/api/admin/vip/revoke'&&req.method==='POST'){run('UPDATE vip_grants SET revoked=1 WHERE user_id=?',b.user);audit(user.id,'revoke',b.user);json({ok:true});}
      else if(path==='/api/admin/vip/gift'&&req.method==='POST')json(gift(user,b));
      else fail(405,'Метод не поддерживается');
      return true;
    }
    if(path==='/api/cloud'){
      if(!active(user.id))fail(403,'Требуется действующая подписка VIP');
      if(req.method==='GET')json(all('SELECT c.*,m.name,m.type,m.size FROM cloud c LEFT JOIN media m ON m.id=c.media_id WHERE c.user_id=? ORDER BY c.created DESC LIMIT 500',user.id));
      else if(req.method==='POST'){if(b.media&&!one('SELECT id FROM media WHERE id=? AND user_id=?',b.media,user.id))fail(403,'Нет доступа к файлу');const body=String(b.body||'').slice(0,30000),title=String(b.title||'Заметка').slice(0,120);if(!body&&!b.media)fail(400,'Добавьте текст или файл');if(one('SELECT COUNT(*) n FROM cloud WHERE user_id=?',user.id).n>=500)fail(409,'Лимит: 500 записей');const key=id();run('INSERT INTO cloud VALUES(?,?,?,?,?,?)',key,user.id,title,body,b.media||null,now());json({id:key});}
      else if(req.method==='DELETE'){run('DELETE FROM cloud WHERE id=? AND user_id=?',b.id,user.id);json({ok:true});}else fail(405,'Метод не поддерживается');return true;
    }return false;
  }const uploadLimit=vip=>Math.max(1,Math.min(vip?4096:2048,Number(process.env.MAX_UPLOAD_MB)||64)),uploadMB=u=>uploadLimit(active(u));return{active,grant,route,uploadMB,capabilities:u=>capabilities(active(u))};
}




