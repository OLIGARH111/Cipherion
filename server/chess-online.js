// Online chess for Chess Orbit: challenges between Cipherion users (delivered to the challenged person by the bot),
// quick pairing by time control, live games with clocks and correspondence games, and an Elo rating per category.
// The server is the referee: every move is checked with the same engine the mini app uses (public/miniapps/chess/engine.js).
// The mini app talks to it through WebApp.invokeBot; changes reach both players over the live stream (emit → 'miniapp').
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomBytes} from 'node:crypto';

const context={window:{}};
vm.runInNewContext(readFileSync(new URL('../public/miniapps/chess/engine.js',import.meta.url),'utf8'),context);
export const Chess=context.window.CipherionChess;

export const CHESS_URL='/miniapps/chess/index.html';
export const CATEGORIES={bullet:'Пуля',blitz:'Блиц',rapid:'Рапид',daily:'Переписка'};
// base and inc in seconds; daily: seconds for each move.
export const TIME_CONTROLS={
  '1+0':{base:60,inc:0},'2+1':{base:120,inc:1},
  '3+0':{base:180,inc:0},'3+2':{base:180,inc:2},'5+0':{base:300,inc:0},'5+3':{base:300,inc:3},
  '10+0':{base:600,inc:0},'10+5':{base:600,inc:5},'15+10':{base:900,inc:10},'30+0':{base:1800,inc:0},
  'd1':{daily:86400},'d3':{daily:3*86400},'d7':{daily:7*86400}
};
export function categoryOf(tc){const t=TIME_CONTROLS[tc];if(!t)return null;if(t.daily)return 'daily';const total=t.base+40*t.inc;return total<180?'bullet':total<600?'blitz':'rapid';}
export function tcLabel(tc){const t=TIME_CONTROLS[tc];if(!t)return tc;return t.daily?`Переписка · ${t.daily/86400} ${t.daily===86400?'день':t.daily<5*86400?'дня':'дней'} на ход`:`${CATEGORIES[categoryOf(tc)]} ${tc}`;}
export const START_RATING=1200;
// Elo with a larger step for the first games, as rating sites do.
export function eloChange(rating,opponent,score,games){const k=games<20?40:24;return Math.round(k*(score-1/(1+10**((opponent-rating)/400))));}

const FIRST_MOVE_MS=90_000,LIVE_CHALLENGE_MS=15*60_000,DAILY_CHALLENGE_MS=3*86400_000,SEEK_MS=90_000;
const RESULT_TEXT={'1-0':'Белые победили','0-1':'Чёрные победили','1/2-1/2':'Ничья','*':'Партия отменена'};
const REASON_TEXT={checkmate:'мат',resign:'сдача',timeout:'время вышло',timeout_material:'время вышло, но у соперника не хватает фигур для мата',stalemate:'пат',fifty:'правило 50 ходов',repetition:'троекратное повторение',material:'недостаточно фигур для мата',agreement:'по соглашению',aborted:'отменена',first_move:'первый ход не сделан'};

