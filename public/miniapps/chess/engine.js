// «Шахматы Cipherion» — the rules and the computer opponent. A classic script: in the mini app it defines
// window.CipherionChess, in Node (tests/chess.test.js) it is loaded through module.exports.
// Board: 0x88, square = rank*16 + file, rank 0 is the 8th rank (black's side). Pieces are FEN letters.
(function(root){
  'use strict';
  var START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  var KN=[-33,-31,-18,-14,14,18,31,33],KG=[-17,-16,-15,-1,1,15,16,17],BD=[-17,-15,15,17],RD=[-16,-1,1,16];
  var VALUE={p:100,n:320,b:330,r:500,q:900,k:0};
  var MATE=100000,INF=1e9;
  // Castling rights kept after a move from or to a square: bits K=1 Q=2 k=4 q=8.
  var KEEP=new Array(128).fill(15);KEEP[0x74]=12;KEEP[0x70]=13;KEEP[0x77]=14;KEEP[0x04]=3;KEEP[0x00]=7;KEEP[0x07]=11;
  function colorOf(p){return p===p.toUpperCase()?'w':'b';}
  function other(c){return c==='w'?'b':'w';}
  function sq(r,f){return r*16+f;}
  function name(s){return 'abcdefgh'[s&7]+(8-(s>>4));}
  function parse(n){return sq(8-Number(n[1]),n.charCodeAt(0)-97);}

  // Piece-square tables, white's view, 64 entries from a8 to h1.
  var PST={
    p:[0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,25,25,10,5,5,0,0,0,20,20,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
    n:[-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
    b:[-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
    r:[0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
    q:[-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
    k:[-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20],
    ke:[-50,-40,-30,-20,-20,-30,-40,-50,-30,-20,-10,0,0,-10,-20,-30,-30,-10,20,30,30,20,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,20,30,30,20,-10,-30,-30,-30,0,0,0,0,-30,-30,-50,-30,-30,-30,-30,-30,-30,-50]
  };

  function Game(fen){this.load(fen||START);}
  Game.prototype.load=function(fen){
    var parts=String(fen).trim().split(/\s+/),r=0,f=0;this.b=new Array(128).fill('');
    for(var i=0;i<parts[0].length;i++){var c=parts[0][i];if(c==='/'){r++;f=0;}else if(/\d/.test(c))f+=Number(c);else{this.b[sq(r,f)]=c;f++;}}
    var cas=parts[2]||'-';this.turn=parts[1]==='b'?'b':'w';
    this.castle=(cas.indexOf('K')>=0?1:0)|(cas.indexOf('Q')>=0?2:0)|(cas.indexOf('k')>=0?4:0)|(cas.indexOf('q')>=0?8:0);
    this.ep=!parts[3]||parts[3]==='-'?-1:parse(parts[3]);this.half=Number(parts[4])||0;this.full=Number(parts[5])||1;
    this.stack=[];this.history=[];this.king={w:-1,b:-1};
    for(var s=0;s<128;s++){if(s&0x88){s+=7;continue;}if(this.b[s]==='K')this.king.w=s;if(this.b[s]==='k')this.king.b=s;}
    this.keys=[this.key()];
  };
  Game.prototype.key=function(){return this.b.join(',')+this.turn+this.castle+this.ep;};
  Game.prototype.fen=function(){
    var out='';for(var r=0;r<8;r++){var empty=0;for(var f=0;f<8;f++){var p=this.b[sq(r,f)];if(!p)empty++;else{if(empty)out+=empty;empty=0;out+=p;}}if(empty)out+=empty;if(r<7)out+='/';}
    var cas=(this.castle&1?'K':'')+(this.castle&2?'Q':'')+(this.castle&4?'k':'')+(this.castle&8?'q':'');
    return out+' '+this.turn+' '+(cas||'-')+' '+(this.ep<0?'-':name(this.ep))+' '+this.half+' '+this.full;
  };
  Game.prototype.attacked=function(s,by){
    var b=this.b,t,d,i,p;
    if(by==='w'){if(!((s+15)&0x88)&&b[s+15]==='P')return true;if(!((s+17)&0x88)&&b[s+17]==='P')return true;}
    else{if(!((s-15)&0x88)&&b[s-15]==='p')return true;if(!((s-17)&0x88)&&b[s-17]==='p')return true;}
    var N=by==='w'?'N':'n',K=by==='w'?'K':'k',B=by==='w'?'B':'b',R=by==='w'?'R':'r',Q=by==='w'?'Q':'q';
    for(i=0;i<8;i++){t=s+KN[i];if(!(t&0x88)&&b[t]===N)return true;t=s+KG[i];if(!(t&0x88)&&b[t]===K)return true;}
    for(i=0;i<4;i++){d=BD[i];t=s+d;while(!(t&0x88)){p=b[t];if(p){if(p===B||p===Q)return true;break;}t+=d;}
      d=RD[i];t=s+d;while(!(t&0x88)){p=b[t];if(p){if(p===R||p===Q)return true;break;}t+=d;}}
    return false;
  };
  Game.prototype.inCheck=function(side){side=side||this.turn;return this.king[side]>=0&&this.attacked(this.king[side],other(side));};
  // Pseudo-legal moves of the side to move; captures only for the quiescence search.
  Game.prototype.gen=function(capturesOnly){
    var b=this.b,us=this.turn,them=other(us),out=[],s,p,t,x,q,i,d,dirs;
    function push(from,to,piece,cap,flag){
      if((piece==='P'&&(to>>4)===0)||(piece==='p'&&(to>>4)===7)){for(var k=0;k<4;k++)out.push({from:from,to:to,piece:piece,cap:cap,promo:'qrbn'[k],flag:flag});}
      else out.push({from:from,to:to,piece:piece,cap:cap,flag:flag});
    }
    for(s=0;s<128;s++){
      if(s&0x88){s+=7;continue;}p=b[s];if(!p||colorOf(p)!==us)continue;t=p.toLowerCase();
      if(t==='p'){
        var dir=us==='w'?-16:16,one=s+dir,startRank=us==='w'?6:1,promoRank=us==='w'?0:7;
        if(!(one&0x88)&&!b[one]&&(!capturesOnly||(one>>4)===promoRank)){push(s,one,p,'','');if(!capturesOnly&&(s>>4)===startRank&&!b[one+dir])out.push({from:s,to:one+dir,piece:p,cap:'',flag:'d'});}
        for(i=-1;i<=1;i+=2){x=one+i;if(x&0x88)continue;if(b[x]&&colorOf(b[x])===them)push(s,x,p,b[x],'');else if(x===this.ep)out.push({from:s,to:x,piece:p,cap:us==='w'?'p':'P',flag:'e'});}
      }else if(t==='n'||t==='k'){
        dirs=t==='n'?KN:KG;
        for(i=0;i<8;i++){x=s+dirs[i];if(x&0x88)continue;q=b[x];if(!q){if(!capturesOnly)out.push({from:s,to:x,piece:p,cap:'',flag:''});}else if(colorOf(q)===them)out.push({from:s,to:x,piece:p,cap:q,flag:''});}
        if(t==='k'&&!capturesOnly){
          var home=us==='w'?0x74:0x04,kb=us==='w'?1:4,qb=us==='w'?2:8,rook=us==='w'?'R':'r';
          if(s===home&&!this.attacked(home,them)){
            if((this.castle&kb)&&!b[home+1]&&!b[home+2]&&b[home+3]===rook&&!this.attacked(home+1,them)&&!this.attacked(home+2,them))out.push({from:s,to:home+2,piece:p,cap:'',flag:'k'});
            if((this.castle&qb)&&!b[home-1]&&!b[home-2]&&!b[home-3]&&b[home-4]===rook&&!this.attacked(home-1,them)&&!this.attacked(home-2,them))out.push({from:s,to:home-2,piece:p,cap:'',flag:'q'});
          }
        }
      }else{
        dirs=t==='b'?BD:t==='r'?RD:KG;
        for(i=0;i<dirs.length;i++){d=dirs[i];x=s+d;while(!(x&0x88)){q=b[x];if(!q){if(!capturesOnly)out.push({from:s,to:x,piece:p,cap:'',flag:''});}else{if(colorOf(q)===them)out.push({from:s,to:x,piece:p,cap:q,flag:''});break;}x+=d;}}
      }
    }
    return out;
  };
  Game.prototype.make=function(m){
    var b=this.b,us=this.turn,back=us==='w'?16:-16;
    this.stack.push({m:m,castle:this.castle,ep:this.ep,half:this.half});
    b[m.to]=m.promo?(us==='w'?m.promo.toUpperCase():m.promo):m.piece;b[m.from]='';
    if(m.flag==='e')b[m.to+back]='';
    else if(m.flag==='k'){b[m.to-1]=b[m.to+1];b[m.to+1]='';}
    else if(m.flag==='q'){b[m.to+1]=b[m.to-2];b[m.to-2]='';}
    if(m.piece==='K'||m.piece==='k')this.king[us]=m.to;
    this.castle&=KEEP[m.from]&KEEP[m.to];
    this.ep=m.flag==='d'?(m.from+m.to)/2:-1;
    this.half=m.piece==='P'||m.piece==='p'||m.cap?0:this.half+1;
    if(us==='b')this.full++;
    this.turn=other(us);
  };
  Game.prototype.unmake=function(){
    var u=this.stack.pop(),m=u.m,b=this.b;this.turn=other(this.turn);var us=this.turn;
    b[m.from]=m.piece;b[m.to]='';
    if(m.flag==='e')b[m.to+(us==='w'?16:-16)]=m.cap;else b[m.to]=m.cap;
    if(m.flag==='k'){b[m.to+1]=b[m.to-1];b[m.to-1]='';}
    else if(m.flag==='q'){b[m.to-2]=b[m.to+1];b[m.to+1]='';}
    if(m.piece==='K'||m.piece==='k')this.king[us]=m.from;
    this.castle=u.castle;this.ep=u.ep;this.half=u.half;if(us==='b')this.full--;
  };
  Game.prototype.legal=function(){
    var us=this.turn,them=other(us),self=this;
    return this.gen(false).filter(function(m){self.make(m);var ok=!self.attacked(self.king[us],them);self.unmake();return ok;});
  };
  Game.prototype.perft=function(depth){
    if(!depth)return 1;var moves=this.gen(false),us=this.turn,them=other(us),n=0;
    for(var i=0;i<moves.length;i++){this.make(moves[i]);if(!this.attacked(this.king[us],them))n+=this.perft(depth-1);this.unmake();}
    return n;
  };
  Game.prototype.insufficient=function(){
    var minors=[],s,p;
    for(s=0;s<128;s++){if(s&0x88){s+=7;continue;}p=this.b[s];if(!p||p==='K'||p==='k')continue;var t=p.toLowerCase();if(t==='p'||t==='r'||t==='q')return false;minors.push({t:t,shade:((s>>4)+(s&7))&1});}
    if(minors.length<=1)return true;
    return minors.every(function(m){return m.t==='b'&&m.shade===minors[0].shade;});
  };
  // '' while the game goes on, else checkmate, stalemate, fifty, repetition or material.
  Game.prototype.status=function(){
    if(!this.legal().length)return this.inCheck()?'checkmate':'stalemate';
    if(this.half>=100)return 'fifty';
    if(this.insufficient())return 'material';
    var key=this.key(),count=0;for(var i=0;i<this.keys.length;i++)if(this.keys[i]===key)count++;
    if(count>=3)return 'repetition';
    return '';
  };
  Game.prototype.san=function(m,legal){
    var s,self=this;legal=legal||this.legal();
    if(m.flag==='k')s='O-O';else if(m.flag==='q')s='O-O-O';
    else{
      var t=m.piece.toLowerCase(),cap=!!m.cap;
      if(t==='p')s=(cap?name(m.from)[0]+'x':'')+name(m.to)+(m.promo?'='+m.promo.toUpperCase():'');
      else{
        var rivals=legal.filter(function(o){return o.to===m.to&&o.from!==m.from&&o.piece===m.piece;}),dis='';
        if(rivals.length){
          var sameFile=rivals.some(function(o){return (o.from&7)===(m.from&7);}),sameRank=rivals.some(function(o){return (o.from>>4)===(m.from>>4);});
          dis=!sameFile?name(m.from)[0]:!sameRank?name(m.from)[1]:name(m.from);
        }
        s=t.toUpperCase()+dis+(cap?'x':'')+name(m.to);
      }
    }
    this.make(m);var check=this.inCheck(),mate=check&&!this.legal().length;this.unmake();
    return s+(mate?'#':check?'+':'');
  };
  Game.prototype.uci=function(m){return name(m.from)+name(m.to)+(m.promo||'');};
  Game.prototype.find=function(uci){
    var list=this.legal();for(var i=0;i<list.length;i++)if(this.uci(list[i])===uci)return list[i];
    // A promotion without a piece letter means a queen.
    for(i=0;i<list.length;i++)if(this.uci(list[i])===uci+'q')return list[i];
    return null;
  };
  // A move played in the game: kept in history (with SAN) and in the repetition keys.
  Game.prototype.play=function(m){
    var legal=this.legal(),san=this.san(m,legal);this.make(m);
    this.history.push({move:m,san:san,uci:this.uci(m)});this.keys.push(this.key());return san;
  };
  Game.prototype.undo=function(){if(!this.history.length)return null;this.unmake();this.keys.pop();return this.history.pop();};

  // ---- evaluation and search ----------------------------------------------------------------------
  function evaluate(g){
    var b=g.b,score=0,material=0,s,p,t,idx,queens=0;
    for(s=0;s<128;s++){if(s&0x88){s+=7;continue;}p=b[s];if(!p)continue;t=p.toLowerCase();if(t==='q')queens++;if(t!=='k'&&t!=='p')material+=VALUE[t];}
    var endgame=queens===0||material<=1800;
    for(s=0;s<128;s++){
      if(s&0x88){s+=7;continue;}p=b[s];if(!p)continue;t=p.toLowerCase();
      var white=p!==t;idx=white?(s>>4)*8+(s&7):(7-(s>>4))*8+(s&7);
      var v=VALUE[t]+(t==='k'?(endgame?PST.ke:PST.k)[idx]:PST[t][idx]);
      score+=white?v:-v;
    }
    // A pair of bishops is worth a little more.
    return g.turn==='w'?score:-score;
  }
  function moveScore(m,pv,killer){
    if(pv&&m.from===pv.from&&m.to===pv.to&&m.promo===pv.promo)return 1e7;
    var s=0;if(m.cap)s+=1e5+10*VALUE[m.cap.toLowerCase()]-VALUE[m.piece.toLowerCase()];
    if(m.promo)s+=9e4+VALUE[m.promo];
    if(killer&&m.from===killer.from&&m.to===killer.to)s+=5e4;
    return s;
  }
  function order(moves,pv,killer){
    for(var i=0;i<moves.length;i++)moves[i].score=moveScore(moves[i],pv,killer);
    return moves.sort(function(a,b){return b.score-a.score;});
  }
  var STOP={};
  function Searcher(g,deadline){this.g=g;this.deadline=deadline||Infinity;this.nodes=0;this.killers=[];}
  Searcher.prototype.tick=function(){if((++this.nodes&1023)===0&&Date.now()>this.deadline)throw STOP;};
  Searcher.prototype.qs=function(alpha,beta,ply){
    this.tick();var g=this.g,stand=evaluate(g);if(stand>=beta)return beta;if(stand>alpha)alpha=stand;if(ply>24)return alpha;
    var moves=order(g.gen(true)),us=g.turn,them=other(us);
    for(var i=0;i<moves.length;i++){
      g.make(moves[i]);if(g.attacked(g.king[us],them)){g.unmake();continue;}
      var s=-this.qs(-beta,-alpha,ply+1);g.unmake();
      if(s>=beta)return beta;if(s>alpha)alpha=s;
    }
    return alpha;
  };
  Searcher.prototype.search=function(depth,alpha,beta,ply,pv){
    var g=this.g;
    if(ply>0&&g.half>=100)return 0;
    var us=g.turn,them=other(us),check=g.attacked(g.king[us],them);
    if(check&&ply<16)depth++;
    if(depth<=0)return this.qs(alpha,beta,ply);
    this.tick();
    var moves=order(g.gen(false),pv,this.killers[ply]),legal=0,best=-INF;
    for(var i=0;i<moves.length;i++){
      var m=moves[i];g.make(m);if(g.attacked(g.king[us],them)){g.unmake();continue;}legal++;
      var s=-this.search(depth-1,-beta,-alpha,ply+1,null);g.unmake();
      if(s>best){best=s;if(ply===0)this.best=m;}
      if(s>alpha)alpha=s;
      if(alpha>=beta){if(!m.cap)this.killers[ply]=m;break;}
    }
    if(!legal)return check?-MATE+ply:0;
    return best;
  };
  // Scores of every legal move at a fixed depth (the weaker levels choose among the good ones).
  Searcher.prototype.rootScores=function(depth){
    var g=this.g,list=order(g.legal()),out=[];
    for(var i=0;i<list.length;i++){g.make(list[i]);var s=-this.search(depth-1,-INF,INF,1,null);g.unmake();out.push({move:list[i],score:s});}
    return out.sort(function(a,b){return b.score-a.score;});
  };

  // How each level of the computer plays.
  var LEVELS={
    1:{depth:1,margin:180,blunder:.25},
    2:{depth:2,margin:70,blunder:.07},
    3:{depth:3,margin:20,blunder:0},
    4:{depth:5,time:900},
    5:{depth:8,time:2200}
  };
  function strip(m){return {from:m.from,to:m.to,piece:m.piece,cap:m.cap,promo:m.promo,flag:m.flag};}
  function pick(scored,margin,random){
    var top=scored[0].score,good=scored.filter(function(x){return x.score>=top-margin;});
    return good[Math.floor(random()*good.length)].move;
  }
  // The computer's move. The deeper levels search step by step and yield between steps (onStep), so the
  // page can stay responsive; done(move) is called once.
  function think(g,level,done,options){
    options=options||{};var random=options.random||Math.random,cfg=LEVELS[level]||LEVELS[3],copy=new Game(g.fen());
    copy.keys=g.keys.slice();
    var legal=copy.legal();if(!legal.length)return done(null);
    if(legal.length===1)return done(strip(legal[0]));
    var searcher=new Searcher(copy);
    if(!cfg.time||g.full<=3&&level>=4){
      if(cfg.blunder&&random()<cfg.blunder)return done(strip(legal[Math.floor(random()*legal.length)]));
      var depth=cfg.time?3:cfg.depth;return done(strip(pick(searcher.rootScores(depth),cfg.time?15:cfg.margin,random)));
    }
    var deadline=Date.now()+(options.time||cfg.time),best=null,depth=1,later=options.later||function(fn){setTimeout(fn,0);};
    searcher.deadline=deadline;
    (function step(){
      try{searcher.best=null;var score=searcher.search(depth,-INF,INF,0,best);if(searcher.best)best=searcher.best;
        if(Math.abs(score)>MATE-100||depth>=cfg.depth||Date.now()>deadline-50)return done(strip(best));}
      catch(e){if(e!==STOP)throw e;return done(strip(best||order(legal)[0]));}
      depth++;later(step);
    })();
  }
  // A good move for the player (the «Подсказка» button): a quick fixed-depth search.
  function hint(g){var copy=new Game(g.fen()),s=new Searcher(copy,Date.now()+1500);try{var list=s.rootScores(3);return list.length?strip(list[0].move):null;}catch(e){var l=copy.legal();return l.length?strip(l[0]):null;}}

  var api={Game:Game,START:START,name:name,parse:parse,colorOf:colorOf,other:other,evaluate:evaluate,think:think,hint:hint,LEVELS:LEVELS,VALUE:VALUE};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CipherionChess=api;
})(typeof window!=='undefined'?window:this);
