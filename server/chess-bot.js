// «Chess Orbit» (@chess_orbit): a bot that lives inside the server and opens «Шахматы Cipherion», a chess mini app
// (public/miniapps/chess/). Games against the computer send their result back with sendData; the bot keeps a rating
// and answers /start, /top, /stats and /help. It replaced the «Неон-Бэй» game bot, which is removed on start.
import {createChessOnline,CATEGORIES} from './chess-online.js';
export const CHESS_URL='/miniapps/chess/index.html';
const NAME='Chess Orbit',USERNAME='chess_orbit';
const DESCRIPTION='Шахматы от Cipherion: онлайн-партии с любым пользователем Cipherion (вызов приходит от бота), быстрая игра, пуля, блиц, рапид и переписка, рейтинг, игра с компьютером и вдвоём. Нажмите «Играть».';
const PLAY={inline_keyboard:[[{text:'♟ Играть в шахматы',web_app:{url:CHESS_URL}}],[{text:'🏆 Рейтинг',callback_data:'top'},{text:'📊 Моя статистика',callback_data:'stats'}]]};
// The computer's strength at each level, as an Elo rating.
export const LEVELS=[0,600,900,1200,1500,1800];
const LEVEL_NAMES=['','Новичок','Любитель','Клубный игрок','Кандидат в мастера','Мастер'];
const START_RATING=1000;

// A new rating after one game against a level of the computer (Elo, K=32). score: 1 win, 0.5 draw, 0 loss.
export function nextRating(rating,level,score){
  const opponent=LEVELS[level]||LEVELS[1],expected=1/(1+10**((opponent-rating)/400));
  return Math.max(100,Math.round(rating+32*(score-expected)));
}

