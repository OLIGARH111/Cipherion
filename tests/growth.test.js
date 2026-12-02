import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createGrowth, longestStreak, plainPost, readCookie, MILESTONES } from '../server/growth.js';

// ---------- Unit: rewards, achievements, helpers ----------
function harness(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE,name TEXT,password TEXT,bio TEXT,avatar TEXT,settings TEXT DEFAULT '{}',created INTEGER);
    CREATE TABLE chats(id TEXT PRIMARY KEY,kind TEXT,title TEXT,avatar TEXT,permissions TEXT,created INTEGER,protect_content INTEGER DEFAULT 0);
    CREATE TABLE members(chat_id TEXT,user_id TEXT,role TEXT DEFAULT 'member',hidden INTEGER DEFAULT 0,PRIMARY KEY(chat_id,user_id));
    CREATE TABLE messages(id TEXT PRIMARY KEY,chat_id TEXT,user_id TEXT,kind TEXT,body TEXT,created INTEGER,deleted INTEGER DEFAULT 0,e2e TEXT,topic_id TEXT,media_id TEXT);
    CREATE TABLE contacts(user_id TEXT,target TEXT,PRIMARY KEY(user_id,target));
    CREATE TABLE official_chats(user_id TEXT PRIMARY KEY,chat_id TEXT);
    CREATE TABLE calls(id TEXT PRIMARY KEY,user_id TEXT);
    CREATE TABLE sticker_packs(id TEXT PRIMARY KEY,author TEXT);`);
  let clock=Date.UTC(2026,11,1),n=0;
  const one=(sql,...a)=>db.prepare(sql).get(...a),all=(sql,...a)=>db.prepare(sql).all(...a),run=(sql,...a)=>db.prepare(sql).run(...a);
  const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
  const grants=[],packs=[],notices=[];
  const growth=createGrowth({db,one,all,run,fail,now:()=>clock,id:()=>'id'+(++n),clean:(v,max=4000)=>String(v??'').trim().slice(0,max),rate(){},
    accounts:{},vip:{grant:(actor,target,days)=>grants.push([target,days])},official:{isBot:()=>false,ensure:()=>'official-chat',notify:(u,t)=>notices.push([u,t])},
    privacy:{},family:{group(){}},stickers:{grantPack:(u,k)=>packs.push([u,k])},publicUser:u=>u,emit(){},broadcast(){},chatView:c=>c});
  const user=(id,name=id)=>run('INSERT INTO users(id,username,name,password,created) VALUES(?,?,?,?,?)',id,id,name,'salt:hash',clock);
  const say=(uid,count,chat='c-'+uid)=>{for(let i=0;i<count;i++)run("INSERT INTO messages(id,chat_id,user_id,kind,body,created) VALUES(?,?,?,'text','hi',?)",'m'+(++n),chat,uid,clock+i);};
  return {db,growth,user,say,grants,packs,notices,tick:ms=>{clock+=ms;},one,all,run};
}
const cookieReq=code=>({headers:{cookie:'a=1; cipherion_invite='+code}});
const fakeRes=()=>{const headers={};return {headersSent:false,getHeader:k=>headers[k],setHeader:(k,v)=>{headers[k]=v;},headers};};

test('invite cookie credits the inviter, opens a chat and makes both contacts',()=>{
  const h=harness();h.user('alice','Алиса');h.user('bob','Боб');
  const code=h.growth.inviteCode('alice');assert.match(code,/^[a-z0-9]{8}$/);
  const res=fakeRes(),chat=h.growth.registered(cookieReq(code),res,'bob');
  assert.ok(chat);
  assert.match(String(res.headers['Set-Cookie']),/cipherion_invite=; Path=\/; Max-Age=0/);
  assert.equal(h.one('SELECT inviter FROM referrals WHERE user_id=?','bob').inviter,'alice');
  assert.equal(h.all('SELECT * FROM contacts').length,2);
  assert.deepEqual(h.all('SELECT user_id FROM members WHERE chat_id=? ORDER BY user_id',chat).map(r=>r.user_id),['alice','bob']);
  assert.match(h.notices[0][1],/Боб теперь в Cipherion/);
  // A second registration hook for the same account changes nothing; self-invites are ignored.
  assert.equal(h.growth.registered(cookieReq(code),fakeRes(),'bob'),null);
  assert.equal(h.growth.registered(cookieReq(code),fakeRes(),'alice'),null);
  // The username works as an invite code too.
  h.user('carol');assert.ok(h.growth.registered(cookieReq('alice'),fakeRes(),'carol'));
});

test('friends become active after a day and five messages; each milestone is granted once',()=>{
  const h=harness();h.user('host');const code=h.growth.inviteCode('host');
  for(let i=0;i<3;i++){h.user('f'+i);h.growth.registered(cookieReq(code),fakeRes(),'f'+i);h.say('f'+i,5);}
  h.growth.qualify();
  assert.equal(h.one('SELECT COUNT(*) n FROM referrals WHERE qualified IS NOT NULL').n,0,'not yet a day old');
  h.tick(86400_000);h.growth.qualify();
  assert.equal(h.one('SELECT COUNT(*) n FROM referrals WHERE qualified IS NOT NULL').n,3);
  assert.deepEqual(h.packs,[['host','v6-friends']]);
  assert.deepEqual(h.grants,[['host',30]]);
  h.growth.qualify();assert.equal(h.grants.length,1,'rewards are not granted twice');
  const s=h.growth.summary({id:'host'},'https://x');
  assert.equal(s.active,3);assert.equal(s.next.key,'vip-90');assert.equal(s.next.left,7);
  assert.equal(s.link,'https://x/i/'+code);
  assert.equal(MILESTONES[0].friends,1);
  // A friend who wrote too little stays pending.
  h.user('lazy');h.growth.registered(cookieReq(code),fakeRes(),'lazy');h.say('lazy',2);h.tick(86400_000);h.growth.qualify();
  assert.equal(h.one('SELECT qualified FROM referrals WHERE user_id=?','lazy').qualified,null);
});

test('achievements are computed from activity and remembered',()=>{
  const h=harness();h.user('u');h.say('u',1);
  let list=h.growth.achievements('u');
  assert.equal(list.find(a=>a.key==='first-message').earned,true);
  assert.equal(list.find(a=>a.key==='talker').earned,false);
  assert.equal(list.find(a=>a.key==='first-message').fresh,true);
  h.run("INSERT INTO calls VALUES('c1','u')");list=h.growth.achievements('u');assert.equal(list.find(a=>a.key==='first-call').earned,true);
  assert.equal(longestStreak(['2026-01-01','2026-01-02','2026-01-03','2026-01-05']),3);
  assert.equal(plainPost('**Жирный** и ||спойлер|| :ce[abc-1]'),'Жирный и спойлер');
  assert.equal(readCookie({headers:{cookie:'x=1; y=%20a'}},'y'),' a');
});

test('public pages escape content and hide protected or encrypted posts',()=>{
  const h=harness();h.user('owner','<b>Владелец</b>');
  h.run("INSERT INTO chats(id,kind,title,permissions,created) VALUES('ch','channel','Новости <script>','{}',1)");
  h.run("INSERT INTO members(chat_id,user_id,role) VALUES('ch','owner','owner')");
  h.run("INSERT INTO messages(id,chat_id,user_id,kind,body,created) VALUES('p1','ch','owner','text','Первый пост <img src=x onerror=alert(1)> https://example.com',5)");
  h.run("INSERT INTO messages(id,chat_id,user_id,kind,body,created,e2e) VALUES('p2','ch','owner','text','',6,'{}')");
  const out={};const res={writeHead:(s,hd)=>{out.status=s;out.headers=hd;},end:b=>{out.body=String(b||'');}};
  const req={method:'GET',headers:{}};
  // Not public yet.
  h.growth.pages({req,res,path:'/c/novosti_ch',url:new URL('http://x/c/novosti_ch'),origin:'https://x'});assert.equal(out.status,404);
  h.run("INSERT INTO public_chats(chat_id,slug,about,listed,created) VALUES('ch','novosti_ch','Про всё',1,1)");
  h.growth.pages({req,res,path:'/c/novosti_ch',url:new URL('http://x/c/novosti_ch'),origin:'https://x'});
  assert.equal(out.status,200);
  assert.match(out.body,/Новости &lt;script&gt;/);
  assert.doesNotMatch(out.body,/<img src=x/);
  assert.match(out.body,/Первый пост &lt;img/);
  assert.match(out.body,/href="https:\/\/example\.com" rel="nofollow/);
  assert.match(out.body,/href="\/#join=novosti_ch"/);
  h.run('UPDATE chats SET protect_content=1');
  h.growth.pages({req,res,path:'/c/novosti_ch',url:new URL('http://x/c/novosti_ch'),origin:'https://x'});
  assert.doesNotMatch(out.body,/Первый пост/);assert.match(out.body,/защитил публикации/);
  h.growth.pages({req,res,path:'/sitemap.xml',url:new URL('http://x/sitemap.xml'),origin:'https://x'});
  assert.match(out.body,/<loc>https:\/\/x\/c\/novosti_ch<\/loc>/);
  assert.equal(h.growth.catalog('новост')[0].slug,'novosti_ch');
});

// ---------- Integration: real server ----------
let server,base,dir;
before(async()=>{dir=await mkdtemp(join(tmpdir(),'cipherion-growth-'));server=spawn(process.execPath,['server/index.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Server startup timed out')),15000);server.stdout.on('data',chunk=>{const match=chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timeout);resolve(match[0]);}});server.once('exit',code=>reject(new Error('Server exit '+code)));});});
after(async()=>{server?.kill();await new Promise(resolve=>server?.exitCode!==null?resolve():server.once('exit',resolve));await rm(dir,{recursive:true,force:true});});
const cookiesOf=response=>response.headers.getSetCookie().map(c=>c.split(';')[0]).filter(c=>!c.endsWith('='));
async function request(path,cookie,method='GET',data){const response=await fetch(base+'/api'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:response.status,data:await response.json().catch(()=>null),cookie:cookiesOf(response).join('; ')};}
const register=(username,cookie)=>request('/auth',cookie,'POST',{register:true,username,name:username,password:'test-password-12345'});

test('invite link page sets the cookie and registration through it connects the friends',async()=>{
  const alice=await register('alice_inv');assert.equal(alice.status,200);
  const me=await request('/growth/me',alice.cookie);assert.equal(me.status,200);assert.match(me.data.link,/\/i\/[a-z0-9]{8}$/);
  const page=await fetch(base+'/i/'+me.data.code);assert.equal(page.status,200);
  const html=await page.text();assert.match(html,/alice_inv зовёт вас в Cipherion/);assert.match(html,/<meta property="og:title"/);
  const invite=cookiesOf(page)[0];assert.match(invite,/^cipherion_invite=/);
  assert.equal((await request('/growth/invite',invite)).data.inviter.name,'alice_inv');
  const bob=await register('bobby_inv',invite);assert.equal(bob.status,200);
  const bobMe=await request('/growth/me',bob.cookie);assert.equal(bobMe.data.invitedBy.name,'alice_inv');assert.ok(bobMe.data.welcomeChat);
  const chats=(await request('/chats',bob.cookie)).data;assert.ok(chats.some(c=>c.id===bobMe.data.welcomeChat));
  const aliceView=await request('/growth/me',alice.cookie);assert.equal(aliceView.data.friends.length,1);assert.equal(aliceView.data.friends[0].active,false);
  assert.equal((await fetch(base+'/i/doesnotexist')).status,404);
});

test('public channel: owner publishes, anyone reads the page, members join in one click',async()=>{
  const owner=await register('owner_pub'),reader=await register('reader_pub');
  const channel=(await request('/chats',owner.cookie,'POST',{kind:'channel',title:'Новости проекта'})).data;
  assert.equal((await request(`/chats/${channel.id}/messages`,owner.cookie,'POST',{body:'Привет, мир!'})).status,201);
  assert.equal((await request('/growth/public/'+channel.id,reader.cookie,'POST',{slug:'novosti_proekta'})).status,403);
  assert.equal((await request('/growth/public/'+channel.id,owner.cookie,'POST',{slug:'1bad'})).status,400);
  const pub=await request('/growth/public/'+channel.id,owner.cookie,'POST',{slug:'novosti_proekta',about:'Всё о проекте'});assert.equal(pub.status,200);assert.match(pub.data.link,/\/c\/novosti_proekta$/);
  const page=await fetch(base+'/c/novosti_proekta');assert.equal(page.status,200);const html=await page.text();assert.match(html,/Привет, мир!/);assert.match(html,/1 подписчик/);
  const catalog=await request('/growth/catalog?q=проект');assert.equal(catalog.status,200);assert.equal(catalog.data[0].slug,'novosti_proekta');
  const joined=await request('/growth/c/novosti_proekta/join',reader.cookie,'POST',{});assert.equal(joined.status,200);assert.equal(joined.data.id,channel.id);
  assert.equal((await request('/growth/c/novosti_proekta',reader.cookie)).data.joined,true);
  assert.match(await (await fetch(base+'/sitemap.xml')).text(),/\/c\/novosti_proekta/);
  assert.equal((await fetch(base+'/welcome')).status,200);
  assert.match(await (await fetch(base+'/explore?q=проект')).text(),/Новости проекта/);
});

test('call link: a guest calls without registering, is fenced in, and can keep the account',async()=>{
  const host=await register('host_call');
  const link=(await request('/growth/call-link',host.cookie,'POST',{})).data.link;const code=link.split('/').pop();
  assert.equal((await fetch(base+'/call/'+code)).status,200);
  const guest=await request('/growth/guest',null,'POST',{code,name:'Гость Петя'});assert.equal(guest.status,200);assert.ok(guest.cookie);
  const me=(await request('/me',guest.cookie)).data;assert.equal(me.user.guest,true);
  // Fenced in: no search, no new chats, no public joins, no invite links.
  assert.equal((await request('/users?q=host',guest.cookie)).status,403);
  assert.equal((await request('/chats',guest.cookie,'POST',{users:[host.data.user.id]})).status,403);
  assert.equal((await request('/growth/call-link',guest.cookie,'POST',{})).status,403);
  // But the chat with the host works.
  assert.equal((await request(`/chats/${guest.data.chat}/messages`,guest.cookie,'POST',{body:'Здравствуйте!'})).status,201);
  assert.equal((await request('/calls',guest.cookie,'POST',{chat:guest.data.chat})).status,200);
  // Keeping the account turns the guest into an invited friend of the host.
  const upgraded=await request('/growth/guest/upgrade',guest.cookie,'POST',{username:'petya_guest',password:'test-password-12345'});assert.equal(upgraded.status,200);
  assert.equal((await request('/me',guest.cookie)).data.user.guest,undefined);
  assert.equal((await request('/users?q=host',guest.cookie)).status,200);
  const friends=(await request('/growth/me',host.cookie)).data.friends;assert.equal(friends[0].source,'call');
  assert.equal((await request('/auth',null,'POST',{username:'petya_guest',password:'test-password-12345'})).status,200);
  // A disabled link stops working.
  await request('/growth/call-link',host.cookie,'DELETE',{});
  assert.equal((await request('/growth/guest',null,'POST',{code,name:'Ещё гость'})).status,404);
});

test('reward pack ships with stills and is not public',async()=>{
  const packs=JSON.parse(await readFile('public/stickers-v6/packs.json','utf8'));assert.equal(packs.friends.length,8);
  for(let n=0;n<8;n++){const still=await readFile(`public/stickers-v6/fr-0${n}-still.svg`,'utf8');assert.match(still,/animation:none!important/);}
  const u=await register('sticker_fan');const list=(await request('/packs?q=Друзья',u.cookie)).data;assert.ok(!list.some(p=>p.id==='v6-friends'),'reward pack is hidden until earned');
});
