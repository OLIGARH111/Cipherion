import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseMarkup,webAppURL} from '../server/bots.js';
import {verifyInitData,dataCheckString} from '../server/miniapps.js';
import {createBots} from '../server/bots.js';
import {DatabaseSync} from 'node:sqlite';

let server,base,dir;
before(async()=>{dir=await mkdtemp(join(tmpdir(),'cipherion-miniapps-'));server=spawn(process.execPath,['server/index.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Server startup timed out')),10000);server.stdout.on('data',chunk=>{const match=chunk.toString().match(/http:\/\/[^\s]+/);if(match){clearTimeout(timeout);resolve(match[0]);}});server.on('exit',code=>reject(new Error('Server exited '+code)));});});
after(async()=>{server?.kill();await new Promise(resolve=>server?.exitCode!==null?resolve():server.once('exit',resolve));await rm(dir,{recursive:true,force:true});});
async function request(path,cookie,method='GET',data){const response=await fetch(base+'/api'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:response.status,data:await response.json().catch(()=>null),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
const account=async username=>request('/auth',null,'POST',{register:true,username,name:username,password:'test-password-12345'});
const wait=async(fn,ms=3000)=>{const end=Date.now()+ms;for(;;){const v=await fn();if(v)return v;if(Date.now()>end)return v;await new Promise(r=>setTimeout(r,50));}};

test('web_app buttons accept only public https pages and bundled mini apps',()=>{
  const markup=parseMarkup({inline_keyboard:[[{text:'Играть',web_app:{url:'https://example.com/app'}},{text:'Игра',web_app:{url:'/miniapps/chess/index.html'}}]]});
  assert.deepEqual(markup.inline_keyboard[0][0],{text:'Играть',web_app:{url:'https://example.com/app'}});
  assert.equal(markup.inline_keyboard[0][1].web_app.url,'/miniapps/chess/index.html');
  for(const url of ['http://example.com/','https://127.0.0.1/','javascript:alert(1)','/miniapps/../api/me','//evil.example/','https://localhost/x'])
    assert.throws(()=>parseMarkup({inline_keyboard:[[{text:'x',web_app:{url}}]]}),/web_app/,url);
  assert.equal(webAppURL('/api/me'),null);
});

test('mini app pages may be framed by Cipherion only, and the app may frame https mini apps',async()=>{
  const page=await fetch(base+'/miniapps/chess/index.html');
  assert.equal(page.status,200);assert.equal(page.headers.get('x-frame-options'),'SAMEORIGIN');
  assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'self'/);assert.match(page.headers.get('content-security-policy'),/connect-src 'none'/);
  const app=await fetch(base+'/');
  assert.equal(app.headers.get('x-frame-options'),'DENY');assert.match(app.headers.get('content-security-policy'),/frame-src 'self' https:/);assert.match(app.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal((await fetch(base+'/miniapps/sdk.js')).status,200);
  const html=await readFile('public/miniapps/chess/index.html','utf8');
  assert.doesNotMatch(html,/type="module"/,'sandboxed apps load classic scripts: module scripts would need CORS');
});

test('the built-in Chess Orbit bot opens its chess mini app, signs launch data and keeps a rating',async()=>{
  const a=await account('chess_one'),cookie=a.cookie;
  const featured=(await request('/miniapps/featured',cookie)).data;
  assert.equal(featured.length,1);assert.equal(featured[0].name,'Chess Orbit');assert.equal(featured[0].username,'chess_orbit');
  const botId=featured[0].id;
  const chat=(await request('/chats',cookie,'POST',{users:[botId]})).data;
  assert.equal(chat.hasBot,true);assert.deepEqual(chat.botMenu,{bot:botId,text:'Шахматы'});
  await request(`/chats/${chat.id}/messages`,cookie,'POST',{body:'/start'});
  const greeting=await wait(async()=>(await request(`/chats/${chat.id}/messages`,cookie)).data.find(m=>m.user_id===botId&&m.markup));
  assert.ok(greeting,'the bot answers /start');
  const button=greeting.markup.inline_keyboard.flat().find(b=>b.web_app);assert.equal(button.web_app.url,'/miniapps/chess/index.html');
  // An app version from before mini apps sends a web_app button as a callback with empty data.
  const old=await request(`/messages/${greeting.id}/callback`,cookie,'POST',{data:''});
  assert.equal(old.status,200);assert.equal(old.data.show_alert,true);assert.match(old.data.text,/старая версия/);
  assert.equal((await request(`/messages/${greeting.id}/callback`,cookie,'POST',{data:'nope'})).status,400);

  const {data:{public_key:key}}=await request('/miniapps/public-key');
  const launch=(await request('/miniapps/launch',cookie,'POST',{bot:botId,message:greeting.id,url:button.web_app.url})).data;
  assert.equal(launch.builtin,true);assert.equal(launch.bot.id,botId);
  const data=verifyInitData(launch.init_data,key);
  assert.ok(data,'initData verifies with the public key');
  assert.equal(data.user.id,a.data.user.id);assert.equal(data.chat_instance,chat.id);assert.equal(data.chat_type,'private');assert.equal(data.bot_id,botId);
  const forged=new URLSearchParams(launch.init_data);forged.set('user',JSON.stringify({id:'someone-else'}));
  assert.equal(verifyInitData(forged.toString(),key),null,'changed data fails the signature');
  assert.equal(verifyInitData(launch.init_data,key,{now:Date.now()+2*86400_000}),null,'old data expires');
  assert.match(dataCheckString(new URLSearchParams('b=2&a=1&signature=x')),/^a=1\nb=2$/);

  // A stale url or someone else's chat cannot open it.
  assert.equal((await request('/miniapps/launch',cookie,'POST',{bot:botId,message:greeting.id,url:'https://example.com/'})).status,400);
  const b=await account('chess_two');
  assert.equal((await request('/miniapps/launch',b.cookie,'POST',{bot:botId,message:greeting.id,url:button.web_app.url})).status,403);
  // From the menu button, with or without a chat.
  const menu=(await request('/miniapps/launch',b.cookie,'POST',{bot:botId})).data;assert.equal(verifyInitData(menu.init_data,key).chat_type,'sender');

  // CloudStorage is separate for each person.
  const store=(op,extra,who=cookie,q=launch.query_id)=>request('/miniapps/storage',who,'POST',{query_id:q,op,...extra});
  assert.equal((await store('set',{key:'chess',value:'{"best":10}'})).data.result,true);
  assert.equal((await store('get',{key:'chess'})).data.result,'{"best":10}');
  assert.deepEqual((await store('get',{keys:['chess','missing']})).data.result,{chess:'{"best":10}',missing:''});
  assert.deepEqual((await store('keys',{})).data.result,['chess']);
  assert.equal((await store('set',{key:'bad key!',value:'x'})).status,400);
  assert.equal((await store('get',{key:'chess'},b.cookie)).status,404,'a query id belongs to the person who opened the app');
  assert.equal((await store('get',{key:'chess'},b.cookie,menu.query_id)).data.result,'');
  await store('remove',{key:'chess'});assert.deepEqual((await store('keys',{})).data.result,[]);

  // sendData goes to the bot, which answers in the chat and updates the rating.
  assert.equal((await request('/miniapps/data',cookie,'POST',{query_id:launch.query_id,data:JSON.stringify({results:[{result:'win',level:5,moves:31,reason:'Мат'},{result:'loss',level:1,moves:12}]})})).status,200);
  const result=await wait(async()=>(await request(`/chats/${chat.id}/messages`,cookie)).data.find(m=>m.user_id===botId&&/Партии отправлены в рейтинг/.test(m.body)));
  assert.ok(result,'the bot reports the results');assert.match(result.body,/Победа · уровень 5 — Мастер · 31 ход/);assert.match(result.body,/Поражение · уровень 1/);
  // A win over level 5 (1800) from 1000 gives +32, then a loss to level 1 (600) from 1032 takes 30.
  assert.match(result.body,/Рейтинг: 1002 · место 1/);
  await request(`/chats/${chat.id}/messages`,cookie,'POST',{body:'/top'});
  assert.ok(await wait(async()=>(await request(`/chats/${chat.id}/messages`,cookie)).data.find(m=>m.user_id===botId&&/chess_one — 1002 \(1\/0\/1\)/.test(m.body))));
  await request(`/chats/${chat.id}/messages`,cookie,'POST',{body:'/stats'});
  assert.ok(await wait(async()=>(await request(`/chats/${chat.id}/messages`,cookie)).data.find(m=>m.user_id===botId&&/Лучшая победа: уровень 5/.test(m.body))));
  assert.equal((await request('/miniapps/data',cookie,'POST',{query_id:launch.query_id,data:'x'.repeat(5000)})).status,400);
});

test('any bot can have a mini app: menu button, web_app_data, answerWebAppQuery and initData checks',async()=>{
  const a=await account('maker_one'),cookie=a.cookie;
  const created=(await request('/bots',cookie,'POST',{username:'shop_bot',name:'Магазин'})).data;
  const token=created.token,botId=created.bot.id;
  const call=(method,data)=>fetch(base+'/api/bot/'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data||{})}).then(r=>r.json());
  assert.equal((await call('setChatMenuButton',{menu_button:{type:'web_app',text:'Магазин',web_app:{url:'http://example.com'}}})).ok,false);
  assert.equal((await call('setChatMenuButton',{menu_button:{type:'web_app',text:'Магазин',web_app:{url:'https://shop.example.com/app'}}})).ok,true);
  assert.deepEqual((await call('getChatMenuButton')).result,{type:'web_app',text:'Магазин',web_app:{url:'https://shop.example.com/app'}});
  assert.equal((await request('/bots',cookie)).data[0].menu.url,'https://shop.example.com/app');
  const chat=(await request('/chats',cookie,'POST',{users:[botId]})).data;assert.equal(chat.botMenu.text,'Магазин');
  const launch=(await request('/miniapps/launch',cookie,'POST',{bot:botId,chat:chat.id})).data;
  assert.equal(launch.builtin,false);assert.equal(launch.url,'https://shop.example.com/app');
  const checked=(await call('validateWebAppInitData',{init_data:launch.init_data})).result;
  assert.equal(checked.valid,true);assert.equal(checked.user.username,'maker_one');
  const tampered=launch.init_data.replace('maker_one','maker_two');
  assert.equal((await call('validateWebAppInitData',{init_data:tampered})).result.valid,false);
  await request('/miniapps/data',cookie,'POST',{query_id:launch.query_id,data:'order:42'});
  const update=(await call('getUpdates')).result.find(u=>u.message?.web_app_data);
  assert.equal(update.message.web_app_data.data,'order:42');assert.equal(update.message.web_app_data.button_text,'Магазин');assert.equal(update.message.chat.id,chat.id);
  const answered=await call('answerWebAppQuery',{web_app_query_id:update.message.web_app_query_id,result:{type:'article',id:'1',title:'Заказ',input_message_content:{message_text:'Заказ №42 оформлен'}}});
  assert.equal(answered.ok,true);
  assert.equal((await call('answerWebAppQuery',{web_app_query_id:update.message.web_app_query_id,result:{text:'ещё раз'}})).ok,false);
  const history=(await request(`/chats/${chat.id}/messages`,cookie)).data;assert.equal(history.at(-1).body,'Заказ №42 оформлен');
  assert.equal((await call('setChatMenuButton',{menu_button:{type:'default'}})).ok,true);
  assert.equal((await request('/chats?chat='+chat.id,cookie)).data[0]?.botMenu??null,null);
  assert.equal((await request('/miniapps/launch',cookie,'POST',{bot:botId})).status,400);
  // The owner can set the mini app in «Мои боты» as well.
  assert.equal((await request('/bots/'+botId,cookie,'PATCH',{menu_url:'https://shop.example.com/v2',menu_text:'Купить'})).data.menu.text,'Купить');
  assert.equal((await request('/bots/'+botId,cookie,'PATCH',{menu_url:'ftp://x'})).status,400);
});

