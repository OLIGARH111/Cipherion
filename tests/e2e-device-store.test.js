import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

function fakeIndexedDB(seed=null){
  const stores=new Map();
  const db={
    objectStoreNames:{contains:n=>stores.has(n)},
    createObjectStore:name=>stores.set(name,new Map()),
    transaction:name=>{
      const data=stores.get(name);
      const tx={objectStore:()=>({
        get:k=>({result:data.get(k)}),
        put:v=>{data.set(v.user,v);return {};},
        delete:k=>{data.delete(k);return {};}
      })};
      setTimeout(()=>tx.oncomplete?.());
      return tx;
    }
  };
  return {
    stores,
    open:()=>{
      const r={result:db};
      setTimeout(()=>{
        if(!stores.size)r.onupgradeneeded?.();
        if(seed&&!stores.get('devices')?.size){
          if(!stores.has('devices'))db.createObjectStore('devices');
          if(!stores.has('history'))db.createObjectStore('history');
          stores.get('devices').set(seed.user,seed);
        }
        r.onsuccess?.();
      });
      return r;
    }
  };
}

async function withServer(fn){
  const dir=await mkdtemp(join(tmpdir(),'cipherion-e2e-store-'));
  const server=spawn(process.execPath,['server/index.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
  try{
    const base=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('startup timeout')),10000);server.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(t);resolve(m[0]);}});server.once('exit',c=>reject(Error('exit '+c)));});
    await fn(base);
  }finally{
    if(server.exitCode===null){const exited=new Promise(r=>server.once('exit',r));server.kill();await exited;}
    await rm(dir,{recursive:true,force:true});
  }
}

test('unreadable device keys are not replaced, and missing keys are not reported as another device',async()=>{
  await withServer(async base=>{
    const nativeFetch=globalThis.fetch;
    const raw=async(path,cookie,method='GET',data)=>{
      const r=await nativeFetch(base+'/api'+path,{method,headers:{Cookie:cookie||'','Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
      return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
    };
    const register=async u=>{const r=await raw('/auth',null,'POST',{register:true,username:u,password:'password-testing-123'});return {id:r.data.user.id,cookie:r.cookie};};
    const alice=await register('storealice'), bob=await register('storebobby');
    let current=null;
    globalThis.fetch=(path,options={})=>nativeFetch(base+path,{...options,signal:undefined,headers:{...options.headers,Cookie:current||''}});
    try{
      const aliceDb=fakeIndexedDB();
      globalThis.indexedDB=aliceDb;
      current=alice.cookie;
      const aliceMod=await import('../public/e2e.js?store-alice');
      await aliceMod.ensureDevice(alice.id);
      const bobDb=fakeIndexedDB();
      globalThis.indexedDB=bobDb;
      current=bob.cookie;
      const bobMod=await import('../public/e2e.js?store-bob');
      await bobMod.ensureDevice(bob.id);
      const chat=(await raw('/chats',alice.cookie,'POST',{users:[bob.id]})).data.id;
      current=alice.cookie;
      globalThis.indexedDB=aliceDb;
      const envelope=await aliceMod.seal(alice.id,chat,'своё сообщение');
      const sent=(await raw(`/chats/${chat}/messages`,alice.cookie,'POST',{e2e:envelope,emoji:[]})).data;
      current=bob.cookie;
      globalThis.indexedDB=bobDb;
      const opened=await bobMod.open(bob.id,{...sent});
      assert.equal(opened.body,'своё сообщение');
      assert.equal(opened.e2eState,'ok');

      // A stored record whose CryptoKey objects did not come back must not mint a second device.
      const brokenDb=fakeIndexedDB({user:bob.id,ecdhRaw:'AAAA',ecdsaRaw:'BBBB',id:'dead'});
      globalThis.indexedDB=brokenDb;
      const brokenMod=await import('../public/e2e.js?store-broken');
      await assert.rejects(()=>brokenMod.ensureDevice(bob.id),/unreadable/);
      const locked=await brokenMod.open(bob.id,{...sent,id:sent.id,chat_id:chat,user_id:alice.id});
      assert.equal(locked.e2eState,'unavailable');
      assert.equal(locked.body,brokenMod.notices.unavailable);

      // A brand-new IndexedDB, as on an iPhone Home Screen app that did not inherit Safari keys.
      const freshDb=fakeIndexedDB();
      globalThis.indexedDB=freshDb;
      const freshMod=await import('../public/e2e.js?store-fresh');
      await freshMod.ensureDevice(bob.id);
      const foreign=await freshMod.open(bob.id,{...sent,id:sent.id,chat_id:chat,user_id:alice.id});
      assert.equal(foreign.e2eState,'locked');
      assert.equal(foreign.body,freshMod.notices.locked);
    }finally{
      globalThis.fetch=nativeFetch;
    }
  });
});
