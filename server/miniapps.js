// Mini apps: web pages of bots that open inside Cipherion. The app gets signed launch data
// (initData) so its backend can trust who opened it, talks to Cipherion through a postMessage
// bridge (public/miniapps/sdk.js), can send data back to its bot and keep a small per-user storage.
//
// initData is signed by the server with Ed25519: anyone can check it with the public key from
// GET /api/miniapps/public-key, without knowing the bot token (Cipherion keeps only its hash).
import {generateKeyPairSync,createPrivateKey,createPublicKey,sign,verify,randomBytes} from 'node:crypto';

const MAX_DATA=4096,MAX_KEYS=1024,KEY=/^[A-Za-z0-9_-]{1,128}$/;
const b64url=buffer=>Buffer.from(buffer).toString('base64url');

// The string that is signed: every field except the signature, sorted, one key=value per line.
export function dataCheckString(params){
  return [...params.entries()].filter(([k])=>k!=='signature').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join('\n');
}
// Checks launch data with the server's public key (raw 32 bytes, base64url). Returns the parsed fields or null.
export function verifyInitData(initData,publicKey,{maxAge=86400,now=Date.now()}={}){
  let params;try{params=new URLSearchParams(String(initData||''));}catch{return null;}
  const signature=params.get('signature');if(!signature)return null;
  const key=createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:String(publicKey)},format:'jwk'});
  let ok=false;try{ok=verify(null,Buffer.from(dataCheckString(params)),key,Buffer.from(signature,'base64url'));}catch{}
  if(!ok)return null;
  const authDate=Number(params.get('auth_date'));if(!authDate||now/1000-authDate>maxAge)return null;
  const out=Object.fromEntries(params);for(const k of ['user','chat','receiver'])if(out[k]){try{out[k]=JSON.parse(out[k]);}catch{return null;}}
  return out;
}