test('removing a bot works on older databases where username is NOT NULL',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password TEXT NOT NULL,bio TEXT DEFAULT '',created INTEGER);
    CREATE TABLE members(chat_id TEXT,user_id TEXT,role TEXT DEFAULT 'member');CREATE TABLE sessions(id TEXT,user_id TEXT);CREATE TABLE messages(id TEXT PRIMARY KEY,chat_id TEXT,user_id TEXT,body TEXT);`);
  const one=(q,...a)=>db.prepare(q).get(...a),all=(q,...a)=>db.prepare(q).all(...a),run=(q,...a)=>db.prepare(q).run(...a);
  let n=0;const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
  run("INSERT INTO users(id,username,name,password,created) VALUES('owner','owner','Owner','x',1)");
  const bots=createBots({db,one,all,run,fail,now:()=>Date.now(),id:()=>'bot'+(++n),clean:(v,m=4000)=>String(v??'').trim().slice(0,m),rate:()=>{},family:{},privacy:{},post:()=>{},edit:()=>{},remove:()=>{},broadcast:()=>{}});
  const botId=bots.createOwned('owner',{username:'cypher_pc_bot',name:'Cypher · ПК'});
  run("INSERT INTO members(chat_id,user_id) VALUES('c1',?)",botId);
  bots.removeBot(botId);
  const row=one('SELECT * FROM users WHERE id=?',botId);
  assert.equal(row.name,'Удалённый бот');assert.equal(row.username,'deleted:'+botId);
  assert.equal(bots.isBot(botId),false);assert.equal(one('SELECT COUNT(*) n FROM members WHERE user_id=?',botId).n,0);
  // The username is free again.
  assert.equal(bots.createOwned('owner',{username:'cypher_pc_bot',name:'Снова'}),'bot2');
});