export function createChessBot({db,one,all,run,now,bots,ownerId,emit,broadcast,logFailure=()=>{}}){
  db.exec(`CREATE TABLE IF NOT EXISTS builtin_bots(key TEXT PRIMARY KEY,user_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS chess_scores(bot_id TEXT NOT NULL,user_id TEXT NOT NULL,rating INTEGER NOT NULL,wins INTEGER DEFAULT 0,losses INTEGER DEFAULT 0,draws INTEGER DEFAULT 0,best_level INTEGER DEFAULT 0,updated INTEGER NOT NULL,PRIMARY KEY(bot_id,user_id));`);
  // The former game bot «Неон-Бэй» is gone: it leaves its chats and frees its username.
  const old=one('SELECT user_id FROM builtin_bots WHERE key=?','neonbay')?.user_id;
  if(old){
    try{if(one('SELECT 1 FROM bots WHERE user_id=?',old))bots.removeBot(old);}catch(error){logFailure('neonbay_remove_failed',error);}
    try{run('DELETE FROM game_scores WHERE bot_id=?',old);}catch{}
    run('DELETE FROM builtin_bots WHERE key=?','neonbay');
  }

  let botId=one('SELECT user_id FROM builtin_bots WHERE key=?','chess')?.user_id;
  if(!botId||!one('SELECT 1 FROM bots WHERE user_id=?',botId)){
    const taken=name=>!!one('SELECT id FROM users WHERE username=?',name)||(()=>{try{return !!one('SELECT 1 FROM user_usernames WHERE username=?',name);}catch{return false;}})();
    const username=[USERNAME,'chess_orbit_bot','chessorbit'].find(name=>!taken(name))||'chess_orbit_'+Math.random().toString(36).slice(2,8);
    botId=bots.createOwned(ownerId,{username,name:NAME,description:DESCRIPTION,builtin:true});
    run('INSERT INTO builtin_bots(key,user_id) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET user_id=excluded.user_id','chess',botId);
  }
  run('UPDATE users SET name=?,bio=? WHERE id=?',NAME,DESCRIPTION,botId);
  bots.setMenu(botId,{text:'Шахматы',url:CHESS_URL});
  const call=(method,params)=>bots.call(botId,method,params);
  const online=createChessOnline({db,one,all,run,now,bots,botId,emit,broadcast,logFailure});
  bots.onInvoke(botId,online.invoke);

  function onlineTop(){
    const parts=[];for(const cat of ['blitz','rapid','bullet','daily']){const rows=online.leaders(cat).slice(0,5);if(rows.length)parts.push(`${CATEGORIES[cat]}:\n`+rows.map((r,i)=>`${['🥇','🥈','🥉'][i]||(i+1)+'.'} ${r.name} — ${r.rating}`).join('\n'));}
    return parts.length?'\n\n🌐 Онлайн\n\n'+parts.join('\n\n'):'';
  }
  function top(){
    const rows=all('SELECT s.*,u.name FROM chess_scores s JOIN users u ON u.id=s.user_id WHERE s.bot_id=? ORDER BY s.rating DESC,s.wins DESC LIMIT 10',botId);
    if(!rows.length)return 'Рейтинг пока пуст. Сыграйте первым!'+onlineTop();
    const medal=['🥇','🥈','🥉'];
    return '🏆 Рейтинг Chess Orbit\n\n'+rows.map((r,i)=>`${medal[i]||(i+1)+'.'} ${r.name} — ${r.rating} (${r.wins}/${r.draws}/${r.losses})`).join('\n')+'\n\nВ скобках: победы / ничьи / поражения'+onlineTop();
  }
  function onlineStats(userId){const r=online.ratings(userId),lines=Object.entries(CATEGORIES).filter(([cat])=>r[cat].games).map(([cat,label])=>`${label}: ${r[cat].rating} (${r[cat].wins}/${r[cat].draws}/${r[cat].losses})`);return lines.length?'\n\n🌐 Онлайн\n'+lines.join('\n'):'';}
  function stats(userId){
    const r=one('SELECT * FROM chess_scores WHERE bot_id=? AND user_id=?',botId,userId);
    if(!r)return `📊 Вы ещё не играли с компьютером.\n\nНачальный рейтинг — ${START_RATING}. Нажмите «Играть в шахматы».`+onlineStats(userId);
    const place=one('SELECT COUNT(*)+1 n FROM chess_scores WHERE bot_id=? AND rating>?',botId,r.rating).n,games=r.wins+r.losses+r.draws;
    return `📊 Ваша статистика\n\n⭐ Рейтинг: ${r.rating} · место ${place}\n♟ Партий: ${games}\n✅ Побед: ${r.wins}\n🤝 Ничьих: ${r.draws}\n❌ Поражений: ${r.losses}${r.best_level?`\n🏅 Лучшая победа: уровень ${r.best_level} — ${LEVEL_NAMES[r.best_level]}`:''}`+onlineStats(userId);
  }
  function record(userId,result){
    const outcome=['win','loss','draw'].includes(result.result)?result.result:null;if(!outcome)return null;
    const level=Math.max(1,Math.min(5,Math.floor(Number(result.level)||1))),score=outcome==='win'?1:outcome==='draw'?.5:0;
    const before=one('SELECT * FROM chess_scores WHERE bot_id=? AND user_id=?',botId,userId);
    const rating=nextRating(before?.rating??START_RATING,level,score);
    run(`INSERT INTO chess_scores(bot_id,user_id,rating,wins,losses,draws,best_level,updated) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(bot_id,user_id) DO UPDATE SET rating=excluded.rating,wins=wins+excluded.wins,losses=losses+excluded.losses,draws=draws+excluded.draws,best_level=MAX(best_level,excluded.best_level),updated=excluded.updated`,
      botId,userId,rating,score===1?1:0,score===0?1:0,score===.5?1:0,score===1?level:0,now());
    const place=one('SELECT COUNT(*)+1 n FROM chess_scores WHERE bot_id=? AND rating>?',botId,rating).n;
    return {outcome,level,rating,delta:rating-(before?.rating??START_RATING),place};
  }

  async function handle(update){
    if(update.callback_query){
      const q=update.callback_query;await call('answerCallbackQuery',{callback_query_id:q.id});
      const chat=q.message?.chat?.id;if(!chat)return;
      if(String(q.data).startsWith('decline:')){try{await online.decline(q.from.id,{id:q.data.slice(8)});}catch(error){await call('sendMessage',{chat_id:chat,text:error.message||'Вызов недоступен'});}return;}
      if(q.data==='top')await call('sendMessage',{chat_id:chat,text:top()});
      else if(q.data==='stats')await call('sendMessage',{chat_id:chat,text:stats(q.from.id)});
      return;
    }
    const m=update.message;if(!m||!m.chat?.id)return;
    if(m.web_app_data){
      let data={};try{data=JSON.parse(m.web_app_data.data);}catch{}
      // The app sends the finished games it has not reported yet: {results:[…]}, or one game.
      const games=(Array.isArray(data?.results)?data.results:[data]).slice(0,20).filter(r=>r&&typeof r==='object');
      const lines=[];let last=null;
      for(const result of games){
        const r=record(m.from.id,result);if(!r)continue;last=r;
        const head=r.outcome==='win'?'🎉 Победа':r.outcome==='draw'?'🤝 Ничья':'😔 Поражение';
        const moves=Math.max(0,Math.min(1000,Math.floor(Number(result.moves)||0)));
        lines.push(`${head} · уровень ${r.level} — ${LEVEL_NAMES[r.level]}${moves?` · ${moves} ход.`:''}${result.reason?` · ${String(result.reason).slice(0,40)}`:''} (${r.delta>=0?'+':''}${r.delta})`);
      }
      if(!last)return;
      const text=`${games.length>1?'♟ Партии отправлены в рейтинг':'♟ Партия отправлена в рейтинг'}\n\n${lines.join('\n')}\n\n⭐ Рейтинг: ${last.rating} · место ${last.place}`;
      await call('sendMessage',{chat_id:m.chat.id,text,reply_markup:{inline_keyboard:[[{text:'♟ Ещё партию',web_app:{url:CHESS_URL}}],[{text:'🏆 Рейтинг',callback_data:'top'}]]}});
      return;
    }
    const text=String(m.text||'').trim(),command=text.split(/[\s@]/)[0].toLowerCase();
    // In groups the bot answers commands only.
    if(m.chat.type!=='private'&&!command.startsWith('/'))return;
    if(command==='/top'){await call('sendMessage',{chat_id:m.chat.id,text:top()});return;}
    if(command==='/stats'){await call('sendMessage',{chat_id:m.chat.id,text:stats(m.from.id)});return;}
    if(command==='/help'){await call('sendMessage',{chat_id:m.chat.id,text:'Как играть\n\n🌐 «Онлайн» — быстрая игра с соперником вашего уровня или вызов любому пользователю Cipherion: найдите его по имени или @username. Вызов придёт ему в этот чат.\n♟ Нажмите на фигуру, затем на подсвеченную клетку — или перетащите фигуру.\n🤖 «С компьютером» — 5 уровней сложности, результат идёт в рейтинг.\n👥 «Вдвоём» — играйте с другом на одном устройстве, доска переворачивается.\n💡 «Подсказка» покажет хороший ход, «Отменить» вернёт ход назад.\n🏳 «Сдаться» завершает партию.\n\nПартия сохраняется: закройте и вернитесь, когда удобно.\n\n/top — рейтинг\n/stats — ваша статистика'});return;}
    if(m.chat.type==='private'||command==='/start'||command==='/play')
      await call('sendMessage',{chat_id:m.chat.id,text:'♞ Добро пожаловать в Chess Orbit!\n\nЭто шахматы от Cipherion: онлайн-партии с любым пользователем — вызовы приходят сюда, быстрая игра от пули до переписки, рейтинг, партии с компьютером и игра вдвоём.\n\nНажмите «Играть в шахматы» или кнопку «Шахматы» рядом с полем ввода.',reply_markup:PLAY});
  }
  bots.attach(botId,update=>handle(update).catch(error=>logFailure('chess_bot_failed',error)));
  const info=()=>{const u=one('SELECT id,username,name,bio FROM users WHERE id=?',botId);return {id:u.id,username:u.username,name:u.name,description:u.bio||DESCRIPTION,menu:bots.menuOf(botId)};};
  return {botId,info,top,stats,record,online};
}