export function createMiniApps({db,one,all,run,fail,now,clean,rate,bots,membership,vip=()=>false}){
  db.exec(`CREATE TABLE IF NOT EXISTS miniapp_keys(singleton INTEGER PRIMARY KEY CHECK(singleton=1),private_key TEXT NOT NULL,public_key TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS miniapp_queries(id TEXT PRIMARY KEY,bot_id TEXT NOT NULL,user_id TEXT NOT NULL,chat_id TEXT,button_text TEXT DEFAULT '',created INTEGER NOT NULL,answered INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS miniapp_storage(bot_id TEXT NOT NULL,user_id TEXT NOT NULL,key TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(bot_id,user_id,key));`);
  let keys=one('SELECT * FROM miniapp_keys WHERE singleton=1');
  if(!keys){
    const pair=generateKeyPairSync('ed25519');
    keys={private_key:pair.privateKey.export({format:'pem',type:'pkcs8'}),public_key:pair.publicKey.export({format:'jwk'}).x};
    run('INSERT OR IGNORE INTO miniapp_keys(singleton,private_key,public_key) VALUES(1,?,?)',keys.private_key,keys.public_key);
    keys=one('SELECT * FROM miniapp_keys WHERE singleton=1');
  }
  const privateKey=createPrivateKey(keys.private_key),publicKey=keys.public_key;

  const botRow=botId=>one('SELECT b.user_id,u.username,u.name FROM bots b JOIN users u ON u.id=b.user_id WHERE b.user_id=?',String(botId||''));
  // Where the app may be opened from: a web_app button under one of the bot's messages, or the bot's menu.
  function source(user,b){
    const bot=botRow(b.bot);if(!bot)fail(404,'Бот не найден');
    let chat=null,url=null,text='';
    if(b.message){
      const m=one('SELECT * FROM messages WHERE id=? AND deleted=0',String(b.message));
      if(!m||m.user_id!==bot.user_id)fail(404,'Сообщение не найдено');
      membership(m.chat_id,user.id);chat=one('SELECT * FROM chats WHERE id=?',m.chat_id);
      let markup=null;try{markup=JSON.parse(m.markup||'null');}catch{}
      const button=markup?.inline_keyboard?.flat().find(x=>x.web_app&&x.web_app.url===String(b.url||''));
      if(!button)fail(400,'Кнопка устарела');url=button.web_app.url;text=button.text;
    }else{
      const menu=bots.menuOf(bot.user_id);if(!menu)fail(400,'У бота нет мини-приложения');
      url=menu.url;text=menu.text;
      if(b.chat){membership(String(b.chat),user.id);chat=one('SELECT * FROM chats WHERE id=?',String(b.chat));if(!one('SELECT 1 FROM members WHERE chat_id=? AND user_id=?',chat.id,bot.user_id))fail(403,'Бота нет в этом чате');}
    }
    return {bot,chat,url,text};
  }
  function launch(user,b){
    rate('miniapp-launch:'+user.id,30);
    const {bot,chat,url,text}=source(user,b);
    const queryId=randomBytes(12).toString('base64url'),created=now();
    run('DELETE FROM miniapp_queries WHERE created<?',created-86400_000);
    run('INSERT INTO miniapp_queries(id,bot_id,user_id,chat_id,button_text,created) VALUES(?,?,?,?,?,?)',queryId,bot.user_id,user.id,chat?.id||null,text,created);
    const params=new URLSearchParams();
    params.set('auth_date',String(Math.floor(created/1000)));
    params.set('bot_id',bot.user_id);
    if(chat){params.set('chat_instance',chat.id);params.set('chat_type',chat.kind==='direct'?'private':chat.kind);}
    else params.set('chat_type','sender');
    params.set('query_id',queryId);
    const startParam=clean(b.start_param,64);if(startParam&&/^[A-Za-z0-9_-]+$/.test(startParam))params.set('start_param',startParam);
    params.set('user',JSON.stringify({id:user.id,username:user.username||'',name:user.name||'',language_code:'ru',is_premium:!!vip(user.id)}));
    params.set('signature',b64url(sign(null,Buffer.from(dataCheckString(params)),privateKey)));
    return {url,init_data:params.toString(),query_id:queryId,bot:{id:bot.user_id,username:bot.username,name:bot.name},button_text:text,builtin:url.startsWith('/miniapps/')};
  }
  const query=(user,queryId)=>{const q=one('SELECT * FROM miniapp_queries WHERE id=? AND user_id=?',String(queryId||''),user.id);if(!q||q.created<now()-86400_000)fail(404,'Мини-приложение закрыто, откройте его снова');return q;};

  // sendData: the app hands a string to its bot and closes.
  function sendData(user,b){
    rate('miniapp-data:'+user.id,20);
    const q=query(user,b.query_id),data=String(b.data??'');
    if(!data||Buffer.byteLength(data)>MAX_DATA)fail(400,'data: от 1 до 4096 байт');
    const from=one('SELECT id,username,name FROM users WHERE id=?',user.id),chat=q.chat_id?one('SELECT * FROM chats WHERE id=?',q.chat_id):null;
    bots.enqueue(q.bot_id,{message:{message_id:'webapp-'+q.id+'-'+now(),date:Math.floor(now()/1000),...(chat?{chat:bots.chatPayload(chat)}:{chat:{id:null,type:'sender'}}),from:{id:from.id,username:from.username,name:from.name,is_bot:false},web_app_data:{data,button_text:q.button_text||''},web_app_query_id:q.id}});
    return {ok:true};
  }
  // CloudStorage: up to 1024 keys of up to 4 KB for each pair of bot and person.
  function storage(user,b){
    rate('miniapp-storage:'+user.id,240);
    const q=query(user,b.query_id),scope=[q.bot_id,user.id];
    const key=k=>{const v=String(k??'');if(!KEY.test(v))fail(400,'Ключ: 1–128 символов A-Z, a-z, 0-9, _ и -');return v;};
    switch(b.op){
      case 'set':{
        const k=key(b.key),value=String(b.value??'');if(Buffer.byteLength(value)>MAX_DATA)fail(400,'Значение больше 4096 байт');
        if(!one('SELECT 1 FROM miniapp_storage WHERE bot_id=? AND user_id=? AND key=?',...scope,k)&&one('SELECT COUNT(*) n FROM miniapp_storage WHERE bot_id=? AND user_id=?',...scope).n>=MAX_KEYS)fail(400,'Не больше 1024 ключей');
        run('INSERT INTO miniapp_storage(bot_id,user_id,key,value) VALUES(?,?,?,?) ON CONFLICT(bot_id,user_id,key) DO UPDATE SET value=excluded.value',...scope,k,value);return true;
      }
      case 'get':{
        const list=(Array.isArray(b.keys)?b.keys:[b.key]).slice(0,100).map(key);
        const out={};for(const k of list)out[k]=one('SELECT value FROM miniapp_storage WHERE bot_id=? AND user_id=? AND key=?',...scope,k)?.value??'';
        return Array.isArray(b.keys)?out:out[list[0]];
      }
      case 'remove':{for(const k of (Array.isArray(b.keys)?b.keys:[b.key]).slice(0,100).map(key))run('DELETE FROM miniapp_storage WHERE bot_id=? AND user_id=? AND key=?',...scope,k);return true;}
      case 'keys':return all('SELECT key FROM miniapp_storage WHERE bot_id=? AND user_id=? ORDER BY key',...scope).map(r=>r.key);
    }
    fail(400,'Неизвестная операция');
  }

  // Bot API methods for mini apps.
  bots.extend(async(bot,method,b)=>{
    if(method==='answerWebAppQuery'){
      const q=one('SELECT * FROM miniapp_queries WHERE id=? AND bot_id=?',String(b.web_app_query_id||''),bot.user_id);if(!q)fail(400,'Запрос мини-приложения не найден');
      if(q.answered)fail(400,'На запрос уже ответили');if(!q.chat_id)fail(400,'Мини-приложение открыто не из чата');
      let result=b.result;if(typeof result==='string'){try{result=JSON.parse(result);}catch{result={text:result};}}
      const text=clean(result?.input_message_content?.message_text??result?.text,4000);if(!text)fail(400,'result: нужен текст сообщения');
      const chat=one('SELECT * FROM chats WHERE id=?',q.chat_id);
      if(!one("SELECT 1 FROM members WHERE chat_id=? AND user_id=? AND role!='banned'",chat.id,bot.user_id))fail(403,'Бот не состоит в этом чате');
      run('UPDATE miniapp_queries SET answered=1 WHERE id=?',q.id);
      const markup=result?.reply_markup;
      const m=await bots.call(bot.user_id,'sendMessage',{chat_id:chat.id,text,...(markup?{reply_markup:markup}:{})});
      return {inline_message_id:m.message_id};
    }
    if(method==='validateWebAppInitData'){
      const data=verifyInitData(b.init_data,publicKey,{now:now()});
      if(!data||data.bot_id!==bot.user_id)return {valid:false};
      return {valid:true,...data};
    }
    return undefined;
  });

  async function route({path,req,b,user,json}){
    if(!path.startsWith('/api/miniapps'))return false;
    if(path==='/api/miniapps/public-key'&&req.method==='GET'){json({alg:'Ed25519',public_key:publicKey});return true;}
    if(!user)fail(401,'Войдите в аккаунт');
    if(req.method!=='POST')fail(405,'Метод не поддерживается');
    if(bots.isBot(user.id))fail(403,'Боты не открывают мини-приложения');
    if(path==='/api/miniapps/launch'){json(launch(user,b));return true;}
    if(path==='/api/miniapps/data'){json(sendData(user,b));return true;}
    if(path==='/api/miniapps/storage'){json({result:storage(user,b)});return true;}
    // A call from the app to its bot, answered by the bot inside the server (built-in bots only).
    if(path==='/api/miniapps/invoke'){
      rate('miniapp-invoke:'+user.id,300);
      const q=query(user,b.query_id),handler=bots.invoker(q.bot_id);if(!handler)fail(400,'Этот бот не принимает вызовы из мини-приложения');
      const method=String(b.method||'');if(!/^[a-z_]{1,32}$/.test(method))fail(400,'Некорректный метод');
      const params=b.params&&typeof b.params==='object'&&!Array.isArray(b.params)?b.params:{};
      const from=one('SELECT id,username,name FROM users WHERE id=?',user.id);
      json({result:await handler({user:from,method,params,chat:q.chat_id})??null});return true;
    }
    fail(404,'Не найдено');
  }
  return {route,launch,publicKey};
}
