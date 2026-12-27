// Multiple usernames on one account, like Telegram collectible names.
// users.username stays the primary name for older clients; every owned name,
// including hidden extras, lives in user_usernames and stays globally unique.
import {deleteAccountData} from './account-delete.js';

export const USERNAME_LIMIT=8;
const NAME=/^[a-z0-9_]{3,32}$/;

export function normalizeUsername(value){
  return String(value||'').replace(/^@/,'').trim().toLowerCase();
}

function tableReady(one){
  try{return !!one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='user_usernames'");}catch{return false;}
}

export function findUserByUsername(one,username){
  const name=normalizeUsername(username);
  if(!name||name.startsWith('deleted:'))return null;
  if(tableReady(one)){
    const row=one('SELECT user_id FROM user_usernames WHERE username=?',name);
    if(row)return one('SELECT * FROM users WHERE id=?',row.user_id)||null;
  }
  return one("SELECT * FROM users WHERE username=? AND (username IS NULL OR username NOT LIKE 'deleted:%')",name)||null;
}

export function usernameOwnerId(one,username){
  return findUserByUsername(one,username)?.id||null;
}

export function usernameTaken(one,username,exceptUserId=null){
  const owner=usernameOwnerId(one,username);
  return !!owner&&owner!==exceptUserId;
}

export function claimPrimary(run,userId,username,created=Date.now()){
  const name=normalizeUsername(username);
  if(!userId||!NAME.test(name))return;
  try{run('INSERT OR IGNORE INTO user_usernames(username,user_id,position,hidden,created) VALUES(?,?,0,0,?)',name,userId,created);}catch{}
}

export function releaseUsername(run,username){
  const name=normalizeUsername(username);
  if(!name)return;
  try{run('DELETE FROM user_usernames WHERE username=?',name);}catch{}
}

export function ensureUsernameTables(db){
  db.exec(`CREATE TABLE IF NOT EXISTS user_usernames(
      username TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      position INTEGER NOT NULL DEFAULT 0,
      hidden INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS user_usernames_owner ON user_usernames(user_id,position);
    CREATE TABLE IF NOT EXISTS username_transfers(
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      from_user TEXT NOT NULL REFERENCES users(id),
      to_user TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'pending',
      created INTEGER NOT NULL,
      expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS username_transfers_from ON username_transfers(from_user,status);
    CREATE INDEX IF NOT EXISTS username_transfers_to ON username_transfers(to_user,status);`);
}

export function backfillUsernames(db,now=Date.now()){
  ensureUsernameTables(db);
  const users=db.prepare("SELECT id,username,created FROM users WHERE username IS NOT NULL AND username NOT LIKE 'deleted:%'").all();
  const insert=db.prepare('INSERT OR IGNORE INTO user_usernames(username,user_id,position,hidden,created) VALUES(?,?,0,0,?)');
  for(const user of users){
    const name=normalizeUsername(user.username);
    if(!NAME.test(name))continue;
    const owned=db.prepare('SELECT username FROM user_usernames WHERE user_id=? AND username=?').get(user.id,name);
    if(owned)continue;
    const taken=db.prepare('SELECT user_id FROM user_usernames WHERE username=?').get(name);
    if(taken&&taken.user_id!==user.id)continue;
    insert.run(name,user.id,user.created||now);
  }
}

export function createUsernames({db,one,all,run,fail,now,id,rate,privacy,family,emit,accounts,streams}){
  ensureUsernameTables(db);
  backfillUsernames(db,now());

  const listRows=userId=>all('SELECT username,position,hidden,created FROM user_usernames WHERE user_id=? ORDER BY position,created',userId);
  const namesOf=userId=>listRows(userId).map(r=>r.username);
  const publicList=(userId,own)=>listRows(userId).filter(r=>own||!r.hidden).map(r=>({username:r.username,primary:r.position===0,hidden:!!r.hidden}));

  function syncPrimary(userId){
    const rows=listRows(userId);
    const primary=rows[0]?.username||null;
    run('UPDATE users SET username=? WHERE id=?',primary,userId);
    rows.forEach((row,i)=>{if(row.position!==i)run('UPDATE user_usernames SET position=? WHERE username=?',i,row.username);});
    if(rows[0]?.hidden)run('UPDATE user_usernames SET hidden=0 WHERE username=?',rows[0].username);
    return primary;
  }

  function remember(userId,username,{primary=true}={}){
    const name=normalizeUsername(username);
    if(!name||name.startsWith('deleted:')){
      if(primary){run('DELETE FROM user_usernames WHERE user_id=? AND position=0',userId);syncPrimary(userId);}
      return;
    }
    const existing=one('SELECT * FROM user_usernames WHERE username=?',name);
    if(existing&&existing.user_id!==userId)fail(409,'Этот username уже занят');
    if(existing&&existing.user_id===userId){
      if(primary){
        run('UPDATE user_usernames SET position=position+1 WHERE user_id=?',userId);
        run('UPDATE user_usernames SET position=0,hidden=0 WHERE username=?',name);
        syncPrimary(userId);
      }
      return;
    }
    if(primary){
      const current=one('SELECT username FROM user_usernames WHERE user_id=? AND position=0',userId);
      if(current&&current.username!==name)run('DELETE FROM user_usernames WHERE username=?',current.username);
      run('UPDATE user_usernames SET position=position+1 WHERE user_id=?',userId);
      run('INSERT INTO user_usernames(username,user_id,position,hidden,created) VALUES(?,?,0,0,?)',name,userId,now());
    }else{
      const count=one('SELECT COUNT(*) n FROM user_usernames WHERE user_id=?',userId).n;
      if(count>=USERNAME_LIMIT)fail(400,'На аккаунте может быть не больше '+USERNAME_LIMIT+' имён пользователя');
      run('INSERT INTO user_usernames(username,user_id,position,hidden,created) VALUES(?,?,?,?,?)',name,userId,count,0,now());
    }
    syncPrimary(userId);
  }

  function releaseAll(userId){
    run('DELETE FROM user_usernames WHERE user_id=?',userId);
    run("UPDATE username_transfers SET status='cancelled' WHERE (from_user=? OR to_user=?) AND status='pending'",userId,userId);
  }

  function pendingFor(userId){
    const at=now();
    run("UPDATE username_transfers SET status='expired' WHERE status='pending' AND expires<?",at);
    const incoming=all("SELECT t.*,u.username AS to_username,u.name AS to_name FROM username_transfers t JOIN users u ON u.id=t.to_user WHERE t.from_user=? AND t.status='pending' ORDER BY t.created DESC",userId);
    const outgoing=all("SELECT t.*,u.username AS from_username,u.name AS from_name FROM username_transfers t JOIN users u ON u.id=t.from_user WHERE t.to_user=? AND t.status='pending' ORDER BY t.created DESC",userId);
    return {incoming,outgoing};
  }

  function moveAllAndDelete(fromId,toId){
    if(!one('SELECT id FROM users WHERE id=?',fromId)||!one('SELECT id FROM users WHERE id=?',toId))fail(404,'Аккаунт не найден');
    const sourceNames=listRows(fromId);
    if(!sourceNames.length)fail(400,'На исходном аккаунте нет имён для переноса');
    const destCount=listRows(toId).length;
    if(destCount+sourceNames.length>USERNAME_LIMIT)fail(400,'На аккаунте может быть не больше '+USERNAME_LIMIT+' имён пользователя');
    db.exec('BEGIN IMMEDIATE');
    try{
      sourceNames.forEach((row,i)=>{
        run('UPDATE user_usernames SET user_id=?,position=?,hidden=? WHERE username=?',toId,destCount+i,row.hidden&&destCount+i>0?1:0,row.username);
      });
      if(!one('SELECT 1 FROM user_usernames WHERE user_id=? AND position=0',toId))syncPrimary(toId);
      else syncPrimary(toId);
      run("UPDATE username_transfers SET status='accepted' WHERE from_user=? AND status='pending'",fromId);
      run('DELETE FROM user_usernames WHERE user_id=?',fromId);
      deleteAccountData({db,one,all,run,userId:fromId,streams});
      if(one('SELECT id FROM users WHERE id=?',fromId))fail(500,'Не удалось удалить исходный аккаунт');
      for(const row of sourceNames){
        const owned=one('SELECT user_id FROM user_usernames WHERE username=?',row.username);
        if(!owned||owned.user_id!==toId)fail(500,'Имя пользователя потерялось при переносе');
      }
      db.exec('COMMIT');
    }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
    emit?.(toId,'settings',{});
    emit?.(toId,'profile-updated',{user:toId});
  }

  async function route({path,req,b,user,json}){
    if(path==='/api/usernames'&&req.method==='GET'){
      json({usernames:publicList(user.id,true),limit:USERNAME_LIMIT,...pendingFor(user.id)});
      return true;
    }
    if(path==='/api/usernames'&&req.method==='PATCH'){
      rate('usernames:'+user.id,30,600000);
      const rows=listRows(user.id);
      if(!rows.length)fail(400,'Сначала задайте имя пользователя');
      if(Array.isArray(b.order)){
        const order=b.order.map(normalizeUsername);
        if(order.length!==rows.length||new Set(order).size!==order.length||order.some(name=>!rows.some(r=>r.username===name)))fail(400,'Укажите все имена пользователя в нужном порядке');
        db.exec('BEGIN');
        try{
          order.forEach((name,i)=>run('UPDATE user_usernames SET position=? WHERE username=? AND user_id=?',i,name,user.id));
          if(b.primary){
            const primary=normalizeUsername(b.primary);
            if(!order.includes(primary))fail(400,'Основное имя должно быть в списке');
            run('UPDATE user_usernames SET position=position+1 WHERE user_id=?',user.id);
            run('UPDATE user_usernames SET position=0,hidden=0 WHERE username=? AND user_id=?',primary,user.id);
          }
          syncPrimary(user.id);
          db.exec('COMMIT');
        }catch(error){db.exec('ROLLBACK');throw error;}
      }else if(b.primary){
        const primary=normalizeUsername(b.primary);
        if(!rows.some(r=>r.username===primary))fail(404,'Это имя не принадлежит аккаунту');
        run('UPDATE user_usernames SET position=position+1 WHERE user_id=?',user.id);
        run('UPDATE user_usernames SET position=0,hidden=0 WHERE username=? AND user_id=?',primary,user.id);
        syncPrimary(user.id);
      }
      if(b.hidden&&typeof b.hidden==='object'&&!Array.isArray(b.hidden)){
        const current=listRows(user.id);
        for(const [raw,flag] of Object.entries(b.hidden)){
          const name=normalizeUsername(raw);
          const row=current.find(r=>r.username===name);
          if(!row)fail(404,'Это имя не принадлежит аккаунту');
          if(row.position===0&&flag)fail(400,'Основное имя нельзя скрыть');
          run('UPDATE user_usernames SET hidden=? WHERE username=? AND user_id=?',flag?1:0,name,user.id);
        }
      }
      emit?.(user.id,'settings',{});
      emit?.(user.id,'profile-updated',{user:user.id});
      json({usernames:publicList(user.id,true),username:one('SELECT username FROM users WHERE id=?',user.id)?.username||null});
      return true;
    }
    if(path==='/api/usernames/transfer'&&req.method==='POST'){
      rate('username-transfer:'+user.id,10,3600000);
      const name=normalizeUsername(b.username);
      if(!NAME.test(name))fail(400,'Некорректный username');
      const owner=findUserByUsername(one,name);
      if(!owner)fail(404,'Пользователь @'+name+' не найден');
      if(owner.id===user.id)fail(400,'Это имя уже на этом аккаунте');
      if(privacy.blocked(owner.id,user.id))fail(403,'Перенос недоступен');
      try{family.contact(user.id,owner.id);}catch{fail(403,'Перенос недоступен');}
      const destCount=one('SELECT COUNT(*) n FROM user_usernames WHERE user_id=?',user.id).n;
      const sourceCount=one('SELECT COUNT(*) n FROM user_usernames WHERE user_id=?',owner.id).n;
      if(!sourceCount)fail(400,'На исходном аккаунте нет имён для переноса');
      if(destCount+sourceCount>USERNAME_LIMIT)fail(400,'На аккаунте может быть не больше '+USERNAME_LIMIT+' имён пользователя');
      const existing=one("SELECT * FROM username_transfers WHERE username=? AND status='pending' AND expires>?",name,now());
      if(existing){
        if(existing.to_user===user.id){json({ok:true,transfer:existing,needConfirm:true});return true;}
        fail(409,'Это имя уже ожидает подтверждения переноса');
      }
      const transfer={id:id(),username:name,from_user:owner.id,to_user:user.id,status:'pending',created:now(),expires:now()+7*86400000};
      run('INSERT INTO username_transfers(id,username,from_user,to_user,status,created,expires) VALUES(?,?,?,?,?,?,?)',transfer.id,transfer.username,transfer.from_user,transfer.to_user,transfer.status,transfer.created,transfer.expires);
      emit?.(owner.id,'username-transfer',{id:transfer.id,username:name});
      json({ok:true,transfer,needConfirm:true,from:{id:owner.id,username:owner.username,name:owner.name}});
      return true;
    }
    const decide=/^\/api\/usernames\/transfer\/(confirm|reject|cancel)$/.exec(path);
    if(decide&&req.method==='POST'){
      rate('username-transfer-decide:'+user.id,20,3600000);
      const transfer=one('SELECT * FROM username_transfers WHERE id=?',String(b.id||''));
      if(!transfer||transfer.status!=='pending'||transfer.expires<=now())fail(404,'Запрос на перенос не найден');
      if(decide[1]==='cancel'){
        if(transfer.to_user!==user.id)fail(403,'Отменить может только аккаунт, который запросил перенос');
        run("UPDATE username_transfers SET status='cancelled' WHERE id=?",transfer.id);
        json({ok:true});return true;
      }
      if(transfer.from_user!==user.id)fail(403,'Подтвердить перенос может только исходный аккаунт');
      if(decide[1]==='reject'){
        run("UPDATE username_transfers SET status='rejected' WHERE id=?",transfer.id);
        emit?.(transfer.to_user,'username-transfer',{id:transfer.id,username:transfer.username,status:'rejected'});
        json({ok:true});return true;
      }
      if(b.confirm!==true)fail(400,'Подтвердите удаление исходного аккаунта');
      const moved=listRows(transfer.from_user).map(r=>r.username);
      moveAllAndDelete(transfer.from_user,transfer.to_user);
      json({ok:true,username:transfer.username,usernames:moved,deleted:transfer.from_user,target:transfer.to_user});
      return true;
    }
    return false;
  }

  return {route,remember,releaseAll,list:publicList,namesOf,syncPrimary,find:name=>findUserByUsername(one,name),taken:(name,except)=>usernameTaken(one,name,except),pendingFor};
}
