import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {migrate,schemaVersion} from '../server/migrations.js';

let server,base,dir,mail;const mailbox=[];
async function start(extra={}){
  server=spawn(process.execPath,['server/index.js'],{env:{...process.env,NODE_ENV:'test',DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1',EMAIL_AUTH_ENABLED:'0',PUBLIC_ORIGIN:'https://cipherion.ru',EMAIL_VERIFICATION_URL:`http://127.0.0.1:${mail.address().port}`,...extra},stdio:['ignore','pipe','pipe']});
  base=await new Promise((resolve,reject)=>{let errors='';const timeout=setTimeout(()=>reject(new Error(errors||'Server startup timed out')),10000);server.stderr.on('data',b=>errors+=b);server.stdout.on('data',chunk=>{const match=chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timeout);resolve(match[0]);}});server.once('exit',code=>{clearTimeout(timeout);reject(new Error('Server exit '+code+' '+errors));});});
}
async function stop(){if(!server||server.exitCode!==null)return;server.kill();await new Promise(resolve=>server.once('exit',resolve));}
before(async()=>{
  dir=await mkdtemp(join(tmpdir(),'cipherion-password-recovery-'));
  mail=createServer(async(req,res)=>{let s='';for await(const b of req)s+=b;mailbox.push(JSON.parse(s||'{}'));res.end('{}');});
  await new Promise(r=>mail.listen(0,'127.0.0.1',r));
  await start();
});
after(async()=>{await stop();await new Promise(r=>mail.close(r));await rm(dir,{recursive:true,force:true});});
async function request(path,cookie,method='GET',data){
  const response=await fetch(base+'/api'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data)});
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
const account=username=>request('/auth',null,'POST',{register:true,username,name:username,password:'test-password-12345'});
const sql=fn=>{const db=new DatabaseSync(join(dir,'cipherion.sqlite'),{timeout:5000});try{return fn(db);}finally{db.close();}};
const waitMail=async(email,prev=mailbox.length)=>{for(let i=0;i<40;i++){const found=mailbox.slice(prev).find(m=>m.to===email);if(found)return found;await new Promise(r=>setTimeout(r,25));}throw new Error('mail not delivered');};

test('schema migration adds password recovery tables without dropping accounts',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY, username TEXT UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL, bio TEXT DEFAULT '', avatar TEXT DEFAULT '', settings TEXT DEFAULT '{}', created INTEGER NOT NULL);
    CREATE TABLE messages(id TEXT PRIMARY KEY);
    CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT NOT NULL,applied_at INTEGER NOT NULL);
    INSERT INTO schema_migrations VALUES(2,'usernames-and-pinned-channel',1);
    INSERT INTO users VALUES('u1','legacy_user','Legacy','salt:hash','','','{}',10);
    INSERT INTO messages VALUES('m1');`);
  migrate(db);
  assert.equal(schemaVersion,4);
  assert.equal(db.prepare('SELECT MAX(version) v FROM schema_migrations').get().v,4);
  assert.equal(db.prepare('SELECT name FROM schema_migrations WHERE version=3').get().name,'message-views');
  assert.equal(db.prepare('SELECT name FROM schema_migrations WHERE version=4').get().name,'password-recovery');
  assert.equal(db.prepare('SELECT username FROM users WHERE id=?').get('u1').username,'legacy_user');
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='message_views'").get());
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='password_recovery'").get());
  db.close();
});

test('database at version 3 with message views upgrades cleanly to version 4',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY, username TEXT UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL, bio TEXT DEFAULT '', avatar TEXT DEFAULT '', settings TEXT DEFAULT '{}', created INTEGER NOT NULL);
    CREATE TABLE messages(id TEXT PRIMARY KEY);
    CREATE TABLE message_views(message_id TEXT NOT NULL REFERENCES messages(id), viewer TEXT NOT NULL REFERENCES users(id), viewed INTEGER NOT NULL, PRIMARY KEY(message_id, viewer));
    CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT NOT NULL,applied_at INTEGER NOT NULL);
    INSERT INTO schema_migrations VALUES(1,'release-foundation',1);
    INSERT INTO schema_migrations VALUES(2,'usernames-and-pinned-channel',2);
    INSERT INTO schema_migrations VALUES(3,'message-views',3);
    INSERT INTO users VALUES('u1','legacy_user','Legacy','salt:hash','','','{}',10);
    INSERT INTO messages VALUES('m1');
    INSERT INTO message_views VALUES('m1','u1',10);`);
  migrate(db);
  assert.equal(db.prepare('SELECT MAX(version) v FROM schema_migrations').get().v,4);
  assert.equal(db.prepare('SELECT name FROM schema_migrations WHERE version=3').get().name,'message-views');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM message_views').get().n,1);
  assert.equal(db.prepare('SELECT username FROM users WHERE id=?').get('u1').username,'legacy_user');
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='password_recovery'").get());
  migrate(db);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM schema_migrations').get().n,4);
  db.close();
});

