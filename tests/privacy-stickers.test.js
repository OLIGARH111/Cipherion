import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scryptSync,randomUUID,randomBytes,createHash} from 'node:crypto';
import {database} from '../server/db.js';
import {totp} from '../server/security.js';
import {sanitizePNG} from '../server/stickers.js';
let server,base,dir,admin;
const password='integration-password-123';
before(async()=>{dir=await mkdtemp(join(tmpdir(),'cipherion-private-'));const db=database(dir);db.prepare('INSERT INTO users(id,username,name,password,created) VALUES(?,?,?,?,?)').run('test-admin','serafim_mironov','Admin','salt:'+scryptSync(password,'salt',64).toString('hex'),Date.now());db.close();server=spawn(process.execPath,['server/index.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1',ADMIN_USER_IDS:'test-admin'},stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout')),10000);server.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0]);}});server.once('exit',code=>reject(Error('Server exit '+code)));});admin=(await request('/auth',null,'POST',{username:'serafim_mironov',password})).cookie;});
after(async()=>{server?.kill();if(server?.exitCode===null)await new Promise(r=>server.once('exit',r));await rm(dir,{recursive:true,force:true});});
async function request(path,cookie,method='GET',data){const r=await fetch(base+'/api'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
const account=async username=>request('/auth',null,'POST',{register:true,username,password});
async function setRule(cookie,field,audience,allow=[],deny=[]){const p=(await request('/privacy',cookie)).data;p.rules[field]={audience,allow,deny};const r=await request('/privacy',cookie,'PATCH',p);assert.equal(r.status,200);return r.data;}
async function png(cookie){const bytes=await readFile('public/apple-touch-icon.png');assert.ok(sanitizePNG(bytes));const r=await fetch(base+'/api/media',{method:'POST',headers:{Cookie:cookie,'Content-Type':'image/png','X-File-Name':'test.png'},body:bytes});return (await r.json()).id;}
test('server redacts profiles and image routes, exceptions override defaults, revisions prevent lost updates',async()=>{const a=await account('private_a'),b=await account('private_b'),c=await account('private_c');const image=await png(a.cookie);await request('/me',a.cookie,'PATCH',{bio:'SECRET',avatar:image});await request('/privacy/profile',a.cookie,'PATCH',{phone:'+79990000000'});await setRule(a.cookie,'phone','nobody',[b.data.user.id]);await setRule(a.cookie,'bio','nobody');await setRule(a.cookie,'avatar','nobody');assert.equal((await request('/profile?user='+a.data.user.id,b.cookie)).data.phone,'+79990000000');const profile=(await request('/profile?user='+a.data.user.id,c.cookie)).data;assert.equal(profile.phone,undefined);assert.equal(profile.bio,'');assert.equal(profile.avatar,'');assert.equal((await fetch(base+'/api/media/'+image,{headers:{Cookie:c.cookie}})).status,403);await setRule(a.cookie,'phone','everyone',[b.data.user.id],[b.data.user.id]);assert.equal((await request('/profile?user='+a.data.user.id,b.cookie)).data.phone,undefined);const stale=(await request('/privacy',a.cookie)).data;await setRule(a.cookie,'activity','nobody');assert.equal((await request('/privacy',a.cookie,'PATCH',stale)).status,409);const again=await request('/auth',null,'POST',{username:'private_a',password});assert.equal((await request('/privacy',again.cookie)).data.rules.activity.audience,'nobody');assert.equal((await request('/users?q=private_a',c.cookie)).data[0].bio,'');});
test('message, call, group invitation and read receipt rules cannot be bypassed',async()=>{const a=await account('rules_a'),b=await account('rules_b');const chat=(await request('/chats',a.cookie,'POST',{users:[b.data.user.id]})).data;await setRule(b.cookie,'calls','nobody');assert.equal((await request('/calls',a.cookie,'POST',{chat:chat.id})).status,403);await setRule(b.cookie,'messages','nobody');assert.equal((await request('/chats/'+chat.id+'/messages',a.cookie,'POST',{body:'blocked'})).status,403);await setRule(b.cookie,'groups','nobody');assert.equal((await request('/chats',a.cookie,'POST',{kind:'group',users:[b.data.user.id]})).status,403);await setRule(b.cookie,'messages','everyone');await request('/blocks',b.cookie,'POST',{target:a.data.user.id});assert.equal((await request('/chats/'+chat.id+'/messages',a.cookie,'POST',{body:'blocked'})).status,403);await request('/blocks',b.cookie,'DELETE',{target:a.data.user.id});const p=(await request('/privacy',b.cookie)).data;p.readDirect=false;await request('/privacy',b.cookie,'PATCH',p);await request('/chats/'+chat.id+'/messages',a.cookie,'POST',{body:'test'});await request('/chats/'+chat.id+'/read',b.cookie,'POST',{});assert.equal((await request('/chats',a.cookie)).data[0].members.find(m=>m.user_id===b.data.user.id).read_at,0);await setRule(b.cookie,'calls','everyone');await setRule(b.cookie,'p2p','nobody');assert.equal((await request('/calls',a.cookie,'POST',{chat:chat.id})).status,503);});
test('2FA prevents password-only login, recovery is single-use, remote sessions are revoked',async()=>{const a=await account('factor_a');const setup=await request('/security/2fa/setup',a.cookie,'POST',{password});assert.equal(setup.status,200);const confirmed=await request('/security/2fa/confirm',a.cookie,'POST',{password,code:totp(setup.data.secret)});assert.equal(confirmed.data.codes.length,10);assert.equal((await request('/auth',null,'POST',{username:'factor_a',password})).status,401);const remote=await request('/auth',null,'POST',{username:'factor_a',password,code:confirmed.data.codes[0]});assert.equal(remote.status,200);assert.equal((await request('/auth',null,'POST',{username:'factor_a',password,code:confirmed.data.codes[0]})).status,401);assert.equal((await request('/sessions',a.cookie,'DELETE',{id:'all'})).status,403);assert.equal((await request('/me',remote.cookie)).status,200);const db=database(dir);try{db.prepare('UPDATE sessions SET created=? WHERE id=?').run(Date.now()-25*3600000,createHash('sha256').update(a.cookie.split('=')[1]).digest('hex'));}finally{db.close();}assert.equal((await request('/sessions',a.cookie,'DELETE',{id:'all'})).status,200);assert.equal((await request('/me',remote.cookie)).status,401);assert.equal((await request('/me',a.cookie)).status,200);});
async function give(username){
 const response=await request('/admin/vip/gift',admin,'POST',{username,days:30});
 assert.equal(response.status,200,JSON.stringify(response.data));
 return (await request('/admin/vip/gift',admin)).data.find(g=>g.username===username&&!g.revoked).id;
}
async function cancelGift(id){
 assert.equal((await request('/admin/vip/gift',admin,'DELETE',{id})).status,200);
}
test('VIP is privileged, expires and gifts are audited',async()=>{
 const a=await account('vip_a');
 assert.equal((await request('/vip',a.cookie,'POST',{active:true})).status,403);
 assert.equal((await request('/admin/vip/gift',a.cookie,'POST',{username:'vip_a',days:30})).status,403);
 const gift=await give('vip_a');
 assert.equal((await request('/vip',a.cookie)).data.active,true);
 await cancelGift(gift);
 assert.equal((await request('/vip',a.cookie)).data.active,false);
 await give('vip_a');
 const db=database(dir);db.prepare('UPDATE vip_grants SET expires=1 WHERE user_id=?').run(a.data.user.id);db.close();assert.equal((await request('/vip',a.cookie)).data.active,false);assert.ok((await request('/admin/vip',admin)).data.audit.length>=3);});
test('sticker and inline emoji persist across accounts; file validation and ownership are enforced',async()=>{const a=await account('studio_a'),b=await account('studio_b');const pack=(await request('/packs',a.cookie,'POST',{title:'My stickers'})).data;const media=await png(a.cookie);const sticker=(await request('/packs/'+pack.id+'/items',a.cookie,'POST',{media,label:'смешно'})).data;assert.ok(sticker.id);assert.equal((await request('/packs/'+pack.id,b.cookie)).status,404);await request('/packs/'+pack.id,a.cookie,'PATCH',{visibility:'public'});assert.equal((await request('/packs/'+pack.id+'/install',b.cookie,'POST',{})).status,200);assert.equal((await request('/packs/'+pack.id,b.cookie,'PATCH',{title:'hijack'})).status,403);const chat=(await request('/chats',a.cookie,'POST',{users:[b.data.user.id]})).data;await request('/stickers/send',b.cookie,'POST',{chat:chat.id,sticker:sticker.id});assert.equal((await request('/chats/'+chat.id+'/messages',a.cookie)).data.at(-1).kind,'sticker');await request('/stickers/favorites',b.cookie,'POST',{id:sticker.id});const remote=await request('/auth',null,'POST',{username:'studio_b',password});assert.equal((await request('/stickers/favorites',remote.cookie)).data[0].id,sticker.id);assert.equal((await fetch(base+'/api/stickers/'+sticker.id+'/file',{headers:{Cookie:b.cookie}})).status,200);const emojiPack=(await request('/packs',a.cookie,'POST',{title:'Emoji',kind:'emoji'})).data;const emoji=(await request('/packs/'+emojiPack.id+'/items',a.cookie,'POST',{media})).data;await request('/packs/'+emojiPack.id,a.cookie,'PATCH',{visibility:'public'});const text='Hello :ce['+emoji.id+']';const message=await request('/chats/'+chat.id+'/messages',a.cookie,'POST',{body:text});assert.equal(message.status,201);assert.equal((await request('/reactions',b.cookie,'POST',{message:message.data.id,emoji:':ce['+emoji.id+']'})).status,200);assert.equal((await request('/chats/'+chat.id+'/messages',remote.cookie)).data.at(-1).body,text);assert.equal((await request('/chats/'+chat.id+'/messages',b.cookie,'POST',{body:':ce[missing]'})).status,404);assert.throws(()=>sanitizePNG(Buffer.from('<svg onload="evil()"/>')));const bytes=await readFile('public/apple-touch-icon.png');bytes[30]^=1;assert.throws(()=>sanitizePNG(bytes));});
test('PWA icons and manifest are served with the right types and no stale mutable caching',async()=>{const r=await fetch(base+'/manifest.webmanifest');assert.match(r.headers.get('content-type'),/manifest/);const manifest=await r.json();assert.equal(manifest.display,'standalone');for(const icon of manifest.icons){const response=await fetch(base+icon.src);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png');assert.match(response.headers.get('cache-control'),/immutable/);}const icon=await fetch(base+'/apple-touch-icon.png?v=test');assert.equal(icon.status,200);assert.equal(icon.headers.get('cache-control'),'no-cache');});

async function reviewAccount(username){
 const db=database(dir),uid=randomUUID(),token=randomBytes(32).toString('hex'),now=Date.now();try{db.prepare('INSERT INTO users(id,username,name,password,created) VALUES(?,?,?,?,?)').run(uid,username,username,'salt:'+scryptSync(password,'salt',64).toString('hex'),now);db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(createHash('sha256').update(token).digest('hex'),uid,'Review fixture',now,now,now+3600000);}finally{db.close();}return {data:{user:{id:uid}},cookie:'session='+token};
}

test('profile updates keep VIP state and do not truncate an existing bio after expiry',async()=>{
 const a=await reviewAccount('review_profile');const gift=await give('review_profile');
 const bio='A'.repeat(450);const saved=await request('/me',a.cookie,'PATCH',{bio});assert.equal(saved.data.user.vip,true);assert.equal(saved.data.user.bio,bio);
 await cancelGift(gift);const renamed=await request('/me',a.cookie,'PATCH',{name:'New name'});assert.equal(renamed.data.user.vip,false);assert.equal(renamed.data.user.bio,bio);
});

test('invalid sticker pack edits do not publish or partially update the pack',async()=>{
 const a=await reviewAccount('review_pack'),b=await reviewAccount('review_reader');const p=(await request('/packs',a.cookie,'POST',{title:'Private original'})).data;
 const bad=await request('/packs/'+p.id,a.cookie,'PATCH',{title:'Should not save',visibility:'public',order:['missing']});assert.equal(bad.status,400);
 const unchanged=(await request('/packs/'+p.id,a.cookie)).data;assert.equal(unchanged.title,'Private original');assert.equal(unchanged.visibility,'private');assert.equal((await request('/packs/'+p.id,b.cookie)).status,404);
 assert.equal((await request('/packs/'+p.id,a.cookie,'PATCH',{visibility:'invalid'})).status,400);
});

test('family media restrictions cover stickers, forwards, inline emoji, reactions and file access',async()=>{
 const parent=await reviewAccount('review_parent');const child=await request('/auth',null,'POST',{register:true,username:'review_child',password,child:true,birth:'2014-01-01'});
 await request('/family/link',parent.cookie,'POST',{code:child.data.familyCode,consent:true});await request('/family/rules',parent.cookie,'PATCH',{child:child.data.user.id,nightStart:0,nightEnd:0,media:false});
 const chat=(await request('/chats',parent.cookie,'POST',{users:[child.data.user.id]})).data;
 assert.equal((await request('/stickers/send',parent.cookie,'POST',{chat:chat.id,sticker:'builtin-0-0'})).status,403);
 const pack=(await request('/packs',parent.cookie,'POST',{title:'Restricted emoji',kind:'emoji'})).data;const media=await png(parent.cookie);const emoji=(await request('/packs/'+pack.id+'/items',parent.cookie,'POST',{media})).data;
 assert.equal((await request('/chats/'+chat.id+'/messages',parent.cookie,'POST',{body:':ce['+emoji.id+']'})).status,403);
 const message=(await request('/chats/'+chat.id+'/messages',parent.cookie,'POST',{body:'Hello'})).data;
 assert.equal((await request('/reactions',parent.cookie,'POST',{message:message.id,emoji:':ce['+emoji.id+']'})).status,403);
 const other=await reviewAccount('review_other');const source=(await request('/chats',parent.cookie,'POST',{users:[other.data.user.id]})).data;const sticker=(await request('/stickers/send',parent.cookie,'POST',{chat:source.id,sticker:'builtin-0-0'})).data;
 assert.equal((await request('/messages/'+sticker.id+'/forward',parent.cookie,'POST',{chat:chat.id})).status,403);
 assert.equal((await fetch(base+'/api/stickers/builtin-0-0/file',{headers:{Cookie:child.cookie}})).status,403);
});


test('VIP badge selection is shared in chat lists, messages, search and profiles; rejected profile edits are atomic',async()=>{
 const a=await reviewAccount('badge_author'),b=await reviewAccount('badge_reader');
 const chat=(await request('/chats',a.cookie,'POST',{users:[b.data.user.id]})).data;
 assert.equal((await request('/profile',a.cookie,'PATCH',{badge:'💎'})).status,403);
 const gift=await give('badge_author');
 assert.equal((await request('/profile/details',a.cookie,'PATCH',{name:'Badge author',bio:'New bio',badge:'💎'})).status,200);
 const profile=(await request('/profile?user='+a.data.user.id,b.cookie)).data;
 assert.equal(profile.vip,true);assert.equal(profile.vipBadge,'💎');assert.equal(profile.name,'Badge author');
 assert.equal((await request('/users?q=badge_author',b.cookie)).data[0].vipBadge,'💎');
 assert.equal((await request('/chats',b.cookie)).data[0].members.find(m=>m.user_id===a.data.user.id).vipBadge,'💎');
 await request('/chats/'+chat.id+'/messages',a.cookie,'POST',{body:'Hello'});
 assert.equal((await request('/chats/'+chat.id+'/messages',b.cookie)).data.at(-1).author.vipBadge,'💎');
 assert.equal((await request('/profile/details',a.cookie,'PATCH',{name:'Must not save',username:'x',badge:'👑'})).status,400);
 assert.equal((await request('/me',a.cookie)).data.user.name,'Badge author');
 assert.equal((await request('/profile',a.cookie,'PATCH',{badge:'<script>'})).status,400);
 const remote=await request('/auth',null,'POST',{username:'badge_author',password});
 assert.equal((await request('/me',remote.cookie)).data.user.vipBadge,'💎');
 await cancelGift(gift);
 const expired=(await request('/users?q=badge_author',b.cookie)).data[0];assert.equal(expired.vip,false);assert.equal(expired.vipBadge,null);
 assert.equal((await request('/profile/details',a.cookie,'PATCH',{badge:'👑'})).status,403);
 assert.equal((await request('/profile',a.cookie)).data.savedProfile.badge,'💎');
});
test('last seen time follows the activity privacy rule',async()=>{const a=await account('seen_owner'),b=await account('seen_viewer');let profile=(await request('/profile?user='+a.data.user.id,b.cookie)).data;assert.ok(profile.lastSeen>Date.now()-60000);assert.ok((await request('/users?q=seen_owner',b.cookie)).data[0].lastSeen);await setRule(a.cookie,'activity','nobody');profile=(await request('/profile?user='+a.data.user.id,b.cookie)).data;assert.equal(profile.lastSeen,undefined);assert.equal(profile.online,false);assert.equal((await request('/users?q=seen_owner',b.cookie)).data[0].lastSeen,undefined);await setRule(a.cookie,'activity','nobody',[b.data.user.id]);assert.ok((await request('/profile?user='+a.data.user.id,b.cookie)).data.lastSeen);});
test('last seen text shows minutes, hours and days',async()=>{globalThis.localStorage??={getItem:()=>null,setItem(){},removeItem(){}};const {lastSeenText}=await import('../public/ui.js');const now=Date.UTC(2026,9,10);assert.equal(lastSeenText({online:true}),'в сети');assert.equal(lastSeenText({}),'был(а) недавно');assert.equal(lastSeenText({lastSeen:now-20000},now),'был(а) только что');assert.equal(lastSeenText({lastSeen:now-5*60000},now),'был(а) 5 минут назад');assert.equal(lastSeenText({lastSeen:now-21*60000},now),'был(а) 21 минуту назад');assert.equal(lastSeenText({lastSeen:now-2*3600000},now),'был(а) 2 часа назад');assert.equal(lastSeenText({lastSeen:now-3*86400000},now),'был(а) 3 дня назад');assert.equal(lastSeenText({lastSeen:now-11*86400000},now),'был(а) 11 дней назад');});
test('only VIP members can publish stories',async()=>{const a=await account('story_vip');const post=()=>request('/stories',a.cookie,'POST',{kind:'text',caption:'hello',audience:'everyone'});const denied=await post();assert.equal(denied.status,403);assert.match(denied.data.error,/VIP/);const gift=await give('story_vip');assert.equal((await post()).status,201);await cancelGift(gift);assert.equal((await post()).status,403);assert.equal((await request('/stories',a.cookie)).status,200);});
