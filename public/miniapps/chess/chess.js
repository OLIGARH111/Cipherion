// «Шахматы Cipherion» — the mini app of the Chess Orbit bot: the board, the start screen and the game flow.
// Rules and the computer are in engine.js, the pieces in pieces.js. Progress is kept in the bot's CloudStorage;
// finished rated games go to the bot with sendData (it keeps the rating, server/chess-bot.js).
(function(){
  'use strict';
  var C=window.CipherionChess,WebApp=window.Cipherion&&window.Cipherion.WebApp,$=function(id){return document.getElementById(id);};
  var inside=!!(WebApp&&WebApp.isInsideCipherion);
  var LEVELS=[null,{name:'Новичок',short:'Новичок',rating:600,note:'Часто ошибается — идеально, чтобы выучить ходы'},{name:'Любитель',short:'Любитель',rating:900,note:'Знает правила, но видит только ближайший ход'},{name:'Клубный игрок',short:'Клуб',rating:1200,note:'Считает на три хода и не отдаёт фигуры просто так'},{name:'Кандидат в мастера',short:'КМС',rating:1500,note:'Думает около секунды и наказывает за ошибки'},{name:'Мастер',short:'Мастер',rating:1800,note:'Самый сильный: считает глубоко, около двух секунд на ход'}];
  var RU={K:'Кр',Q:'Ф',R:'Л',B:'С',N:'К'};
  var me=(WebApp&&WebApp.initDataUnsafe&&WebApp.initDataUnsafe.user&&(WebApp.initDataUnsafe.user.name||WebApp.initDataUnsafe.user.first_name))||'Вы';
  var S={mode:'ai',level:3,human:'w',colorChoice:'w',autoFlip:true,flipped:false,assisted:false,sound:true,coords:true,pending:[],game:new C.Game(),over:null,selected:-1,targets:[],hint:null,thinking:false,token:0,started:false};

  // ---- theme ---------------------------------------------------------------------------------------
  function applyTheme(){
    var scheme=WebApp&&WebApp.colorScheme;document.documentElement.classList.toggle('light',scheme==='light');
    try{if(WebApp){var bg=getComputedStyle(document.documentElement).getPropertyValue('--cipherion-bg-color').trim();if(bg){WebApp.setHeaderColor(bg);WebApp.setBackgroundColor(bg);}}}catch(e){}
  }
  if(WebApp){WebApp.onEvent('themeChanged',applyTheme);WebApp.ready();WebApp.expand();}
  applyTheme();

  // ---- sound and haptics ---------------------------------------------------------------------------
  var audio=null,noise=null;
  function ctx(){if(!audio){var A=window.AudioContext||window.webkitAudioContext;if(!A)return null;audio=new A();var len=audio.sampleRate*.2;noise=audio.createBuffer(1,len,audio.sampleRate);var d=noise.getChannelData(0);for(var i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3);}if(audio.state==='suspended')audio.resume();return audio;}
  function knock(freq,gain,when){var a=ctx();if(!a)return;var t=a.currentTime+(when||0),src=a.createBufferSource(),f=a.createBiquadFilter(),g=a.createGain();src.buffer=noise;f.type='bandpass';f.frequency.value=freq;f.Q.value=3;g.gain.setValueAtTime(gain,t);g.gain.exponentialRampToValueAtTime(.001,t+.12);src.connect(f);f.connect(g);g.connect(a.destination);src.start(t);src.stop(t+.15);}
  function tone(freq,dur,when,gain){var a=ctx();if(!a)return;var t=a.currentTime+(when||0),o=a.createOscillator(),g=a.createGain();o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(gain||.08,t+.01);g.gain.exponentialRampToValueAtTime(.001,t+dur);o.connect(g);g.connect(a.destination);o.start(t);o.stop(t+dur+.02);}
  function sfx(kind){
    if(!S.sound)return;try{
      if(kind==='move')knock(1800,.9);
      else if(kind==='capture'){knock(900,1.2);knock(2400,.5,.03);}
      else if(kind==='check'){knock(1600,.8);tone(880,.18,.02);tone(660,.22,.12);}
      else if(kind==='win'){[523,659,784,1047].forEach(function(f,i){tone(f,.35,i*.11,.09);});}
      else if(kind==='lose'){[392,330,262].forEach(function(f,i){tone(f,.4,i*.16,.08);});}
      else if(kind==='draw'){tone(523,.3,0,.07);tone(523,.3,.18,.07);}
    }catch(e){}
  }
  function haptic(kind){try{if(!WebApp)return;if(kind==='select')WebApp.HapticFeedback.selectionChanged();else if(kind==='error')WebApp.HapticFeedback.notificationOccurred('error');else WebApp.HapticFeedback.impactOccurred(kind||'light');}catch(e){}}

  // ---- storage -------------------------------------------------------------------------------------
  var saveTimer=0;
  function snapshot(){return JSON.stringify({v:1,mode:S.mode,level:S.level,human:S.human,autoFlip:S.autoFlip,flipped:S.flipped,assisted:S.assisted,sound:S.sound,coords:S.coords,started:S.started,over:!!S.over,pending:S.pending.slice(-20),moves:S.game.history.map(function(h){return h.uci;})});}
  function save(now){
    clearTimeout(saveTimer);if(!inside)return Promise.resolve();
    var run=function(){var data=snapshot();if(data.length>4000){var o=JSON.parse(data);o.moves=[];o.started=false;data=JSON.stringify(o);}return WebApp.CloudStorage.setItem('chess',data).catch(function(){});};
    if(now)return run();saveTimer=setTimeout(run,400);return Promise.resolve();
  }
  function load(){
    if(!inside)return Promise.resolve(null);
    return WebApp.CloudStorage.getItem('chess').then(function(raw){try{return raw?JSON.parse(raw):null;}catch(e){return null;}}).catch(function(){return null;});
  }

  // ---- board ---------------------------------------------------------------------------------------
  var board=$('board'),cells=[];
  function bottom(){var base=S.mode==='ai'?S.human:(S.autoFlip?S.game.turn:'w');return S.flipped?C.other(base):base;}
  // The square drawn at grid cell i (0 = top left) for the current orientation.
  function squareAt(i){var r=i>>3,f=i&7;return bottom()==='w'?r*16+f:(7-r)*16+(7-f);}
  function cellOf(s){for(var i=0;i<64;i++)if(squareAt(i)===s)return cells[i];return null;}
  function build(){board.innerHTML='';cells=[];for(var i=0;i<64;i++){var d=document.createElement('div');d.className='sq';d.setAttribute('role','gridcell');board.appendChild(d);cells.push(d);}}
  function lastMove(){var h=S.game.history;return h.length?h[h.length-1].move:null;}
  function render(){
    var g=S.game,last=lastMove(),checkSq=g.inCheck()?g.king[g.turn]:-1,targetsTo={};
    S.targets.forEach(function(m){targetsTo[m.to]=m;});
    board.classList.toggle('no-coords',!S.coords);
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
    renderPlayers();renderMoves();renderControls();
  }
  function material(){
    var count={},start={p:8,n:2,b:2,r:2,q:1},g=S.game;
    for(var s=0;s<128;s++){if(s&0x88){s+=7;continue;}var p=g.b[s];if(p)count[p]=(count[p]||0)+1;}
    function lost(color){var out=[];['q','r','b','n','p'].forEach(function(t){var key=color==='w'?t.toUpperCase():t,n=Math.max(0,start[t]-(count[key]||0));for(var i=0;i<n;i++)out.push(key);});return out;}
    var sum=function(list){return list.reduce(function(a,p){return a+C.VALUE[p.toLowerCase()];},0);};
    var lw=lost('w'),lb=lost('b');return {w:lb,b:lw,diff:(sum(lb)-sum(lw))/100};
  }
  function renderPlayers(){
    var m=material(),bot=bottom(),g=S.game;
    [['bottom-player',bot],['top-player',C.other(bot)]].forEach(function(pair){
      var el=$(pair[0]),color=pair[1],name;
      if(S.mode==='ai')name=color===S.human?me:'Компьютер · '+LEVELS[S.level].name;else name=color==='w'?'Белые':'Чёрные';
      el.querySelector('[data-name]').textContent=name;
      el.querySelector('[data-side]').innerHTML=window.pieceSVG(S.mode==='ai'&&color!==S.human?(color==='w'?'Q':'q'):(color==='w'?'K':'k'));
      var caps=m[color],adv=color==='w'?m.diff:-m.diff;
      el.querySelector('[data-captured]').innerHTML=caps.map(function(p){return window.pieceSVG(p);}).join('')+(adv>0?'<em>+'+adv+'</em>':'');
      var turn=!S.over&&g.turn===color;el.classList.toggle('turn',turn);
      el.querySelector('[data-state]').textContent=turn?(S.thinking&&S.mode==='ai'&&color!==S.human?'думает…':'ходит'):'';
    });
    document.body.classList.toggle('thinking',S.thinking);
  }
  function ruSan(san){return san.replace(/^[KQRBN]/,function(c){return RU[c];}).replace(/=([QRBN])/,function(_,c){return '='+RU[c];});}
  function renderMoves(){
    var box=$('moves'),h=S.game.history;
    if(!h.length){box.innerHTML='<span class="empty">Ходов пока нет</span>';return;}
    var html='';for(var i=0;i<h.length;i++){if(i%2===0)html+='<span class="n">'+(i/2+1)+'.</span>';html+='<span'+(i===h.length-1?' class="cur"':'')+'>'+ruSan(h[i].san)+'</span>';}
    box.innerHTML=html;box.scrollLeft=box.scrollWidth;
  }
  function renderControls(){
    var h=S.game.history.length;
    $('undo-btn').disabled=S.thinking||!h||(S.mode==='ai'&&h<2&&S.human==='w')||(S.mode==='ai'&&S.human==='b'&&h<3&&S.game.turn==='b');
    $('hint-btn').disabled=S.thinking||!!S.over||(S.mode==='ai'&&S.game.turn!==S.human);
    $('resign-btn').disabled=!!S.over||!h;
    $('m-send').hidden=!(inside&&S.pending.length);
    $('m-send').textContent='🏆 Отправить результаты в рейтинг ('+S.pending.length+')';
  }
  var statusTimer=0;
  function flash(text,ms){var el=$('status');el.textContent=text;el.classList.add('show');clearTimeout(statusTimer);statusTimer=setTimeout(function(){el.classList.remove('show');},ms||1300);}
  var toastTimer=0;
  function toast(text){var el=$('toast');el.textContent=text;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(function(){el.hidden=true;},2600);}

  // ---- moving --------------------------------------------------------------------------------------
  function humanTurn(){return !S.over&&!S.thinking&&(S.mode==='local'||S.game.turn===S.human);}
  function select(s){
    var g=S.game,p=g.b[s];
    if(p&&C.colorOf(p)===g.turn&&humanTurn()){S.selected=s;S.targets=g.legal().filter(function(m){return m.from===s;});haptic('select');}
    else{S.selected=-1;S.targets=[];}
    render();
  }
  function attempt(from,to){
    var options=S.targets.filter(function(m){return m.from===from&&m.to===to;});
    if(!options.length){var p=S.game.b[to];if(p&&C.colorOf(p)===S.game.turn)select(to);else{if(from!==to&&S.selected>=0)haptic('error');S.selected=-1;S.targets=[];render();}return;}
    if(options.length>1)return choosePromotion(options);
    commit(options[0]);
  }
  function choosePromotion(options){
    var row=$('promo-row'),white=S.game.turn==='w';row.innerHTML='';
    ['q','r','b','n'].forEach(function(t){var b=document.createElement('button');b.type='button';b.innerHTML=window.pieceSVG(white?t.toUpperCase():t);b.onclick=function(){hide('promo');commit(options.filter(function(m){return m.promo===t;})[0]);};row.appendChild(b);});
    show('promo');
  }
  function commit(m){
    var g=S.game,capture=!!m.cap;S.started=true;
    g.play(m);S.selected=-1;S.targets=[];S.hint=null;
    var check=g.inCheck();sfx(check?'check':capture?'capture':'move');haptic(capture?'medium':'light');
    if(S.mode==='local'&&S.autoFlip)S.flipped=false;
    save();render();
    if(check&&!g.legal().length);else if(check)flash('Шах!',900);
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

  // ---- end of the game -----------------------------------------------------------------------------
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
      $('result-icon').textContent=icon;$('result-title').textContent=title;$('result-text').textContent=text;
      $('r-send').hidden=!(inside&&S.pending.length);$('r-send').textContent=S.pending.length>1?'Отправить в рейтинг ('+S.pending.length+')':'Отправить в рейтинг';
      show('result');
    },reason==='resign'?150:700);
  }
  function sendResults(){
    if(!inside||!S.pending.length)return;
    var results=S.pending.slice(-20);S.pending=[];
    save(true).then(function(){WebApp.sendData(JSON.stringify({results:results}));});
  }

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
  function ratedInProgress(){return S.mode==='ai'&&!S.over&&!S.assisted&&S.game.history.filter(function(h,i){return (i%2===0)===(S.human==='w');}).length>0;}

  // ---- start screen --------------------------------------------------------------------------------
  var startMode='ai';
  function openStart(canResume){
    $('resume-btn').hidden=!canResume;$('close-start').hidden=!(S.started&&!canResume&&$('start').dataset.fromGame==='1');
    var lv=$('levels');lv.innerHTML='';
    for(var i=1;i<=5;i++){var b=document.createElement('button');b.type='button';b.dataset.level=i;b.innerHTML=i+'<small>'+LEVELS[i].short+'</small>';if(i===S.level)b.className='active';lv.appendChild(b);}
    lv.onclick=function(e){var b=e.target.closest('[data-level]');if(!b)return;S.level=Number(b.dataset.level);[].forEach.call(lv.children,function(x){x.classList.toggle('active',x===b);});$('level-note').textContent=LEVELS[S.level].name+' · '+LEVELS[S.level].rating+' — '+LEVELS[S.level].note;haptic('select');};
    $('level-note').textContent=LEVELS[S.level].name+' · '+LEVELS[S.level].rating+' — '+LEVELS[S.level].note;
    setTab(S.mode);
    [].forEach.call($('colors').children,function(x){x.classList.toggle('active',x.dataset.color===S.colorChoice);});
    $('auto-flip').checked=S.autoFlip;
    show('start');
  }
  function setTab(mode){startMode=mode;[].forEach.call(document.querySelectorAll('[data-mode]'),function(b){b.classList.toggle('active',b.dataset.mode===mode);});[].forEach.call(document.querySelectorAll('[data-pane]'),function(p){p.hidden=p.dataset.pane!==mode;});}
  document.querySelector('.tabs').onclick=function(e){var b=e.target.closest('[data-mode]');if(b){setTab(b.dataset.mode);haptic('select');}};
  $('colors').onclick=function(e){var b=e.target.closest('[data-color]');if(!b)return;S.colorChoice=b.dataset.color;[].forEach.call($('colors').children,function(x){x.classList.toggle('active',x===b);});haptic('select');};
  function newGame(){
    clearTimeout(S.resultTimer);S.token++;S.thinking=false;S.mode=startMode;S.autoFlip=$('auto-flip').checked;S.flipped=false;S.assisted=false;S.over=null;S.selected=-1;S.targets=[];S.hint=null;S.started=true;
    S.human=S.mode==='ai'?(S.colorChoice==='r'?(Math.random()<.5?'w':'b'):S.colorChoice):'w';
    S.game=new C.Game();hide('start');hide('result');save(true);render();
    flash(S.mode==='ai'?(S.human==='w'?'Вы играете белыми':'Вы играете чёрными'):'Белые начинают',1200);
    if(S.mode==='ai'&&S.human==='b')computer();
  }
  $('new-btn').onclick=function(){
    if(ratedInProgress()){ask('Начать заново?','Текущая партия с компьютером будет засчитана как поражение.','Сдаться и начать',function(){end(C.other(S.human),'resign');hide('result');newGame();});return;}
    newGame();
  };
  $('resume-btn').onclick=function(){hide('start');render();if(S.mode==='ai'&&!S.over&&S.game.turn!==S.human)computer();};
  $('close-start').onclick=function(){hide('start');};

  // ---- controls ------------------------------------------------------------------------------------
  $('undo-btn').onclick=function(){
    if(S.thinking)return;var g=S.game;if(!g.history.length)return;
    S.token++;S.thinking=false;
    if(S.mode==='ai'){S.assisted=true;g.undo();if(g.turn!==S.human&&g.history.length)g.undo();}
    else g.undo();
    S.over=null;S.selected=-1;S.targets=[];S.hint=null;hide('result');sfx('move');save();render();
    if(S.mode==='ai')flash('Ход отменён · партия тренировочная',1400);
  };
  $('hint-btn').onclick=function(){
    if(!humanTurn())return;if(S.mode==='ai')S.assisted=true;
    flash('Ищу хороший ход…',700);
    setTimeout(function(){var m=C.hint(S.game);if(!m)return;S.hint=m;S.selected=-1;S.targets=[];render();flash(S.mode==='ai'?'Подсказка · партия тренировочная':'Подсказка',1300);save();},60);
  };
  $('flip-btn').onclick=function(){S.flipped=!S.flipped;haptic('select');render();save();};
  $('resign-btn').onclick=function(){
    if(S.over||!S.game.history.length)return;
    var loser=S.mode==='ai'?S.human:S.game.turn;
    ask('Сдаться?',S.mode==='ai'?'Партия закончится поражением.':(loser==='w'?'Белые':'Чёрные')+' сдаются.','Сдаться',function(){end(C.other(loser),'resign');});
  };
  $('menu-btn').onclick=function(){$('m-sound').textContent='🔊 Звук: '+(S.sound?'вкл':'выкл');$('m-coords').textContent='🔤 Координаты: '+(S.coords?'вкл':'выкл');renderControls();show('menu');};
  $('m-close').onclick=function(){hide('menu');};
  $('m-new').onclick=function(){hide('menu');$('start').dataset.fromGame='1';openStart(false);};
  $('m-sound').onclick=function(){S.sound=!S.sound;this.textContent='🔊 Звук: '+(S.sound?'вкл':'выкл');save();if(S.sound)sfx('move');};
  $('m-coords').onclick=function(){S.coords=!S.coords;this.textContent='🔤 Координаты: '+(S.coords?'вкл':'выкл');render();save();};
  $('m-send').onclick=function(){hide('menu');sendResults();};
  $('m-rules').onclick=function(){hide('menu');show('rules');};
  $('rules-close').onclick=function(){hide('rules');};
  $('r-send').onclick=sendResults;
  $('r-again').onclick=function(){hide('result');$('start').dataset.fromGame='0';openStart(false);};
  $('r-review').onclick=function(){hide('result');};
  [].forEach.call(document.querySelectorAll('.sheet'),function(sheet){sheet.addEventListener('click',function(e){if(e.target===sheet&&sheet.id!=='promo'&&sheet.id!=='start')sheet.hidden=true;});});
  if(WebApp)WebApp.BackButton.onClick(function(){var open=[].filter.call(document.querySelectorAll('.sheet'),function(s){return !s.hidden&&s.id!=='start';});if(open.length)open[open.length-1].hidden=true;else WebApp.close();});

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
    if(d.moved){var s=squareFromPoint(e.clientX,e.clientY);if(s>=0&&s!==d.from)attempt(d.from,s);else render();}
    else if(d.wasSelected)select(-1);
  }
  board.addEventListener('pointerup',function(e){endDrag(e,false);});
  board.addEventListener('pointercancel',function(e){endDrag(e,true);});

  // ---- start ---------------------------------------------------------------------------------------
  build();
  document.querySelector('.hero-piece').innerHTML=window.pieceSVG('N');
  render();
  load().then(function(saved){
    if(saved&&saved.v===1){
      ['mode','level','human','autoFlip','flipped','assisted','sound','coords','started'].forEach(function(k){if(saved[k]!==undefined)S[k]=saved[k];});
      S.level=Math.max(1,Math.min(5,Number(S.level)||3));S.pending=Array.isArray(saved.pending)?saved.pending.slice(-20):[];S.colorChoice=S.human;
      var g=new C.Game();(saved.moves||[]).every(function(u){var m=g.find(u);if(!m)return false;g.play(m);return true;});S.game=g;
      var st=g.status();if(st)S.over={winner:st==='checkmate'?C.other(g.turn):null,reason:st};else if(saved.over)S.over={winner:null,reason:'resign'};
      render();
      if(S.pending.length&&inside)toast('Есть результаты для рейтинга — откройте меню, чтобы отправить');
      var canResume=S.started&&g.history.length>0&&!S.over;
      $('start').dataset.fromGame='0';openStart(canResume);
    }else{$('start').dataset.fromGame='0';openStart(false);}
  });
})();
