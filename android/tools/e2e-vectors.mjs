// Тестовые векторы совместимости E2E: шифрует сообщение так же, как public/e2e.js (seal),
// для «нативного» устройства. Запуск: node android/tools/e2e-vectors.mjs > android/app/src/test/resources/e2e-web-vector.json
// С аргументом verify <file.json> проверяет конверт, созданный нативным клиентом (как decrypt в браузере).
import {readFileSync} from 'node:fs';
const {subtle}=globalThis.crypto,enc=new TextEncoder(),dec=new TextDecoder();
const b64=b=>Buffer.from(b instanceof ArrayBuffer?new Uint8Array(b):b).toString('base64'),unb64=t=>new Uint8Array(Buffer.from(t,'base64'));
const ECDH={name:'ECDH',namedCurve:'P-256'},ECDSA={name:'ECDSA',namedCurve:'P-256'},SIGN={name:'ECDSA',hash:'SHA-256'};
const random=n=>crypto.getRandomValues(new Uint8Array(n));
const signed=(chat,e)=>enc.encode(JSON.stringify(['cipherion-e2e-v1',chat,e.from,e.eph,e.iv,e.ct,e.keys]));
async function wrappingKey(privateKey,publicRaw,chat,deviceId){
  const peer=await subtle.importKey('raw',unb64(publicRaw),ECDH,false,[]);
  const bits=await subtle.deriveBits({name:'ECDH',public:peer},privateKey,256);
  const base=await subtle.importKey('raw',bits,'HKDF',false,['deriveKey']);
  return subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(32),info:enc.encode('cipherion-wrap-v1|'+chat+'|'+deviceId)},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
if(process.argv[2]==='verify'){
  const v=JSON.parse(readFileSync(process.argv[3],'utf8'));const r=v.envelope;
  // Как parseEnvelope на сервере: поля в фиксированном порядке.
  const e={v:1,from:r.from,eph:r.eph,iv:r.iv,ct:r.ct,keys:r.keys.map(k=>({d:k.d,iv:k.iv,k:k.k})),sig:r.sig};
  const key=await subtle.importKey('raw',unb64(v.senderEcdsa),ECDSA,false,['verify']);
  if(!await subtle.verify(SIGN,key,unb64(e.sig),signed(v.chat,e)))throw new Error('bad signature');
  const priv=await subtle.importKey('pkcs8',unb64(v.recipientEcdhPkcs8),ECDH,false,['deriveBits']);
  const slot=e.keys.find(k=>k.d===v.recipientDevice);
  const raw=await subtle.decrypt({name:'AES-GCM',iv:unb64(slot.iv)},await wrappingKey(priv,e.eph,v.chat,slot.d),unb64(slot.k));
  const content=await subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const plain=JSON.parse(dec.decode(await subtle.decrypt({name:'AES-GCM',iv:unb64(e.iv),additionalData:enc.encode('cipherion-e2e-v1|'+v.chat)},content,unb64(e.ct))));
  if(plain.b!==v.body)throw new Error('body mismatch');console.log('web opened native envelope:',plain.b);
  if(v.file){// Как sealedURL() в public/sealed-media.js.
    const fk=await subtle.importKey('raw',unb64(v.file.k),'AES-GCM',false,['decrypt']);
    const out=new Uint8Array(await subtle.decrypt({name:'AES-GCM',iv:unb64(v.file.iv),additionalData:enc.encode('cipherion-file-v1')},fk,unb64(v.file.data)));
    if(Buffer.compare(Buffer.from(out),Buffer.from(unb64(v.file.plain)))!==0)throw new Error('file mismatch');console.log('web opened native file:',out.length,'bytes');}
  process.exit(0);
}
const chat='3f1c2a7e-0b4d-4c55-9a1e-6d2f8b9c0a11',from='11111111-2222-3333-4444-555555555555',to='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const body='Привет из веба! 🔐 "кавычки" \\ и\nперенос';
const sender=await subtle.generateKey(ECDSA,true,['sign','verify']),recipient=await subtle.generateKey(ECDH,true,['deriveBits']);
const recipientRaw=b64(await subtle.exportKey('raw',recipient.publicKey));
const raw=random(32),iv=random(12);
const content=await subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
const ct=await subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('cipherion-e2e-v1|'+chat)},content,enc.encode(JSON.stringify({b:body,t:Date.now()})));
const eph=await subtle.generateKey(ECDH,true,['deriveBits']);
const wiv=random(12);const k=await subtle.encrypt({name:'AES-GCM',iv:wiv},await wrappingKey(eph.privateKey,recipientRaw,chat,to),raw);
const envelope={v:1,from,eph:b64(await subtle.exportKey('raw',eph.publicKey)),iv:b64(iv),ct:b64(ct),keys:[{d:to,iv:b64(wiv),k:b64(k)}]};
envelope.sig=b64(await subtle.sign(SIGN,sender.privateKey,signed(chat,envelope)));
console.log(JSON.stringify({chat,body,recipientDevice:to,recipientEcdhPkcs8:b64(await subtle.exportKey('pkcs8',recipient.privateKey)),senderEcdsa:b64(await subtle.exportKey('raw',sender.publicKey)),envelope},null,1));