test('mail for recovery does not switch registration to email auth',async()=>{
  const health=await fetch(base+'/health').then(r=>r.json());
  assert.equal(health.emailAuthConfigured,false);
  const config=await request('/auth/config');
  assert.equal(config.data.email,false);
  assert.equal(config.data.passwordRegistration,true);
  assert.equal(config.data.recoveryEmail,true);
  const created=await account('recover_mail_user');
  assert.equal(created.status,200);
  assert.equal((await request('/auth',null,'POST',{username:'recover_mail_user',password:'test-password-12345'})).status,200);
});

test('verified recovery email resets the password with a one-time code and revokes sessions',async()=>{
  const owner=await account('recover_email_user');
  const beforeBind=mailbox.length;
  const started=await request('/recovery-email/start',owner.cookie,'POST',{email:'Owner@Example.test',password:'test-password-12345'});
  assert.equal(started.status,200,JSON.stringify(started.data));
  const letter=await waitMail('owner@example.test',beforeBind);
  assert.equal((await request('/recovery-email/confirm',owner.cookie,'POST',{challengeId:started.data.challengeId,code:letter.code})).status,200);
  assert.equal((await request('/me',owner.cookie)).data.user.emailVerified,true);

  const missing=await request('/auth/password-recovery/start',null,'POST',{login:'nobody_here'});
  const prev=mailbox.length;
  sql(db=>db.prepare('UPDATE password_recovery_cooldowns SET last_sent=0').run());
  const existing=await request('/auth/password-recovery/start',null,'POST',{login:'recover_email_user'});
  assert.equal(missing.status,200);assert.equal(existing.status,200);
  assert.equal(missing.data.message,existing.data.message);
  assert.match(existing.data.message,/почт/);
  assert.equal(missing.data.requestId===existing.data.requestId,false);
  const resetMail=await waitMail('owner@example.test',prev);
  assert.match(resetMail.link,/^https:\/\/cipherion\.ru\/#password-reset=/);
  sql(db=>{
    const row=db.prepare('SELECT code_hash,token_hash,code_box FROM password_recovery WHERE id=?').get(existing.data.requestId);
    assert.equal(row.code_hash.length,64);
    assert.ok(!JSON.stringify(row).includes(resetMail.code));
  });

  assert.equal((await request('/auth/password-recovery/confirm',null,'POST',{requestId:existing.data.requestId,code:'000000',password:'brand-new-password'})).status,400);
  const reset=await request('/auth/password-recovery/confirm',null,'POST',{requestId:existing.data.requestId,code:resetMail.code,password:'brand-new-password'});
  assert.equal(reset.status,200,JSON.stringify(reset.data));
  assert.equal((await request('/me',owner.cookie)).status,401);
  assert.equal((await request('/auth',null,'POST',{username:'recover_email_user',password:'test-password-12345'})).status,401);
  assert.equal((await request('/auth',null,'POST',{username:'recover_email_user',password:'brand-new-password'})).status,200);
  assert.equal((await request('/auth/password-recovery/confirm',null,'POST',{requestId:existing.data.requestId,code:resetMail.code,password:'another-password-1'})).status,400);
});

test('recovery link from the letter sets a new password once',async()=>{
  const owner=await account('recover_link_user');
  const beforeBind=mailbox.length;
  const bind=await request('/recovery-email/start',owner.cookie,'POST',{email:'link@example.test',password:'test-password-12345'});
  const letter=await waitMail('link@example.test',beforeBind);
  assert.equal((await request('/recovery-email/confirm',owner.cookie,'POST',{challengeId:bind.data.challengeId,code:letter.code})).status,200);
  sql(db=>db.prepare('UPDATE password_recovery_cooldowns SET last_sent=0').run());
  const prev=mailbox.length;
  const started=await request('/auth/password-recovery/start',null,'POST',{login:'link@example.test'});
  assert.equal(started.status,200);
  const resetMail=await waitMail('link@example.test',prev);
  const token=new URLSearchParams(resetMail.link.split('#')[1]).get('password-reset');
  const reset=await request('/auth/password-recovery/link',null,'POST',{token,password:'link-new-password'});
  assert.equal(reset.status,200,JSON.stringify(reset.data));
  assert.equal((await request('/auth/password-recovery/link',null,'POST',{token,password:'link-other-password'})).status,400);
  assert.equal((await request('/auth',null,'POST',{username:'recover_link_user',password:'link-new-password'})).status,200);
});

test('signed-in device shows a one-time recovery code and can deny the request',async()=>{
  const owner=await account('recover_device_user');
  sql(db=>db.prepare('UPDATE password_recovery_cooldowns SET last_sent=0').run());
  const started=await request('/auth/password-recovery/start',null,'POST',{login:'recover_device_user'});
  assert.equal(started.status,200);
  const pending=await request('/password-recovery/pending',owner.cookie);
  assert.equal(pending.status,200);
  assert.equal(pending.data.length,1);
  assert.match(pending.data[0].code,/^\d{6}$/);
  const stranger=await account('recover_device_other');
  assert.equal((await request('/password-recovery/pending',stranger.cookie)).data.length,0);
  const reset=await request('/auth/password-recovery/confirm',null,'POST',{requestId:started.data.requestId,code:pending.data[0].code,password:'device-new-password'});
  assert.equal(reset.status,200,JSON.stringify(reset.data));
  assert.equal((await request('/me',owner.cookie)).status,401);
  assert.equal((await request('/auth',null,'POST',{username:'recover_device_user',password:'device-new-password'})).status,200);

  const again=await request('/auth',null,'POST',{username:'recover_device_user',password:'device-new-password'});
  sql(db=>db.prepare('UPDATE password_recovery_cooldowns SET last_sent=0').run());
  const second=await request('/auth/password-recovery/start',null,'POST',{login:'recover_device_user'});
  const shown=await request('/password-recovery/pending',again.cookie);
  assert.equal((await request('/password-recovery/deny',again.cookie,'POST',{requestId:second.data.requestId})).status,200);
  assert.equal((await request('/auth/password-recovery/confirm',null,'POST',{requestId:second.data.requestId,code:shown.data[0].code,password:'should-not-work-1'})).status,400);
  assert.equal((await request('/me',again.cookie)).status,200);
});

test('wrong recovery codes expire after a few attempts and unknown logins stay generic',async()=>{
  await account('recover_limit_user');
  sql(db=>db.prepare('UPDATE password_recovery_cooldowns SET last_sent=0').run());
  const started=await request('/auth/password-recovery/start',null,'POST',{login:'recover_limit_user'});
  for(let i=0;i<5;i++)assert.equal((await request('/auth/password-recovery/confirm',null,'POST',{requestId:started.data.requestId,code:'000000',password:'brand-new-password'})).status,400);
  const pending=await request('/password-recovery/pending',(await request('/auth',null,'POST',{username:'recover_limit_user',password:'test-password-12345'})).cookie);
  assert.equal((await request('/auth/password-recovery/confirm',null,'POST',{requestId:started.data.requestId,code:pending.data[0].code,password:'brand-new-password'})).status,400);
  sql(db=>db.prepare('UPDATE password_recovery SET expires=0 WHERE id=?').run(started.data.requestId));
  const unknown=await request('/auth/password-recovery/confirm',null,'POST',{requestId:'missing',code:'123456',password:'brand-new-password'});
  assert.equal(unknown.status,400);
  assert.match(unknown.data.error,/истёк|использован|Неверный/);
});

test('without mail delivery recovery talks only about a signed-in device',async()=>{
  await stop();
  await start({EMAIL_VERIFICATION_URL:'',EMAIL_PROVIDER:'webhook'});
  const config=await request('/auth/config');
  assert.equal(config.data.recoveryEmail,false);
  const started=await request('/auth/password-recovery/start',null,'POST',{login:'recover_mail_user'});
  assert.equal(started.status,200);
  assert.equal(started.data.mailReady,false);
  assert.match(started.data.message,/устройств/);
  assert.doesNotMatch(started.data.message,/почт/);
  const owner=await request('/auth',null,'POST',{username:'recover_mail_user',password:'test-password-12345'});
  const info=await request('/recovery-email',owner.cookie);
  assert.equal(info.data.mailReady,false);
});
