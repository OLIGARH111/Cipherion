import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {migrate,schemaVersion} from '../server/migrations.js';

let server,base,dir;
before(async()=>{
  dir=await mkdtemp(join(tmpdir(),'cipherion-profile-features-'));
  server=spawn(process.execPath,['server/index.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
  base=await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error('Server startup timed out')),10000);
    server.stdout.on('data',chunk=>{const match=chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timeout);resolve(match[0]);}});
    server.once('exit',code=>reject(new Error('Server exit '+code)));
  });
});
after(async()=>{server?.kill();await new Promise(resolve=>server?.exitCode!==null?resolve():server.once('exit',resolve));await rm(dir,{recursive:true,force:true});});

async function request(path,cookie,method='GET',data){
  const response=await fetch(base+'/api'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data)});
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
const account=username=>request('/auth',null,'POST',{register:true,username,name:username,password:'test-password-12345'});

test('migration keeps the existing username as the primary collectible name',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY, username TEXT UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL, bio TEXT DEFAULT '', avatar TEXT DEFAULT '', settings TEXT DEFAULT '{}', created INTEGER NOT NULL);
    CREATE TABLE profile_details(user_id TEXT PRIMARY KEY,surname TEXT DEFAULT '',email TEXT DEFAULT '',phone_verified INTEGER DEFAULT 0,email_verified INTEGER DEFAULT 0,pinned TEXT DEFAULT '');
    CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT NOT NULL,applied_at INTEGER NOT NULL);
    INSERT INTO schema_migrations VALUES(1,'release-foundation',1);
    INSERT INTO users VALUES('u1','legacy_name','Legacy','x','','','{}',10);`);
  migrate(db);
  assert.equal(schemaVersion,3);
  assert.equal(db.prepare('SELECT MAX(version) v FROM schema_migrations').get().v,3);
  const row=db.prepare('SELECT * FROM user_usernames WHERE user_id=?').get('u1');
  assert.equal(row.username,'legacy_name');
  assert.equal(row.position,0);
  assert.equal(row.hidden,0);
  assert.equal(db.prepare('PRAGMA table_info(profile_details)').all().some(c=>c.name==='pinned_channel'),true);
  db.close();
});

test('search, mentions and resolve find an account by any of its usernames',async()=>{
  const alice=await account('uname_alice'),bob=await account('uname_bob'),carol=await account('uname_carol');
  const db=new DatabaseSync(join(dir,'cipherion.sqlite'));
  db.prepare('INSERT INTO user_usernames(username,user_id,position,hidden,created) VALUES(?,?,?,?,?)').run('alice_extra',alice.data.user.id,1,1,Date.now());
  db.close();
  const found=await request('/users?q=alice_extra',bob.cookie);
  assert.equal(found.status,200);
  assert.equal(found.data[0].id,alice.data.user.id);
  const resolved=await request('/resolve?username=alice_extra',bob.cookie);
  assert.equal(resolved.status,200);
  assert.equal(resolved.data.id,alice.data.user.id);
  const login=await request('/auth',null,'POST',{username:'alice_extra',password:'test-password-12345'});
  assert.equal(login.status,200);
  assert.equal(login.data.user.id,alice.data.user.id);
  const group=(await request('/chats',alice.cookie,'POST',{kind:'group',title:'Names',users:[bob.data.user.id]})).data;
  const message=await request(`/chats/${group.id}/messages`,bob.cookie,'POST',{body:'hello @alice_extra'});
  assert.equal(message.status,201);
  const seen=(await request(`/chats/${group.id}/messages`,alice.cookie)).data.find(m=>m.id===message.data.id);
  assert.equal(seen.mentioned,true);
  const hiddenProfile=await request('/profile?user='+alice.data.user.id,carol.cookie);
  assert.equal(hiddenProfile.data.usernames.some(n=>n.username==='alice_extra'),false);
  const own=await request('/profile',alice.cookie);
  assert.equal(own.data.usernames.some(n=>n.username==='alice_extra'&&n.hidden),true);
});

test('username transfer needs confirmation from the source account and keeps names unique',async()=>{
  const source=await account('xfer_source'),dest=await account('xfer_dest'),other=await account('xfer_other');
  const db=new DatabaseSync(join(dir,'cipherion.sqlite'));
  db.prepare('INSERT INTO user_usernames(username,user_id,position,hidden,created) VALUES(?,?,?,?,?)').run('xfer_spare',source.data.user.id,1,0,Date.now());
  db.close();
  const asked=await request('/usernames/transfer',dest.cookie,'POST',{username:'xfer_spare'});
  assert.equal(asked.status,200);
  assert.equal(asked.data.needConfirm,true);
  assert.equal((await request('/resolve?username=xfer_spare',other.cookie)).data.id,source.data.user.id);
  assert.equal((await request('/usernames/transfer/confirm',dest.cookie,'POST',{id:asked.data.transfer.id,confirm:true})).status,403);
  assert.equal((await request('/usernames/transfer/confirm',source.cookie,'POST',{id:asked.data.transfer.id})).status,400);
  assert.equal((await request('/me',source.cookie)).status,200);
  assert.equal((await request('/resolve?username=xfer_source',other.cookie)).data.id,source.data.user.id);
  const confirmed=await request('/usernames/transfer/confirm',source.cookie,'POST',{id:asked.data.transfer.id,confirm:true});
  assert.equal(confirmed.status,200);
  assert.equal(confirmed.data.deleted,source.data.user.id);
  assert.equal((await request('/me',source.cookie)).status,401);
  const reused=await request('/auth',null,'POST',{username:'xfer_source',password:'test-password-12345'});
  assert.equal(reused.status,200);
  assert.equal(reused.data.user.id,dest.data.user.id);
  assert.equal((await request('/profile?user='+source.data.user.id,other.cookie)).status,404);
  assert.equal((await request('/resolve?username=xfer_spare',other.cookie)).data.id,dest.data.user.id);
  assert.equal((await request('/resolve?username=xfer_source',other.cookie)).data.id,dest.data.user.id);
  assert.equal((await request('/auth',null,'POST',{register:true,username:'xfer_spare',name:'Nope',password:'test-password-12345'})).status,409);
  const destProfile=await request('/profile',dest.cookie);
  assert.equal(destProfile.data.usernames.some(n=>n.username==='xfer_spare'),true);
  assert.equal(destProfile.data.usernames.some(n=>n.username==='xfer_source'),true);
  const reorder=await request('/usernames',dest.cookie,'PATCH',{primary:'xfer_spare'});
  assert.equal(reorder.status,200);
  assert.equal(reorder.data.username,'xfer_spare');
  assert.equal((await request('/me',dest.cookie)).data.user.username,'xfer_spare');
  const hide=await request('/usernames',dest.cookie,'PATCH',{hidden:{xfer_dest:true}});
  assert.equal(hide.status,200);
  const stranger=await request('/profile?user='+dest.data.user.id,other.cookie);
  assert.equal(stranger.data.username,'xfer_spare');
  assert.equal(stranger.data.usernames.some(n=>n.username==='xfer_dest'),false);
  assert.equal((await request('/resolve?username=xfer_dest',other.cookie)).data.id,dest.data.user.id);
  const leftover=new DatabaseSync(join(dir,'cipherion.sqlite'),{readOnly:true});
  assert.equal(leftover.prepare('SELECT id FROM users WHERE id=?').get(source.data.user.id),undefined);
  assert.equal(leftover.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(source.data.user.id).n,0);
  leftover.close();
});

test('profile can pin a channel the user owns and show its latest post',async()=>{
  const owner=await account('pin_owner'),viewer=await account('pin_viewer'),stranger=await account('pin_stranger');
  const channel=await request('/chats',owner.cookie,'POST',{kind:'channel',title:'Новости дома',public:true,slug:'pin_news'});
  assert.equal(channel.status,201);
  await request(`/chats/${channel.data.id}/messages`,owner.cookie,'POST',{body:'Первая публикация канала'});
  assert.equal((await request('/profile/details',stranger.cookie,'PATCH',{pinnedChannel:channel.data.id})).status,403);
  assert.equal((await request('/profile/details',owner.cookie,'PATCH',{pinnedChannel:channel.data.id})).status,200);
  const own=await request('/profile',owner.cookie);
  assert.equal(own.data.pinnedChannel.id,channel.data.id);
  assert.equal(own.data.pinnedChannel.title,'Новости дома');
  assert.ok(own.data.pinnedChannel.subscribers>=1);
  assert.match(own.data.pinnedChannel.latest.body,/Первая публикация/);
  const seen=await request('/profile?user='+owner.data.user.id,viewer.cookie);
  assert.equal(seen.data.pinnedChannel.slug,'pin_news');
  assert.equal((await request('/profile/details',owner.cookie,'PATCH',{pinnedChannel:''})).status,200);
  assert.equal((await request('/profile',owner.cookie)).data.pinnedChannel,null);
});
