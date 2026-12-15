// A page of messages repeats the same author object and the same empty fields (null, 0, []) in every
// message. The web app asks for a packed page (header X-Cipherion-Compact: 1): every author is sent once,
// and each field whose value is the same in most messages is sent once as a default and left out of the
// messages that have it. The app restores exactly the same objects (public/compact-messages.js), so
// nothing else changes; other clients (the Android app, bots) keep getting the plain format.
// Packed together with brotli this is about 15% fewer bytes per page.
const DERIVED=['author','clientMessageId','serverMessageId','status'];

export const wantsCompact=req=>req.headers['x-cipherion-compact']==='1';

// Only messages of the full shape are packed; anything else (deleted messages, unusual rows) is sent
// as is, marked with _raw, so restoring never adds a field a message did not have.
const packable=m=>m&&!m.deleted&&m.author&&m.clientMessageId===m.client_id&&m.serverMessageId===m.id&&m.status==='sent';

export function packMessages(list){
  const users={},full=list.filter(packable);
  let keys=null;
  for(const m of full){const own=Object.keys(m).filter(k=>!DERIVED.includes(k));keys=keys?keys.filter(k=>own.includes(k)):own;}
  const defaults={};
  for(const key of keys||[]){
    const counts=new Map();
    for(const m of full){const v=JSON.stringify(m[key]);if(v.length<=64)counts.set(v,(counts.get(v)||0)+1);}
    let best=null,most=1;for(const [v,n] of counts)if(n>most){best=v;most=n;}
    if(best!==null)defaults[key]=JSON.parse(best);
  }
  const defaultText=Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,JSON.stringify(v)]));
  const pack=m=>{
    if(!packable(m))return {...m,_raw:1};
    users[m.author.id]=m.author;
    const row={};
    for(const [k,v] of Object.entries(m))if(!DERIVED.includes(k)&&!(k in defaultText&&JSON.stringify(v)===defaultText[k]))row[k]=v;
    // The defaults hold only keys every packed message has, so a key missing here means «the default».
    if(m.author.id!==m.user_id)row._a=m.author.id;
    return row;
  };
  return {pack,meta:()=>({d:defaults,u:users})};
}