export function createChessOnline({db,one,all,run,now,bots,botId,emit=()=>{},broadcast=()=>{},logFailure=()=>{}}){
  db.exec(`CREATE TABLE IF NOT EXISTS chess_games(id TEXT PRIMARY KEY,white TEXT NOT NULL,black TEXT NOT NULL,tc TEXT NOT NULL,rated INTEGER DEFAULT 1,
      moves TEXT DEFAULT '',status TEXT DEFAULT 'active',result TEXT DEFAULT '',reason TEXT DEFAULT '',clock_w INTEGER,clock_b INTEGER,turn_at INTEGER,
      draw_offer TEXT DEFAULT '',rematch TEXT DEFAULT '',delta_w INTEGER DEFAULT 0,delta_b INTEGER DEFAULT 0,version INTEGER DEFAULT 1,created INTEGER,updated INTEGER);
    CREATE INDEX IF NOT EXISTS chess_games_status ON chess_games(status);
    CREATE INDEX IF NOT EXISTS chess_games_white ON chess_games(white,updated);CREATE INDEX IF NOT EXISTS chess_games_black ON chess_games(black,updated);
    CREATE TABLE IF NOT EXISTS chess_challenges(id TEXT PRIMARY KEY,from_id TEXT NOT NULL,to_id TEXT,tc TEXT NOT NULL,color TEXT DEFAULT 'r',rated INTEGER DEFAULT 1,
      status TEXT DEFAULT 'open',game_id TEXT,message_id TEXT,created INTEGER,expires INTEGER);
    CREATE INDEX IF NOT EXISTS chess_challenges_to ON chess_challenges(to_id,status);CREATE INDEX IF NOT EXISTS chess_challenges_from ON chess_challenges(from_id,status);
    CREATE TABLE IF NOT EXISTS chess_ratings(user_id TEXT NOT NULL,cat TEXT NOT NULL,rating INTEGER NOT NULL,games INTEGER DEFAULT 0,wins INTEGER DEFAULT 0,losses INTEGER DEFAULT 0,draws INTEGER DEFAULT 0,best INTEGER DEFAULT 0,PRIMARY KEY(user_id,cat));
    CREATE TABLE IF NOT EXISTS chess_prefs(user_id TEXT PRIMARY KEY,challenges INTEGER DEFAULT 1);`);
  const newId=()=>randomBytes(9).toString('base64url');
  const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
  const brief=id=>{const u=one('SELECT id,name,username FROM users WHERE id=?',id);return u?{id:u.id,name:u.name,username:u.username||''}:{id,name:'Игрок',username:''};};
  const ratingRow=(user,cat)=>one('SELECT * FROM chess_ratings WHERE user_id=? AND cat=?',user,cat)||{user_id:user,cat,rating:START_RATING,games:0,wins:0,losses:0,draws:0,best:0};
  const ratings=user=>Object.fromEntries(Object.keys(CATEGORIES).map(cat=>{const r=ratingRow(user,cat);return [cat,{rating:r.rating,games:r.games,wins:r.wins,losses:r.losses,draws:r.draws,best:r.best}];}));
  const accepts=user=>(one('SELECT challenges FROM chess_prefs WHERE user_id=?',user)?.challenges??1)!==0;
  const blocked=(a,b)=>!!one('SELECT 1 FROM blocks WHERE (user_id=? AND target=?) OR (user_id=? AND target=?)',a,b,b,a);
  const usable=user=>{const u=one('SELECT id,username FROM users WHERE id=?',user);return !!u&&!bots.isBot(user)&&!String(u.username||'').startsWith('deleted:');};
  const push=(user,data)=>{try{emit(user,'miniapp',{bot:botId,data});}catch(error){logFailure('chess_push_failed',error);}};

  // ---- messages from the bot ----------------------------------------------------------------------
  function botChat(user){
    const found=one("SELECT c.id FROM chats c JOIN members x ON x.chat_id=c.id JOIN members y ON y.chat_id=c.id WHERE c.kind='direct' AND x.user_id=? AND y.user_id=?",botId,user)?.id;
    if(found){try{run('UPDATE members SET hidden=0 WHERE chat_id=? AND user_id=?',found,user);}catch{}return found;}
    const chatId=newId();
    db.exec('BEGIN');try{
      run("INSERT INTO chats(id,kind,title,permissions,created) VALUES(?,'direct','','{}',?)",chatId,now());
      run("INSERT INTO members(chat_id,user_id,role) VALUES(?,?,'member')",chatId,botId);
      run("INSERT INTO members(chat_id,user_id,role) VALUES(?,?,'member')",chatId,user);
      db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}
    broadcast(chatId,'refresh',{chat:chatId});return chatId;
  }
  async function notify(user,text,markup){
    try{if(one('SELECT 1 FROM blocks WHERE user_id=? AND target=?',user,botId))return null;return await bots.call(botId,'sendMessage',{chat_id:botChat(user),text,...(markup?{reply_markup:markup}:{})});}
    catch(error){logFailure('chess_notify_failed',error);return null;}
  }
  async function editMessage(messageId,text,markup){if(!messageId)return;try{await bots.call(botId,'editMessageText',{message_id:messageId,text,reply_markup:markup||{inline_keyboard:[]}});}catch{}}
  const openGame=(game,text='♟ Открыть партию')=>({inline_keyboard:[[{text,web_app:{url:CHESS_URL+'?g='+game}}]]});
  const who=user=>{const u=brief(user);return u.username?`${u.name} (@${u.username})`:u.name;};

  // ---- games ------------------------------------------------------------------------------------
  const engines=new Map();
  function engineOf(row){
    const moves=row.moves?row.moves.split(' '):[];let cached=engines.get(row.id);
    if(!cached||cached.game.history.length>moves.length||cached.game.history.some((h,i)=>h.uci!==moves[i])){cached={game:new Chess.Game()};engines.set(row.id,cached);}
    const g=cached.game;for(let i=g.history.length;i<moves.length;i++){const m=g.find(moves[i]);if(!m)break;g.play(m);}
    return g;
  }
  const getGame=id=>one('SELECT * FROM chess_games WHERE id=?',String(id||''));
  const colorOf=(row,user)=>row.white===user?'w':row.black===user?'b':null;
  const moveCount=row=>row.moves?row.moves.split(' ').length:0;
  // What is left on the clock of the side to move, at time t.
  function remaining(row,t){
    const t0=TIME_CONTROLS[row.tc],n=moveCount(row),turn=n%2?'b':'w';
    if(t0.daily)return {turn,ms:t0.daily*1000-(t-row.turn_at)};
    if(n<2)return {turn,ms:FIRST_MOVE_MS-(t-row.turn_at),first:true};
    return {turn,ms:(turn==='w'?row.clock_w:row.clock_b)-(t-row.turn_at)};
  }
  function view(row,viewer,t=now()){
    const cat=categoryOf(row.tc),side=user=>({...brief(user),rating:ratingRow(user,cat).rating});
    return {id:row.id,white:side(row.white),black:side(row.black),tc:row.tc,label:tcLabel(row.tc),cat,rated:!!row.rated,daily:!!TIME_CONTROLS[row.tc].daily,
      inc:TIME_CONTROLS[row.tc].inc||0,firstMoveMs:FIRST_MOVE_MS,
      moves:row.moves?row.moves.split(' '):[],status:row.status,result:row.result,reason:row.reason,reasonText:REASON_TEXT[row.reason]||'',
      clocks:{w:row.clock_w,b:row.clock_b},turnAt:row.turn_at,now:t,drawOffer:row.draw_offer,rematch:row.rematch,
      delta:{w:row.delta_w,b:row.delta_b},version:row.version,you:colorOf(row,viewer),created:row.created};
  }
  const short=(row,viewer)=>{const v=view(row,viewer);delete v.moves;v.moveCount=moveCount(row);v.turn=v.moveCount%2?'b':'w';return v;};
  function changed(row){const fresh=getGame(row.id);for(const user of [fresh.white,fresh.black])push(user,{type:'game',game:view(fresh,user)});return fresh;}

  function createGame(white,black,tc,rated){
    const t=now(),t0=TIME_CONTROLS[tc],gameId=newId(),base=t0.daily?0:t0.base*1000;
    run('INSERT INTO chess_games(id,white,black,tc,rated,clock_w,clock_b,turn_at,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?)',gameId,white,black,tc,rated?1:0,base,base,t,t,t);
    const row=getGame(gameId);for(const user of [white,black])push(user,{type:'started',game:view(row,user)});
    return row;
  }
  // One side has only a king, or a king and one minor piece: it cannot mate.
  function cannotMate(g,color){
    let pieces=[];for(let s=0;s<128;s++){if(s&0x88){s+=7;continue;}const p=g.b[s];if(!p||p.toLowerCase()==='k')continue;if((p===p.toUpperCase())===(color==='w'))pieces.push(p.toLowerCase());}
    return !pieces.length||(pieces.length===1&&(pieces[0]==='n'||pieces[0]==='b'));
  }
  async function finish(row,result,reason){
    const t=now();let dw=0,db_=0;
    if(row.rated&&result!=='*'){
      const cat=categoryOf(row.tc),w=ratingRow(row.white,cat),b=ratingRow(row.black,cat),score=result==='1-0'?1:result==='0-1'?0:.5;
      dw=eloChange(w.rating,b.rating,score,w.games);db_=eloChange(b.rating,w.rating,1-score,b.games);
      const save=(r,delta,s)=>{const rating=Math.max(100,r.rating+delta);run(`INSERT INTO chess_ratings(user_id,cat,rating,games,wins,losses,draws,best) VALUES(?,?,?,1,?,?,?,?)
        ON CONFLICT(user_id,cat) DO UPDATE SET rating=excluded.rating,games=games+1,wins=wins+excluded.wins,losses=losses+excluded.losses,draws=draws+excluded.draws,best=MAX(best,excluded.best)`,
        r.user_id,cat,rating,s===1?1:0,s===0?1:0,s===.5?1:0,rating);};
      save(w,dw,score);save(b,db_,1-score);
    }
    run("UPDATE chess_games SET status=?,result=?,reason=?,draw_offer='',delta_w=?,delta_b=?,version=version+1,updated=? WHERE id=? AND status='active'",result==='*'?'aborted':'over',result,reason,dw,db_,t,row.id);
    const fresh=changed(row);engines.delete(row.id);
    // Correspondence players hear about the end in the chat; in a live game, the one who ran out of time has usually left.
    const daily=!!TIME_CONTROLS[row.tc].daily;
    for(const user of [row.white,row.black]){
      const me=colorOf(fresh,user),delta=me==='w'?dw:db_,opponent=me==='w'?row.black:row.white;
      const lostOnTime=reason==='timeout'&&((result==='1-0'&&me==='b')||(result==='0-1'&&me==='w'));
      if(!daily&&!lostOnTime)continue;
      const outcome=result==='*'?'Партия отменена':result==='1/2-1/2'?'🤝 Ничья':(result==='1-0')===(me==='w')?'🎉 Победа':'😔 Поражение';
      await notify(user,`${outcome} в партии с ${who(opponent)}\n${tcLabel(row.tc)} · ${REASON_TEXT[reason]||reason}${row.rated&&result!=='*'?`\n⭐ Рейтинг (${CATEGORIES[categoryOf(row.tc)]}): ${ratingRow(user,categoryOf(row.tc)).rating} (${delta>=0?'+':''}${delta})`:''}`,openGame(row.id,'♟ Посмотреть партию'));
    }
    return fresh;
  }
  // Ends a game whose clock ran out. Returns the fresh row.
  async function checkClock(row,t=now()){
    if(row.status!=='active')return row;
    const left=remaining(row,t);if(left.ms>0)return row;
    if(left.first&&!TIME_CONTROLS[row.tc].daily)return finish(row,'*','first_move');
    const g=engineOf(row),winner=left.turn==='w'?'b':'w';
    if(cannotMate(g,winner))return finish(row,'1/2-1/2','timeout_material');
    return finish(row,winner==='w'?'1-0':'0-1','timeout');
  }
  function player(row,user){if(!row)fail(404,'Партия не найдена');const c=colorOf(row,user);if(!c)fail(403,'Вы не играете в этой партии');return c;}
  async function move(user,p){
    let row=getGame(p.game);const me=player(row,user);
    row=await checkClock(row);if(row.status!=='active')return view(row,user);
    const n=moveCount(row);if(Number(p.ply)!==n)return view(row,user);
    if((n%2?'b':'w')!==me)fail(409,'Сейчас ход соперника');
    const g=engineOf(row),m=g.find(String(p.uci||''));if(!m)fail(400,'Недопустимый ход');
    const t=now(),t0=TIME_CONTROLS[row.tc];let cw=row.clock_w,cb=row.clock_b;
    if(!t0.daily&&n>=2){if(me==='w')cw=cw-(t-row.turn_at)+t0.inc*1000;else cb=cb-(t-row.turn_at)+t0.inc*1000;}
    g.play(m);const moves=(row.moves?row.moves+' ':'')+g.history[g.history.length-1].uci;
    // A move answers a draw offer from the opponent with «no».
    const offer=row.draw_offer&&row.draw_offer!==me?'':row.draw_offer;
    run('UPDATE chess_games SET moves=?,clock_w=?,clock_b=?,turn_at=?,draw_offer=?,version=version+1,updated=? WHERE id=?',moves,cw,cb,t,offer,t,row.id);
    row=getGame(row.id);
    const st=g.status();
    if(st==='checkmate')return view(await finish(row,me==='w'?'1-0':'0-1','checkmate'),user);
    if(st)return view(await finish(row,'1/2-1/2',st),user);
    row=changed(row);
    if(t0.daily){const opponent=me==='w'?row.black:row.white;await notify(opponent,`♟ Ваш ход в партии с ${who(user)}\n${tcLabel(row.tc)} · ход ${Math.ceil((n+1)/2)}: ${g.history[g.history.length-1].san}`,openGame(row.id,'♟ Сделать ход'));}
    return view(row,user);
  }

  // ---- challenges and quick pairing -------------------------------------------------------------
  function challengeView(c){return {id:c.id,from:{...brief(c.from_id),ratings:ratings(c.from_id)},to:c.to_id?{...brief(c.to_id),ratings:ratings(c.to_id)}:null,tc:c.tc,label:tcLabel(c.tc),cat:categoryOf(c.tc),color:c.color,rated:!!c.rated,status:c.status,game:c.game_id,created:c.created,expires:c.expires};}
  const colorText={w:'белыми',b:'чёрными',r:'случайным цветом'};
  async function challenge(user,p){
    const to=String(p.to||''),tc=String(p.tc||''),color=['w','b','r'].includes(p.color)?p.color:'r',rated=p.rated!==false;
    if(!TIME_CONTROLS[tc])fail(400,'Неизвестный контроль времени');
    if(to===user)fail(400,'Нельзя вызвать самого себя');
    if(!usable(to))fail(404,'Игрок не найден');
    if(!accepts(to)||blocked(user,to)||one('SELECT 1 FROM blocks WHERE user_id=? AND target=?',to,botId))fail(403,'Этот игрок не принимает вызовы');
    expireOld();
    if(one("SELECT 1 FROM chess_challenges WHERE from_id=? AND to_id=? AND status='open'",user,to))fail(409,'Вызов этому игроку уже отправлен');
    if(one("SELECT COUNT(*) n FROM chess_challenges WHERE from_id=? AND to_id IS NOT NULL AND status='open'",user).n>=5)fail(429,'Не больше 5 вызовов одновременно. Дождитесь ответа или отмените старые.');
    if(one('SELECT COUNT(*) n FROM chess_challenges WHERE from_id=? AND to_id IS NOT NULL AND created>?',user,now()-3600_000).n>=20)fail(429,'Слишком много вызовов за час. Попробуйте позже.');
    const t=now(),chId=newId(),daily=!!TIME_CONTROLS[tc].daily;
    run('INSERT INTO chess_challenges(id,from_id,to_id,tc,color,rated,created,expires) VALUES(?,?,?,?,?,?,?,?)',chId,user,to,tc,color,rated?1:0,t,t+(daily?DAILY_CHALLENGE_MS:LIVE_CHALLENGE_MS));
    const cat=categoryOf(tc),rating=ratingRow(user,cat).rating,yourColor={w:'чёрными',b:'белыми',r:'случайным цветом'}[color];
    const m=await notify(to,`⚔️ ${who(user)} вызывает вас на партию!\n\n⏱ ${tcLabel(tc)}\n⭐ Рейтинг соперника (${CATEGORIES[cat]}): ${rating}\n♟ Вы играете ${yourColor}\n${rated?'🏆 На рейтинг':'🤝 Товарищеская'}\n\nВызов действует ${daily?'3 дня':'15 минут'}.`,
      {inline_keyboard:[[{text:'✅ Принять',web_app:{url:CHESS_URL+'?c='+chId}},{text:'✖ Отклонить',callback_data:'decline:'+chId}]]});
    if(m)run('UPDATE chess_challenges SET message_id=? WHERE id=?',m.message_id,chId);
    push(to,{type:'challenge',challenge:challengeView(getChallenge(chId))});
    return challengeView(getChallenge(chId));
  }
  const getChallenge=id=>one('SELECT * FROM chess_challenges WHERE id=?',String(id||''));
  async function accept(user,p){
    expireOld();const c=getChallenge(p.id);
    if(!c||c.to_id!==user)fail(404,'Вызов не найден');
    if(c.status==='accepted'&&c.game_id)return {game:view(getGame(c.game_id),user)};
    if(c.status!=='open')fail(410,c.status==='expired'?'Время вызова истекло':c.status==='cancelled'?'Соперник отменил вызов':'Вызов уже недоступен');
    const challengerWhite=c.color==='w'||(c.color==='r'&&Math.random()<.5);
    const row=createGame(challengerWhite?c.from_id:c.to_id,challengerWhite?c.to_id:c.from_id,c.tc,!!c.rated);
    run("UPDATE chess_challenges SET status='accepted',game_id=? WHERE id=?",row.id,c.id);
    await editMessage(c.message_id,`✅ Вы приняли вызов ${who(c.from_id)} · ${tcLabel(c.tc)}`,openGame(row.id));
    await notify(c.from_id,`✅ ${who(user)} принимает ваш вызов!\n⏱ ${tcLabel(c.tc)} · вы играете ${challengerWhite?'белыми':'чёрными'}`,openGame(row.id,'♟ Играть'));
    return {game:view(row,user)};
  }
  async function decline(user,p){
    const c=getChallenge(p.id);if(!c||c.to_id!==user)fail(404,'Вызов не найден');if(c.status!=='open')return {ok:true};
    run("UPDATE chess_challenges SET status='declined' WHERE id=?",c.id);
    await editMessage(c.message_id,`✖ Вы отклонили вызов ${who(c.from_id)} · ${tcLabel(c.tc)}`);
    await notify(c.from_id,`✖ ${who(user)} отклоняет ваш вызов (${tcLabel(c.tc)}).`);
    push(c.from_id,{type:'lobby'});return {ok:true};
  }
  async function cancel(user,p){
    const c=getChallenge(p.id);if(!c||c.from_id!==user)fail(404,'Вызов не найден');if(c.status!=='open')return {ok:true};
    run("UPDATE chess_challenges SET status='cancelled' WHERE id=?",c.id);
    if(c.to_id){await editMessage(c.message_id,`↩️ ${who(user)} отменил(а) вызов · ${tcLabel(c.tc)}`);push(c.to_id,{type:'lobby'});}
    return {ok:true};
  }
  let expiredAt=0;
  function expireOld(){
    const t=now();if(t-expiredAt<5000)return;expiredAt=t;
    for(const c of all("SELECT * FROM chess_challenges WHERE status='open' AND expires<?",t)){
      // An expired quick-play seek is simply forgotten; a challenge stays, marked expired, for its message.
      if(!c.to_id){run('DELETE FROM chess_challenges WHERE id=?',c.id);continue;}
      run("UPDATE chess_challenges SET status='expired' WHERE id=?",c.id);
      editMessage(c.message_id,`⌛ Вызов ${who(c.from_id)} истёк · ${tcLabel(c.tc)}`);push(c.from_id,{type:'lobby'});push(c.to_id,{type:'lobby'});
    }
  }
  // Quick play: pairs with someone waiting for the same time control, or waits (the app repeats the call to stay in the queue).
  function seek(user,p){
    const tc=String(p.tc||''),rated=p.rated!==false;if(!TIME_CONTROLS[tc])fail(400,'Неизвестный контроль времени');
    expireOld();const t=now();
    run("DELETE FROM chess_challenges WHERE from_id=? AND to_id IS NULL AND status='open' AND tc!=?",user,tc);
    const busy=one("SELECT id FROM chess_games WHERE status='active' AND (white=? OR black=?) AND tc NOT LIKE 'd%' LIMIT 1",user,user);
    if(busy&&!TIME_CONTROLS[tc].daily)fail(409,'Сначала закончите текущую партию');
    const other=all("SELECT * FROM chess_challenges WHERE to_id IS NULL AND status='open' AND tc=? AND rated=? AND from_id!=? AND expires>? ORDER BY created",tc,rated?1:0,user,t).find(c=>!blocked(c.from_id,user));
    if(other){
      run("DELETE FROM chess_challenges WHERE id=?",other.id);
      run("DELETE FROM chess_challenges WHERE from_id=? AND to_id IS NULL AND status='open'",user);
      const first=Math.random()<.5,row=createGame(first?other.from_id:user,first?user:other.from_id,tc,rated);
      return {game:view(row,user)};
    }
    const mine=one("SELECT id FROM chess_challenges WHERE from_id=? AND to_id IS NULL AND status='open' AND tc=?",user,tc);
    if(mine){run('UPDATE chess_challenges SET expires=?,rated=? WHERE id=?',t+SEEK_MS,rated?1:0,mine.id);return {waiting:mine.id,tc};}
    const seekId=newId();run('INSERT INTO chess_challenges(id,from_id,to_id,tc,color,rated,created,expires) VALUES(?,?,NULL,?,?,?,?,?)',seekId,user,tc,'r',rated?1:0,t,t+SEEK_MS);
    return {waiting:seekId,tc,inQueue:one("SELECT COUNT(*) n FROM chess_challenges WHERE to_id IS NULL AND status='open' AND expires>?",t).n};
  }
  function unseek(user){run("DELETE FROM chess_challenges WHERE from_id=? AND to_id IS NULL AND status='open'",user);return {ok:true};}

  // ---- in-game actions --------------------------------------------------------------------------
  async function resign(user,p){let row=getGame(p.game);const me=player(row,user);row=await checkClock(row);if(row.status!=='active')return view(row,user);
    if(moveCount(row)<2)return view(await finish(row,'*','aborted'),user);return view(await finish(row,me==='w'?'0-1':'1-0','resign'),user);}
  async function abort(user,p){let row=getGame(p.game);player(row,user);if(row.status!=='active')return view(row,user);if(moveCount(row)>=2)fail(409,'Партию уже нельзя отменить — можно сдаться');return view(await finish(row,'*','aborted'),user);}
  async function draw(user,p){
    let row=getGame(p.game);const me=player(row,user);row=await checkClock(row);if(row.status!=='active')return view(row,user);
    if(row.draw_offer&&row.draw_offer!==me)return view(await finish(row,'1/2-1/2','agreement'),user);
    if(moveCount(row)<2)fail(409,'Ничью можно предложить после первых ходов');
    run("UPDATE chess_games SET draw_offer=?,version=version+1,updated=? WHERE id=?",me,now(),row.id);return view(changed(row),user);
  }
  function declineDraw(user,p){const row=getGame(p.game);const me=player(row,user);if(row.status==='active'&&row.draw_offer&&row.draw_offer!==me){run("UPDATE chess_games SET draw_offer='',version=version+1 WHERE id=?",row.id);return view(changed(row),user);}return view(row,user);}
  function rematch(user,p){
    const row=getGame(p.game);const me=player(row,user);if(row.status==='active')fail(409,'Партия ещё идёт');
    if(row.rematch.startsWith('game:')){const next=getGame(row.rematch.slice(5));return {game:next?view(next,user):null};}
    const opponent=me==='w'?row.black:row.white;
    if(row.rematch&&row.rematch!==me){
      const next=createGame(row.black,row.white,row.tc,!!row.rated);
      run("UPDATE chess_games SET rematch=?,version=version+1 WHERE id=?",'game:'+next.id,row.id);changed(row);return {game:view(next,user)};
    }
    if(!accepts(opponent)&&!row.rematch)fail(403,'Соперник не принимает вызовы');
    run("UPDATE chess_games SET rematch=?,version=version+1 WHERE id=?",me,row.id);return {game:view(changed(row),user)};
  }

  // ---- lists ------------------------------------------------------------------------------------
  function home(user){
    expireOld();const t=now();
    const active=all("SELECT * FROM chess_games WHERE status='active' AND (white=? OR black=?) ORDER BY updated DESC LIMIT 30",user,user);
    return {me:{...brief(user),ratings:ratings(user),acceptsChallenges:accepts(user)},
      incoming:all("SELECT * FROM chess_challenges WHERE to_id=? AND status='open' AND expires>? ORDER BY created DESC",user,t).map(challengeView),
      outgoing:all("SELECT * FROM chess_challenges WHERE from_id=? AND to_id IS NOT NULL AND status='open' AND expires>? ORDER BY created DESC",user,t).map(challengeView),
      active:active.map(r=>short(r,user)),
      recent:all("SELECT * FROM chess_games WHERE status!='active' AND (white=? OR black=?) ORDER BY updated DESC LIMIT 20",user,user).map(r=>short(r,user)),
      seek:one("SELECT id,tc FROM chess_challenges WHERE from_id=? AND to_id IS NULL AND status='open' AND expires>?",user,t)||null,
      controls:Object.keys(TIME_CONTROLS).map(tc=>({tc,label:tcLabel(tc),cat:categoryOf(tc)})),now:t};
  }
  // Everyone registered can be found by name or @username; without a query: recent opponents and the best players.
  function players(user,p){
    const q=String(p.q||'').trim().toLowerCase().replace(/^@/,'').slice(0,40);
    let rows;
    if(q)rows=all("SELECT u.id FROM users u LEFT JOIN bots b ON b.user_id=u.id WHERE b.user_id IS NULL AND u.id!=? AND (u.username IS NULL OR u.username NOT LIKE 'deleted:%') AND (instr(lower(u.username),?)>0 OR instr(lower(u.name),?)>0 OR EXISTS(SELECT 1 FROM user_usernames n WHERE n.user_id=u.id AND instr(n.username,?)>0)) ORDER BY (lower(u.username)=?) DESC,u.name LIMIT 30",user,q,q,q,q);
    else{
      const recent=all("SELECT CASE WHEN white=? THEN black ELSE white END id,MAX(updated) at FROM chess_games WHERE white=? OR black=? GROUP BY 1 ORDER BY at DESC LIMIT 10",user,user,user);
      const top=all("SELECT user_id id FROM chess_ratings WHERE user_id!=? GROUP BY user_id ORDER BY MAX(rating) DESC LIMIT 15",user);
      const seen=new Set();rows=[...recent.map(r=>({...r,recent:true})),...top].filter(r=>!seen.has(r.id)&&seen.add(r.id)&&usable(r.id));
    }
    return rows.filter(r=>!blocked(user,r.id)).map(r=>({...brief(r.id),ratings:ratings(r.id),acceptsChallenges:accepts(r.id),recent:!!r.recent}));
  }
  function leaders(cat){return all('SELECT r.*,u.name,u.username FROM chess_ratings r JOIN users u ON u.id=r.user_id WHERE r.cat=? AND r.games>0 ORDER BY r.rating DESC LIMIT 10',cat);}

  async function invoke({user,method,params}){
    const me=user.id;
    switch(method){
      case 'home':return home(me);
      case 'players':return players(me,params);
      case 'challenge':return challenge(me,params);
      case 'accept':return accept(me,params);
      case 'decline':return decline(me,params);
      case 'cancel':return cancel(me,params);
      case 'challenge_info':{const c=getChallenge(params.id);if(!c||(c.to_id!==me&&c.from_id!==me))fail(404,'Вызов не найден');expireOld();return challengeView(getChallenge(c.id));}
      case 'seek':return seek(me,params);
      case 'unseek':return unseek(me);
      case 'game':{let row=getGame(params.game);if(!row)fail(404,'Партия не найдена');row=await checkClock(row);return view(row,me);}
      case 'move':return move(me,params);
      case 'resign':return resign(me,params);
      case 'abort':return abort(me,params);
      case 'draw':return draw(me,params);
      case 'decline_draw':return declineDraw(me,params);
      case 'flag':{let row=getGame(params.game);player(row,me);row=await checkClock(row);return view(row,me);}
      case 'rematch':return rematch(me,params);
      case 'prefs':{if(typeof params.challenges==='boolean')run('INSERT INTO chess_prefs(user_id,challenges) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET challenges=excluded.challenges',me,params.challenges?1:0);return {acceptsChallenges:accepts(me)};}
      case 'leaders':{const cat=CATEGORIES[params.cat]?params.cat:'blitz';return leaders(cat).map(r=>({id:r.user_id,name:r.name,username:r.username||'',rating:r.rating,games:r.games,wins:r.wins,losses:r.losses,draws:r.draws}));}
    }
    fail(400,'Неизвестный метод');
  }
  // Clocks run out even when nobody is looking: a light sweep over the running games.
  let sweeping=false;
  async function sweep(){
    if(sweeping)return;sweeping=true;
    try{const t=now();for(const row of all("SELECT * FROM chess_games WHERE status='active'"))if(remaining(row,t).ms<=0)await checkClock(row,t);expireOld();}
    catch(error){logFailure('chess_sweep_failed',error);}finally{sweeping=false;}
  }
  const timer=setInterval(sweep,2000);timer.unref?.();
  return {invoke,decline,sweep,leaders,ratings,stop:()=>clearInterval(timer)};
}
