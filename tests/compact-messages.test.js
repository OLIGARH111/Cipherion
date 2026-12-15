import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {packMessages} from '../server/compact-messages.js';
import {unpackMessages} from '../public/compact-messages.js';

let server,base,dir;
before(async()=>{dir=await mkdtemp(join(tmpdir(),'cipherion-compact-'));server=spawn(process.execPath,['server/index.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout')),10000);server.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0]);}});server.once('exit',code=>reject(Error('Server exit '+code)));});});
after(async()=>{server?.kill();if(server?.exitCode===null)await new Promise(r=>server.once('exit',r));await rm(dir,{recursive:true,force:true});});

const register=async username=>{const r=await fetch(base+'/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({register:true,username,password:'integration-password-123'})});return {cookie:r.headers.get('set-cookie').split(';')[0],user:(await r.json()).user};};
const call=(who,method,path,data)=>fetch(base+'/api'+path,{method,headers:{Cookie:who.cookie,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})}).then(r=>r.json());
const read=(who,path,compact)=>fetch(base+'/api'+path,{headers:{Cookie:who.cookie,...(compact?{'X-Cipherion-Compact':'1'}:{})}});

test('packed message pages and sync answers restore exactly the plain ones, and are smaller',async()=>{
 const a=await register('compact_a'),b=await register('compact_b');
 const chat=await call(a,'POST','/chats',{users:[b.user.id]});
 const sent=[];
 for(let i=0;i<30;i++)sent.push(await call(i%3?a:b,'POST','/chats/'+chat.id+'/messages',{body:'Сообщение номер '+i,clientId:randomUUID(),...(i===5?{reply:sent[2].id}:{})}));
 const media=await (await fetch(base+'/api/media',{method:'POST',headers:{Cookie:a.cookie,'Content-Type':'image/png','X-File-Name':'a.png'},body:await readFile('public/apple-touch-icon.png')})).json();
 await call(a,'POST','/chats/'+chat.id+'/messages',{kind:'photo',media:media.id,body:'',clientId:randomUUID()});
 await call(b,'POST','/reactions',{message:sent[1].id,emoji:'👍',reaction:'👍'});
 await call(a,'DELETE','/messages/'+sent[4].id,{});
 const plain=await (await read(a,'/chats/'+chat.id+'/messages')).json();
 const packedResponse=await read(a,'/chats/'+chat.id+'/messages',true),packedText=await packedResponse.clone().text(),packed=JSON.parse(packedText);
 assert.ok(packed.__cm&&Array.isArray(packed.m),'the web app gets a packed page');
 assert.ok(plain.some(m=>m.deleted)&&plain.some(m=>m.media)&&plain.some(m=>m.reply_id),'fixture covers deleted, media and reply messages');
 assert.deepEqual(unpackMessages(packed),plain);
 assert.ok(packedText.length<JSON.stringify(plain).length*0.75,'packed page must be much smaller before compression');
 const sync=await (await read(a,'/sync?after=0')).json(),packedSync=await (await read(a,'/sync?after=0',true)).json();
 assert.ok(packedSync.__cm);assert.deepEqual(unpackMessages(packedSync),sync);
});

test('packing never invents fields: unusual and deleted rows pass through untouched',()=>{
 const author={id:'u1',name:'A'};
 const full=i=>({id:'m'+i,client_id:'c'+i,user_id:'u1',body:'x'+i,edited:null,reactions:[],author,clientMessageId:'c'+i,serverMessageId:'m'+i,status:'sent'});
 const list=[full(1),full(2),{id:'m3',deleted:true,author,created:1},{...full(4),extra:null},{...full(5),author:{id:'u9',name:'Канал'}}];
 const packed=packMessages(list),rows=list.map(packed.pack);
 assert.deepEqual(unpackMessages({__cm:JSON.parse(JSON.stringify(packed.meta())),m:JSON.parse(JSON.stringify(rows))}),list);
 assert.equal(unpackMessages(list),list);assert.deepEqual(unpackMessages({events:[]}),{events:[]});
});
