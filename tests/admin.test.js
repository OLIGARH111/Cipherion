import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createAdmin} from '../server/admin.js';

function fixture(withOwner=true){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE); INSERT INTO users VALUES('stranger-id','stranger');");
 if(withOwner)db.exec("INSERT INTO users VALUES('owner-id','serafim_mironov')");
 const init=()=>createAdmin({db,one:(s,...p)=>db.prepare(s).get(...p),run:(s,...p)=>db.prepare(s).run(...p),fail:(status,message)=>{throw Object.assign(Error(message),{status});},now:Date.now});
 return {db,init};
}
test('only the existing owner has admin access, including after username changes and restart',async()=>{
 const {db,init}=fixture();const prior=process.env.ADMIN_USER_IDS;
 try{
  process.env.ADMIN_USER_IDS='stranger-id';
  let admin=init();
  db.exec("INSERT INTO site_administrators VALUES('stranger-id',0)");
  assert.equal(admin.isAdmin('owner-id'),true);
  assert.equal(admin.isAdmin('stranger-id'),false);
  let access;
  await admin.route({path:'/api/admin/access',req:{method:'GET'},user:{id:'stranger-id'},json:v=>access=v});
  assert.deepEqual(access,{admin:false,claimAvailable:false});
  await assert.rejects(admin.route({path:'/api/admin/access',req:{method:'POST'},user:{id:'stranger-id',username:'serafim_mironov'},b:{code:'any'},json:()=>{}}),{status:403});
  db.exec("UPDATE users SET username='renamed_owner' WHERE id='owner-id'; UPDATE users SET username='serafim_mironov' WHERE id='stranger-id'");
  admin=init();
  assert.equal(admin.isAdmin('owner-id'),true);
  assert.equal(admin.isAdmin('stranger-id'),false);
  db.exec("DELETE FROM users WHERE id='owner-id'");
  assert.equal(admin.isAdmin('owner-id'),false);
 }finally{db.close();if(prior===undefined)delete process.env.ADMIN_USER_IDS;else process.env.ADMIN_USER_IDS=prior;}
});
test('missing owner fails closed and later registration cannot claim ownership',()=>{
 const {db,init}=fixture(false);
 try{const admin=init();assert.equal(admin.isAdmin('stranger-id'),false);db.exec("INSERT INTO users VALUES('new-id','serafim_mironov')");assert.equal(init().isAdmin('new-id'),false);}finally{db.close();}
});
function blockFixture(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE,name TEXT);");
 db.exec("INSERT INTO users VALUES('owner-id','serafim_mironov','Owner'),('alice-id','alice','Alice'),('bob-id','bob','Bob');");
 let seq=0;
 const admin=createAdmin({db,
  one:(s,...p)=>db.prepare(s).get(...p),
  all:(s,...p)=>db.prepare(s).all(...p),
  run:(s,...p)=>db.prepare(s).run(...p),
  fail:(status,message)=>{throw Object.assign(Error(message),{status});},
  now:Date.now,id:()=>'audit-'+(++seq),streams:db._streams=new Map()});
 return {db,admin};
}
const call=(admin,path,method,{user,b,q}={})=>new Promise((res,rej)=>{let out;const ok=admin.route({path,req:{method,url:path+(q?'?q='+encodeURIComponent(q):'')},b,user,json:v=>out=v});Promise.resolve(ok).then(handled=>res({handled,out})).catch(rej);});

test('admin can block and unblock an account, with owner and self protected',async()=>{
 const {db,admin}=blockFixture();
 const owner={id:'owner-id',username:'serafim_mironov'};
 // A live connection for Alice must be cut when she is blocked.
 let ended=false;db._streams.set('alice-id',[{end(){ended=true;}}]);
 assert.equal(admin.isBlocked('alice-id'),false);
 const blocked=await call(admin,'/api/admin/block','POST',{user:owner,b:{user:'@alice',reason:'spam'}});
 assert.equal(blocked.out.ok,true);
 assert.equal(admin.isBlocked('alice-id'),true);
 assert.equal(ended,true);
 assert.equal(admin.blockInfo('alice-id').reason,'spam');
 // Owner and self cannot be blocked.
 await assert.rejects(call(admin,'/api/admin/block','POST',{user:owner,b:{user:'serafim_mironov'}}),{status:400});
 await assert.rejects(call(admin,'/api/admin/block','POST',{user:owner,b:{user:'owner-id'}}),{status:400});
 await assert.rejects(call(admin,'/api/admin/block','POST',{user:owner,b:{user:'ghost'}}),{status:404});
 // Non-admin is refused.
 await assert.rejects(call(admin,'/api/admin/block','POST',{user:{id:'bob-id'},b:{user:'alice'}}),{status:403});
 await assert.rejects(call(admin,'/api/admin/users','GET',{user:{id:'bob-id'}}),{status:403});
 // Search marks blocked status and the owner.
 const list=await call(admin,'/api/admin/users','GET',{user:owner});
 const alice=list.out.find(u=>u.id==='alice-id'),ownerRow=list.out.find(u=>u.id==='owner-id');
 assert.equal(alice.blocked,true);assert.equal(ownerRow.owner,true);
 // Unblock restores access.
 const un=await call(admin,'/api/admin/unblock','POST',{user:owner,b:{user:'alice-id'}});
 assert.equal(un.out.ok,true);
 assert.equal(admin.isBlocked('alice-id'),false);
 db.close();
});
