// «Шахматы Cipherion» — the mini app of the Chess Orbit bot: the lobby, the board and the game flow.
// Rules and the computer are in engine.js, the pieces in pieces.js. Games against the computer and the local game are
// kept in the bot's CloudStorage; finished rated games against the computer go to the bot with sendData.
// Online games live on the server (server/chess-online.js): the app calls it with WebApp.invokeBot and hears the
// opponent's moves as 'botEvent' over Cipherion's own live connection.
(function(){
  'use strict';
  var C=window.CipherionChess,WebApp=window.Cipherion&&window.Cipherion.WebApp,$=function(id){return document.getElementById(id);};
  var inside=!!(WebApp&&WebApp.isInsideCipherion);
  var LEVELS=[null,{name:'Новичок',short:'Новичок',rating:600,note:'Часто ошибается — идеально, чтобы выучить ходы'},{name:'Любитель',short:'Любитель',rating:900,note:'Знает правила, но видит только ближайший ход'},{name:'Клубный игрок',short:'Клуб',rating:1200,note:'Считает на три хода и не отдаёт фигуры просто так'},{name:'Кандидат в мастера',short:'КМС',rating:1500,note:'Думает около секунды и наказывает за ошибки'},{name:'Мастер',short:'Мастер',rating:1800,note:'Самый сильный: считает глубоко, около двух секунд на ход'}];
  var RU={K:'Кр',Q:'Ф',R:'Л',B:'С',N:'К'};
  var CATS={bullet:'Пуля',blitz:'Блиц',rapid:'Рапид',daily:'Переписка'},CAT_ICON={bullet:'⚡',blitz:'🔥',rapid:'⏱',daily:'📅'};
  var QUICK=['1+0','2+1','3+0','3+2','5+0','10+0','15+10','30+0','d1'];
  var BOARDS=[{id:'orbit',name:'Орбита',l:'#e9efe9',d:'#6e9a86'},{id:'green',name:'Турнирная',l:'#eeeed2',d:'#769656'},{id:'wood',name:'Дерево',l:'#f0d9b5',d:'#b58863'},{id:'blue',name:'Лёд',l:'#dee3e6',d:'#8ca2ad'},{id:'marble',name:'Мрамор',l:'#ece9e2',d:'#9c9a94'},{id:'night',name:'Ночь',l:'#9aa6b8',d:'#465269'},{id:'rose',name:'Сакура',l:'#f6e3e6',d:'#d18f9c'},{id:'purple',name:'Аметист',l:'#e8e1f2',d:'#8a72b5'},{id:'coral',name:'Коралл',l:'#f2e6d8',d:'#d9805f'},{id:'mono',name:'Графит',l:'#d6d6d6',d:'#7a7a7a'}];
  var TOGGLES=[['coords','Координаты на доске'],['dots','Показывать возможные ходы'],['last','Подсвечивать последний ход'],['anim','Анимация ходов'],['sound','Звук'],['autoQueen','Сразу превращать пешку в ферзя']];
  var user=WebApp&&WebApp.initDataUnsafe&&WebApp.initDataUnsafe.user,me=(user&&(user.name||user.first_name))||'Вы';
  var P={board:'orbit',pieces:'orbit',coords:true,dots:true,last:true,anim:true,sound:true,autoQueen:false};
  var S={mode:'ai',level:3,human:'w',colorChoice:'w',autoFlip:true,flipped:false,assisted:false,pending:[],game:new C.Game(),over:null,selected:-1,targets:[],hint:null,thinking:false,token:0,started:false,
    online:null,offset:0,sending:false,home:null,tab:'play'};
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

  // ---- theme ---------------------------------------------------------------------------------------
  function applyTheme(){
    var scheme=WebApp&&WebApp.colorScheme;document.documentElement.classList.toggle('light',scheme==='light');
    try{if(WebApp){var bg=getComputedStyle(document.documentElement).getPropertyValue('--cipherion-bg-color').trim();if(bg){WebApp.setHeaderColor(bg);WebApp.setBackgroundColor(bg);}}}catch(e){}
  }
  if(WebApp){WebApp.onEvent('themeChanged',applyTheme);WebApp.ready();WebApp.expand();}
  applyTheme();
  function applyPrefs(){
    var b=BOARDS.filter(function(x){return x.id===P.board;})[0]||BOARDS[0],root=document.documentElement.style;
    root.setProperty('--light',b.l);root.setProperty('--dark',b.d);
    window.pieceSet=P.pieces;document.body.dataset.pieces=P.pieces;
    board.classList.toggle('no-coords',!P.coords);board.classList.toggle('no-dots',!P.dots);
    [].forEach.call(board.children,function(c){c._html=null;});
  }

  // ---- sound and haptics ---------------------------------------------------------------------------
  var audio=null,noise=null;
  function ctx(){if(!audio){var A=window.AudioContext||window.webkitAudioContext;if(!A)return null;audio=new A();var len=audio.sampleRate*.2;noise=audio.createBuffer(1,len,audio.sampleRate);var d=noise.getChannelData(0);for(var i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3);}if(audio.state==='suspended')audio.resume();return audio;}
  function knock(freq,gain,when){var a=ctx();if(!a)return;var t=a.currentTime+(when||0),src=a.createBufferSource(),f=a.createBiquadFilter(),g=a.createGain();src.buffer=noise;f.type='bandpass';f.frequency.value=freq;f.Q.value=3;g.gain.setValueAtTime(gain,t);g.gain.exponentialRampToValueAtTime(.001,t+.12);src.connect(f);f.connect(g);g.connect(a.destination);src.start(t);src.stop(t+.15);}
  function tone(freq,dur,when,gain){var a=ctx();if(!a)return;var t=a.currentTime+(when||0),o=a.createOscillator(),g=a.createGain();o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(gain||.08,t+.01);g.gain.exponentialRampToValueAtTime(.001,t+dur);o.connect(g);g.connect(a.destination);o.start(t);o.stop(t+dur+.02);}
  function sfx(kind){
    if(!P.sound)return;try{
      if(kind==='move')knock(1800,.9);
      else if(kind==='capture'){knock(900,1.2);knock(2400,.5,.03);}
      else if(kind==='check'){knock(1600,.8);tone(880,.18,.02);tone(660,.22,.12);}
      else if(kind==='win'){[523,659,784,1047].forEach(function(f,i){tone(f,.35,i*.11,.09);});}
      else if(kind==='lose'){[392,330,262].forEach(function(f,i){tone(f,.4,i*.16,.08);});}
      else if(kind==='draw'){tone(523,.3,0,.07);tone(523,.3,.18,.07);}
      else if(kind==='start'){tone(659,.16,0,.07);tone(988,.24,.1,.07);}
      else if(kind==='tick')tone(1320,.05,0,.04);
      else if(kind==='notify'){tone(784,.14,0,.06);tone(1175,.2,.09,.06);}
    }catch(e){}
  }
  function haptic(kind){try{if(!WebApp)return;if(kind==='select')WebApp.HapticFeedback.selectionChanged();else if(kind==='error')WebApp.HapticFeedback.notificationOccurred('error');else if(kind==='success')WebApp.HapticFeedback.notificationOccurred('success');else WebApp.HapticFeedback.impactOccurred(kind||'light');}catch(e){}}

  // ---- storage -------------------------------------------------------------------------------------
  var saveTimer=0;
  function snapshot(){
    var off=S.mode==='online'?S.offline:null,src=off||S;
    return JSON.stringify({v:1,mode:off?off.mode:S.mode,level:S.level,human:src.human,autoFlip:S.autoFlip,flipped:off?false:S.flipped,assisted:src.assisted,started:src.started,over:!!src.over,pending:S.pending.slice(-20),
      online:S.mode==='online'&&S.online&&S.online.status==='active'?S.online.id:null,moves:(off?off.game:S.game).history.map(function(h){return h.uci;})});
  }
  function save(now){
    clearTimeout(saveTimer);if(!inside)return Promise.resolve();
    var run=function(){var data=snapshot();if(data.length>4000){var o=JSON.parse(data);o.moves=[];o.started=false;data=JSON.stringify(o);}return WebApp.CloudStorage.setItem('chess',data).catch(function(){});};
    if(now)return run();saveTimer=setTimeout(run,400);return Promise.resolve();
  }
  function savePrefs(){if(inside)WebApp.CloudStorage.setItem('chess_prefs',JSON.stringify(P)).catch(function(){});}
  function load(){
    if(!inside)return Promise.resolve([null,null]);
    return WebApp.CloudStorage.getItems(['chess','chess_prefs']).then(function(v){var parse=function(raw){try{return raw?JSON.parse(raw):null;}catch(e){return null;}};return [parse(v.chess),parse(v.chess_prefs)];}).catch(function(){return [null,null];});
  }

  // ---- board ---------------------------------------------------------------------------------------
  var board=$('board'),cells=[];
  function bottom(){
    var base=S.mode==='ai'?S.human:S.mode==='online'?(S.online&&S.online.you)||'w':(S.autoFlip?S.game.turn:'w');
    return S.flipped?C.other(base):base;
  }
  // The square drawn at grid cell i (0 = top left) for the current orientation.
  function squareAt(i){var r=i>>3,f=i&7;return bottom()==='w'?r*16+f:(7-r)*16+(7-f);}
  function cellOf(s){for(var i=0;i<64;i++)if(squareAt(i)===s)return cells[i];return null;}
  function build(){board.innerHTML='';cells=[];for(var i=0;i<64;i++){var d=document.createElement('div');d.className='sq';d.setAttribute('role','gridcell');board.appendChild(d);cells.push(d);}}
  function lastMove(){var h=S.game.history;return h.length?h[h.length-1].move:null;}
  function render(){
    var g=S.game,last=P.last?lastMove():null,checkSq=g.inCheck()?g.king[g.turn]:-1,targetsTo={};
    S.targets.forEach(function(m){targetsTo[m.to]=m;});
    for(var i=0;i<64;i++){
      var s=squareAt(i),cell=cells[i],p=g.b[s],dark=((s>>4)+(s&7))%2===1,cls='sq'+(dark?' d':'');
      if(last&&(s===last.from||s===last.to))cls+=' last';
      if(s===S.selected)cls+=' sel';
      if(S.hint&&(s===S.hint.from||s===S.hint.to))cls+=' hint';
      if(s===checkSq)cls+=' check';
      if(targetsTo[s]!==undefined)cls+=p||targetsTo[s].flag==='e'?' ring':' dot';
      cell.className=cls;cell.dataset.sq=s;
      var html=p?window.pieceSVG(p):'';
      if((i&7)===0)html+='<span class="coord r">'+(8-(s>>4))+'</span>';
      if((i>>3)===7)html+='<span class="coord f">'+'abcdefgh'[s&7]+'</span>';
      if(cell._html!==html){cell.innerHTML=html;cell._html=html;}
    }
    animate();renderPlayers();renderMoves();renderControls();
  }
  // Slide the piece that just moved from its old square (skipped after a drag, which already put it there).
  var slide=null;
  function animate(){
    var a=slide;slide=null;if(!a||!P.anim)return;
    var from=cellOf(a.from),to=cellOf(a.to);if(!from||!to)return;var piece=to.querySelector('.piece');if(!piece)return;
    var fr=from.getBoundingClientRect(),tr=to.getBoundingClientRect();
    piece.style.transition='none';piece.style.transform='translate('+(fr.left-tr.left)+'px,'+(fr.top-tr.top)+'px)';piece.style.zIndex='3';
    piece.getBoundingClientRect();
    piece.style.transition='transform .18s cubic-bezier(.3,.7,.4,1)';piece.style.transform='';
    setTimeout(function(){piece.style.zIndex='';piece.style.transition='';},220);
  }
  function material(){
    var count={},start={p:8,n:2,b:2,r:2,q:1},g=S.game;
    for(var s=0;s<128;s++){if(s&0x88){s+=7;continue;}var p=g.b[s];if(p)count[p]=(count[p]||0)+1;}
    function lost(color){var out=[];['q','r','b','n','p'].forEach(function(t){var key=color==='w'?t.toUpperCase():t,n=Math.max(0,start[t]-(count[key]||0));for(var i=0;i<n;i++)out.push(key);});return out;}
    var sum=function(list){return list.reduce(function(a,p){return a+C.VALUE[p.toLowerCase()];},0);};
    var lw=lost('w'),lb=lost('b');return {w:lb,b:lw,diff:(sum(lb)-sum(lw))/100};
  }
  function initial(name){return esc(String(name||'?').trim().charAt(0).toUpperCase()||'?');}
  function renderPlayers(){
    var m=material(),bot=bottom(),g=S.game,o=S.online;
    [['bottom-player',bot],['top-player',C.other(bot)]].forEach(function(pair){
      var el=$(pair[0]),color=pair[1],name,avatar;
      if(S.mode==='online'&&o){var pl=color==='w'?o.white:o.black;name=esc(pl.name)+' <small>'+pl.rating+'</small>';avatar='<span class="ini '+color+'">'+initial(pl.name)+'</span>';}
      else{
        if(S.mode==='ai')name=esc(color===S.human?me:'Компьютер · '+LEVELS[S.level].name);else name=color==='w'?'Белые':'Чёрные';
        avatar=window.pieceSVG(S.mode==='ai'&&color!==S.human?(color==='w'?'Q':'q'):(color==='w'?'K':'k'));
      }
      var nameEl=el.querySelector('[data-name]');if(nameEl._html!==name){nameEl.innerHTML=name;nameEl._html=name;}
      var av=el.querySelector('[data-side]');if(av._html!==avatar){av.innerHTML=avatar;av._html=avatar;}
      var caps=m[color],adv=color==='w'?m.diff:-m.diff;
      el.querySelector('[data-captured]').innerHTML=caps.map(function(p){return window.pieceSVG(p);}).join('')+(adv>0?'<em>+'+adv+'</em>':'');
      var active=S.mode==='online'?o&&o.status==='active':!S.over,turn=active&&g.turn===color;el.classList.toggle('turn',!!turn);
      el.querySelector('[data-state]').textContent=S.mode==='online'?(o&&o.drawOffer===color&&o.status==='active'?'предлагает ничью':''):turn?(S.thinking&&S.mode==='ai'&&color!==S.human?'думает…':'ходит'):'';
      el.querySelector('[data-timer]').hidden=S.mode!=='online';
    });
    document.body.classList.toggle('thinking',S.thinking);
    tickClocks();
  }
  function ruSan(san){return san.replace(/^[KQRBN]/,function(c){return RU[c];}).replace(/=([QRBN])/,function(_,c){return '='+RU[c];});}
  function renderMoves(){
    var box=$('moves'),h=S.game.history;
    if(!h.length){box.innerHTML='<span class="empty">Ходов пока нет</span>';return;}
    var html='';for(var i=0;i<h.length;i++){if(i%2===0)html+='<span class="n">'+(i/2+1)+'.</span>';html+='<span'+(i===h.length-1?' class="cur"':'')+'>'+ruSan(h[i].san)+'</span>';}
    box.innerHTML=html;box.scrollLeft=box.scrollWidth;
  }
  function renderControls(){
    var h=S.game.history.length,online=S.mode==='online',o=S.online,active=online&&o&&o.status==='active'&&o.you;
    document.body.classList.toggle('online',online);
    $('undo-btn').hidden=online;$('hint-btn').hidden=online;$('draw-btn').hidden=!online;
    $('undo-btn').disabled=S.thinking||!h||(S.mode==='ai'&&h<2&&S.human==='w')||(S.mode==='ai'&&S.human==='b'&&h<3&&S.game.turn==='b');
    $('hint-btn').disabled=S.thinking||!!S.over||(S.mode==='ai'&&S.game.turn!==S.human);
    if(online){
      var mine=active&&o.drawOffer===o.you,theirs=active&&o.drawOffer&&o.drawOffer!==o.you;
      $('draw-btn').disabled=!active||mine||h<2;$('draw-btn').querySelector('span').textContent=mine?'Предложено':'Ничья';
      $('resign-btn').disabled=!active;$('resign-btn').querySelector('span').textContent=active&&h<2?'Отменить':'Сдаться';
      $('offer').hidden=!theirs;
    }else{$('resign-btn').disabled=!!S.over||!h;$('resign-btn').querySelector('span').textContent='Сдаться';$('offer').hidden=true;}
    $('m-send').hidden=!(inside&&S.pending.length);
    $('m-send').textContent='🏆 Отправить результаты в рейтинг ('+S.pending.length+')';
  }
  var statusTimer=0;
  function flash(text,ms){var el=$('status');el.textContent=text;el.classList.add('show');clearTimeout(statusTimer);statusTimer=setTimeout(function(){el.classList.remove('show');},ms||1300);}
  var toastTimer=0;
  function toast(text,action,onAction){
    var el=$('toast');el.innerHTML='<span></span>'+(action?'<button type="button"></button>':'');el.firstChild.textContent=text;
    if(action){el.lastChild.textContent=action;el.lastChild.onclick=function(){el.hidden=true;onAction();};}
    el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(function(){el.hidden=true;},action?6000:2600);
  }

  // ---- clocks (online) -----------------------------------------------------------------------------
  function serverNow(){return Date.now()+S.offset;}
  function clockOf(color){
    var o=S.online;if(!o)return null;var n=o.moves.length,turn=n%2?'b':'w',running=o.status==='active'&&turn===color;
    if(o.daily){if(!running)return {daily:true,ms:null};return {daily:true,ms:o.dailyMs-(serverNow()-o.turnAt)};}
    var ms=o.clocks[color];if(running&&n>=2)ms-=serverNow()-o.turnAt;
    return {ms:ms,running:running,first:running&&n<2?o.firstMoveMs-(serverNow()-o.turnAt):null};
  }
  function fmt(ms){
    ms=Math.max(0,ms);if(ms>=86400000){var d=Math.floor(ms/86400000),h=Math.floor(ms%86400000/3600000);return d+' д '+h+' ч';}
    if(ms>=3600000)return Math.floor(ms/3600000)+' ч '+Math.floor(ms%3600000/60000)+' мин';
    var s=Math.ceil(ms/1000);if(ms<10000&&ms>0)return '0:'+('0'+Math.floor(ms/1000)).slice(-2)+'.'+Math.floor(ms%1000/100);
    return Math.floor(s/60)+':'+('0'+s%60).slice(-2);
  }
  var flagged=null,lastTick=0;
  function tickClocks(){
    if(S.mode!=='online'||!S.online)return;var bot=bottom();
    [['bottom-player',bot],['top-player',C.other(bot)]].forEach(function(pair){
      var el=$(pair[0]).querySelector('[data-timer]'),c=clockOf(pair[1]);if(!c)return;
      var text=c.daily?(c.ms==null?'':fmt(c.ms)):fmt(c.ms);el.textContent=text;
      el.classList.toggle('run',!!(c.running||(c.daily&&c.ms!=null)));el.classList.toggle('low',!!(c.ms!=null&&c.ms<(c.daily?3600000*3:20000)));
      var sub=$(pair[0]).querySelector('[data-state]');
      if(c.first!=null&&c.first>0)sub.textContent='первый ход: '+Math.ceil(c.first/1000)+' с';
      if(c.running&&c.ms<10000&&c.ms>0&&pair[1]===S.online.you){var sec=Math.ceil(c.ms/1000);if(sec!==lastTick){lastTick=sec;sfx('tick');}}
      var out=(c.first!=null&&c.first<=0)||(c.ms!=null&&c.ms<=0&&(c.running||c.daily));
      if(out&&S.online.status==='active'&&flagged!==S.online.version){flagged=S.online.version;call('flag',{game:S.online.id}).then(applyView).catch(function(){});}
    });
  }
  setInterval(function(){if(S.mode==='online'&&S.online&&S.online.status==='active')tickClocks();},100);

  // ---- moving --------------------------------------------------------------------------------------
  function humanTurn(){
    if(S.mode==='online')return !!(S.online&&S.online.status==='active'&&S.online.you===S.game.turn&&!S.sending);
    return !S.over&&!S.thinking&&(S.mode==='local'||S.game.turn===S.human);
  }
  function select(s){
    var g=S.game,p=g.b[s];
    if(p&&C.colorOf(p)===g.turn&&humanTurn()){S.selected=s;S.targets=g.legal().filter(function(m){return m.from===s;});haptic('select');}
    else{S.selected=-1;S.targets=[];}
    render();
  }
  function attempt(from,to,dragged){
    var options=S.targets.filter(function(m){return m.from===from&&m.to===to;});
    if(!options.length){var p=S.game.b[to];if(p&&C.colorOf(p)===S.game.turn)select(to);else{if(from!==to&&S.selected>=0)haptic('error');S.selected=-1;S.targets=[];render();}return;}
    if(options.length>1){if(P.autoQueen)return commit(options.filter(function(m){return m.promo==='q';})[0],dragged);return choosePromotion(options,dragged);}
    commit(options[0],dragged);
  }
  function choosePromotion(options,dragged){
    var row=$('promo-row'),white=S.game.turn==='w';row.innerHTML='';
    ['q','r','b','n'].forEach(function(t){var b=document.createElement('button');b.type='button';b.innerHTML=window.pieceSVG(white?t.toUpperCase():t);b.onclick=function(){hide('promo');commit(options.filter(function(m){return m.promo===t;})[0],dragged);};row.appendChild(b);});
    show('promo');
  }
  function feedback(capture){var check=S.game.inCheck();sfx(check?'check':capture?'capture':'move');haptic(capture?'medium':'light');if(check&&S.game.legal().length)flash('Шах!',900);}
  function commit(m,dragged){
    var g=S.game,capture=!!m.cap;S.started=true;
    if(!dragged)slide={from:m.from,to:m.to};
    g.play(m);S.selected=-1;S.targets=[];S.hint=null;feedback(capture);
    if(S.mode==='online')return sendMove(m);
    if(S.mode==='local'&&S.autoFlip)S.flipped=false;
    save();render();
    if(finish())return;
    if(S.mode==='ai'&&g.turn!==S.human)computer();
  }
  function computer(){
    S.thinking=true;var token=++S.token;render();
    setTimeout(function(){
      if(token!==S.token)return;
      C.think(S.game,S.level,function(m){
        if(token!==S.token)return;S.thinking=false;
        var move=m&&S.game.find(C.name(m.from)+C.name(m.to)+(m.promo||''));
        if(!move){render();return;}
        commit(move);
      });
    },S.level<=2?450:250);
  }

  // ---- end of a game against the computer or at one device ------------------------------------------
  var REASONS={checkmate:'Мат',stalemate:'Пат',fifty:'Правило 50 ходов',repetition:'Троекратное повторение',material:'Недостаточно фигур для мата',resign:'Сдача'};
  function finish(){
    var st=S.game.status();if(!st)return false;
    var winner=st==='checkmate'?C.other(S.game.turn):null;
    end(winner,st);return true;
  }
  function end(winner,reason){
    S.over={winner:winner,reason:reason};S.thinking=false;S.token++;
    var title,icon,text=REASONS[reason]+'.',outcome=null;
    if(S.mode==='ai'){
      outcome=!winner?'draw':winner===S.human?'win':'loss';
      title=outcome==='win'?'Победа!':outcome==='loss'?'Поражение':'Ничья';icon=outcome==='win'?'🏆':outcome==='loss'?'😔':'🤝';
      text+=' Соперник: '+LEVELS[S.level].name+'.';
      if(S.assisted)text+=' Тренировочная партия — в рейтинг не идёт.';
      else{S.pending.push({result:outcome,level:S.level,moves:Math.ceil(S.game.history.length/2),reason:REASONS[reason]});if(inside)text+=' Результат можно отправить в рейтинг Chess Orbit.';}
    }else{title=!winner?'Ничья':winner==='w'?'Белые победили':'Чёрные победили';icon=!winner?'🤝':winner==='w'?'♔':'♚';}
    sfx(outcome==='loss'?'lose':!winner?'draw':'win');haptic(outcome==='loss'?'error':'heavy');
    save(true);render();
    clearTimeout(S.resultTimer);S.resultTimer=setTimeout(function(){
      showResult(icon,title,text);
      $('r-send').hidden=!(inside&&S.pending.length);$('r-send').textContent=S.pending.length>1?'Отправить в рейтинг ('+S.pending.length+')':'Отправить в рейтинг';
    },reason==='resign'?150:700);
  }
  function showResult(icon,title,text){$('result-icon').textContent=icon;$('result-title').textContent=title;$('result-text').textContent=text;$('r-send').hidden=true;$('r-rematch').hidden=true;show('result');}
  function sendResults(){
    if(!inside||!S.pending.length)return;
    var results=S.pending.slice(-20);S.pending=[];
    save(true).then(function(){WebApp.sendData(JSON.stringify({results:results}));});
  }

  // ---- online --------------------------------------------------------------------------------------
  function call(method,params){if(!inside)return Promise.reject(new Error('Онлайн-игра доступна в Cipherion'));return WebApp.invokeBot(method,params||{});}
  function fail(e){toast((e&&e.message)||'Не получилось, попробуйте ещё раз');haptic('error');}
  function sync(v){if(v&&v.now){var off=v.now-Date.now();S.offset=Math.abs(off-S.offset)>400||!S.synced?off:S.offset*.7+off*.3;S.synced=true;}}
  // Open a game from the server: the board follows its moves from now on.
  function openOnline(v){
    if(S.mode!=='online'){S.offline={mode:S.mode,human:S.human,game:S.game,over:S.over,assisted:S.assisted,started:S.started};}
    clearTimeout(S.resultTimer);S.token++;S.thinking=false;S.mode='online';S.online=null;S.flipped=false;S.selected=-1;S.targets=[];S.hint=null;S.game=new C.Game();S.over=null;S.sending=false;
    hide('result');hide('invite');closeLobby();stopSeek(true);
    applyView(v,true);save();
  }
  function rebuild(moves){
    var g=S.game,h=g.history,same=h.length<=moves.length&&h.every(function(x,i){return x.uci===moves[i];});
    if(!same){g=new C.Game();S.game=g;}
    var played=null;for(var i=g.history.length;i<moves.length;i++){var m=g.find(moves[i]);if(!m)break;played={m:m,cap:!!m.cap};g.play(m);}
    return played;
  }
  function applyView(v,opening){
    if(!v||!v.id)return;
    if(S.mode!=='online'||(S.online&&S.online.id!==v.id&&!opening))return;
    if(S.online&&S.online.id===v.id&&v.version<S.online.version)return;
    sync(v);var was=S.online,wasActive=was&&was.status==='active';
    v.dailyMs=v.daily?(v.tc==='d1'?86400000:v.tc==='d3'?259200000:604800000):0;
    S.online=v;
    if(!S.sending){var played=rebuild(v.moves);if(played&&!opening&&was){slide={from:played.m.from,to:played.m.to};feedback(played.cap);}}
    S.selected=S.selected>=0&&humanTurn()?S.selected:-1;if(S.selected<0)S.targets=[];
    if(opening)sfx('start');
    render();
    if(v.status!=='active'&&(opening?false:wasActive))onlineOver(v);
    else if(v.status!=='active'&&opening)onlineOver(v,true);
    if(v.status==='active'&&v.drawOffer&&v.drawOffer!==v.you&&(!was||was.drawOffer!==v.drawOffer)){sfx('notify');haptic('medium');}
    renderRematch();
  }
  function sendMove(m){
    var o=S.online,ply=S.game.history.length-1;S.sending=true;render();
    call('move',{game:o.id,uci:C.name(m.from)+C.name(m.to)+(m.promo||''),ply:ply}).then(function(v){S.sending=false;applyView(v);save();})
      .catch(function(e){S.sending=false;fail(e);call('game',{game:o.id}).then(function(v){S.game=new C.Game();applyView(v);}).catch(function(){});});
  }
  function onlineOver(v,quiet){
    var you=v.you,win=v.result==='1-0'?'w':v.result==='0-1'?'b':null,aborted=v.status==='aborted';
    var outcome=aborted?'aborted':!win?'draw':win===you?'win':you?'loss':'over';
    var icon={win:'🏆',loss:'😔',draw:'🤝',aborted:'↩️',over:'🏁'}[outcome];
    var title={win:'Победа!',loss:'Поражение',draw:'Ничья',aborted:'Партия отменена',over:win==='w'?'Белые победили':'Чёрные победили'}[outcome];
    var text=v.reasonText?v.reasonText.charAt(0).toUpperCase()+v.reasonText.slice(1)+'.':'';
    if(v.rated&&you&&!aborted&&v.delta&&v.delta[you]!=null){var d=v.delta[you],r=(you==='w'?v.white:v.black).rating;text+=' Рейтинг ('+CATS[v.cat]+'): '+r+' ('+(d>=0?'+':'')+d+').';}
    else if(!v.rated&&!aborted)text+=' Товарищеская партия.';
    if(quiet)return;
    sfx(outcome==='win'?'win':outcome==='loss'?'lose':'draw');haptic(outcome==='loss'?'error':'heavy');
    clearTimeout(S.resultTimer);S.resultTimer=setTimeout(function(){showResult(icon,title,text);renderRematch();},v.reason==='resign'||aborted?150:700);
  }
  function renderRematch(){
    var o=S.online,b=$('r-rematch');if(S.mode!=='online'||!o||o.status==='active'||!o.you){b.hidden=true;return;}
    b.hidden=false;var r=o.rematch||'';
    if(r.indexOf('game:')===0){b.textContent='Открыть реванш';b.disabled=false;}
    else if(r===o.you){b.textContent='Реванш предложен…';b.disabled=true;}
    else if(r){b.textContent='Принять реванш';b.disabled=false;}
    else{b.textContent='Реванш';b.disabled=false;}
  }
  function backToOffline(){
    if(S.mode!=='online')return;var off=S.offline||{mode:'ai',human:'w',game:new C.Game(),over:null,assisted:false,started:false};
    S.mode=off.mode;S.human=off.human;S.game=off.game;S.over=off.over;S.assisted=off.assisted;S.started=off.started;S.online=null;S.offline=null;S.flipped=false;S.selected=-1;S.targets=[];save();render();
  }

  // ---- lobby ---------------------------------------------------------------------------------------
  var homeSeq=0;
  function openLobby(tab){
    $('lobby').hidden=false;document.body.classList.add('in-lobby');if(tab)goTab(tab);else goTab(S.tab);
    if(WebApp)WebApp.BackButton[S.mode==='online'&&S.online&&S.online.status==='active'?'show':'hide']();
    renderResume();refreshHome();
  }
  function closeLobby(){$('lobby').hidden=true;document.body.classList.remove('in-lobby');if(WebApp)WebApp.BackButton.show();}
  function goTab(tab){
    S.tab=tab;[].forEach.call(document.querySelectorAll('[data-tab]'),function(s){s.hidden=s.dataset.tab!==tab;});
    [].forEach.call($('lobby-tabs').children,function(b){b.classList.toggle('active',b.dataset.go===tab);});
    $('lobby-body').scrollTop=0;
    if(tab==='players')loadPlayers();if(tab==='top')loadLeaders();if(tab==='games')renderGames();
  }
  $('lobby-tabs').onclick=function(e){var b=e.target.closest('[data-go]');if(b){goTab(b.dataset.go);haptic('select');}};
  function renderResume(){
    var b=$('resume-btn'),o=S.online;
    if(S.mode==='online'&&o&&o.status==='active'){var opp=o.you==='w'?o.black:o.white;b.innerHTML='<span class="live"></span><span><b>Вернуться к партии</b><small>против '+esc(opp.name)+' · '+esc(o.label)+'</small></span>';b.hidden=false;return;}
    var canResume=S.mode!=='online'&&S.started&&S.game.history.length>0&&!S.over;
    if(canResume){b.innerHTML='<span class="bi">♟</span><span><b>Продолжить партию</b><small>'+(S.mode==='ai'?'с компьютером · '+esc(LEVELS[S.level].name):'вдвоём на одном устройстве')+' · ход '+(Math.floor(S.game.history.length/2)+1)+'</small></span>';b.hidden=false;}
    else b.hidden=true;
  }
  $('resume-btn').onclick=function(){closeLobby();render();if(S.mode==='ai'&&!S.over&&S.game.turn!==S.human)computer();};
  function refreshHome(){
    if(!inside)return Promise.resolve();var seq=++homeSeq;
    return call('home').then(function(h){if(seq!==homeSeq)return;S.home=h;sync(h);renderHome();}).catch(function(){});
  }
  function renderHome(){
    var h=S.home;if(!h)return;
    var best=Object.keys(CATS).map(function(c){return {c:c,r:h.me.ratings[c]};}).filter(function(x){return x.r.games;}).sort(function(a,b){return b.r.games-a.r.games;})[0];
    $('me-line').textContent=best?esc(h.me.name)+' · '+CATS[best.c]+' '+best.r.rating:h.me.name+' · онлайн-рейтинг 1200';
    var n=h.incoming.length+h.active.filter(function(g){return g.turn===g.you;}).length,badge=$('games-badge');badge.hidden=!n;badge.textContent=n;
    $('accept-ch').checked=h.me.acceptsChallenges;
    if(h.seek&&!seekState)startSeek(h.seek.tc,true);if(!h.seek&&seekState&&!seekState.local)stopSeek(true);
    if(S.tab==='games')renderGames();if(S.tab==='top')renderMyRatings();
  }
  function renderQuick(){
    var box=$('quick');box.innerHTML=QUICK.map(function(tc){var cat=catOf(tc);return '<button type="button" data-tc="'+tc+'"><b>'+tcShort(tc)+'</b><small>'+CAT_ICON[cat]+' '+CATS[cat]+'</small></button>';}).join('');
    box.onclick=function(e){var b=e.target.closest('[data-tc]');if(!b)return;if(seekState&&seekState.tc===b.dataset.tc){stopSeek();return;}startSeek(b.dataset.tc);};
  }
  function catOf(tc){if(tc.charAt(0)==='d')return 'daily';var p=tc.split('+'),t=Number(p[0])*60+40*Number(p[1]);return t<180?'bullet':t<600?'blitz':'rapid';}
  function tcShort(tc){if(tc.charAt(0)==='d'){var d=tc.slice(1);return d+(d==='1'?' день':d==='7'?' дней':' дня');}var p=tc.split('+');return p[1]==='0'?p[0]+' мин':p[0]+' | '+p[1];}

  // Quick play: waiting in the queue. The server forgets a seek after 90 s, so it is renewed while we wait.
  var seekState=null;
  function startSeek(tc,known){
    stopSeek(true);seekState={tc:tc,started:Date.now(),local:!known};
    $('seeking').hidden=false;$('seeking-text').textContent=tcShort(tc)+' · '+CATS[catOf(tc)];
    [].forEach.call($('quick').children,function(b){b.classList.toggle('active',b.dataset.tc===tc);});
    var go=function(){if(!seekState)return;call('seek',{tc:tc,rated:true}).then(function(r){if(r&&r.game&&r.game.id){haptic('success');openOnline(r.game);}else if(seekState)seekState.local=false;}).catch(function(e){stopSeek(true);fail(e);});};
    if(!known)go();seekState.timer=setInterval(go,45000);haptic('select');
  }
  function stopSeek(silent){
    if(!seekState)return;clearInterval(seekState.timer);seekState=null;$('seeking').hidden=true;
    [].forEach.call($('quick').children,function(b){b.classList.remove('active');});
    if(!silent)call('unseek').catch(function(){});
  }
  $('seek-cancel').onclick=function(){stopSeek();};
  $('to-players').onclick=function(){goTab('players');setTimeout(function(){$('player-q').focus();},50);};

  // ---- games tab -----------------------------------------------------------------------------------
  function personLine(p,extra){return '<span class="ava">'+initial(p.name)+'</span><span class="pl"><b>'+esc(p.name)+'</b><small>'+(p.username?'@'+esc(p.username)+' · ':'')+extra+'</small></span>';}
  function colorText(c,mine){if(c==='r')return 'цвет случайно';var mineColor=mine?c:(c==='w'?'b':'w');return mineColor==='w'?'вы белыми':'вы чёрными';}
  function renderGames(){
    var h=S.home,box=$('games-list');
    if(!inside){box.innerHTML='<p class="empty-note">Онлайн-партии доступны в Cipherion.</p>';return;}
    if(!h){box.innerHTML='<p class="empty-note">Загрузка…</p>';return;}
    var html='';
    if(h.incoming.length){html+='<h3>Вызовы вам</h3>'+h.incoming.map(function(c){return '<div class="item">'+personLine(c.from,c.from.ratings[c.cat].rating+' · '+esc(c.label)+' · '+(c.rated?'рейтинг':'без рейтинга')+' · '+colorText(c.color,false))+'<span class="acts"><button type="button" class="primary sm" data-accept="'+c.id+'">Принять</button><button type="button" class="secondary sm" data-decline="'+c.id+'">✕</button></span></div>';}).join('');}
    if(h.active.length){html+='<h3>Текущие партии</h3>'+h.active.map(function(g){var opp=g.you==='w'?g.black:g.white,yours=g.turn===g.you;return '<button type="button" class="item'+(yours?' yours':'')+'" data-game="'+g.id+'">'+personLine(opp,opp.rating+' · '+esc(g.label))+'<span class="tag'+(yours?' hot':'')+'">'+(yours?'Ваш ход':'Ход соперника')+'</span></button>';}).join('');}
    if(h.outgoing.length){html+='<h3>Ваши вызовы</h3>'+h.outgoing.map(function(c){return '<div class="item">'+personLine(c.to,esc(c.label)+' · ждём ответа')+'<span class="acts"><button type="button" class="secondary sm" data-cancel="'+c.id+'">Отозвать</button></span></div>';}).join('');}
    if(h.recent.length){html+='<h3>Сыгранные</h3>'+h.recent.map(function(g){var opp=g.you==='w'?g.black:g.white,win=g.result==='1-0'?'w':g.result==='0-1'?'b':null,res=g.status==='aborted'?['↩','отменена','']:!win?['½','ничья','draw']:win===g.you?['1','победа','win']:['0','поражение','loss'],d=g.rated&&g.delta&&g.delta[g.you]!=null&&g.status!=='aborted'?' · '+(g.delta[g.you]>=0?'+':'')+g.delta[g.you]:'';return '<button type="button" class="item" data-game="'+g.id+'">'+personLine(opp,esc(g.label)+' · '+g.moveCount+' пл.'+d)+'<span class="res '+res[2]+'" title="'+res[1]+'">'+res[0]+'</span></button>';}).join('');}
    if(!html)html='<div class="empty-card"><b>Пока нет партий</b><p>Начните быструю игру или вызовите кого-нибудь из игроков.</p><button type="button" class="primary" data-go-tab="play">Играть</button></div>';
    box.innerHTML=html;
  }
  $('games-list').onclick=function(e){
    var t=e.target.closest('[data-accept],[data-decline],[data-cancel],[data-game],[data-go-tab]');if(!t)return;
    if(t.dataset.goTab)return goTab(t.dataset.goTab);
    if(t.dataset.accept){t.disabled=true;call('accept',{id:t.dataset.accept}).then(function(r){openOnline(r.game);}).catch(function(e){fail(e);refreshHome();});}
    else if(t.dataset.decline)call('decline',{id:t.dataset.decline}).then(refreshHome).catch(fail);
    else if(t.dataset.cancel)call('cancel',{id:t.dataset.cancel}).then(refreshHome).catch(fail);
    else if(t.dataset.game)call('game',{game:t.dataset.game}).then(openOnline).catch(fail);
  };

  // ---- players tab ---------------------------------------------------------------------------------
  var playersSeq=0,playersTimer=0,playersCache={};
  function loadPlayers(){
    var box=$('players-list');if(!inside){box.innerHTML='<p class="empty-note">Поиск игроков доступен в Cipherion.</p>';return;}
    var q=$('player-q').value.trim(),seq=++playersSeq;
    if(!box.innerHTML)box.innerHTML='<p class="empty-note">Загрузка…</p>';
    call('players',{q:q}).then(function(list){
      if(seq!==playersSeq)return;playersCache={};list.forEach(function(p){playersCache[p.id]=p;});
      if(!list.length){box.innerHTML='<p class="empty-note">'+(q?'Никого не нашли. Попробуйте другое имя или @username.':'Найдите соперника по имени или @username — вызвать можно любого пользователя Cipherion.')+'</p>';return;}
      var head=q?'<h3>Найдено</h3>':'';var recent=!q&&list.some(function(p){return p.recent;});
      box.innerHTML=head+list.map(function(p,i){
        var r=p.ratings,best=Object.keys(CATS).filter(function(c){return r[c].games;}).map(function(c){return CAT_ICON[c]+' '+r[c].rating;}).join('  ')||'ещё не играл(а) онлайн';
        var title=!q&&recent&&i===0?'<h3>Недавние соперники</h3>':!q&&!p.recent&&(i===0||list[i-1].recent)?'<h3>Сильнейшие игроки</h3>':'';
        return title+'<div class="item">'+personLine(p,best)+'<span class="acts">'+(p.acceptsChallenges?'<button type="button" class="primary sm" data-challenge="'+p.id+'">Вызвать</button>':'<span class="tag">не принимает</span>')+'</span></div>';
      }).join('');
    }).catch(function(e){if(seq===playersSeq)box.innerHTML='<p class="empty-note">'+esc(e.message)+'</p>';});
  }
  $('player-q').oninput=function(){clearTimeout(playersTimer);playersTimer=setTimeout(loadPlayers,300);};
  $('players-list').onclick=function(e){var b=e.target.closest('[data-challenge]');if(b)openChallenge(playersCache[b.dataset.challenge]);};

  // ---- challenge dialog ----------------------------------------------------------------------------
  var ch={to:null,tc:'5+0',color:'r'};
  function openChallenge(p){
    if(!p)return;ch.to=p;
    $('ch-opp').innerHTML='<span class="ava big">'+initial(p.name)+'</span><b>'+esc(p.name)+'</b><small>'+(p.username?'@'+esc(p.username):'')+'</small>';
    var tcs=(S.home&&S.home.controls)||QUICK.map(function(tc){return {tc:tc};});
    $('ch-tc').innerHTML=tcs.map(function(c){var cat=catOf(c.tc);return '<button type="button" data-tc="'+c.tc+'"'+(c.tc===ch.tc?' class="active"':'')+'><b>'+tcShort(c.tc)+'</b><small>'+CAT_ICON[cat]+' '+p.ratings[cat].rating+'</small></button>';}).join('');
    [].forEach.call($('ch-color').children,function(b){b.classList.toggle('active',b.dataset.color===ch.color);});
    show('challenge');
  }
  $('ch-tc').onclick=function(e){var b=e.target.closest('[data-tc]');if(!b)return;ch.tc=b.dataset.tc;[].forEach.call(this.children,function(x){x.classList.toggle('active',x===b);});haptic('select');};
  $('ch-color').onclick=function(e){var b=e.target.closest('[data-color]');if(!b)return;ch.color=b.dataset.color;[].forEach.call(this.children,function(x){x.classList.toggle('active',x===b);});haptic('select');};
  $('ch-send').onclick=function(){
    var btn=this;btn.disabled=true;
    call('challenge',{to:ch.to.id,tc:ch.tc,color:ch.color,rated:$('ch-rated').checked}).then(function(){btn.disabled=false;hide('challenge');haptic('success');toast('Вызов отправлен — '+ch.to.name+' получит его в чате с Chess Orbit');refreshHome();})
      .catch(function(e){btn.disabled=false;fail(e);});
  };
  // An invitation opened from the bot's message (?c=…) or from a live notice.
  var invite=null;
  function showInvite(c){
    invite=c;var from=c.from;
    $('inv-title').textContent=from.name+' вызывает вас';
    $('inv-text').textContent=c.label+' · '+(c.rated?'рейтинговая':'товарищеская')+' · '+colorText(c.color,false)+'. Рейтинг соперника: '+from.ratings[c.cat].rating+'.';
    show('invite');sfx('notify');
  }
  $('inv-accept').onclick=function(){var b=this;b.disabled=true;call('accept',{id:invite.id}).then(function(r){b.disabled=false;openOnline(r.game);}).catch(function(e){b.disabled=false;hide('invite');fail(e);refreshHome();});};
  $('inv-decline').onclick=function(){hide('invite');call('decline',{id:invite.id}).then(function(){toast('Вызов отклонён');refreshHome();}).catch(fail);};

  // ---- leaderboard tab -----------------------------------------------------------------------------
  var leaderCat='blitz';
  function renderMyRatings(){
    var h=S.home,box=$('my-ratings');if(!h){box.innerHTML='';return;}
    box.innerHTML=Object.keys(CATS).map(function(c){var r=h.me.ratings[c];return '<div class="rt'+(c===leaderCat?' on':'')+'" data-cat="'+c+'"><small>'+CAT_ICON[c]+' '+CATS[c]+'</small><b>'+r.rating+'</b><span>'+(r.games?'+'+r.wins+' ='+r.draws+' −'+r.losses:'нет партий')+'</span></div>';}).join('');
  }
  function loadLeaders(){
    renderMyRatings();var box=$('leaders');if(!inside){box.innerHTML='<p class="empty-note">Рейтинг доступен в Cipherion.</p>';return;}
    call('leaders',{cat:leaderCat}).then(function(list){
      box.innerHTML=list.length?list.map(function(p,i){var mine=S.home&&p.id===S.home.me.id;return '<div class="item'+(mine?' mine':'')+'"><span class="place">'+(i<3?['🥇','🥈','🥉'][i]:i+1)+'</span>'+personLine(p,p.wins+' побед · '+p.games+' партий')+'<span class="score">'+p.rating+'</span></div>';}).join(''):'<p class="empty-note">В этой категории ещё никто не играл. Станьте первым!</p>';
    }).catch(function(){});
  }
  $('cats').onclick=function(e){var b=e.target.closest('[data-cat]');if(!b)return;leaderCat=b.dataset.cat;[].forEach.call(this.children,function(x){x.classList.toggle('active',x===b);});haptic('select');loadLeaders();};
  $('my-ratings').onclick=function(e){var b=e.target.closest('[data-cat]');if(b)$('cats').querySelector('[data-cat="'+b.dataset.cat+'"]').click();};

  // ---- settings ------------------------------------------------------------------------------------
  function renderSettings(){
    $('boards').innerHTML=BOARDS.map(function(b){return '<button type="button" data-board="'+b.id+'"'+(b.id===P.board?' class="active"':'')+' title="'+b.name+'"><i style="background:conic-gradient('+b.d+' 0 25%,'+b.l+' 0 50%,'+b.d+' 0 75%,'+b.l+' 0)"></i><small>'+b.name+'</small></button>';}).join('');
    $('sets').innerHTML=window.PIECE_SETS.map(function(s){return '<button type="button" data-set="'+s.id+'"'+(s.id===P.pieces?' class="active"':'')+'><span class="pv">'+window.pieceSVG('N',s.id)+window.pieceSVG('q',s.id)+'</span><small>'+s.name+'</small></button>';}).join('');
    $('toggles').innerHTML=TOGGLES.map(function(t){return '<label class="switch"><input type="checkbox" data-pref="'+t[0]+'"'+(P[t[0]]?' checked':'')+'><span>'+t[1]+'</span></label>';}).join('');
    var rows=['rnbqkbnr','pppp.ppp','....p...','....P...','PPPP.PPP','RNBQKBNR'],html='';
    rows.forEach(function(row,r){for(var f=0;f<8;f++){var c=row[f],last=P.last&&f===4&&(r===2||r===1);html+='<div class="sq'+((r+f)%2?' d':'')+(last?' last':'')+'">'+(c!=='.'?window.pieceSVG(c):'')+'</div>';}});
    $('preview').innerHTML=html;
  }
  function openSettings(){renderSettings();$('settings').querySelector('.online-only').hidden=!inside;show('settings');}
  $('boards').onclick=function(e){var b=e.target.closest('[data-board]');if(!b)return;P.board=b.dataset.board;applyPrefs();renderSettings();render();savePrefs();haptic('select');};
  $('sets').onclick=function(e){var b=e.target.closest('[data-set]');if(!b)return;P.pieces=b.dataset.set;applyPrefs();renderSettings();render();savePrefs();haptic('select');};
  $('toggles').onchange=function(e){var k=e.target.dataset.pref;if(!k)return;P[k]=e.target.checked;applyPrefs();renderSettings();render();savePrefs();if(k==='sound'&&P.sound)sfx('move');};
  $('accept-ch').onchange=function(){var v=this.checked;call('prefs',{challenges:v}).then(function(r){toast(r.acceptsChallenges?'Вызовы включены':'Другие игроки не смогут бросить вам вызов');}).catch(fail);};
  $('settings-close').onclick=function(){hide('settings');};
  $('l-settings').onclick=openSettings;

  // ---- dialogs -------------------------------------------------------------------------------------
  function show(id){$(id).hidden=false;}
  function hide(id){$(id).hidden=true;}
  function ask(title,text,yes,onYes){
    var sheet=document.createElement('div');sheet.className='sheet';
    sheet.innerHTML='<div class="card small"><h2></h2><p class="sub"></p><button type="button" class="primary wide" data-yes></button><button type="button" class="ghost wide" data-no>Отмена</button></div>';
    sheet.querySelector('h2').textContent=title;sheet.querySelector('p').textContent=text;sheet.querySelector('[data-yes]').textContent=yes;
    sheet.querySelector('[data-yes]').onclick=function(){sheet.remove();onYes();};sheet.querySelector('[data-no]').onclick=function(){sheet.remove();};
    document.body.appendChild(sheet);
  }
  // A rated game against the computer that is still going: leaving it counts as a loss.
  function ratedInProgress(){var src=S.mode==='online'?S.offline:S;return !!src&&src.mode==='ai'&&!src.over&&!src.assisted&&src.game.history.filter(function(h,i){return (i%2===0)===(src.human==='w');}).length>0;}

  // ---- new games against the computer or at one device ---------------------------------------------
  function renderLevels(){
    var lv=$('levels');lv.innerHTML='';
    for(var i=1;i<=5;i++){var b=document.createElement('button');b.type='button';b.dataset.level=i;b.innerHTML=i+'<small>'+LEVELS[i].short+'</small>';if(i===S.level)b.className='active';lv.appendChild(b);}
    $('level-note').textContent=LEVELS[S.level].name+' · '+LEVELS[S.level].rating+' — '+LEVELS[S.level].note;
    [].forEach.call($('colors').children,function(x){x.classList.toggle('active',x.dataset.color===S.colorChoice);});
    $('auto-flip').checked=S.autoFlip;
  }
  $('levels').onclick=function(e){var b=e.target.closest('[data-level]');if(!b)return;S.level=Number(b.dataset.level);[].forEach.call(this.children,function(x){x.classList.toggle('active',x===b);});$('level-note').textContent=LEVELS[S.level].name+' · '+LEVELS[S.level].rating+' — '+LEVELS[S.level].note;haptic('select');};
  $('colors').onclick=function(e){var b=e.target.closest('[data-color]');if(!b)return;S.colorChoice=b.dataset.color;[].forEach.call(this.children,function(x){x.classList.toggle('active',x===b);});haptic('select');};
  [].forEach.call(document.querySelectorAll('[data-open]'),function(b){b.onclick=function(){var pane=document.querySelector('[data-pane="'+b.dataset.open+'"]'),open=pane.hidden;[].forEach.call(document.querySelectorAll('[data-pane]'),function(p){p.hidden=true;});[].forEach.call(document.querySelectorAll('[data-open]'),function(x){x.classList.remove('open');});pane.hidden=!open;b.classList.toggle('open',open);haptic('select');};});
  function newGame(mode){
    if(S.mode==='online')backToOffline();
    clearTimeout(S.resultTimer);S.token++;S.thinking=false;S.mode=mode;S.autoFlip=$('auto-flip').checked;S.flipped=false;S.assisted=false;S.over=null;S.selected=-1;S.targets=[];S.hint=null;S.started=true;
    S.human=S.mode==='ai'?(S.colorChoice==='r'?(Math.random()<.5?'w':'b'):S.colorChoice):'w';
    S.game=new C.Game();closeLobby();hide('result');save(true);render();
    flash(S.mode==='ai'?(S.human==='w'?'Вы играете белыми':'Вы играете чёрными'):'Белые начинают',1200);
    if(S.mode==='ai'&&S.human==='b')computer();
  }
  [].forEach.call(document.querySelectorAll('[data-new]'),function(b){b.onclick=function(){
    var mode=b.dataset.new;
    if(ratedInProgress()){ask('Начать заново?','Текущая партия с компьютером будет засчитана как поражение.','Сдаться и начать',function(){
      if(S.mode==='online'){S.offline.over={winner:C.other(S.offline.human),reason:'resign'};S.pending.push({result:'loss',level:S.level,moves:Math.ceil(S.offline.game.history.length/2),reason:REASONS.resign});}
      else{end(C.other(S.human),'resign');clearTimeout(S.resultTimer);}
      hide('result');newGame(mode);});return;}
    newGame(mode);
  };});

  // ---- controls ------------------------------------------------------------------------------------
  $('undo-btn').onclick=function(){
    if(S.thinking||S.mode==='online')return;var g=S.game;if(!g.history.length)return;
    S.token++;S.thinking=false;
    if(S.mode==='ai'){S.assisted=true;g.undo();if(g.turn!==S.human&&g.history.length)g.undo();}
    else g.undo();
    S.over=null;S.selected=-1;S.targets=[];S.hint=null;hide('result');sfx('move');save();render();
    if(S.mode==='ai')flash('Ход отменён · партия тренировочная',1400);
  };
  $('hint-btn').onclick=function(){
    if(!humanTurn()||S.mode==='online')return;if(S.mode==='ai')S.assisted=true;
    flash('Ищу хороший ход…',700);
    setTimeout(function(){var m=C.hint(S.game);if(!m)return;S.hint=m;S.selected=-1;S.targets=[];render();flash(S.mode==='ai'?'Подсказка · партия тренировочная':'Подсказка',1300);save();},60);
  };
  $('flip-btn').onclick=function(){S.flipped=!S.flipped;haptic('select');render();if(S.mode!=='online')save();};
  $('draw-btn').onclick=function(){var o=S.online;if(!o)return;ask('Предложить ничью?','Если соперник согласится, партия закончится вничью.','Предложить',function(){call('draw',{game:o.id}).then(function(v){applyView(v);if(v.status==='active')toast('Ничья предложена');}).catch(fail);});};
  $('offer-yes').onclick=function(){var o=S.online;if(o)call('draw',{game:o.id}).then(applyView).catch(fail);};
  $('offer-no').onclick=function(){var o=S.online;if(o)call('decline_draw',{game:o.id}).then(applyView).catch(fail);};
  $('resign-btn').onclick=function(){
    if(S.mode==='online'){
      var o=S.online;if(!o||o.status!=='active')return;
      if(S.game.history.length<2)return ask('Отменить партию?','Пока не сделано по ходу, партию можно отменить без последствий для рейтинга.','Отменить партию',function(){call('abort',{game:o.id}).then(applyView).catch(fail);});
      return ask('Сдаться?',o.rated?'Партия закончится поражением, рейтинг изменится.':'Партия закончится поражением.','Сдаться',function(){call('resign',{game:o.id}).then(applyView).catch(fail);});
    }
    if(S.over||!S.game.history.length)return;
    var loser=S.mode==='ai'?S.human:S.game.turn;
    ask('Сдаться?',S.mode==='ai'?'Партия закончится поражением.':(loser==='w'?'Белые':'Чёрные')+' сдаются.','Сдаться',function(){end(C.other(loser),'resign');});
  };
  $('menu-btn').onclick=function(){renderControls();show('menu');};
  $('m-close').onclick=function(){hide('menu');};
  $('m-lobby').onclick=function(){hide('menu');openLobby();};
  $('m-settings').onclick=function(){hide('menu');openSettings();};
  $('m-send').onclick=function(){hide('menu');sendResults();};
  $('m-rules').onclick=function(){hide('menu');show('rules');};
  $('rules-close').onclick=function(){hide('rules');};
  $('r-send').onclick=sendResults;
  $('r-again').onclick=function(){hide('result');if(S.mode==='online'&&S.online&&S.online.status!=='active')backToOffline();openLobby(S.mode==='online'?'play':undefined);};
  $('r-review').onclick=function(){hide('result');};
  $('r-rematch').onclick=function(){
    var o=S.online;if(!o)return;var b=this;b.disabled=true;
    call('rematch',{game:o.id}).then(function(r){var g=r.game;if(g&&g.id!==o.id&&g.status){openOnline(g);return;}if(g)applyView(g);toast('Реванш предложен — ждём ответа соперника');}).catch(function(e){b.disabled=false;fail(e);});
  };
  [].forEach.call(document.querySelectorAll('[data-close]'),function(b){b.onclick=function(){b.closest('.sheet').hidden=true;};});
  [].forEach.call(document.querySelectorAll('.sheet'),function(sheet){sheet.addEventListener('click',function(e){if(e.target===sheet&&sheet.id!=='promo')sheet.hidden=true;});});
  if(WebApp)WebApp.BackButton.onClick(function(){
    var open=[].filter.call(document.querySelectorAll('.sheet'),function(s){return !s.hidden;});
    if(open.length){open[open.length-1].hidden=true;return;}
    if($('lobby').hidden)return openLobby();
    if(S.mode==='online'&&S.online&&S.online.status==='active'){closeLobby();render();return;}
    WebApp.close();
  });

  // ---- live events from the bot --------------------------------------------------------------------
  if(WebApp){
    WebApp.onEvent('botEvent',function(d){
      if(!d||!d.type)return;
      if(d.type==='game'){
        if(S.mode==='online'&&S.online&&d.game.id===S.online.id)applyView(d.game);
        else if(d.game.status==='active'&&d.game.moves&&d.game.moves.length%2===(d.game.you==='w'?0:1)&&d.game.daily){var opp=d.game.you==='w'?d.game.black:d.game.white;toast('Ваш ход в партии с '+opp.name,'Открыть',function(){openOnline(d.game);});}
        if(!$('lobby').hidden)refreshHome();
      }else if(d.type==='started'){
        var busy=S.mode==='online'&&S.online&&S.online.status==='active'&&S.online.id!==d.game.id;
        if(!busy&&!d.game.daily){haptic('success');openOnline(d.game);}
        else{var o2=d.game.you==='w'?d.game.black:d.game.white;toast('Партия с '+o2.name+' началась','Открыть',function(){openOnline(d.game);});}
        refreshHome();
      }else if(d.type==='challenge'){
        var c=d.challenge;refreshHome();
        if(!(S.mode==='online'&&S.online&&S.online.status==='active'))showInvite(c);
        else toast(c.from.name+' вызывает вас · '+c.label,'Смотреть',function(){showInvite(c);});
      }else if(d.type==='lobby')refreshHome();
    });
    // The live connection was lost and is back: catch up on whatever happened meanwhile.
    WebApp.onEvent('reconnected',function(){
      if(S.mode==='online'&&S.online)call('game',{game:S.online.id}).then(applyView).catch(function(){});
      refreshHome();
    });
  }

  // ---- pointer: tap or drag ------------------------------------------------------------------------
  var drag=null;
  function squareFromPoint(x,y){var r=board.getBoundingClientRect();if(x<r.left||y<r.top||x>=r.right||y>=r.bottom)return -1;var c=Math.floor((x-r.left)/r.width*8),row=Math.floor((y-r.top)/r.height*8);return squareAt(row*8+c);}
  board.addEventListener('pointerdown',function(e){
    if(e.button>0)return;ctx();var s=squareFromPoint(e.clientX,e.clientY);if(s<0)return;
    var g=S.game,p=g.b[s];
    if(S.selected>=0&&S.targets.some(function(m){return m.to===s;})){attempt(S.selected,s);return;}
    if(!(p&&C.colorOf(p)===g.turn&&humanTurn())){select(-1);return;}
    var wasSelected=S.selected===s;select(s);
    drag={from:s,x:e.clientX,y:e.clientY,moved:false,wasSelected:wasSelected,el:null,over:null};
    board.setPointerCapture(e.pointerId);e.preventDefault();
  });
  board.addEventListener('pointermove',function(e){
    if(!drag)return;
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
    if(!drag.moved){drag.moved=true;var size=board.getBoundingClientRect().width/8;drag.el=document.createElement('div');drag.el.className='drag';drag.el.style.width=drag.el.style.height=size+'px';drag.el.innerHTML=window.pieceSVG(S.game.b[drag.from]);document.body.appendChild(drag.el);var c=cellOf(drag.from);if(c)c.classList.add('lift');}
    drag.el.style.left=e.clientX+'px';drag.el.style.top=e.clientY+'px';
    var s=squareFromPoint(e.clientX,e.clientY);if(drag.over!==s){var old=drag.over>=0?cellOf(drag.over):null;if(old)old.classList.remove('over');drag.over=s;var cell=s>=0&&s!==drag.from?cellOf(s):null;if(cell)cell.classList.add('over');}
  });
  function endDrag(e,cancel){
    if(!drag)return;var d=drag;drag=null;
    if(d.el)d.el.remove();[].forEach.call(board.querySelectorAll('.lift,.over'),function(c){c.classList.remove('lift','over');});
    if(cancel)return render();
    if(d.moved){var s=squareFromPoint(e.clientX,e.clientY);if(s>=0&&s!==d.from)attempt(d.from,s,true);else render();}
    else if(d.wasSelected)select(-1);
  }
  board.addEventListener('pointerup',function(e){endDrag(e,false);});
  board.addEventListener('pointercancel',function(e){endDrag(e,true);});

  // ---- start ---------------------------------------------------------------------------------------
  build();renderQuick();renderLevels();applyPrefs();
  [].forEach.call(document.querySelectorAll('.online-only'),function(el){el.hidden=!inside;});$('offline-note').hidden=inside;
  render();
  var params=new URLSearchParams(location.search),openGame=params.get('g'),openChallengeId=params.get('c');
  load().then(function(res){
    var saved=res[0],prefs=res[1];
    if(prefs)Object.keys(P).forEach(function(k){if(typeof prefs[k]===typeof P[k])P[k]=prefs[k];});
    else if(saved){if(saved.sound===false)P.sound=false;if(saved.coords===false)P.coords=false;}
    applyPrefs();
    var resumeOnline=null;
    if(saved&&saved.v===1){
      ['level','human','autoFlip','assisted','started'].forEach(function(k){if(saved[k]!==undefined)S[k]=saved[k];});
      S.mode=saved.mode==='local'?'local':'ai';
      S.level=Math.max(1,Math.min(5,Number(S.level)||3));S.pending=Array.isArray(saved.pending)?saved.pending.slice(-20):[];S.colorChoice=S.human;
      var g=new C.Game();(saved.moves||[]).every(function(u){var m=g.find(u);if(!m)return false;g.play(m);return true;});S.game=g;
      var st=g.status();if(st)S.over={winner:st==='checkmate'?C.other(g.turn):null,reason:st};else if(saved.over)S.over={winner:null,reason:'resign'};
      resumeOnline=saved.online;renderLevels();
      if(S.pending.length&&inside)toast('Есть результаты для рейтинга — откройте меню, чтобы отправить');
    }
    render();openLobby();
    if(!inside)return;
    if(openChallengeId)return call('challenge_info',{id:openChallengeId}).then(function(c){
      if(c.game)return call('game',{game:c.game}).then(openOnline);
      if(c.status!=='open'||c.expires<serverNow()){toast(c.status==='declined'?'Вызов отклонён':c.status==='cancelled'?'Вызов отозван':'Вызов уже неактуален');return;}
      if(user&&c.from.id===user.id)return goTab('games');
      showInvite(c);
    }).catch(fail);
    var gid=openGame||resumeOnline;
    if(gid)call('game',{game:gid}).then(function(v){if(openGame||v.status==='active')openOnline(v);}).catch(function(e){if(openGame)fail(e);});
  });
})();
