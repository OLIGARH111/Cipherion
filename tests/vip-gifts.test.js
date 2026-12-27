import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {createVip} from '../server/vip.js';
import {createAdmin} from '../server/admin.js';

function setup(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT,name TEXT);
    INSERT INTO users VALUES('a','serafim_mironov','Owner'),('b','friend','Friend');
    CREATE TABLE chats(id TEXT PRIMARY KEY,kind TEXT,title TEXT,permissions TEXT,created INTEGER);
    CREATE TABLE members(chat_id TEXT,user_id TEXT,role TEXT);
    CREATE TABLE messages(id TEXT PRIMARY KEY,chat_id TEXT,user_id TEXT,kind TEXT,body TEXT,edited INTEGER,deleted INTEGER DEFAULT 0,created INTEGER);`);
  const one=(s,...p)=>db.prepare(s).get(...p),events=[];
  const deps={db,one,all:(s,...p)=>db.prepare(s).all(...p),run:(s,...p)=>db.prepare(s).run(...p),
    now:()=>1000,id:randomUUID,rate(){},fail(code,msg){throw Object.assign(new Error(msg),{code});}};
  const {isAdmin}=createAdmin(deps);
  const vip=createVip({...deps,isAdmin,broadcast:(...args)=>events.push(args),directPermissions:{},
    checkRecipient(){if(one('SELECT 1 FROM blocked_accounts'))deps.fail(403,'blocked');}});
  async function post(b={},uid='a',path='/api/admin/vip/gift',method='POST'){
    let result;
    await vip.route({path,req:{method},user:one('SELECT * FROM users WHERE id=?',uid),
      b:{username:'@Friend',days:30,...b},json:v=>{result=v;}});
    return result;
  }
  return {db,one,events,vip,post};
}

test('VIP gifts follow the original owner after a username change and extend the existing grant',async t=>{
  const {db,post,one,events,vip}=setup(t);
  db.exec("UPDATE users SET username='new_owner' WHERE id='a'; INSERT INTO users VALUES('c','serafim_mironov','Other')");
  await assert.rejects(post({},'c'),{code:403});
  await assert.rejects(post({sender:'a'},'b'),{code:403});
  assert.equal((await post()).expires,1000+30*86400000);
  assert.equal(vip.active('b'),true);
  const m=one('SELECT * FROM messages');
  assert.equal(m.user_id,'a');
  assert.equal(m.kind,'vip_gift');
  assert.match(m.body,/@new_owner подарил VIP/);
  assert.deepEqual(events,[[m.chat_id,'message',{chat:m.chat_id,id:m.id}]]);
  assert.equal((await post({username:'friend'})).expires,1000+60*86400000);
  assert.equal((await post({lifetime:true})).expires,null);
  await assert.rejects(post(),{code:409});
  assert.equal(one('SELECT count(*) n FROM chats').n,1);
  assert.equal(one('SELECT count(*) n FROM members').n,2);
  assert.equal(one('SELECT count(*) n FROM messages').n,3);
});

test('invalid, self, blocked and legacy requests cannot activate VIP',async t=>{
  const {post,db,vip,events}=setup(t);
  for(const b of [{username:'serafim_mironov'},{username:'missing'},{days:0},{days:1.2},{days:36501}])
    await assert.rejects(post(b));
  db.exec("INSERT INTO blocked_accounts(user_id,created) VALUES('b',1000)");
  await assert.rejects(post(),{code:403});
  for(const path of ['grant','promo','promos'])await assert.rejects(post({user:'b'},'a','/api/admin/vip/'+path),{code:405});
  assert.equal(await post({code:'ABCDEF'},'b','/api/vip/redeem'),undefined);
  assert.equal(vip.active('b'),false);
  assert.deepEqual(events,[]);
});

test('a failed message insert rolls back the gift, audit and direct chat',async t=>{
  const {db,post,one,events}=setup(t);
  db.exec("CREATE TRIGGER reject_msg BEFORE INSERT ON messages BEGIN SELECT RAISE(ABORT,'failed insert'); END");
  await assert.rejects(post(),/failed insert/);
  for(const table of ['vip_grants','vip_audit','chats','members','messages'])
    assert.equal(one('SELECT count(*) n FROM '+table).n,0);
  assert.deepEqual(events,[]);
});

test('editing or cancelling one gift preserves later gifts and referral days',async t=>{
  const {post,one,vip}=setup(t);
  const request=(method,b,uid='a')=>post(b,uid,undefined,method);
  await post({days:10});
  await post({days:5});
  vip.grant('b','b',3,'referral');
  const [second,first]=await request('GET');
  const end=()=>one('SELECT MAX(expires) n FROM vip_grants WHERE revoked=0').n;
  for(const method of ['GET','PATCH','DELETE'])await assert.rejects(request(method,{id:first.id},'b'),{code:403});
  await request('PATCH',{id:first.id,days:2});
  assert.equal(end(),1000+10*86400000);
  assert.match(one('SELECT body FROM messages ORDER BY created LIMIT 1').body,/на 2 дн/);
  await request('DELETE',{id:first.id});
  assert.equal(end(),1000+8*86400000);
  assert.match(one('SELECT body FROM messages ORDER BY created LIMIT 1').body,/отменён/);
  await assert.rejects(request('PATCH',{id:first.id,days:5}),{code:409});
  await request('DELETE',{id:second.id});
  assert.equal(end(),1000+3*86400000);
  assert.equal(vip.active('b'),true);
});

test('lifetime can be changed back to days and cancelled after message removal',async t=>{
  const {db,post,vip}=setup(t);
  const change=(method,b)=>post(b,'a',undefined,method);
  await post({lifetime:true});
  const [{id}]=await change('GET');
  await change('PATCH',{id,days:90});
  assert.equal((await change('GET'))[0].expires,1000+90*86400000);
  await change('PATCH',{id,lifetime:true});
  assert.equal((await change('GET'))[0].expires,null);
  db.exec('DELETE FROM messages');
  await change('DELETE',{id});
  assert.equal(vip.active('b'),false);
});
