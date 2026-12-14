// Векторы совместимости ключа истории (public/e2e.js): грант, резервная копия с паролем, перенос по QR.
// node android/tools/history-vectors.mjs > android/app/src/test/resources/history-web-vector.json
// node android/tools/history-vectors.mjs verify <file.json> — открывает то, что сделал нативный клиент.
import {readFileSync} from 'node:fs';
const {subtle}=globalThis.crypto,enc=new TextEncoder();
const b64=b=>Buffer.from(b instanceof ArrayBuffer?new Uint8Array(b):b).toString('base64'),unb64=t=>new Uint8Array(Buffer.from(t,'base64'));
const ECDH={name:'ECDH',namedCurve:'P-256'},random=n=>crypto.getRandomValues(new Uint8Array(n));
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const historyId=async raw=>hex(await subtle.digest('SHA-256',new Uint8Array([...enc.encode('cipherion-history-id-v1|'),...raw]))).slice(0,32);
const aes=raw=>subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
async function passwordKey(password,salt,iter){const base=await subtle.importKey('raw',enc.encode(String(password).normalize('NFKC')),'PBKDF2',false,['deriveKey']);
  return subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:iter},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function transferKey(privateKey,publicRaw,keyId){const peer=await subtle.importKey('raw',unb64(publicRaw),ECDH,false,[]);
  const bits=await subtle.deriveBits({name:'ECDH',public:peer},privateKey,256);const base=await subtle.importKey('raw',bits,'HKDF',false,['deriveKey']);
  return subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(32),info:enc.encode('cipherion-history-transfer-v1|'+keyId)},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function fingerprint(pub){const d=new Uint8Array(await subtle.digest('SHA-256',unb64(pub)));return [0,2,4,6].map(i=>String(((d[i]<<8)|d[i+1])%10000).padStart(4,'0')).join(' ');}
const password='пароль Ｃipherion 123',message='msg-0001';
if(process.argv[2]==='verify'){
  const v=JSON.parse(readFileSync(process.argv[3],'utf8'));const raw=unb64(v.raw);
  if(await historyId(raw)!==v.keyId)throw new Error('keyId mismatch');
  const content=new Uint8Array(await subtle.decrypt({name:'AES-GCM',iv:unb64(v.grant.iv),additionalData:enc.encode('cipherion-grant-v1|'+message)},await aes(raw),unb64(v.grant.k)));
  if(b64(content)!==v.contentKey)throw new Error('grant mismatch');
  const b=v.backup;const back=new Uint8Array(await subtle.decrypt({name:'AES-GCM',iv:unb64(b.iv),additionalData:enc.encode('cipherion-backup-v1|'+v.keyId)},await passwordKey(password,unb64(b.salt),b.iter),unb64(b.ct)));
  if(b64(back)!==v.raw)throw new Error('backup mismatch');
  const priv=await subtle.importKey('pkcs8',unb64(v.receiverPkcs8),ECDH,false,['deriveBits']);const t=v.transfer;
  const moved=new Uint8Array(await subtle.decrypt({name:'AES-GCM',iv:unb64(t.iv)},await transferKey(priv,t.eph,t.keyId),unb64(t.ct)));
  if(b64(moved)!==v.raw)throw new Error('transfer mismatch');
  if(await fingerprint(v.receiverPub)!==v.fingerprint)throw new Error('fingerprint mismatch');
  console.log('web opened native history: grant, backup, transfer');process.exit(0);
}
const raw=random(32),keyId=await historyId(raw),contentKey=random(32);
const giv=random(12),gk=await subtle.encrypt({name:'AES-GCM',iv:giv,additionalData:enc.encode('cipherion-grant-v1|'+message)},await aes(raw),contentKey);
const salt=random(16),biv=random(12),iter=100000;
const bct=await subtle.encrypt({name:'AES-GCM',iv:biv,additionalData:enc.encode('cipherion-backup-v1|'+keyId)},await passwordKey(password,salt,iter),raw);
const receiver=await subtle.generateKey(ECDH,true,['deriveBits']);const pub=b64(await subtle.exportKey('raw',receiver.publicKey));
const eph=await subtle.generateKey(ECDH,true,['deriveBits']),tiv=random(12);
const tct=await subtle.encrypt({name:'AES-GCM',iv:tiv},await transferKey(eph.privateKey,pub,keyId),raw);
console.log(JSON.stringify({password,message,raw:b64(raw),keyId,contentKey:b64(contentKey),grant:{iv:b64(giv),k:b64(gk)},
  backup:{v:1,salt:b64(salt),iv:b64(biv),ct:b64(bct),iter},receiverPub:pub,receiverPkcs8:b64(await subtle.exportKey('pkcs8',receiver.privateKey)),
  fingerprint:await fingerprint(pub),transfer:{keyId,eph:b64(await subtle.exportKey('raw',eph.publicKey)),iv:b64(tiv),ct:b64(tct)}},null,1));
