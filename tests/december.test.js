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

test('a channel broadcast is started by staff and joined by subscribers; channels have no calls',async()=>{
  const owner=await account('liveowner'),sub=await account('livesub');
  const ch=(await request('/chats',owner.cookie,'POST',{kind:'channel',title:'Эфир',users:[sub.data.user.id]})).data;
  assert.equal((await request('/calls',sub.cookie,'POST',{chat:ch.id,room:true})).status,403);
  assert.equal((await request('/calls',owner.cookie,'POST',{chat:ch.id})).status,400);
  const room=await request('/calls',owner.cookie,'POST',{chat:ch.id,room:true});assert.equal(room.status,200);assert.equal(room.data.room,true);
  assert.equal((await request('/calls',sub.cookie,'POST',{chat:ch.id,room:true})).data.id,room.data.id);
});

test('@username resolves to a person, a bot or a public channel; a public channel needs its username',async()=>{
  const a=await account('resolvea'),b=await account('resolveb');
  const who=await request('/resolve?username=@ResolveB',a.cookie);assert.equal(who.status,200);assert.equal(who.data.type,'user');assert.equal(who.data.id,b.data.user.id);
  assert.equal((await request('/resolve?username=resolvea',a.cookie)).data.self,true);
  assert.equal((await request('/resolve?username=nobody_here',a.cookie)).status,404);
  assert.equal((await request('/chats',a.cookie,'POST',{kind:'channel',title:'Пуб',public:true})).status,400);
  assert.equal((await request('/chats',a.cookie,'POST',{kind:'channel',title:'Пуб',public:true,slug:'resolveb'})).status,409);
  const ch=await request('/chats',a.cookie,'POST',{kind:'channel',title:'Пуб',public:true,slug:'@Pub_Channel'});assert.equal(ch.status,201);
  const r=(await request('/resolve?username=pub_channel',b.cookie)).data;assert.deepEqual(r,{type:'public',slug:'pub_channel',kind:'channel'});
  assert.equal((await request('/profile/details',b.cookie,'PATCH',{username:'pub_channel'})).status,409);
  assert.equal((await request('/growth/public/'+ch.data.id,a.cookie,'POST',{slug:''})).status,400);
  assert.equal((await request('/chats',a.cookie,'POST',{kind:'channel',title:'Частный'})).status,201);
});
