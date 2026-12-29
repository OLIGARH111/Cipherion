import {randomBytes,scryptSync,timingSafeEqual,createHash,createHmac,createCipheriv,createDecipheriv,randomInt} from 'node:crypto';
import {findUserByUsername} from './usernames.js';
import {createMailer} from './mail.js';
const normalizeEmail=value=>String(value||'').trim().normalize('NFKC').toLowerCase();
// Password recovery: a verified recovery email and/or a one-time code shown on a
// device that is already signed in. The older one-time recovery key still works
// for accounts that saved it. Codes and link tokens are stored hashed; using any
// of them sets a new password and ends every previous session.
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const format=key=>key.match(/.{4}/g).join('-');
export const normalizeKey=value=>String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
export const hashPassword=password=>{const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex');};
export function matches(stored,value){
  const [salt,hash]=String(stored||'dummy:'+'0'.repeat(128)).split(':');
  const attempt=scryptSync(value,salt,64),expected=Buffer.from(hash||'','hex');
  return expected.length===attempt.length&&timingSafeEqual(attempt,expected);
}
const CODE_TTL=600_000,MAX_ATTEMPTS=5;
const neutralMail='Если аккаунт существует, мы отправили инструкции на почту и на устройства, где выполнен вход.';
const neutralDevice='Если аккаунт существует и открыт на другом устройстве, код появится там.';
export function applyPasswordRecoverySchema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS recovery_keys(user_id TEXT PRIMARY KEY REFERENCES users(id),hash TEXT NOT NULL,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS recovery_secrets(id INTEGER PRIMARY KEY CHECK(id=1),secret TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS password_recovery(
      id TEXT PRIMARY KEY,
      user_id TEXT,
      login_hash TEXT NOT NULL,
      email TEXT,
      code_hash TEXT NOT NULL,
      token_hash TEXT,
      code_box TEXT,
      agent TEXT,
      payload TEXT NOT NULL DEFAULT '{}',
      expires INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS password_recovery_user ON password_recovery(user_id,created);
    CREATE INDEX IF NOT EXISTS password_recovery_login ON password_recovery(login_hash,created);
    CREATE TABLE IF NOT EXISTS password_recovery_cooldowns(login_hash TEXT PRIMARY KEY,last_sent INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS recovery_email_challenges(
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER,
      created INTEGER NOT NULL
    );`);
}
export function createRecovery({db,one,all,run,fail,now,id,rate,accounts,publicUser,security,streams,emit=()=>{},env=process.env}) {
  applyPasswordRecoverySchema(db);
  const mailer=createMailer({env});
  const mailReady=()=>mailer.ready();
  function secret(){
    if(String(env.EMAIL_CODE_SECRET||'').length>=32)return env.EMAIL_CODE_SECRET;
    const row=one('SELECT secret FROM recovery_secrets WHERE id=1');
    if(row?.secret)return row.secret;
    const value=randomBytes(32).toString('hex');
    run('INSERT INTO recovery_secrets(id,secret) VALUES(1,?) ON CONFLICT(id) DO NOTHING',value);
    return one('SELECT secret FROM recovery_secrets WHERE id=1').secret;
  }
  const hmac=(...parts)=>createHmac('sha256',secret()).update(parts.join(':')).digest();
  const hashLogin=value=>createHash('sha256').update(String(value||'').trim().toLowerCase()).digest('hex');
  function seal(text){
    const key=createHash('sha256').update(secret()).digest(),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    const enc=Buffer.concat([cipher.update(String(text),'utf8'),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),enc]).toString('base64');
  }
  function openBox(box){
    try{
      const buf=Buffer.from(String(box||''),'base64');if(buf.length<29)return '';
      const key=createHash('sha256').update(secret()).digest(),dec=createDecipheriv('aes-256-gcm',key,buf.subarray(0,12));
      dec.setAuthTag(buf.subarray(12,28));
      return Buffer.concat([dec.update(buf.subarray(28)),dec.final()]).toString('utf8');
    }catch{return '';}
  }
  function issue(userId){
    const bytes=randomBytes(20),key=[...bytes].map(b=>alphabet[b%alphabet.length]).join('');
    run('INSERT INTO recovery_keys VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET hash=excluded.hash,created=excluded.created',userId,hashPassword(key),now());
    return format(key);
  }
  const validPassword=password=>typeof password==='string'&&password.length>=10&&password.length<=256;
  function endSessions(userId){
    run('DELETE FROM push_account_devices WHERE session_id IN (SELECT id FROM sessions WHERE user_id=?)',userId);
    run('DELETE FROM sessions WHERE user_id=?',userId);
    for(const stream of streams.get(userId)||[])stream.end();
    streams.delete(userId);
  }
  function publicOrigin(fallback){
    const configured=String(env.PUBLIC_ORIGIN||'').replace(/\/$/,'');
    if(configured)return configured;
    return String(fallback||'').replace(/\/$/,'');
  }
  function findAccount(login){
    const value=String(login||'').trim();
    if(!value)return null;
    if(value.includes('@')){
      const email=normalizeEmail(value);
      return one('SELECT * FROM users WHERE normalized_email=? AND email_verified=1',email)||null;
    }
    return findUserByUsername(one,value.toLowerCase())||null;
  }
  function passwordAccount(account){return !!account?.password?.includes(':');}
  function validateEmail(value){
    const email=normalizeEmail(value);
    if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'Проверьте электронную почту');
    return email;
  }
  function consumeRecovery(row){
    if(!run('UPDATE password_recovery SET used=?,code_box=NULL WHERE id=? AND used IS NULL AND expires>?',now(),row.id,now()).changes)fail(400,'Код истёк или уже использован. Запросите новый.');
  }
  function checkCode(row,code){
    if(!row||row.used!==null||row.expires<=now()||row.attempts>=MAX_ATTEMPTS)fail(400,'Код истёк или уже использован. Запросите новый.');
    run('UPDATE password_recovery SET attempts=attempts+1 WHERE id=?',row.id);
    const expected=Buffer.from(row.code_hash,'hex'),attempt=hmac(row.id,String(code||''));
    if(!/^\d{6}$/.test(String(code||''))||expected.length!==attempt.length||!timingSafeEqual(expected,attempt))fail(400,'Неверный код');
  }
  function finishReset(req,res,account,password,json){
    if(!validPassword(password))fail(400,'Новый пароль: от 10 до 256 символов');
    accounts.assertCapacity(req,account.id);
    run('UPDATE users SET password=? WHERE id=?',hashPassword(password),account.id);
    endSessions(account.id);
    run('UPDATE password_recovery SET used=?,code_box=NULL WHERE user_id=? AND used IS NULL',now(),account.id);
    const fresh=one('SELECT * FROM users WHERE id=?',account.id);
    accounts.create(req,res,fresh);
    json({user:publicUser(fresh,fresh.id),settings:JSON.parse(fresh.settings)});
  }
  function requireSecondFactors(account,b,refund){
    if(account.cloud_password){
      if(!b.cloudPassword){refund();throw Object.assign(new Error('Введите облачный пароль'),{status:401,need:'cloudPassword'});}
      rate('cloud-password:'+account.id,10,300000);
      if(!matches(account.cloud_password,String(b.cloudPassword))){refund();throw Object.assign(new Error('Неверный облачный пароль'),{status:401,need:'cloudPassword'});}
    }
    const factor=one('SELECT 1 FROM second_factor WHERE user_id=? AND enabled=1',account.id);
    if(factor&&!b.secondFactor&&!b.code){refund();throw Object.assign(new Error('Введите код двухэтапной аутентификации'),{status:401,need:'secondFactor'});}
    try{security.verify(account.id,b.secondFactor||b.code);}catch(e){refund();e.need='secondFactor';throw e;}
  }
  async function startRecovery(req,b,origin){
    rate('recover-ip:'+req.socket.remoteAddress,10,900_000);
    const login=String(b.login??b.username??b.email??'').trim();
    if(!login||login.length>254)fail(400,mailReady()?'Укажите username или почту':'Укажите username');
    const loginHash=hashLogin(login);
    rate('recover-account:'+loginHash,5,900_000);
    const at=now();
    if((one('SELECT last_sent FROM password_recovery_cooldowns WHERE login_hash=?',loginHash)?.last_sent??-Infinity)>at-60_000)fail(429,'Повторный код можно запросить через 60 секунд');
    const account=findAccount(login);
    const usable=account&&passwordAccount(account);
    const requestId=id(),code=String(randomInt(0,1_000_000)).padStart(6,'0'),token=randomBytes(32).toString('base64url');
    const email=usable&&account.email_verified&&account.normalized_email?account.normalized_email:null;
    db.exec('BEGIN IMMEDIATE');
    try{
      run('INSERT INTO password_recovery_cooldowns VALUES(?,?) ON CONFLICT(login_hash) DO UPDATE SET last_sent=excluded.last_sent',loginHash,at);
      if(usable)run('UPDATE password_recovery SET used=?,code_box=NULL WHERE user_id=? AND used IS NULL',at,account.id);
      run('INSERT INTO password_recovery(id,user_id,login_hash,email,code_hash,token_hash,code_box,agent,payload,expires,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        requestId,usable?account.id:null,loginHash,email,hmac(requestId,code).toString('hex'),createHash('sha256').update(token).digest('hex'),usable?seal(code):null,String(req.headers['user-agent']||'').slice(0,200),JSON.stringify({mail:!!(email&&mailReady()),device:!!usable}),at+CODE_TTL,at);
      run('DELETE FROM password_recovery WHERE created<?',at-86400000);
      run('DELETE FROM password_recovery_cooldowns WHERE last_sent<?',at-86400000);
      db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e;}
    if(usable){
      emit(account.id,'password-recovery',{requestId,expires:at+CODE_TTL,agent:String(req.headers['user-agent']||'').slice(0,200)});
      if(email&&mailReady()){
        const link=`${publicOrigin(origin)}/#password-reset=${token}`;
        try{await mailer.send({email,code,purpose:'password-recovery',challengeId:requestId,link});}
        catch(e){run('UPDATE password_recovery SET used=? WHERE id=?',now(),requestId);throw e;}
      }
    }else{
      // Keep the failure path similar so a missing account is not obvious from timing of the hash.
      hmac(requestId,code);
    }
    return {requestId,retryAfter:60,expiresIn:600,mailReady:mailReady(),message:mailReady()?neutralMail:neutralDevice};
  }
  function pendingFor(user){
    return all('SELECT id,agent,created,expires,code_box FROM password_recovery WHERE user_id=? AND used IS NULL AND expires>? ORDER BY created DESC',user.id,now()).map(row=>({requestId:row.id,agent:row.agent||'',created:row.created,expires:row.expires,code:openBox(row.code_box)})).filter(row=>/^\d{6}$/.test(row.code));
  }
  async function route({path,req,res,b,user,json,origin}){
    if(path==='/api/auth/password-recovery/start'&&req.method==='POST'){json(await startRecovery(req,b,origin));return true;}
    if(path==='/api/auth/password-recovery/confirm'&&req.method==='POST'){
      rate('recover-confirm:'+req.socket.remoteAddress,30,600_000);
      const row=one('SELECT * FROM password_recovery WHERE id=?',String(b.requestId||''));
      checkCode(row,b.code);
      const account=row.user_id?one('SELECT * FROM users WHERE id=?',row.user_id):null;
      if(!account||!passwordAccount(account))fail(400,'Неверный код');
      const refund=()=>run('UPDATE password_recovery SET attempts=attempts-1 WHERE id=?',row.id);
      requireSecondFactors(account,b,refund);
      consumeRecovery(row);
      finishReset(req,res,account,b.password,json);return true;
    }
    if(path==='/api/auth/password-recovery/link'&&req.method==='POST'){
      rate('recover-link:'+req.socket.remoteAddress,20,600_000);
      const token=String(b.token||'');
      const row=token?one('SELECT * FROM password_recovery WHERE token_hash=?',createHash('sha256').update(token).digest('hex')):null;
      if(!row||row.used!==null||row.expires<=now()||row.attempts>=MAX_ATTEMPTS)fail(400,'Ссылка истекла или уже использована. Запросите новую.');
      const account=row.user_id?one('SELECT * FROM users WHERE id=?',row.user_id):null;
      if(!account||!passwordAccount(account))fail(400,'Ссылка истекла или уже использована. Запросите новую.');
      const refund=()=>{};
      requireSecondFactors(account,b,refund);
      consumeRecovery(row);
      finishReset(req,res,account,b.password,json);return true;
    }
    if(path==='/api/auth/password-reset'&&req.method==='POST'){
      rate('reset:'+req.socket.remoteAddress,10,900_000);
      const username=String(b.username??'').trim().toLowerCase(),key=normalizeKey(b.key);
      rate('reset-account:'+createHash('sha256').update(username).digest('hex'),5,900_000);
      if(!validPassword(b.password))fail(400,'Новый пароль: от 10 до 256 символов');
      const account=findUserByUsername(one,username),stored=account&&one('SELECT hash FROM recovery_keys WHERE user_id=?',account.id);
      // Hash even for unknown users so timing does not reveal which usernames exist.
      const ok=matches(stored?.hash,key);
      if(!account||!stored||!ok)fail(401,'Неверный username или ключ восстановления');
      security.verify(account.id,b.code);
      accounts.assertCapacity(req,account.id);
      run('UPDATE users SET password=? WHERE id=?',hashPassword(b.password),account.id);
      endSessions(account.id);
      const recoveryKey=issue(account.id);
      const fresh=one('SELECT * FROM users WHERE id=?',account.id);
      accounts.create(req,res,fresh);
      json({user:publicUser(fresh,fresh.id),settings:JSON.parse(fresh.settings),recoveryKey});return true;
    }
    if(path==='/api/password-recovery/pending'&&req.method==='GET'){
      if(!user)fail(401,'Войдите в аккаунт');
      json(pendingFor(user));return true;
    }
    if(path==='/api/password-recovery/deny'&&req.method==='POST'){
      if(!user)fail(401,'Войдите в аккаунт');
      rate('recover-deny:'+user.id,20,600_000);
      const row=one('SELECT * FROM password_recovery WHERE id=? AND user_id=?',String(b.requestId||''),user.id);
      if(row&&row.used===null)run('UPDATE password_recovery SET used=?,code_box=NULL WHERE id=?',now(),row.id);
      json({ok:true});return true;
    }
    if(path==='/api/recovery-email'&&req.method==='GET'){
      if(!user)fail(401,'Войдите в аккаунт');
      json({email:user.email||'',verified:!!user.email_verified,mailReady:mailReady(),passwordAccount:passwordAccount(user)});
      return true;
    }
    if(path==='/api/recovery-email/start'&&req.method==='POST'){
      if(!user)fail(401,'Войдите в аккаунт');
      if(!passwordAccount(user))fail(400,'У аккаунта нет пароля: вход выполняется по email');
      if(!mailReady())fail(503,'Отправка писем ещё не настроена. Пока пароль можно восстановить с устройства, где выполнен вход.');
      rate('recovery-email:'+user.id,8,3600_000);rate('email-ip:'+req.socket.remoteAddress,15,3600_000);
      security.password(user,b.password);
      const email=validateEmail(b.email);
      const taken=one('SELECT id FROM users WHERE normalized_email=? AND email_verified=1 AND id!=?',email,user.id);
      if(taken)fail(409,'Этот адрес недоступен');
      const cid=id(),code=String(randomInt(0,1_000_000)).padStart(6,'0'),at=now();
      run('UPDATE recovery_email_challenges SET used=? WHERE user_id=? AND used IS NULL',at,user.id);
      run('INSERT INTO recovery_email_challenges(id,user_id,email,code_hash,expires,created) VALUES(?,?,?,?,?,?)',cid,user.id,email,hmac(cid,code).toString('hex'),at+CODE_TTL,at);
      try{await mailer.send({email,code,purpose:'recovery-email',challengeId:cid});}
      catch(e){run('UPDATE recovery_email_challenges SET used=? WHERE id=?',now(),cid);throw e;}
      json({challengeId:cid,email:email.slice(0,1)+'•••••@'+email.split('@')[1],retryAfter:60});return true;
    }
    if(path==='/api/recovery-email/confirm'&&req.method==='POST'){
      if(!user)fail(401,'Войдите в аккаунт');
      rate('recovery-email-confirm:'+user.id,20,600_000);
      const row=one('SELECT * FROM recovery_email_challenges WHERE id=? AND user_id=?',String(b.challengeId||''),user.id);
      if(!row||row.used!==null||row.expires<=now()||row.attempts>=MAX_ATTEMPTS)fail(400,'Код истёк или уже использован. Запросите новый.');
      run('UPDATE recovery_email_challenges SET attempts=attempts+1 WHERE id=?',row.id);
      const expected=Buffer.from(row.code_hash,'hex'),attempt=hmac(row.id,String(b.code||''));
      if(!/^\d{6}$/.test(String(b.code||''))||expected.length!==attempt.length||!timingSafeEqual(expected,attempt))fail(400,'Неверный код');
      if(one('SELECT id FROM users WHERE normalized_email=? AND email_verified=1 AND id!=?',row.email,user.id))fail(409,'Этот адрес недоступен');
      db.exec('BEGIN IMMEDIATE');
      try{
        if(!run('UPDATE recovery_email_challenges SET used=? WHERE id=? AND used IS NULL AND expires>?',now(),row.id,now()).changes)fail(400,'Код уже использован');
        run('UPDATE users SET email=?,normalized_email=?,email_verified=1 WHERE id=?',row.email,row.email,user.id);
        run('INSERT INTO profile_details(user_id,email,email_verified) VALUES(?,?,1) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,email_verified=1',user.id,row.email);
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e;}
      emit(user.id,'settings',{});
      json({ok:true,email:row.email,verified:true});return true;
    }
    if(path!=='/api/recovery-key'&&path!=='/api/password')return false;
    if(!user)fail(401,'Войдите в аккаунт');
    const passwordAccountUser=passwordAccount(user);
    if(path==='/api/recovery-key'&&req.method==='GET'){
      json({passwordAccount:passwordAccountUser,created:one('SELECT created FROM recovery_keys WHERE user_id=?',user.id)?.created||null,email:user.email||'',emailVerified:!!user.email_verified,mailReady:mailReady()});
      return true;
    }
    if(!passwordAccountUser)fail(400,'У аккаунта нет пароля: вход выполняется по email');
    rate('password-confirm:'+user.id,10,900_000);
    security.password(user,b.password);
    if(path==='/api/recovery-key'&&req.method==='POST'){json({recoveryKey:issue(user.id)});return true;}
    if(path==='/api/password'&&req.method==='POST'){
      if(!validPassword(b.newPassword))fail(400,'Новый пароль: от 10 до 256 символов');
      run('UPDATE users SET password=? WHERE id=?',hashPassword(b.newPassword),user.id);
      run('DELETE FROM push_account_devices WHERE session_id IN (SELECT id FROM sessions WHERE user_id=? AND id!=?)',user.id,user.session.id);
      run('DELETE FROM sessions WHERE user_id=? AND id!=?',user.id,user.session.id);
      for(const stream of streams.get(user.id)||[])if(stream.sessionId!==user.session.id){stream.end();streams.get(user.id).delete(stream);}
      json({ok:true});return true;
    }
    fail(405,'Метод не поддерживается');
  }
  return {route,issue,mailReady};
}
