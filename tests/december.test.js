import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
let server,base,dir;
before(async()=>{dir=await mkdtemp(join(tmpdir(),'cipherion-december-'));server=spawn(process.execPath,['server/index.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Server startup timed out')),10000);server.stdout.on('data',chunk=>{const match=chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timeout);resolve(match[0]);}});server.once('exit',code=>reject(new Error('Server exit '+code)));});});
after(async()=>{server?.kill();await new Promise(resolve=>server?.exitCode!==null?resolve():server.once('exit',resolve));await rm(dir,{recursive:true,force:true});});
async function request(path,cookie,method='GET',data){const response=await fetch(base+'/api'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data)});return{status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
const account=username=>request('/auth',null,'POST',{register:true,username,name:username,password:'test-password-12345'});

test('channel subscribers are visible only to the owner and administrators; the count stays',async()=>{
  const owner=await account('decowner'),admin=await account('decadmin'),sub1=await account('decsub1'),sub2=await account('decsub2');
  const ch=(await request('/chats',owner.cookie,'POST',{kind:'channel',title:'Новости',users:[admin.data.user.id,sub1.data.user.id,sub2.data.user.id]})).data;
  assert.equal((await request(`/chats/${ch.id}/members`,owner.cookie,'PATCH',{action:'admin',user:admin.data.user.id,enabled:true,permissions:{canPost:true}})).status,200);
  const seen=async who=>(await request('/chats',who.cookie)).data.find(c=>c.id===ch.id);
  const bySub=await seen(sub1);assert.equal(bySub.member_count,4);
  assert.deepEqual(bySub.members.map(m=>m.user_id).sort(),[owner.data.user.id,admin.data.user.id,sub1.data.user.id].sort());
  assert.ok(!(await request(`/chats/${ch.id}/members`,sub1.cookie)).data.some(m=>m.user_id===sub2.data.user.id));
  assert.equal((await seen(admin)).members.length,4);assert.equal((await request(`/chats/${ch.id}/members`,owner.cookie)).data.length,4);
  // A group still shows everyone to everyone.
  const g=(await request('/chats',owner.cookie,'POST',{kind:'group',title:'Группа',users:[sub1.data.user.id,sub2.data.user.id]})).data;
  assert.equal((await seen(sub1)).kind,'channel');assert.equal((await request('/chats',sub1.cookie)).data.find(c=>c.id===g.id).members.length,3);
});

test('several pinned messages, unpin all, description and shared posts of a channel',async()=>{
  const owner=await account('pinowner'),sub=await account('pinsub');
  const ch=(await request('/chats',owner.cookie,'POST',{kind:'channel',title:'Пины',users:[sub.data.user.id]})).data;
  const ids=[];for(const body of ['один','два https://example.com','три'])ids.push((await request(`/chats/${ch.id}/messages`,owner.cookie,'POST',{body})).data.id);
  for(const id of ids)assert.equal((await request('/messages/'+id,owner.cookie,'PATCH',{pinned:true})).status,200);
  const pinned=(await request(`/chats/${ch.id}/pinned`,sub.cookie)).data;assert.deepEqual(pinned.map(m=>m.id),[...ids].reverse());
  assert.equal((await request(`/chats/${ch.id}/pinned`,sub.cookie,'DELETE',{})).status,403);
  assert.equal((await request(`/chats/${ch.id}/pinned`,owner.cookie,'DELETE',{})).status,200);assert.equal((await request(`/chats/${ch.id}/pinned`,sub.cookie)).data.length,0);
  assert.equal((await request('/chats/'+ch.id,owner.cookie,'PATCH',{about:'Про всё'})).status,200);
  assert.equal((await request('/chats',sub.cookie)).data.find(c=>c.id===ch.id).about,'Про всё');
  assert.equal((await request('/chats/'+ch.id,sub.cookie,'PATCH',{about:'взлом'})).status,403);
  const shared=(await request(`/chats/${ch.id}/shared`,sub.cookie)).data;assert.equal(shared.length,3);
});

test('phone book sync adds people who allow being found by number, only once',async()=>{
  const a=await account('syncer'),b=await account('syncfound'),c=await account('synchidden');
  assert.equal((await request('/privacy/profile',b.cookie,'PATCH',{phone:'+79036007510'})).status,200);
  assert.equal((await request('/privacy/profile',c.cookie,'PATCH',{phone:'+79161234567'})).status,200);
  const rules=(await request('/privacy',c.cookie)).data;rules.rules.phoneDiscovery={audience:'nobody',allow:[],deny:[]};assert.equal((await request('/privacy',c.cookie,'PATCH',rules)).status,200);
  const r=await request('/contacts/sync',a.cookie,'POST',{phones:['8 (903) 600-75-10','+7 916 123-45-67','мусор','9036007510']});
  assert.equal(r.status,200);assert.equal(r.data.added,1);assert.deepEqual(r.data.users.map(u=>u.id),[b.data.user.id]);
  assert.deepEqual((await request('/contacts',a.cookie)).data.map(u=>u.id),[b.data.user.id]);
  assert.equal((await request('/contacts/sync',a.cookie,'POST',{phones:['+79036007510']})).data.added,0);
  assert.equal((await request('/contacts/sync',a.cookie,'POST',{phones:'x'})).status,400);
});

test('a channel broadcast is started by staff and joined by subscribers; channels have no calls',async()=>{
  const owner=await account('liveowner'),sub=await account('livesub');
  const ch=(await request('/chats',owner.cookie,'POST',{kind:'channel',title:'Эфир',users:[sub.data.user.id]})).data;
  assert.equal((await request('/calls',sub.cookie,'POST',{chat:ch.id,room:true})).status,403);
  assert.equal((await request('/calls',owner.cookie,'POST',{chat:ch.id})).status,400);
  const room=await request('/calls',owner.cookie,'POST',{chat:ch.id,room:true});assert.equal(room.status,200);assert.equal(room.data.room,true);
  assert.equal((await request('/calls',sub.cookie,'POST',{chat:ch.id,room:true})).data.id,room.data.id);
});
