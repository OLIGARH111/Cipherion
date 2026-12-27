import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseAudioMeta,isMusicMessage,isAudioType,formatDuration,fileTitle} from '../public/music-meta.js';
import {validateUpload} from '../server/storage.js';
import {isAudioMedia} from '../server/music.js';

function id3(title,artist){
  const frames=[];
  const text=(id,value)=>{
    const body=Buffer.concat([Buffer.from([3]),Buffer.from(value,'utf8')]);
    const head=Buffer.alloc(10);head.write(id,0);head.writeUInt32BE(body.length,4);frames.push(head,body);
  };
  text('TIT2',title);text('TPE1',artist);
  const payload=Buffer.concat(frames);
  const header=Buffer.alloc(10);header.write('ID3');header[3]=3;header[4]=0;
  header[6]=(payload.length>>21)&0x7f;header[7]=(payload.length>>14)&0x7f;header[8]=(payload.length>>7)&0x7f;header[9]=payload.length&0x7f;
  return Buffer.concat([header,payload,Buffer.from([0xff,0xfb,0x90,0x00])]);
}
function wav(){
  const samples=800,data=Buffer.alloc(samples*2);
  const buf=Buffer.alloc(44+data.length);
  buf.write('RIFF',0);buf.writeUInt32LE(36+data.length,4);buf.write('WAVE',8);buf.write('fmt ',12);
  buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);buf.writeUInt32LE(8000,24);buf.writeUInt32LE(16000,28);buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);
  buf.write('data',36);buf.writeUInt32LE(data.length,40);data.copy(buf,44);return buf;
}

test('audio metadata prefers tags and falls back to the file name',()=>{
  const tagged=parseAudioMeta(id3('Night Drive','Cipher'),'song.mp3');
  assert.equal(tagged.title,'Night Drive');assert.equal(tagged.artist,'Cipher');
  const plain=parseAudioMeta(wav(),'Holiday Mix.wav');
  assert.equal(plain.title,'Holiday Mix');assert.equal(plain.artist,'');
  assert.equal(fileTitle('folder/Track Name.m4a'),'Track Name');
  assert.equal(formatDuration(75),'1:15');
  assert.equal(isAudioType('audio/mpeg','x.bin'),true);
  assert.equal(isAudioType('application/octet-stream','voice.ogg'),true);
  assert.equal(isMusicMessage({kind:'file',media:{type:'audio/mpeg',name:'a.mp3'}}),true);
  assert.equal(isMusicMessage({kind:'voice',media:{type:'audio/webm',name:'voice.webm'}}),false);
  assert.equal(isMusicMessage({kind:'file',media:{type:'application/pdf',name:'a.pdf'}}),false);
});

test('common chat audio types pass upload checks',()=>{
  validateUpload(id3('A','B'),'audio/mpeg','a.mp3');
  validateUpload(wav(),'audio/wav','a.wav');
  const m4a=Buffer.alloc(32);m4a.write('ftyp',4);validateUpload(m4a,'audio/mp4','a.m4a');validateUpload(m4a,'audio/x-m4a','a.m4a');
  assert.equal(isAudioMedia({type:'audio/mp4',name:'a.m4a'}),true);
  assert.equal(isAudioMedia({type:'application/pdf',name:'a.pdf'}),false);
});

let server,base,dir;
before(async()=>{dir=await mkdtemp(join(tmpdir(),'cipherion-music-'));server=spawn(process.execPath,['server/index.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});base=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Server startup timed out')),10000);server.stdout.on('data',chunk=>{const match=chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timeout);resolve(match[0]);}});server.once('exit',code=>reject(new Error('Server exit '+code)));});});
after(async()=>{server?.kill();await new Promise(resolve=>server?.exitCode!==null?resolve():server.once('exit',resolve));await rm(dir,{recursive:true,force:true});});
async function request(path,cookie,method='GET',data){const response=await fetch(base+'/api'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data)});return{status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
const account=username=>request('/auth',null,'POST',{register:true,username,name:username,password:'test-password-12345'});
async function upload(cookie,body,type,name){const response=await fetch(base+'/api/media',{method:'POST',headers:{Cookie:cookie,'Content-Type':type,'X-File-Name':encodeURIComponent(name)},body});return{status:response.status,data:await response.json()};}

test('profile music stores tracks, respects privacy and grants playback to viewers',async()=>{
  const a=await account('musica'),b=await account('musicb'),c=await account('musicc');
  const song=await upload(a.cookie,id3('Skyline','Ada'),'audio/mpeg','skyline.mp3');assert.equal(song.status,201);
  const other=await upload(b.cookie,wav(),'audio/wav','other.wav');assert.equal(other.status,201);
  assert.equal((await request('/profile/music',a.cookie,'POST',{media:other.data.id,title:'Nope'})).status,403);
  const added=await request('/profile/music',a.cookie,'POST',{media:song.data.id,title:'Skyline',artist:'Ada',duration:12});
  assert.equal(added.status,201);assert.equal(added.data.title,'Skyline');
  const second=await upload(a.cookie,wav(),'application/octet-stream','beat.wav');assert.equal(second.status,201);assert.equal(second.data.type,'audio/wav');
  const added2=await request('/profile/music',a.cookie,'POST',{media:second.data.id,title:'Beat',artist:'Ada'});assert.equal(added2.status,201);
  const mine=(await request('/profile/music',a.cookie)).data;assert.equal(mine.tracks.length,2);assert.equal(mine.own,true);
  assert.equal((await fetch(base+'/api/media/'+song.data.id,{headers:{Cookie:c.cookie}})).status,200);
  const seen=(await request('/profile/music?user='+a.data.user.id,c.cookie)).data;assert.equal(seen.tracks.length,2);assert.equal(seen.own,false);
  const privacy=(await request('/privacy',a.cookie)).data;privacy.rules.music={audience:'nobody',allow:[],deny:[]};
  assert.equal((await request('/privacy',a.cookie,'PATCH',privacy)).status,200);
  assert.equal((await request('/profile/music?user='+a.data.user.id,c.cookie)).data.tracks.length,0);
  assert.equal((await fetch(base+'/api/media/'+song.data.id,{headers:{Cookie:c.cookie}})).status,403);
  assert.equal((await request('/profile/music?user='+a.data.user.id,a.cookie)).data.tracks.length,2);
  const order=[added2.data.id,added.data.id];
  assert.equal((await request('/profile/music',a.cookie,'PATCH',{order})).status,200);
  assert.deepEqual((await request('/profile/music',a.cookie)).data.tracks.map(t=>t.id),order);
  assert.equal((await request('/profile/music/'+added.data.id,b.cookie,'DELETE',{})).status,404);
  assert.equal((await request('/profile/music/'+added.data.id,a.cookie,'DELETE',{})).status,200);
  assert.equal((await request('/profile/music',a.cookie)).data.tracks.length,1);
  const chat=(await request('/chats',a.cookie,'POST',{users:[b.data.user.id]})).data;
  await request(`/chats/${chat.id}/messages`,a.cookie,'POST',{kind:'file',media:song.data.id});
  const library=(await request('/profile/music/library',b.cookie)).data;assert.ok(library.some(f=>f.id===song.data.id));
  assert.equal((await request('/profile/music',b.cookie,'POST',{media:song.data.id,title:'Skyline',artist:'Ada'})).status,201);
});
