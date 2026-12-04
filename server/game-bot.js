// «Неон-Бэй»: a bot that lives inside the server and opens a vertical open-city game as a mini app
// (public/miniapps/neonbay/). The game sends its result back with sendData; the bot keeps a
// leaderboard and answers /start, /top and /help.
export const GAME_URL='/miniapps/neonbay/index.html';
const NAME='Неон-Бэй',DESCRIPTION='Вертикальная игра про открытый город: угоняй машины, выполняй заказы, уходи от погони. Нажмите «Играть».';
const PLAY={inline_keyboard:[[{text:'🎮 Играть',web_app:{url:GAME_URL}}],[{text:'🏆 Рекорды',callback_data:'top'}]]};
const stars=n=>'★'.repeat(n)+'☆'.repeat(5-n);
const money=n=>'$'+Math.round(n).toLocaleString('ru-RU').replace(/ /g,' ');

export function createGameBot({db,one,all,run,now,bots,ownerId,logFailure=()=>{}}){
  db.exec(`CREATE TABLE IF NOT EXISTS builtin_bots(key TEXT PRIMARY KEY,user_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS game_scores(bot_id TEXT NOT NULL,user_id TEXT NOT NULL,best INTEGER NOT NULL,wanted INTEGER DEFAULT 0,missions INTEGER DEFAULT 0,updated INTEGER NOT NULL,PRIMARY KEY(bot_id,user_id));`);
  let botId=one('SELECT user_id FROM builtin_bots WHERE key=?','neonbay')?.user_id;
  if(!botId||!one('SELECT 1 FROM bots WHERE user_id=?',botId)){
    const taken=name=>!!one('SELECT id FROM users WHERE username=?',name);
    const username=['neonbay_bot','neonbaygame_bot','neon_bay_bot'].find(name=>!taken(name))||'neonbay_'+Math.random().toString(36).slice(2,8)+'_bot';
    botId=bots.createOwned(ownerId,{username,name:NAME,description:DESCRIPTION});
    run('INSERT INTO builtin_bots(key,user_id) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET user_id=excluded.user_id','neonbay',botId);
  }
  bots.setMenu(botId,{text:'Играть',url:GAME_URL});
  const call=(method,params)=>bots.call(botId,method,params);

  function top(){
    const rows=all('SELECT s.*,u.name FROM game_scores s JOIN users u ON u.id=s.user_id WHERE s.bot_id=? ORDER BY s.best DESC LIMIT 10',botId);
    if(!rows.length)return 'Рекордов пока нет. Сыграйте первым!';
    const medal=['🥇','🥈','🥉'];
    return '🏆 Лучшие игроки Неон-Бэя\n\n'+rows.map((r,i)=>`${medal[i]||(i+1)+'.'} ${r.name} — ${money(r.best)}`).join('\n');
  }
  function record(userId,result){
    const score=Math.max(0,Math.min(1e9,Math.floor(Number(result.money)||0)));
    const wanted=Math.max(0,Math.min(5,Math.floor(Number(result.wanted)||0))),missions=Math.max(0,Math.min(1e5,Math.floor(Number(result.missions)||0)));
    const before=one('SELECT best FROM game_scores WHERE bot_id=? AND user_id=?',botId,userId)?.best;
    if(before===undefined||score>before)run('INSERT INTO game_scores(bot_id,user_id,best,wanted,missions,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(bot_id,user_id) DO UPDATE SET best=excluded.best,wanted=excluded.wanted,missions=excluded.missions,updated=excluded.updated',botId,userId,score,wanted,missions,now());
    const place=one('SELECT COUNT(*)+1 n FROM game_scores WHERE bot_id=? AND best>?',botId,Math.max(score,before||0)).n;
    return {score,wanted,missions,record:before===undefined||score>before,place,best:Math.max(score,before||0)};
  }

  async function handle(update){
    if(update.callback_query){
      const q=update.callback_query;
      if(q.data==='top'){await call('answerCallbackQuery',{callback_query_id:q.id});if(q.message?.chat?.id)await call('sendMessage',{chat_id:q.message.chat.id,text:top()});return;}
      await call('answerCallbackQuery',{callback_query_id:q.id});return;
    }
    const m=update.message;if(!m||!m.chat?.id)return;
    if(m.web_app_data){
      let result={};try{result=JSON.parse(m.web_app_data.data);}catch{}
      const r=record(m.from.id,result);
      const text=`${r.record?'🎉 Новый рекорд!':'🏁 Заезд окончен.'}\n\n💰 Заработано: ${money(r.score)}\n🚨 Розыск: ${stars(r.wanted)}\n📦 Заказов выполнено: ${r.missions}\n\nЛучший результат: ${money(r.best)} · место в рейтинге: ${r.place}`;
      await call('sendMessage',{chat_id:m.chat.id,text,reply_markup:{inline_keyboard:[[{text:'🎮 Ещё раз',web_app:{url:GAME_URL}}],[{text:'🏆 Рекорды',callback_data:'top'}]]}});
      return;
    }
    const text=String(m.text||'').trim(),command=text.split(/[\s@]/)[0].toLowerCase();
    // In groups the bot answers commands only.
    if(m.chat.type!=='private'&&!command.startsWith('/'))return;
    if(command==='/top'){await call('sendMessage',{chat_id:m.chat.id,text:top()});return;}
    if(command==='/help'){await call('sendMessage',{chat_id:m.chat.id,text:'Как играть\n\n🕹 Джойстик слева — ходьба и руль.\n🚗 «Сесть» — угнать машину рядом.\n👊 «Удар» / 🔫 «Огонь» — драка и стрельба.\n📦 Жёлтый маркер — заказ: доставьте его к зелёному флажку.\n🚨 Нарушения поднимают розыск. Спрячьтесь или сотрите звёзды в покрасочной 🎨.\n\nНа компьютере: WASD/стрелки, E — сесть, Пробел — удар/огонь, Esc — пауза.\n\n/top — рекорды'});return;}
    if(m.chat.type==='private'||command==='/start'||command==='/play')
      await call('sendMessage',{chat_id:m.chat.id,text:`🌴 Добро пожаловать в Неон-Бэй!\n\nОткрытый город у океана: угоняйте машины, выполняйте заказы, зарабатывайте и уходите от полиции. Экран вертикальный — играйте одной рукой.\n\nНажмите «Играть» или кнопку меню рядом с полем ввода.`,reply_markup:PLAY});
  }
  bots.attach(botId,update=>handle(update).catch(error=>logFailure('game_bot_failed',error)));
  const info=()=>{const u=one('SELECT id,username,name,bio FROM users WHERE id=?',botId);return {id:u.id,username:u.username,name:u.name,description:u.bio||DESCRIPTION,menu:bots.menuOf(botId)};};
  return {botId,info,top,record};
}
