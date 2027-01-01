import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createStatistics} from '../server/statistics.js';

const hour=3600000;
function fixture(){
  const db=new DatabaseSync(':memory:');
  const one=(s,...p)=>db.prepare(s).get(...p),run=(s,...p)=>db.prepare(s).run(...p);
  const streams=new Map(),time=Date.UTC(2026,1,1,12);
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,username,name,created INTEGER,password);
    CREATE TABLE user_usernames(user_id,username);
    CREATE TABLE sessions(user_id,active INTEGER);
    CREATE TABLE chats(kind);
    CREATE TABLE vip_grants(user_id,starts,expires,revoked);
    CREATE TABLE blocked_accounts(user_id);
    CREATE TABLE messages(created INTEGER,body TEXT);
    INSERT INTO users VALUES('a','alice','Алиса',${time},'secret'),('b','bob','Bob',${time-200*hour},'secret');
    INSERT INTO sessions VALUES('b',${time-30*hour});
    INSERT INTO vip_grants VALUES('a',0,NULL,0),('a',0,NULL,0),('b',0,NULL,1),('b',0,${time},0);
    INSERT INTO chats VALUES('direct'),('channel'),('group'),('saved');
    INSERT INTO blocked_accounts VALUES('b');`);
  const init=()=>createStatistics({db,one,run,all:(s,...p)=>db.prepare(s).all(...p),streams,now:()=>time});
  return {db,init,time,streams,one};
}

test('statistics deduplicate presence, session activity and grants and limit user fields',()=>{
  const {db,init,time,streams,one}=fixture(),stats=init();
  streams.set('a',new Set([{},{}]));
  streams.set('b',new Set([{writableEnded:true}]));
  db.exec(`INSERT INTO sessions VALUES('a',${time}),('a',${time}); UPDATE sessions SET active=${time} WHERE user_id='a'; DELETE FROM sessions`);
  const result=stats.report(new URLSearchParams('q=али&period=24h'));
  assert.deepEqual(result.summary,{at:time,total:one('SELECT count(*) n FROM users').n,today:1,week:1,month:2,
    vip:1,blocked:1,cypher:0,messages:0,dau:1,wau:2,mau:2,direct:1,groups:1,channels:1,online:1});
  assert.deepEqual(result.rows,[{name:'Алиса',username:'alice',last:time,created:time,online:true,vip:1}]);
  assert.equal(result.points.length,24);
  assert.equal(result.points.at(-1).active,1);
  assert.equal(result.points.at(-2).active,null);
  assert.equal(stats.report(new URLSearchParams('q=@BOB')).rows[0].username,'bob');
  streams.clear();
  for(const period of ['7','30','90','all']){
    const out=stats.report(new URLSearchParams({order:'asc',period}));
    assert.equal(out.summary.online,0);
    assert.equal(out.rows[0].username,'bob');
    assert.equal(out.points.at(-1).total,2);
    if(period!=='all')assert.equal(out.points.length,Number(period));
  }
  assert.throws(()=>stats.report(new URLSearchParams('period=0')),RangeError);
  db.exec("DELETE FROM users WHERE id='a'");
  assert.equal(one("SELECT count(*) n FROM stat_activity WHERE uid='a'").n,0);
});

test('message backfill resumes without double counting sends or leaking bodies',()=>{
  const {db,init,time}=fixture();
  db.exec(`WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<600)
    INSERT INTO messages SELECT ${time},'private' FROM seq`);
  const stats=init();
  assert.equal(stats.backfill(),true);
  assert.equal(stats.report(new URLSearchParams()).summary.messages,null);
  db.exec(`DELETE FROM messages WHERE rowid IN (1,600); INSERT INTO messages VALUES(${time},'private')`);
  const resumed=init();
  assert.equal(resumed.backfill(),true);
  assert.equal(resumed.backfill(),false);
  const out=resumed.report(new URLSearchParams());
  assert.equal(out.summary.messages,601);
  assert.equal(out.points.at(-1).messages,601);
  assert.ok(!JSON.stringify(out).includes('private'));
});

test('statistics dialog uses the selected period, escapes names and aborts when replaced',async t=>{
  const {JSDOM}=await import('jsdom');
  const dom=new JSDOM('<dialog id="modal"></dialog>',{url:'https://cipherion.example',pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  for(const key of ['window','document','navigator','localStorage','sessionStorage','location','MutationObserver']){
    Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]});
  }
  globalThis.matchMedia=()=>({matches:true});
  dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  const {statisticsPage}=await import('../public/statistics.js');
  const {db,init}=fixture(),stats=init();
  db.exec("UPDATE users SET name='<img src=x>' WHERE id='b'");
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  let query,signal;
  globalThis.fetch=async(url,options)=>{
    query=new URL(url,location.href).searchParams;
    signal=options.signal;
    if(query.get('period')==='90')return new Promise(()=>{});
    return Response.json(stats.report(query));
  };
  statisticsPage(()=>{});
  await tick();
  const el=s=>document.querySelector(s);
  assert.equal(el('[data-count=total]').textContent,'2');
  assert.equal(el('tbody img'),null);
  assert.match(el('tbody').textContent,/<img src=x>/);
  el('[data-period="24h"]').click();
  await tick();
  assert.equal(query.get('period'),'24h');
  el('[data-chart=active]').click();
  assert.match(el('.st-warning').textContent,/История/);
  el('[data-chart=cypher]').click();
  assert.match(el('.st-warning').textContent,/История/);
  assert.equal(el('[data-count=cypher]').textContent,'0');
  el('#st-sort').click();
  await tick();
  assert.equal(query.get('order'),'asc');
  el('[data-period="90"]').click();
  el('#modal').replaceChildren();
  await tick();
  assert.equal(signal.aborted,true);
  db.close();
});

test('Cypher coverage starts independently and survives restart without mixing AI quotas',()=>{
  const {db,init,time,one}=fixture();
  db.exec(`CREATE TABLE stat_state(id INTEGER PRIMARY KEY,started INTEGER,pending INTEGER);
    INSERT INTO stat_state VALUES(1,${time-48*hour},0);
    CREATE TABLE ai_usage(user_id,day,n); INSERT INTO ai_usage VALUES('a','2026-01-30',42)`);
  const stats=init();
  stats.countCypher();
  stats.countCypher();
  assert.equal(one('SELECT count(*) n FROM stat_cypher').n,1);
  const reopened=init();
  for(const period of ['24h','7','30','90','all']){
    const result=reopened.report(new URLSearchParams({period}));
    assert.equal(result.cypherStarted,time);
    assert.equal(result.summary.cypher,2);
    assert.equal(result.points.at(-1).cypher,2);
    assert.equal(result.points.at(-2).cypher,null);
  }
  db.close();
});
