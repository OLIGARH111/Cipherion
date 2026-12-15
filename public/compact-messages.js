// Restores message pages the server sent packed (see server/compact-messages.js): every message gets
// back its default fields, its author object and its derived ids, exactly as the plain format has them.
export function unpackMessages(result){
  const meta=result&&typeof result==='object'&&!Array.isArray(result)?result.__cm:null;
  if(!meta)return result;
  const {d={},u={}}=meta;
  const unpack=row=>{
    if(!row||typeof row!=='object')return row;
    if(row._raw){const {_raw,...plain}=row;return plain;}
    const {_a,...rest}=row,m={...structuredClone(d),...rest};
    m.clientMessageId=m.client_id;m.serverMessageId=m.id;m.status='sent';m.author=structuredClone(u[_a||m.user_id]);
    return m;
  };
  if(Array.isArray(result.m))return result.m.map(unpack);
  const {__cm,...plain}=result;
  if(Array.isArray(plain.events))plain.events=plain.events.map(e=>e&&e.message?{...e,message:unpack(e.message)}:e);
  return plain;
}
