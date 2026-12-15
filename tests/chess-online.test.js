import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createChessOnline,categoryOf,eloChange,tcLabel} from '../server/chess-online.js';

let server,base,dir;
before(async()=>{dir=await mkdtemp(join(tmpdir(),'cipherion-chess-'));server=spawn(process.execPath,['server/index.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Server startup timed out')),10000);server.stdout.on('data',chunk=>{const match=chunk.toString().match(/http:\/\/[^\s]+/);if(match){clearTimeout(timeout);resolve(match[0]);}});server.on('exit',code=>reject(new Error('Server exited '+code)));});});
after(async()=>{server?.kill();await new Promise(resolve=>server?.exitCode!==null?resolve():server.once('exit',resolve));await rm(dir,{recursive:true,force:true});});
async function request(path,cookie,method='GET',data){const response=await fetch(base+'/api'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:response.status,data:await response.json().catch(()=>null)};}
async function account(username){const r=await fetch(base+'/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({register:true,username,name:username,password:'test-password-12345'})});const cookie=r.headers.get('set-cookie').split(';')[0];return {cookie,user:(await r.json()).user};}
const wait=async(fn,ms=3000)=>{const end=Date.now()+ms;for(;;){const v=await fn();if(v)return v;if(Date.now()>end)return v;await new Promise(r=>setTimeout(r,50));}};

test('online chess: find a player, challenge through the bot, play to mate, rating, decline and quick pairing',async()=>{
  const a=await account('chess_alice'),b=await account('chess_bob');
  const bot=(await request('/miniapps/featured',a.cookie)).data[0];
  const open=async who=>(await request('/miniapps/launch',who.cookie,'POST',{bot:bot.id})).data.query_id;
  const qa=await open(a),qb=await open(b);
  const call=(who,q,method,params={})=>request('/miniapps/invoke',who.cookie,'POST',{query_id:q,method,params});
  assert.equal((await call(a,'nope','home')).status,404,'a query id from another launch is refused');
  const home=(await call(a,qa,'home')).data.result;assert.equal(home.me.ratings.blitz.rating,1200);assert.ok(home.controls.some(c=>c.tc==='5+0'&&c.cat==='blitz'));
  const found=(await call(a,qa,'players',{q:'@chess_b'})).data.result;assert.equal(found.length,1);assert.equal(found[0].id,b.user.id);
  assert.equal((await call(a,qa,'players',{q:'chess'})).data.result.some(p=>p.id===bot.id),false,'bots are not players');

  assert.equal((await call(a,qa,'challenge',{to:a.user.id,tc:'5+0'})).status,400);
  const ch=(await call(a,qa,'challenge',{to:b.user.id,tc:'5+0',color:'w',rated:true})).data.result;
  assert.equal(ch.label,'Блиц 5+0');
  assert.equal((await call(a,qa,'challenge',{to:b.user.id,tc:'5+0'})).status,409,'one open challenge per opponent');
  // The challenge comes to Bob from the bot, with buttons to accept (opens the app) and decline.
  const chats=(await request('/chats',b.cookie)).data,botChat=chats.find(c=>c.hasBot);assert.ok(botChat,'Bob gets a chat with the bot');
  const invite=await wait(async()=>(await request(`/chats/${botChat.id}/messages`,b.cookie)).data.find(m=>/вызывает вас на партию/.test(m.body)));
  assert.ok(invite);assert.match(invite.body,/chess_alice/);assert.match(invite.body,/Вы играете чёрными/);
  const acceptButton=invite.markup.inline_keyboard[0][0];assert.equal(acceptButton.web_app.url,'/miniapps/chess/index.html?c='+ch.id);
  assert.equal((await call(b,qb,'home')).data.result.incoming[0].id,ch.id);
  // Accepting from the button: the app opened by it may call the bot too.
  const fromButton=(await request('/miniapps/launch',b.cookie,'POST',{bot:bot.id,message:invite.id,url:acceptButton.web_app.url})).data;
  assert.equal(fromButton.url,'/miniapps/chess/index.html?c='+ch.id);
  const game=(await call(b,fromButton.query_id,'accept',{id:ch.id})).data.result.game;
  assert.equal(game.white.id,a.user.id);assert.equal(game.you,'b');assert.equal(game.status,'active');
  const play=(who,q,uci,ply)=>call(who,q,'move',{game:game.id,uci,ply});
  assert.equal((await play(b,qb,'e7e5',0)).status,409,'not your move');
  assert.equal((await play(a,qa,'e2e5',0)).status,400,'illegal move');
  const line=['e2e4','e7e5','f1c4','b8c6','d1h5','g8f6','h5f7'];let last;
  for(let i=0;i<line.length;i++)last=(await play(i%2?b:a,i%2?qb:qa,line[i],i)).data.result;
  assert.equal(last.status,'over');assert.equal(last.result,'1-0');assert.equal(last.reason,'checkmate');
  assert.deepEqual(last.delta,{w:20,b:-20});
  assert.equal((await call(b,qb,'home')).data.result.me.ratings.blitz.rating,1180);
  assert.equal((await play(b,qb,'a7a6',7)).data.result.status,'over','a finished game takes no moves');
  // Rematch: both ask, a new game starts with colours swapped.
  assert.equal((await call(a,qa,'rematch',{game:game.id})).data.result.game.rematch,'w');
  const next=(await call(b,qb,'rematch',{game:game.id})).data.result.game;assert.equal(next.white.id,b.user.id);
  assert.equal((await call(a,qa,'abort',{game:next.id})).data.result.status,'aborted');

  // Declining from the chat button tells the challenger.
  const second=(await call(a,qa,'challenge',{to:b.user.id,tc:'d1',rated:false})).data.result;
  const invite2=await wait(async()=>(await request(`/chats/${botChat.id}/messages`,b.cookie)).data.find(m=>m.markup?.inline_keyboard?.[0]?.[1]?.callback_data==='decline:'+second.id));
  await request(`/messages/${invite2.id}/callback`,b.cookie,'POST',{data:'decline:'+second.id});
  const aliceChat=(await request('/chats',a.cookie)).data.find(c=>c.hasBot);
  assert.ok(await wait(async()=>(await request(`/chats/${aliceChat.id}/messages`,a.cookie)).data.find(m=>/отклоняет ваш вызов/.test(m.body))));
  assert.equal((await call(b,qb,'accept',{id:second.id})).status,410);

  // Quick play pairs two people waiting for the same time control.
  assert.ok((await call(a,qa,'seek',{tc:'3+0'})).data.result.waiting);
  const paired=(await call(b,qb,'seek',{tc:'3+0'})).data.result.game;assert.equal(paired.tc,'3+0');assert.equal(paired.status,'active');
  assert.equal((await call(a,qa,'resign',{game:paired.id})).data.result.status,'aborted','resigning before the first moves aborts');
  // Opting out of challenges.
  await call(b,qb,'prefs',{challenges:false});
  assert.equal((await call(a,qa,'challenge',{to:b.user.id,tc:'10+0'})).status,403);
  const lb=(await call(a,qa,'leaders',{cat:'blitz'})).data.result;assert.equal(lb[0].name,'chess_alice');assert.equal(lb[0].rating,1220);
});

test('online chess clocks: increment, timeout with a sweep, first move abort and the draw rules',async()=>{
  const db=new DatabaseSync(':memory:');let t=1_000_000;
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,name TEXT);CREATE TABLE blocks(user_id TEXT,target TEXT);CREATE TABLE chats(id TEXT PRIMARY KEY,kind TEXT,title TEXT,permissions TEXT,created INTEGER);CREATE TABLE members(chat_id TEXT,user_id TEXT,role TEXT,hidden INTEGER DEFAULT 0);
    INSERT INTO users VALUES('w','white','White'),('b','black','Black'),('bot','chess_orbit','Chess Orbit');`);
  const one=(q,...a)=>db.prepare(q).get(...a),all=(q,...a)=>db.prepare(q).all(...a),run=(q,...a)=>db.prepare(q).run(...a);
  const sent=[],pushed=[];
  const bots={isBot:id=>id==='bot',call:async(_,method,p)=>{sent.push({method,...p});return {message_id:'m'+sent.length};}};
  const online=createChessOnline({db,one,all,run,now:()=>t,bots,botId:'bot',emit:(user,event,data)=>pushed.push({user,event,data})});online.stop();
  const start=async(tc)=>{run("INSERT INTO chess_challenges(id,from_id,to_id,tc,color,rated,created,expires) VALUES(?,?,?,?,?,1,?,?)",'c'+tc,'w','b',tc,'w',t,t+1e9);return (await online.invoke({user:{id:'b'},method:'accept',params:{id:'c'+tc}})).game;};
  const move=(user,game,uci,ply)=>online.invoke({user:{id:user},method:'move',params:{game,uci,ply}});
  const g=await start('1+0');assert.equal(g.white.id,'w');
  assert.ok(pushed.some(p=>p.event==='miniapp'&&p.data.bot==='bot'&&p.data.data.type==='started'));
  await move('w',g.id,'e2e4',0);t+=30_000;await move('b',g.id,'e7e5',1);
  t+=10_000;let v=await move('w',g.id,'g1f3',2);assert.equal(v.clocks.w,50_000,'the first two moves are not timed; then 10 s are taken');
  t+=61_000;await online.sweep();v=await online.invoke({user:{id:'w'},method:'game',params:{game:g.id}});
  assert.equal(v.result,'1-0');assert.equal(v.reason,'timeout');
  assert.ok(sent.some(m=>m.method==='sendMessage'&&/Поражение/.test(m.text)),'the player who ran out of time hears it from the bot');
  const inc=await start('3+2');await move('w',inc.id,'e2e4',0);await move('b',inc.id,'e7e5',1);t+=5000;v=await move('w',inc.id,'d2d4',2);assert.equal(v.clocks.w,177_000);
  const idle=await start('5+0');t+=91_000;await online.sweep();assert.equal((await online.invoke({user:{id:'w'},method:'game',params:{game:idle.id}})).status,'aborted');
  const drawn=await start('10+0');await move('w',drawn.id,'e2e4',0);await move('b',drawn.id,'e7e5',1);
  assert.equal((await online.invoke({user:{id:'w'},method:'draw',params:{game:drawn.id}})).drawOffer,'w');
  assert.equal((await online.invoke({user:{id:'b'},method:'draw',params:{game:drawn.id}})).result,'1/2-1/2');
  assert.equal(categoryOf('1+0'),'bullet');assert.equal(categoryOf('3+2'),'blitz');assert.equal(categoryOf('15+10'),'rapid');assert.equal(categoryOf('d3'),'daily');
  assert.equal(tcLabel('d3'),'Переписка · 3 дня на ход');assert.equal(eloChange(1200,1200,1,0),20);assert.equal(eloChange(1500,1500,0,40),-12);
});
