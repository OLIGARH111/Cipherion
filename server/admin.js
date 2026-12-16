import {randomUUID} from 'node:crypto';
export function createAdmin({db,one,all=(s,...p)=>db.prepare(s).all(...p),run,fail,now,id=randomUUID,streams=new Map()}) {
  db.exec('CREATE TABLE IF NOT EXISTS site_administrators(user_id TEXT PRIMARY KEY REFERENCES users(id),created INTEGER); CREATE TABLE IF NOT EXISTS admin_audit(id TEXT PRIMARY KEY,actor TEXT NOT NULL REFERENCES users(id),action TEXT NOT NULL,created INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS site_owner(singleton INTEGER PRIMARY KEY CHECK(singleton=1),user_id TEXT,created INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS blocked_accounts(user_id TEXT PRIMARY KEY REFERENCES users(id),reason TEXT DEFAULT \'\',actor TEXT,created INTEGER NOT NULL);');
  // Bind only the existing account at migration time. Never grant by a mutable
  // username, legacy claim code or environment allowlist on subsequent requests.
  // A missing account deliberately leaves access disabled until manual repair.
  run("INSERT OR IGNORE INTO site_owner(singleton,user_id,created) VALUES(1,(SELECT id FROM users WHERE username='serafim_mironov'),?)",now());
  function isAdmin(userId) {
    return !!one('SELECT u.id FROM site_owner o JOIN users u ON u.id=o.user_id WHERE o.singleton=1 AND u.id=?',userId);
  }
  // A blocked account keeps its session cookie valid on purpose: every request is refused with a
  // "blocked" marker so the app can show the lock screen instead of silently signing the person out.
  function isBlocked(userId){return !!one('SELECT user_id FROM blocked_accounts WHERE user_id=?',userId);}
  function blockInfo(userId){return one('SELECT user_id,reason,actor,created FROM blocked_accounts WHERE user_id=?',userId)||null;}
  const ownerId=()=>one('SELECT user_id FROM site_owner WHERE singleton=1')?.user_id||null;
  const audit=(actor,action)=>run('INSERT INTO admin_audit(id,actor,action,created) VALUES(?,?,?,?)',id(),actor,action,now());
  // Accept an id or a @username; never a free-form name, so the admin acts on an exact account.
  function resolve(key){const raw=String(key||'').trim();if(!raw)return null;const username=raw.replace(/^@/,'').toLowerCase();return one('SELECT id,username,name FROM users WHERE id=? OR username=?',raw,username)||null;}
  async function route({path,req,b={},user,json}) {
    if(path==='/api/admin/access'){
      if(req.method==='GET'){json({admin:isAdmin(user.id),claimAvailable:false});return true;}
      if(!isAdmin(user.id))fail(403,'Только владелец');
      if(req.method!=='POST')fail(405,'Метод не поддерживается');
      json({admin:true,claimAvailable:false});return true;
    }
    if(path==='/api/admin/users'&&req.method==='GET'){
      if(!isAdmin(user.id))fail(403,'Только владелец');
      const q=String(new URL(req.url,'http://localhost').searchParams.get('q')||'').trim().replace(/^@/,'').toLowerCase();
      const like='%'+q.replace(/[\\%_]/g,'')+'%';
      const owner=ownerId();
      const bots=new URL(req.url,'http://localhost').searchParams.get('kind')==='bots';
      // verified_accounts and bots belong to other modules, so read them only when they exist.
      const has=name=>!!one("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name);
      const verifiedCol=has('verified_accounts')?'(SELECT 1 FROM verified_accounts v WHERE v.user_id=u.id)':'0',botCol=has('bots')?'(SELECT 1 FROM bots b WHERE b.user_id=u.id)':'0';
      const rows=all(`SELECT u.id,u.username,u.name,${verifiedCol} verified,${botCol} bot FROM users u WHERE COALESCE(u.username,'') NOT LIKE 'deleted:%' ${bots?`AND ${botCol}=1`:''} AND (?=''OR u.username LIKE ? OR lower(u.name) LIKE ? OR u.id=?) ORDER BY verified DESC,u.username LIMIT 25`,q,like,like,q);
      json(rows.map(r=>({id:r.id,username:r.username,name:r.name,blocked:isBlocked(r.id),owner:r.id===owner,verified:!!r.verified,bot:!!r.bot})));
      return true;
    }
    if(path==='/api/admin/block'&&req.method==='POST'){
      if(!isAdmin(user.id))fail(403,'Только владелец');
      const target=resolve(b.user);
      if(!target)fail(404,'Аккаунт не найден');
      if(target.id===user.id)fail(400,'Нельзя заблокировать свой аккаунт');
      if(target.id===ownerId())fail(400,'Нельзя заблокировать владельца');
      run('INSERT OR REPLACE INTO blocked_accounts(user_id,reason,actor,created) VALUES(?,?,?,?)',target.id,String(b.reason||'').slice(0,500),user.id,now());
      // Cut off any live connection the account already holds so the block takes effect at once.
      for(const stream of streams.get(target.id)||[])try{stream.end();}catch{}
      audit(user.id,'block @'+(target.username||target.id));
      json({ok:true,user:{id:target.id,username:target.username,name:target.name,blocked:true}});
      return true;
    }
    if(path==='/api/admin/unblock'&&req.method==='POST'){
      if(!isAdmin(user.id))fail(403,'Только владелец');
      const target=resolve(b.user);
      if(!target)fail(404,'Аккаунт не найден');
      run('DELETE FROM blocked_accounts WHERE user_id=?',target.id);
      audit(user.id,'unblock @'+(target.username||target.id));
      json({ok:true,user:{id:target.id,username:target.username,name:target.name,blocked:false}});
      return true;
    }
    return false;
  }
  return {isAdmin,isBlocked,blockInfo,audit,route};
}
