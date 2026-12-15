import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {createBots} from '../server/bots.js';
import {createChessBot,nextRating} from '../server/chess-bot.js';

// The mini app's engine is a classic browser script; it runs here in a context with a window object.
const context={window:{},Date,setTimeout};vm.runInNewContext(readFileSync('public/miniapps/chess/engine.js','utf8'),context);
const C=context.window.CipherionChess;
const think=(g,level)=>new Promise(resolve=>C.think(g,level,resolve,{later:fn=>setImmediate(fn)}));
const san=(g,m)=>g.san(g.legal().find(x=>x.from===m.from&&x.to===m.to&&x.promo===m.promo));

test('chess move generation matches the known perft counts',()=>{
  const cases=[[C.START,[20,400,8902]],['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',[48,2039]],['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',[14,191,2812]],['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',[6,264,9467]],['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',[44,1486]]];
  for(const [fen,counts] of cases){const g=new C.Game(fen);counts.forEach((n,i)=>assert.equal(g.perft(i+1),n,fen+' depth '+(i+1)));assert.equal(g.fen(),fen);}
});

test('chess rules: castling, en passant, promotion, SAN and the ends of a game',()=>{
  const g=new C.Game();
  for(const u of ['e2e4','e7e5','g1f3','b8c6','f1c4','g8f6','e1g1'])g.play(g.find(u));
  assert.deepEqual([...g.history.map(h=>h.san)],['e4','e5','Nf3','Nc6','Bc4','Nf6','O-O']);
  assert.equal(g.undo().san,'O-O');
  const ep=new C.Game('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2');assert.equal(ep.play(ep.find('e5d6')),'exd6');assert.equal(ep.b[C.parse('d5')],'');
  const promo=new C.Game('8/P6k/8/8/8/8/8/K7 w - - 0 1');assert.equal(promo.legal().filter(m=>m.promo).length,4);assert.equal(promo.play(promo.find('a7a8n')),'a8=N');
  const mate=new C.Game('rnbqkbnr/ppppp2p/5p2/6p1/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3');assert.equal(mate.play(mate.find('d1h5')),'Qh5#');assert.equal(mate.status(),'checkmate');
  assert.equal(new C.Game('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').status(),'stalemate');
  assert.equal(new C.Game('8/8/4k3/8/8/2B5/4K3/8 w - - 0 1').status(),'material');
  const rep=new C.Game('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
  for(const u of ['a1a2','e8d8','a2a1','d8e8','a1a2','e8d8','a2a1','d8e8'])rep.play(rep.find(u));
  assert.equal(rep.status(),'repetition');
  const knights=new C.Game('4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1');assert.equal(knights.san(knights.find('b1d2')),'Nbd2');
});

test('every level of the computer plays a legal move and the strong ones find a mate in one',async()=>{
  const start=new C.Game();
  for(const level of [1,2,3,4,5]){const m=await think(start,level);assert.ok(start.find(C.name(m.from)+C.name(m.to)),'level '+level);}
  const scholar=new C.Game('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
  for(const level of [3,4,5])assert.equal(san(scholar,await think(scholar,level)),'Qxf7#');
  const loose=new C.Game('4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1');assert.equal(san(loose,await think(loose,4)),'Rxd5');
});

test('Chess Orbit replaces the Neon Bay bot and rates games against the computer',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE,name TEXT NOT NULL,password TEXT NOT NULL,bio TEXT DEFAULT '',created INTEGER);
    CREATE TABLE members(chat_id TEXT,user_id TEXT,role TEXT DEFAULT 'member');CREATE TABLE sessions(id TEXT,user_id TEXT);CREATE TABLE messages(id TEXT PRIMARY KEY,chat_id TEXT,user_id TEXT,body TEXT);
    CREATE TABLE builtin_bots(key TEXT PRIMARY KEY,user_id TEXT NOT NULL);CREATE TABLE game_scores(bot_id TEXT,user_id TEXT,best INTEGER,updated INTEGER);`);
  const one=(q,...a)=>db.prepare(q).get(...a),all=(q,...a)=>db.prepare(q).all(...a),run=(q,...a)=>db.prepare(q).run(...a);
  let n=0;const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
  run("INSERT INTO users(id,username,name,password,created) VALUES('owner','cipherion','Cipherion','x',1),('u1','alice','Alice','x',1)");
  const bots=createBots({db,one,all,run,fail,now:()=>Date.now(),id:()=>'id'+(++n),clean:(v,m=4000)=>String(v??'').trim().slice(0,m),rate:()=>{},family:{},privacy:{},post:()=>{},edit:()=>{},remove:()=>{},broadcast:()=>{}});
  const neon=bots.createOwned('owner',{username:'neonbay_bot',name:'Неон-Бэй'});
  run("INSERT INTO builtin_bots VALUES('neonbay',?)",neon);run("INSERT INTO members(chat_id,user_id) VALUES('c1',?)",neon);run("INSERT INTO game_scores VALUES(?,'u1',10,1)",neon);
  const chess=createChessBot({db,one,all,run,now:()=>Date.now(),bots,ownerId:'owner'});
  assert.equal(bots.isBot(neon),false);assert.equal(one('SELECT name FROM users WHERE id=?',neon).name,'Удалённый бот');
  assert.equal(one("SELECT COUNT(*) n FROM builtin_bots WHERE key='neonbay'").n,0);assert.equal(one('SELECT COUNT(*) n FROM game_scores').n,0);
  assert.equal(one('SELECT COUNT(*) n FROM members WHERE user_id=?',neon).n,0);
  assert.deepEqual({name:chess.info().name,username:chess.info().username,menu:chess.info().menu},{name:'Chess Orbit',username:'chess_orbit',menu:{text:'Шахматы',url:'/miniapps/chess/index.html'}});
  // The bot is created once.
  assert.equal(createChessBot({db,one,all,run,now:()=>Date.now(),bots,ownerId:'owner'}).botId,chess.botId);
  assert.equal(nextRating(1000,5,1),1032);assert.equal(nextRating(1000,1,0),971);assert.equal(nextRating(1200,3,.5),1200);
  assert.equal(chess.record('u1',{result:'win',level:3}).rating,1024);
  assert.equal(chess.record('u1',{result:'nope'}),null);
  assert.match(chess.stats('u1'),/Побед: 1/);assert.match(chess.top(),/Alice — 1024 \(1\/0\/0\)/);
});
