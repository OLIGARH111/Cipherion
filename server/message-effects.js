// Send effects: a full-screen animation the recipient sees once when the message first appears.
// Only the effect name is stored; it is plain metadata, like the message kind.
export const MESSAGE_EFFECTS=['confetti','hearts','fire','fireworks'];

export function createMessageEffects({db,all,fail}){
  const columns=all('PRAGMA table_info(messages)').map(c=>c.name);
  if(!columns.includes('effect'))db.exec('ALTER TABLE messages ADD COLUMN effect TEXT');
  // Validates the effect of a new message; returns the effect name or null.
  function accept(b,kind){
    if(b.effect===undefined||b.effect===null||b.effect==='')return null;
    if(!MESSAGE_EFFECTS.includes(b.effect))fail(400,'Неизвестный эффект сообщения');
    if(kind!=='text')fail(400,'Эффект можно добавить только к текстовому сообщению');
    return b.effect;
  }
  return {accept};
}
