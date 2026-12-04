// «Неон-Бэй» — вертикальная игра про открытый город для мини-приложения бота @neonbay_bot.
// Город у океана строится процедурно: пляж и набережная на западе, виллы на холмах на севере,
// небоскрёбы в центре и порт на юге. Игрок ходит пешком, угоняет машины, выполняет заказы
// (доставка, такси, угон на заказ) и уходит от полиции. Результат уходит боту через sendData.
(function(){
'use strict';
var WA=window.Cipherion&&window.Cipherion.WebApp;
var inCipherion=!!(WA&&WA.isInsideCipherion);
function $(id){return document.getElementById(id);}
var cv=$('game'),ctx=cv.getContext('2d'),stage=$('stage');
var T=40,MW=62,MH=104,TAU=Math.PI*2;
function clamp(v,a,b){return v<a?a:v>b?b:v;}
function lerp(a,b,t){return a+(b-a)*t;}
function hyp(x,y){return Math.sqrt(x*x+y*y);}
function angDiff(a,b){var d=(b-a)%TAU;if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;return d;}
function seeded(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function pick(a,r){return a[Math.floor((r||Math.random)()*a.length)];}
function rnd(a,b){return a+Math.random()*(b-a);}

// ───────────── Город ─────────────
var OCEAN=0,SAND=1,ROAD=2,WALK=3,BLDG=4,GRASS=5,LOT=6,PLAZA=7,PAINT=8,GARAGE=9,POOL=10;
var grid=new Uint8Array(MW*MH),park=new Uint8Array(MW*MH);
function at(x,y){return x<0||y<0||x>=MW||y>=MH?BLDG:grid[y*MW+x];}
function set(x,y,t){if(x>=0&&y>=0&&x<MW&&y<MH)grid[y*MW+x]=t;}
function tileAt(px,py){return at(Math.floor(px/T),Math.floor(py/T));}
function solid(t){return t===BLDG||t===OCEAN||t===POOL;}
var VX=[9,21,33,45,57],HY=[];for(var hy=2;hy<=98;hy+=12)HY.push(hy);
var isV=new Uint8Array(MW),isH=new Uint8Array(MH);
VX.forEach(function(x){isV[x]=isV[x+1]=1;});HY.forEach(function(y){isH[y]=isH[y+1]=1;});
var buildings=[],trees=[],lamps=[],neons=[],paintZones=[],garage=null,hospital=null,station=null;
var r0=seeded(20261204);
for(var y=0;y<MH;y++)for(var x=0;x<MW;x++){
  var t=x<6?OCEAN:x<9?SAND:GRASS;
  if(x>=9&&(isV[x]||isH[y]))t=ROAD;
  grid[y*MW+x]=t;
}
for(y=4;y<MH;y+=5)trees.push({x:(7.2+r0()*1.2)*T,y:(y+r0())*T,palm:true,s:0.9+r0()*0.4});
var PAL={
  hills:{roofs:['#f7c6d9','#ffe0b3','#c9f0e4','#d6ccff','#fff3c4'],walls:'#b98a8a'},
  city:{roofs:['#2c2f4a','#36304f','#28394a','#3d2f45','#30364a','#463a5c'],walls:'#1a1a2c'},
  port:{roofs:['#5b6470','#6d5c4b','#4b5e6d','#7a6a55','#58606b'],walls:'#2e3338'}
};
function addB(x0,y0,w,h,o){
  o=o||{};for(var yy=y0;yy<y0+h;yy++)for(var xx=x0;xx<x0+w;xx++)set(xx,yy,BLDG);
  var b={x:x0,y:y0,w:w,h:h,hgt:o.hgt||12,roof:o.roof||'#333',wall:o.wall||'#222',kind:o.kind||'plain',seed:Math.floor(r0()*1e6)};
  buildings.push(b);return b;
}
function fillRect(x0,y0,w,h,t){for(var yy=y0;yy<y0+h;yy++)for(var xx=x0;xx<x0+w;xx++)set(xx,yy,t);}
function parkRect(x0,y0,w,h){fillRect(x0,y0,w,h,GRASS);for(var yy=y0;yy<y0+h;yy++)for(var xx=x0;xx<x0+w;xx++)park[yy*MW+xx]=1;}
function block(bi,bj,x0,y0,x1,y1){
  var w=x1-x0+1,h=y1-y0+1;fillRect(x0,y0,w,h,WALK);
  if(w<3||h<3){if(w>=3)addB(x0+1,y0,w-2,h,{hgt:10,roof:pick(PAL.city.roofs,r0),wall:PAL.city.walls});return;}
  var ix=x0+1,iy=y0+1,iw=w-2,ih=h-2,cy=(y0+y1)/2;
  var d=cy<30?'hills':cy<72?'city':'port';
  if(w<6){addB(ix,iy,iw,ih,{hgt:d==='city'?26:12,roof:pick(PAL[d].roofs,r0),wall:PAL[d].walls});return;}
  // Особые места.
  if(bi===1&&bj===4){fillRect(ix,iy,iw,ih,PLAZA);hospital=addB(ix+1,iy,iw-2,5,{hgt:22,roof:'#e9eef5',wall:'#9aa7b8',kind:'hospital'});hospital.spawn={x:(ix+iw/2)*T,y:(iy+6.5)*T};return;}
  if(bi===2&&bj===5){fillRect(ix,iy,iw,ih,PLAZA);station=addB(ix+1,iy+3,iw-2,5,{hgt:18,roof:'#2b3d6b',wall:'#17213b',kind:'police'});fillRect(ix,iy,iw,3,LOT);station.spawn={x:(ix+iw/2)*T,y:(iy+1.5)*T};return;}
  if((bi===2&&bj===2)||(bi===0&&bj===7)){addB(ix,iy,iw,ih-3,{hgt:14,roof:'#3b1d4f',wall:'#22102e',kind:'paint'});fillRect(ix+2,iy+ih-3,iw-4,3,PAINT);paintZones.push({x0:ix+2,y0:iy+ih-3,x1:ix+iw-2,y1:iy+ih});return;}
  if(bi===3&&bj===7){addB(ix,iy,iw,ih-3,{hgt:16,roof:'#4a4f57',wall:'#2a2d33',kind:'garage'});fillRect(ix+2,iy+ih-3,iw-4,3,GARAGE);garage={x0:ix+2,y0:iy+ih-3,x1:ix+iw-2,y1:iy+ih,x:(ix+iw/2)*T,y:(iy+ih-1.5)*T};return;}
  var r=r0();
  if(d==='hills'){
    for(var ly=0;ly<2;ly++)for(var lx=0;lx<2;lx++){
      var px=ix+lx*4,py=iy+ly*4;parkRect(px,py,4,4);
      var hx=px+(r0()<.5?0:1),hy2=py+(r0()<.5?0:1);addB(hx,hy2,3,2,{hgt:8,roof:pick(PAL.hills.roofs,r0),wall:PAL.hills.walls,kind:'house'});
      if(r0()<.55){var poolX=hx===px?px+3:px,poolY=py+(hy2===py?2:0);if(at(poolX,poolY)===GRASS)set(poolX,poolY,POOL);}
      trees.push({x:(px+0.5+r0()*3)*T,y:(py+3.3+r0()*0.5)*T,palm:r0()<.6,s:0.8+r0()*0.4});
    }
    return;
  }
  if(d==='city'){
    if(r<0.14){parkRect(ix,iy,iw,ih);fillRect(ix+3,iy,2,ih,PLAZA);fillRect(ix,iy+3,iw,2,PLAZA);
      for(var k=0;k<8;k++)trees.push({x:(ix+0.6+r0()*(iw-1.2))*T,y:(iy+0.6+r0()*(ih-1.2))*T,palm:r0()<.35,s:0.9+r0()*0.5});return;}
    if(r<0.45){fillRect(ix,iy,iw,ih,PLAZA);var b=addB(ix+1,iy+1,iw-2,ih-2,{hgt:30+Math.floor(r0()*10),roof:pick(PAL.city.roofs,r0),wall:PAL.city.walls,kind:r0()<.4?'helipad':'tower'});if(r0()<.7)neons.push({b:b,c:pick(['#ff3d9a','#27e3ff','#b06bff','#ffd23f'],r0)});return;}
    var horiz=r0()<.5;
    if(horiz){var b1=addB(ix,iy,iw,3,{hgt:24+Math.floor(r0()*12),roof:pick(PAL.city.roofs,r0),wall:PAL.city.walls,kind:'tower'});fillRect(ix,iy+3,iw,2,PLAZA);var b2=addB(ix,iy+5,iw,3,{hgt:20+Math.floor(r0()*14),roof:pick(PAL.city.roofs,r0),wall:PAL.city.walls,kind:'tower'});if(r0()<.6)neons.push({b:pick([b1,b2],r0),c:pick(['#ff3d9a','#27e3ff','#b06bff'],r0)});}
    else{var b3=addB(ix,iy,3,ih,{hgt:24+Math.floor(r0()*12),roof:pick(PAL.city.roofs,r0),wall:PAL.city.walls,kind:'tower'});fillRect(ix+3,iy,2,ih,LOT);var b4=addB(ix+5,iy,3,ih,{hgt:20+Math.floor(r0()*14),roof:pick(PAL.city.roofs,r0),wall:PAL.city.walls,kind:'tower'});if(r0()<.6)neons.push({b:pick([b3,b4],r0),c:pick(['#ff3d9a','#27e3ff','#b06bff'],r0)});}
    return;
  }
  // Порт: склады, стоянки и контейнеры.
  if(r<0.5){addB(ix,iy,iw,3,{hgt:14,roof:pick(PAL.port.roofs,r0),wall:PAL.port.walls,kind:'warehouse'});fillRect(ix,iy+3,iw,2,LOT);addB(ix,iy+5,iw,3,{hgt:14,roof:pick(PAL.port.roofs,r0),wall:PAL.port.walls,kind:'warehouse'});return;}
  fillRect(ix,iy,iw,ih,LOT);
  for(var cyy=iy+1;cyy<iy+ih-1;cyy+=3)for(var cxx=ix+1;cxx<ix+iw-1;cxx+=3)if(r0()<.55)addB(cxx,cyy,2,1,{hgt:9,roof:pick(['#c0392b','#2980b9','#27ae60','#e67e22','#8e44ad'],r0),wall:'#222',kind:'container'});
}
var xs=VX.map(function(x,i){return [x+2,i+1<VX.length?VX[i+1]-1:MW-1];});
var ys=[[0,HY[0]-1]].concat(HY.map(function(y,j){return [y+2,j+1<HY.length?HY[j+1]-1:MH-1];}));
xs.forEach(function(xr,bi){ys.forEach(function(yr,bj){block(bi,bj-1,xr[0],yr[0],xr[1],yr[1]);});});
VX.forEach(function(x){HY.forEach(function(y){lamps.push({x:(x-0.3)*T,y:(y-0.3)*T},{x:(x+2.3)*T,y:(y+2.3)*T});});});

// ───────────── Отрисовка города кусками ─────────────
var CH=12,CS=1.5,chunks=new Map(),chunkOrder=[];
function noise(x,y){var n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n);}
function drawGround(g,x,y){
  var t=at(x,y),X=x*T,Y=y*T,n=noise(x,y);
  switch(t){
    case OCEAN:g.fillStyle=x<3?'#0a2f5c':x<5?'#0d4277':'#1767a0';g.fillRect(X,Y,T,T);if(x===5){g.fillStyle='rgba(255,255,255,.35)';g.fillRect(X+T-6,Y,6,T);}break;
    case SAND:g.fillStyle='#e8c88a';g.fillRect(X,Y,T,T);g.fillStyle='rgba(160,120,60,.25)';for(var i=0;i<5;i++)g.fillRect(X+noise(x+i,y)*T,Y+noise(x,y+i)*T,2,2);break;
    case ROAD:{
      g.fillStyle='#2a2836';g.fillRect(X,Y,T,T);
      var v=isV[x],h=isH[y];
      if(v&&!h){if(isV[x+1]){g.fillStyle='#f3c945';for(var dy=4;dy<T;dy+=20)g.fillRect(X+T-1.5,Y+dy,3,10);}
        if(isH[y-1]&&!isH[y]||isH[y+1]&&!isH[y]){g.fillStyle='rgba(255,255,255,.75)';for(var zx=4;zx<T;zx+=9)g.fillRect(X+zx,Y+(isH[y-1]?4:T-14),5,10);}}
      else if(h&&!v){if(isH[y+1]){g.fillStyle='#f3c945';for(var dx=4;dx<T;dx+=20)g.fillRect(X+dx,Y+T-1.5,10,3);}
        if(x>=9&&(isV[x-1]&&!isV[x]||isV[x+1]&&!isV[x])){g.fillStyle='rgba(255,255,255,.75)';for(var zy=4;zy<T;zy+=9)g.fillRect(X+(isV[x-1]?4:T-14),Y+zy,10,5);}}
      g.fillStyle='rgba(255,255,255,.025)';g.fillRect(X+n*30,Y+noise(y,x)*30,6,4);
      break;}
    case WALK:g.fillStyle=n<.5?'#8d899b':'#87849a';g.fillRect(X,Y,T,T);g.strokeStyle='rgba(0,0,0,.12)';g.lineWidth=1;g.strokeRect(X+.5,Y+.5,T-1,T-1);
      g.fillStyle='#5f5c6e';if(at(x-1,y)===ROAD)g.fillRect(X,Y,3,T);if(at(x+1,y)===ROAD)g.fillRect(X+T-3,Y,3,T);if(at(x,y-1)===ROAD)g.fillRect(X,Y,T,3);if(at(x,y+1)===ROAD)g.fillRect(X,Y+T-3,T,3);break;
    case GRASS:g.fillStyle=park[y*MW+x]?(y<30?'#4f9a55':'#3c8a4c'):'#3f8550';g.fillRect(X,Y,T,T);g.fillStyle='rgba(20,60,20,.3)';for(var j=0;j<4;j++)g.fillRect(X+noise(x+j*3,y)*T,Y+noise(x,y+j*7)*T,3,3);break;
    case LOT:g.fillStyle='#3a3846';g.fillRect(X,Y,T,T);g.fillStyle='rgba(255,255,255,.45)';g.fillRect(X,Y,2,T*0.6);break;
    case PLAZA:g.fillStyle=(x+y)%2?'#c9b5a6':'#bda899';g.fillRect(X,Y,T,T);break;
    case PAINT:g.fillStyle='#2a1238';g.fillRect(X,Y,T,T);g.fillStyle='rgba(255,61,154,.55)';for(var s=-T;s<T;s+=14){g.beginPath();g.moveTo(X+s,Y+T);g.lineTo(X+s+8,Y+T);g.lineTo(X+s+8+T,Y);g.lineTo(X+s+T,Y);g.fill();}break;
    case GARAGE:g.fillStyle='#30333c';g.fillRect(X,Y,T,T);g.fillStyle='#f3c945';for(var q=0;q<T;q+=10)g.fillRect(X+q,Y,5,4);break;
    case POOL:g.fillStyle='#dfe7ee';g.fillRect(X,Y,T,T);g.fillStyle='#2fc6ea';g.fillRect(X+4,Y+4,T-8,T-8);g.fillStyle='rgba(255,255,255,.35)';g.fillRect(X+8,Y+10,T-18,2);break;
    case BLDG:g.fillStyle='#1b1a26';g.fillRect(X,Y,T,T);break;
  }
}
function drawBuilding(g,b){
  var X=b.x*T,Y=b.y*T,W=b.w*T,H=b.h*T,h=b.hgt,rr=seeded(b.seed);
  g.fillStyle='rgba(0,0,0,.35)';g.fillRect(X+6,Y+6,W,H);
  g.fillStyle=b.wall;g.fillRect(X,Y+H-h,W,h);
  if(b.kind==='tower'||b.kind==='helipad'||b.kind==='police'||b.kind==='hospital'){g.fillStyle='rgba(255,230,150,.55)';for(var wx=X+5;wx<X+W-6;wx+=10)if(rr()<.55)g.fillRect(wx,Y+H-h+4,5,Math.max(3,h-10));}
  g.fillStyle=b.roof;g.fillRect(X,Y-h,W,H);
  g.strokeStyle='rgba(255,255,255,.12)';g.lineWidth=2;g.strokeRect(X+1,Y-h+1,W-2,H-2);
  var cx=X+W/2,cy=Y-h+H/2;
  switch(b.kind){
    case 'house':g.fillStyle='rgba(0,0,0,.12)';g.fillRect(X,Y-h,W,H/2);g.fillStyle='rgba(255,255,255,.18)';g.fillRect(X,Y-h+H/2-1,W,2);break;
    case 'tower':g.fillStyle='rgba(0,0,0,.25)';for(var i=0;i<3;i++)g.fillRect(X+6+rr()*(W-22),Y-h+6+rr()*(H-20),12,9);g.fillStyle='rgba(255,255,255,.06)';g.fillRect(X+4,Y-h+4,W-8,4);break;
    case 'helipad':g.strokeStyle='#f3c945';g.lineWidth=3;g.beginPath();g.arc(cx,cy,Math.min(W,H)*0.3,0,TAU);g.stroke();g.fillStyle='#f3c945';g.font='bold '+Math.round(Math.min(W,H)*0.3)+'px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('H',cx,cy+1);break;
    case 'hospital':g.fillStyle='#e63946';g.fillRect(cx-8,cy-24,16,48);g.fillRect(cx-24,cy-8,48,16);break;
    case 'police':g.fillStyle='#e9eef5';g.font='bold 18px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('ПОЛИЦИЯ',cx,cy);break;
    case 'paint':g.fillStyle='#ff3d9a';g.font='bold 16px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('🎨 ПОКРАСКА',cx,cy);break;
    case 'garage':g.fillStyle='#f3c945';g.font='bold 16px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('ГАРАЖ НА ЗАКАЗ',cx,cy);break;
    case 'warehouse':g.strokeStyle='rgba(0,0,0,.25)';g.lineWidth=2;for(var sx=X+6;sx<X+W;sx+=8){g.beginPath();g.moveTo(sx,Y-h+3);g.lineTo(sx,Y-h+H-3);g.stroke();}break;
    case 'container':g.fillStyle='rgba(0,0,0,.2)';for(var c2=X+4;c2<X+W-2;c2+=6)g.fillRect(c2,Y-h+3,2,H-6);break;
  }
}
function getChunk(cx,cy){
  var key=cx+','+cy,c=chunks.get(key);
  if(c){var i=chunkOrder.indexOf(key);if(i>0){chunkOrder.splice(i,1);chunkOrder.unshift(key);}return c;}
  c=document.createElement('canvas');c.width=c.height=Math.ceil(CH*T*CS);
  var g=c.getContext('2d');g.scale(CS,CS);g.translate(-cx*CH*T,-cy*CH*T);
  var x0=cx*CH,y0=cy*CH;
  for(var y=y0;y<y0+CH;y++)for(var x=x0;x<x0+CH;x++)drawGround(g,x,y);
  var L=x0*T,R=(x0+CH)*T,Tp=y0*T,B=(y0+CH)*T;
  buildings.filter(function(b){return b.x*T<R&&(b.x+b.w)*T>L&&b.y*T-b.hgt<B&&(b.y+b.h)*T>Tp;}).sort(function(a,b){return (a.y+a.h)-(b.y+b.h);}).forEach(function(b){drawBuilding(g,b);});
  chunks.set(key,c);chunkOrder.unshift(key);
  while(chunkOrder.length>14)chunks.delete(chunkOrder.pop());
  return c;
}
// Мини-карта: город целиком по 2 пикселя на клетку.
var mini=document.createElement('canvas');mini.width=MW*2;mini.height=MH*2;
(function(){var g=mini.getContext('2d');var col={};col[OCEAN]='#0d4277';col[SAND]='#d9b877';col[ROAD]='#55536a';col[WALK]='#3a3848';col[BLDG]='#1b1a28';col[GRASS]='#2f6b3c';col[LOT]='#2c2a38';col[PLAZA]='#5a4f4a';col[PAINT]='#ff3d9a';col[GARAGE]='#f3c945';col[POOL]='#2fc6ea';
  for(var y=0;y<MH;y++)for(var x=0;x<MW;x++){g.fillStyle=col[at(x,y)];g.fillRect(x*2,y*2,2,2);}})();

// ───────────── Состояние игры ─────────────
var TYPES={
  sedan:{len:38,wid:19,max:330,acc:270,grip:7,hp:100,colors:['#e84a5f','#3d7dd8','#f2f2f2','#2b2b35','#8fd14f','#ff9f43','#7b5cd6']},
  sport:{len:40,wid:19,max:480,acc:430,grip:8.5,hp:80,colors:['#ff2e88','#27e3ff','#ffd23f','#9b5cff','#ff5b3d']},
  taxi:{len:38,wid:19,max:320,acc:260,grip:7,hp:100,colors:['#ffcc00']},
  van:{len:48,wid:22,max:270,acc:200,grip:6,hp:170,colors:['#f2f2f2','#6c757d','#1e90ff']},
  muscle:{len:42,wid:21,max:430,acc:370,grip:6,hp:120,colors:['#ff6b35','#16161c','#00b894']},
  police:{len:40,wid:20,max:440,acc:400,grip:8,hp:150,colors:['#f4f6fb']},
  gold:{len:41,wid:20,max:460,acc:400,grip:8,hp:110,colors:['#f6c945']}
};
var TRAFFIC=['sedan','sedan','sedan','taxi','van','sport','muscle','sedan','taxi'];
var SHIRTS=['#ff6b9a','#4fc3f7','#ffd54f','#81c784','#ba68c8','#ff8a65','#e0e0e0','#4db6ac','#f06292'],SKINS=['#f1c27d','#e0ac69','#c68642','#8d5524','#ffdbac'],HAIR=['#2b1d0e','#4a3222','#090806','#b55239','#e6cea8','#777'];
var G,cars,peds,bullets,parts,pickups,jobs,player,cam,running=false,paused=false,best=0,games=0,soundOn=true;
function fresh(){
  cars=[];peds=[];bullets=[];parts=[];pickups=[];jobs=[];
  var s=hospital.spawn;
  player={x:s.x,y:s.y,a:-Math.PI/2,hp:100,car:null,ammo:0,attackT:0,walk:0,vx:0,vy:0,bust:0,inv:0};
  G={money:0,earned:0,heat:0,wanted:0,maxWanted:0,cool:0,missions:0,mission:null,clock:18*60,time:0,shake:0,flowT:0,lastPaint:0,hints:0,jobsT:0};
  cam={x:s.x,y:s.y,zoom:1};
  // Машины на стоянках по всему городу.
  var rr=seeded(77),placed=0;
  for(var i=0;i<4000&&placed<34;i++){
    var tx=Math.floor(rr()*MW),ty=Math.floor(rr()*MH);
    if(at(tx,ty)!==LOT||at(tx,ty-1)===BLDG&&at(tx,ty+1)===BLDG)continue;
    if(cars.some(function(c){return hyp(c.x-(tx+.5)*T,c.y-(ty+.5)*T)<T*1.6;}))continue;
    var type=pick(['sedan','sedan','sport','muscle','van','taxi'],rr);
    addCar(type,(tx+.5)*T,(ty+.5)*T,rr()<.5?-Math.PI/2:Math.PI/2,'parked');placed++;
  }
  for(var k=0;k<36;k++)spawnPickup('cash');
  for(k=0;k<7;k++)spawnPickup('gun');
  for(k=0;k<6;k++)spawnPickup('health');
  pickups.push({x:hospital.spawn.x+T*2,y:hospital.spawn.y,kind:'health',amount:50,fixed:true});
  makeJobs();
}
function addCar(type,x,y,a,ai,color){
  var t=TYPES[type],c={type:type,x:x,y:y,a:a,vx:0,vy:0,len:t.len,wid:t.wid,hp:t.hp,color:color||pick(t.colors),ai:ai,dir:0,plan:null,speed:0,stuck:0,rev:0,brake:false,fire:0,officers:0,siren:type==='police',honk:0,mark:false,lights:false};
  cars.push(c);return c;
}
function randTile(kinds,minD,maxD,from){
  from=from||player;
  for(var i=0;i<600;i++){
    var tx=Math.floor(Math.random()*MW),ty=Math.floor(Math.random()*MH);
    if(kinds.indexOf(at(tx,ty))<0)continue;
    var x=(tx+.5)*T,y=(ty+.5)*T,d=hyp(x-from.x,y-from.y);
    if(d>=minD&&d<=maxD)return {x:x,y:y,tx:tx,ty:ty};
  }
  return null;
}
function spawnPickup(kind){
  var p=randTile(kind==='cash'?[WALK,PLAZA,SAND]:[PLAZA,GRASS,WALK],0,1e9,{x:MW*T/2,y:MH*T/2});
  if(p)pickups.push({x:p.x,y:p.y,kind:kind,amount:kind==='cash'?Math.round(rnd(15,60)):kind==='gun'?24:40});
}
function makeJobs(){
  while(jobs.length<3){var p=randTile([WALK,PLAZA],T*10,T*40);if(!p)break;jobs.push({x:p.x,y:p.y});}
}

// ───────────── Звук ─────────────
var ac=null,master,engOsc,engGain,sirOsc,sirGain;
function audio(){
  if(ac||!soundOn)return;
  try{
    ac=new (window.AudioContext||window.webkitAudioContext)();master=ac.createGain();master.gain.value=0.5;master.connect(ac.destination);
    engOsc=ac.createOscillator();engOsc.type='sawtooth';var lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=420;engGain=ac.createGain();engGain.gain.value=0;engOsc.connect(lp);lp.connect(engGain);engGain.connect(master);engOsc.start();
    sirOsc=ac.createOscillator();sirOsc.type='square';sirGain=ac.createGain();sirGain.gain.value=0;sirOsc.connect(sirGain);sirGain.connect(master);sirOsc.start();
  }catch(e){ac=null;}
}
function tone(f,d,type,v,slide){if(!ac||!soundOn)return;var o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime;o.type=type||'square';o.frequency.setValueAtTime(f,t);if(slide)o.frequency.exponentialRampToValueAtTime(slide,t+d);g.gain.setValueAtTime(v||0.08,t);g.gain.exponentialRampToValueAtTime(0.0001,t+d);o.connect(g);g.connect(master);o.start(t);o.stop(t+d+0.02);}
function crash(d,v,f){if(!ac||!soundOn)return;var n=Math.floor(ac.sampleRate*d),buf=ac.createBuffer(1,n,ac.sampleRate),a=buf.getChannelData(0);for(var i=0;i<n;i++)a[i]=(Math.random()*2-1)*Math.pow(1-i/n,2);var s=ac.createBufferSource(),fl=ac.createBiquadFilter(),g=ac.createGain();fl.type='lowpass';fl.frequency.value=f||1200;g.gain.value=v||0.3;s.buffer=buf;s.connect(fl);fl.connect(g);g.connect(master);s.start();}
function haptic(kind){try{if(!WA)return;if(kind==='success'||kind==='error'||kind==='warning')WA.HapticFeedback.notificationOccurred(kind);else WA.HapticFeedback.impactOccurred(kind);}catch(e){}}

// ───────────── Управление ─────────────
var keys={},stick={x:0,y:0,on:false},btn={attack:false,brake:false};
addEventListener('keydown',function(e){
  keys[e.code]=true;
  if(!running)return;
  if(e.code==='KeyE'||e.code==='Enter'){e.preventDefault();action();}
  if(e.code==='Escape'||e.code==='KeyP'){e.preventDefault();paused?resume():pause();}
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].indexOf(e.code)>=0)e.preventDefault();
});
addEventListener('keyup',function(e){keys[e.code]=false;});
addEventListener('blur',function(){keys={};if(running&&!paused)pause();});
(function(){
  var zone=$('stick-zone'),base=$('stick'),knob=base.firstElementChild,id=null,cx=0,cy=0,R=50;
  function home(){base.style.left='';base.style.top='';base.style.bottom='';knob.style.transform='';stick.x=stick.y=0;stick.on=false;}
  zone.addEventListener('pointerdown',function(e){
    audio();id=e.pointerId;zone.setPointerCapture(id);
    var r=zone.getBoundingClientRect(),x=clamp(e.clientX-r.left,62,r.width-62),y=clamp(e.clientY-r.top,62,r.height-62);
    base.style.left=(x-62)+'px';base.style.top=(y-62)+'px';base.style.bottom='auto';cx=r.left+x;cy=r.top+y;stick.on=true;move(e);
  });
  function move(e){if(e.pointerId!==id)return;var dx=e.clientX-cx,dy=e.clientY-cy,d=hyp(dx,dy);if(d>R){dx*=R/d;dy*=R/d;}knob.style.transform='translate('+dx+'px,'+dy+'px)';stick.x=dx/R;stick.y=dy/R;}
  zone.addEventListener('pointermove',move);
  function up(e){if(e.pointerId!==id)return;id=null;home();}
  zone.addEventListener('pointerup',up);zone.addEventListener('pointercancel',up);
  function hold(el,name){el.addEventListener('pointerdown',function(e){audio();e.preventDefault();btn[name]=true;el.classList.add('down');el.setPointerCapture(e.pointerId);});
    ['pointerup','pointercancel','lostpointercapture'].forEach(function(ev){el.addEventListener(ev,function(){btn[name]=false;el.classList.remove('down');});});}
  hold($('btn-attack'),'attack');hold($('btn-brake'),'brake');
  $('btn-action').addEventListener('pointerdown',function(e){audio();e.preventDefault();action();});
  $('pause-btn').onclick=function(){pause();};
})();
function inputVec(){
  var x=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0),y=(keys.KeyS||keys.ArrowDown?1:0)-(keys.KeyW||keys.ArrowUp?1:0);
  if(x||y){var d=hyp(x,y);return {x:x/d,y:y/d,m:1,kb:true};}
  var m=hyp(stick.x,stick.y);return {x:stick.x,y:stick.y,m:m>0.15?Math.min(1,m):0,kb:false};
}

// ───────────── Сообщения на экране ─────────────
function feed(text,cls){var f=$('feed');var d=document.createElement('div');d.className=cls||'info';d.textContent=text;f.appendChild(d);while(f.children.length>3)f.firstChild.remove();setTimeout(function(){d.remove();},2400);}
function floatText(x,y,text,color){parts.push({x:x,y:y,vx:0,vy:-40,life:1.2,max:1.2,text:text,color:color||'#9dffb8'});}
function money(n,x,y){G.money=Math.max(0,G.money+n);if(n>0){G.earned+=n;floatText(x||player.x,y||player.y-20,'+$'+n);tone(1320,0.08,'square',0.05);tone(1760,0.12,'square',0.04);var m=$('money');m.classList.remove('bump');void m.offsetWidth;m.classList.add('bump');}}

// ───────────── Розыск ─────────────
var STEPS=[1,4,9,16,26];
function crime(points,why){
  var before=G.wanted;G.heat=Math.min(40,G.heat+points);G.cool=0;
  var w=0;for(var i=0;i<STEPS.length;i++)if(G.heat>=STEPS[i])w=i+1;
  G.wanted=Math.max(G.wanted,w);G.maxWanted=Math.max(G.maxWanted,G.wanted);
  if(G.wanted>before){feed('🚨 Розыск: '+'★'.repeat(G.wanted)+(why?' — '+why:''),'bad');haptic('warning');}
  cars.forEach(function(c){if(c.type==='police'&&c.ai==='traffic'&&G.wanted>0)c.ai='chase';});
}
function clearWanted(){G.heat=0;G.wanted=0;G.cool=0;cars.forEach(function(c){if(c.ai==='chase')c.ai='leave';});peds.forEach(function(p){if(p.cop)p.state='leave';});}

// ───────────── Действия игрока ─────────────
function nearestCar(r){var best=null,bd=r;cars.forEach(function(c){if(c.fire>0||c.hp<=0)return;var d=hyp(c.x-player.x,c.y-player.y);if(d<bd){bd=d;best=c;}});return best;}
function action(){
  if(paused||!running)return;
  if(player.car){
    var c=player.car,sp=hyp(c.vx,c.vy);
    if(G.mission&&G.mission.type==='taxi'&&G.mission.stage==='ride'){failMission('Пассажир ушёл: вы вышли из машины');}
    player.car=null;c.ai='none';c.brake=true;
    var sx=-Math.sin(c.a),sy=Math.cos(c.a);
    player.x=c.x-sx*(c.wid/2+12);player.y=c.y-sy*(c.wid/2+12);
    if(solid(tileAt(player.x,player.y))){player.x=c.x+sx*(c.wid/2+12);player.y=c.y+sy*(c.wid/2+12);}
    player.vx=c.vx*0.3;player.vy=c.vy*0.3;if(sp>200)player.hp-=8;
    tone(220,0.08,'square',0.05);return;
  }
  var car=nearestCar(42);if(!car){feed('Рядом нет машины','info');return;}
  if(car.ai==='traffic'||car.ai==='chase'||car.ai==='leave'){
    var sx2=-Math.sin(car.a),sy2=Math.cos(car.a);
    var d=spawnPed(car.x-sx2*(car.wid/2+10),car.y-sy2*(car.wid/2+10),car.type==='police');
    if(d){d.state=car.type==='police'?'chase':'flee';d.t=4;if(car.type==='police')d.cop=true;}
    if(car.type==='police'){crime(9,'угон полицейской машины');}
    else{var cop=copsNear(player.x,player.y,T*12);if(cop)crime(3,'угон на глазах у полиции');}
  }
  if(car.mark&&G.mission&&G.mission.type==='steal'&&G.mission.stage==='find'){G.mission.stage='deliver';G.mission.target={x:garage.x,y:garage.y};feed('Сигнализация! Гоните в гараж','bad');crime(1,'сигнализация');}
  car.ai='player';car.brake=false;player.car=car;tone(160,0.15,'sawtooth',0.06,90);haptic('light');
  if(G.hints<2){G.hints=2;feed('Джойстик — руль, 🛑 — ручник','info');}
}
function copsNear(x,y,r){return cars.some(function(c){return c.type==='police'&&c.hp>0&&hyp(c.x-x,c.y-y)<r;})||peds.some(function(p){return p.cop&&p.state!=='down'&&hyp(p.x-x,p.y-y)<r;});}
function attack(){
  if(player.attackT>0)return;
  var c=player.car,ox=c?c.x:player.x,oy=c?c.y:player.y,a=c?c.a:player.a;
  if(player.ammo>0){
    // Автоприцел: ближайшая цель впереди.
    var tgt=null,bd=T*9;
    peds.forEach(function(p){if(p.state==='down')return;var dx=p.x-ox,dy=p.y-oy,d=hyp(dx,dy);if(d<bd&&Math.abs(angDiff(a,Math.atan2(dy,dx)))<(c?0.35:0.9)){bd=d;tgt=p;}});
    if(!c&&!tgt)cars.forEach(function(k){if(k.type!=='police'||k.hp<=0)return;var dx=k.x-ox,dy=k.y-oy,d=hyp(dx,dy);if(d<bd&&Math.abs(angDiff(a,Math.atan2(dy,dx)))<0.7){bd=d;tgt=k;}});
    var aim=tgt?Math.atan2(tgt.y-oy,tgt.x-ox):a;if(!c)player.a=aim;
    var off=c?c.len/2+6:14;
    bullets.push({x:ox+Math.cos(aim)*off,y:oy+Math.sin(aim)*off,vx:Math.cos(aim)*900,vy:Math.sin(aim)*900,life:0.6,from:'player',dmg:34});
    parts.push({x:ox+Math.cos(aim)*(off+4),y:oy+Math.sin(aim)*(off+4),vx:0,vy:0,life:0.06,max:0.06,size:9,color:'#ffe08a',glow:true});
    player.ammo--;player.attackT=0.22;crash(0.12,0.25,2600);haptic('light');
    if(copsNear(ox,oy,T*10))crime(1,'стрельба');
    return;
  }
  if(c)return;
  player.attackT=0.4;tone(120,0.08,'triangle',0.08);
  peds.forEach(function(p){if(p.state==='down')return;var dx=p.x-player.x,dy=p.y-player.y,d=hyp(dx,dy);
    if(d<30&&Math.abs(angDiff(player.a,Math.atan2(dy,dx)))<1.2){hurtPed(p,p.cop?20:40,dx/d*120,dy/d*120,'fist');crash(0.08,0.3,600);}});
}

// ───────────── Пешеходы и полиция пешком ─────────────
function spawnPed(x,y,cop){
  if(peds.length>40)return null;
  var p={x:x,y:y,a:Math.random()*TAU,vx:0,vy:0,dir:Math.floor(Math.random()*4),tx:x,ty:y,state:'walk',t:0,speed:rnd(36,56),shirt:cop?'#1f3c88':pick(SHIRTS),skin:pick(SKINS),hair:cop?'#0b1a3a':pick(HAIR),hp:cop?70:40,cop:!!cop,shootT:1,anim:Math.random()*10,down:0};
  peds.push(p);return p;
}
function hurtPed(p,dmg,kx,ky,how){
  p.hp-=dmg;p.vx+=kx;p.vy+=ky;
  if(p.hp<=0&&p.state!=='down'){
    p.state='down';p.down=10;
    if(p.cop)crime(how==='gun'?9:5,'нападение на полицию');
    else{crime(how==='gun'?5:how==='car'?2:1,how==='car'?'наезд':'драка');if(Math.random()<.8)pickups.push({x:p.x,y:p.y,kind:'cash',amount:Math.round(rnd(5,30)),drop:20});}
  }else if(!p.cop){p.state='flee';p.t=5;if(how==='fist'&&Math.random()<.3)crime(1,'драка');}
  else{p.state='chase';if(G.wanted<1)crime(4,'нападение на полицию');}
  peds.forEach(function(o){if(!o.cop&&o.state==='walk'&&hyp(o.x-p.x,o.y-p.y)<T*6){o.state='flee';o.t=4;}});
}
var DIRS=[[0,-1],[1,0],[0,1],[-1,0]];
function walkable(tx,ty){var t=at(tx,ty);return t===WALK||t===PLAZA||t===SAND;}
function updatePed(p,dt){
  p.anim+=dt*hyp(p.vx,p.vy)*0.12;
  if(p.state==='down'){p.vx*=Math.pow(0.02,dt);p.vy*=Math.pow(0.02,dt);p.x+=p.vx*dt;p.y+=p.vy*dt;p.down-=dt;return;}
  var tx,ty,dx,dy,d,sp;
  var target=player.car||player;
  if(p.state==='walk'){
    dx=p.tx-p.x;dy=p.ty-p.y;d=hyp(dx,dy);
    if(d<2){
      var cx=Math.floor(p.x/T),cy=Math.floor(p.y/T),opts=[];
      for(var i=0;i<4;i++){if(i===(p.dir+2)%4)continue;if(walkable(cx+DIRS[i][0],cy+DIRS[i][1]))opts.push(i);}
      if(walkable(cx+DIRS[p.dir][0],cy+DIRS[p.dir][1])&&Math.random()<.7)p.dir=p.dir;else if(opts.length)p.dir=pick(opts);else p.dir=(p.dir+2)%4;
      var n=[cx+DIRS[p.dir][0],cy+DIRS[p.dir][1]];
      if(!walkable(n[0],n[1])){p.tx=(cx+.5)*T;p.ty=(cy+.5)*T;}else{p.tx=(n[0]+.5)*T+rnd(-9,9);p.ty=(n[1]+.5)*T+rnd(-9,9);}
      dx=p.tx-p.x;dy=p.ty-p.y;d=hyp(dx,dy)||1;
    }
    sp=p.speed;p.vx=dx/d*sp;p.vy=dy/d*sp;
    // Шарахаются от несущейся машины игрока.
    if(player.car&&hyp(player.car.vx,player.car.vy)>220&&hyp(player.car.x-p.x,player.car.y-p.y)<T*3&&Math.random()<dt*3){p.state='flee';p.t=2;}
  }else if(p.state==='flee'){
    p.t-=dt;dx=p.x-target.x;dy=p.y-target.y;d=hyp(dx,dy)||1;sp=130;p.vx=lerp(p.vx,dx/d*sp,dt*4);p.vy=lerp(p.vy,dy/d*sp,dt*4);
    if(p.t<=0){p.state='walk';p.tx=(Math.floor(p.x/T)+.5)*T;p.ty=(Math.floor(p.y/T)+.5)*T;}
  }else if(p.state==='chase'){
    dx=target.x-p.x;dy=target.y-p.y;d=hyp(dx,dy)||1;sp=G.wanted>=3?135:120;
    if(G.wanted===0){p.state='leave';}
    var stop=G.wanted>=3&&d<T*5;
    p.vx=lerp(p.vx,stop?0:dx/d*sp,dt*5);p.vy=lerp(p.vy,stop?0:dy/d*sp,dt*5);
    p.shootT-=dt;
    if(G.wanted>=3&&d<T*8&&p.shootT<=0){
      p.shootT=Math.max(0.55,1.25-G.wanted*0.12);var a=Math.atan2(dy,dx)+rnd(-0.14,0.14);
      bullets.push({x:p.x+Math.cos(a)*12,y:p.y+Math.sin(a)*12,vx:Math.cos(a)*700,vy:Math.sin(a)*700,life:0.7,from:'cop',dmg:9});crash(0.1,0.15,2200);
    }
  }else if(p.state==='leave'){p.vx*=0.9;p.vy*=0.9;}
  if(hyp(p.vx,p.vy)>5)p.a=Math.atan2(p.vy,p.vx);
  p.x+=p.vx*dt;p.y+=p.vy*dt;pushOut(p,7);
}

// ───────────── Столкновения ─────────────
var tmp={x:0,y:0};
function pushOut(o,r){
  var hit=null,x0=Math.floor((o.x-r)/T),x1=Math.floor((o.x+r)/T),y0=Math.floor((o.y-r)/T),y1=Math.floor((o.y+r)/T);
  for(var ty=y0;ty<=y1;ty++)for(var tx=x0;tx<=x1;tx++){
    if(!solid(at(tx,ty)))continue;
    var nx=clamp(o.x,tx*T,(tx+1)*T),ny=clamp(o.y,ty*T,(ty+1)*T),dx=o.x-nx,dy=o.y-ny,d2=dx*dx+dy*dy;
    if(d2>=r*r)continue;
    if(d2<1e-6){var cx=(tx+.5)*T,cy=(ty+.5)*T;dx=o.x-cx;dy=o.y-cy;if(Math.abs(dx)>Math.abs(dy)){dx=Math.sign(dx)||1;dy=0;}else{dy=Math.sign(dy)||1;dx=0;}o.x=dx?(dx>0?(tx+1)*T+r:tx*T-r):o.x;o.y=dy?(dy>0?(ty+1)*T+r:ty*T-r):o.y;hit={nx:dx,ny:dy};continue;}
    var d=Math.sqrt(d2),pen=r-d;o.x+=dx/d*pen;o.y+=dy/d*pen;hit={nx:dx/d,ny:dy/d};
  }
  return hit;
}
function carCircles(c,out){var fx=Math.cos(c.a),fy=Math.sin(c.a),o=c.len*0.3;out[0]=c.x-fx*o;out[1]=c.y-fy*o;out[2]=c.x;out[3]=c.y;out[4]=c.x+fx*o;out[5]=c.y+fy*o;return out;}
var circA=[0,0,0,0,0,0],circB=[0,0,0,0,0,0];
function carVsTiles(c){
  var impact=0;carCircles(c,circA);var r=c.wid*0.52;
  for(var k=0;k<3;k++){
    tmp.x=circA[k*2];tmp.y=circA[k*2+1];var bx=tmp.x,by=tmp.y,h=pushOut(tmp,r);
    if(!h)continue;c.x+=tmp.x-bx;c.y+=tmp.y-by;
    for(var j=0;j<6;j+=2){circA[j]+=tmp.x-bx;circA[j+1]+=tmp.y-by;}
    var vn=c.vx*h.nx+c.vy*h.ny;if(vn<0){c.vx-=1.35*vn*h.nx;c.vy-=1.35*vn*h.ny;impact=Math.max(impact,-vn);}
  }
  return impact;
}
function damageCar(c,amount,x,y){
  if(c.hp<=0)return;c.hp-=amount;
  if(c===player.car&&amount>4){G.shake=Math.min(12,G.shake+amount*0.4);haptic(amount>14?'heavy':'medium');if(amount>10)player.hp-=amount*0.15;if(G.mission&&G.mission.type==='taxi'&&G.mission.stage==='ride'&&amount>8){G.mission.reward=Math.max(10,G.mission.reward-8);floatText(c.x,c.y-30,'−$8 пассажир недоволен','#ff8a9a');}}
  if(amount>6){crash(0.18,Math.min(0.5,amount*0.03),900);for(var i=0;i<5;i++)parts.push({x:x||c.x,y:y||c.y,vx:rnd(-90,90),vy:rnd(-90,90),life:0.3,max:0.3,size:2,color:'#ffd27a',glow:true});}
  if(c.hp<=0){c.hp=0;c.fire=2.6;if(c.ai==='traffic'||c.ai==='chase'){var sx=-Math.sin(c.a),sy=Math.cos(c.a),d=spawnPed(c.x-sx*(c.wid/2+10),c.y-sy*(c.wid/2+10),c.type==='police');if(d){d.state=c.type==='police'?'chase':'flee';d.t=5;}}if(c.ai!=='player')c.ai='none';}
}
function explode(c){
  crash(0.9,0.8,500);G.shake=18;haptic('heavy');
  for(var i=0;i<36;i++){var a=Math.random()*TAU,s=rnd(40,260);parts.push({x:c.x,y:c.y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:rnd(0.4,1),max:1,size:rnd(4,10),color:pick(['#ffdd55','#ff8c1a','#ff4d1a']),glow:true});}
  for(i=0;i<14;i++)parts.push({x:c.x,y:c.y,vx:rnd(-30,30),vy:rnd(-60,-10),life:rnd(1.5,2.6),max:2.6,size:rnd(10,18),color:'rgba(40,40,46,.6)',smoke:true});
  var R=T*2.2;
  if(player.car===c){player.car=null;player.x=c.x+T*0.8;player.y=c.y;pushOut(player,8);hurtPlayer(55);if(G.mission&&(G.mission.type==='taxi'||G.mission.type==='steal'))failMission('Машина уничтожена');}
  else if(!player.car&&hyp(player.x-c.x,player.y-c.y)<R)hurtPlayer(45);
  peds.forEach(function(p){var d=hyp(p.x-c.x,p.y-c.y);if(d<R&&p.state!=='down')hurtPed(p,80,(p.x-c.x)/(d||1)*200,(p.y-c.y)/(d||1)*200,'boom');});
  cars.forEach(function(k){if(k!==c&&hyp(k.x-c.x,k.y-c.y)<R)damageCar(k,40);});
  if(c.type==='police')crime(4,'взрыв полицейской машины');
  c.wreck=true;c.ai='none';c.fire=0;
}
function hurtPlayer(n){if(player.inv>0)return;player.hp-=n;G.shake=Math.min(14,G.shake+n*0.3);if(n>=8)haptic('medium');}

// ───────────── Машины ─────────────
var LANE={0:function(i){return (VX[i]+1.5)*T;},2:function(i){return (VX[i]+.5)*T;},1:function(j){return (HY[j]+1.5)*T;},3:function(j){return (HY[j]+.5)*T;}};
var ANG=[-Math.PI/2,0,Math.PI/2,Math.PI];
function drive(c,dt,throttle,steer,brake){
  var t=TYPES[c.type],fx=Math.cos(c.a),fy=Math.sin(c.a);
  var fwd=c.vx*fx+c.vy*fy,lat=-c.vx*fy+c.vy*fx,max=t.max*(c.hp<t.hp*0.3?0.7:1)*(c.boost||1);
  if(throttle>0)fwd+=t.acc*throttle*dt*(fwd<0?2:1);
  else if(throttle<0){if(fwd>15)fwd+=t.acc*1.8*throttle*dt;else fwd+=t.acc*0.7*throttle*dt;}
  else fwd*=Math.pow(0.5,dt);
  fwd=clamp(fwd,-max*0.4,max);
  if(brake)fwd*=Math.pow(0.12,dt);
  lat*=Math.exp(-(brake?1.2:t.grip)*dt);
  var sp=Math.abs(fwd),turn=steer*clamp(sp/110,0,1)*(2.7-clamp(sp/t.max,0,1)*1.0)*(fwd<0?-1:1)*(brake?1.3:1);
  c.a+=turn*dt;fx=Math.cos(c.a);fy=Math.sin(c.a);
  c.vx=fx*fwd-fy*lat;c.vy=fy*fwd+fx*lat;c.brake=brake||throttle<0&&fwd>15;
  if(brake&&Math.abs(lat)>90&&Math.random()<0.5)parts.push({x:c.x-fx*c.len*0.4,y:c.y-fy*c.len*0.4,vx:rnd(-10,10),vy:rnd(-10,10),life:0.6,max:0.6,size:rnd(5,9),color:'rgba(200,200,210,.35)',smoke:true});
}
function steerTo(c,ang,speedK){
  var d=angDiff(c.a,ang),fwd=c.vx*Math.cos(c.a)+c.vy*Math.sin(c.a);
  if(c.rev>0){c.rev-=1/60;return [ -0.8, -Math.sign(d)||1, false];}
  if(Math.abs(d)>2.1&&Math.abs(fwd)<120)return [-0.7,-clamp(angDiff(c.a+Math.PI,ang)*2,-1,1),false];
  return [speedK*(Math.abs(d)>1.2?0.45:1),clamp(d*2.6,-1,1),Math.abs(d)>1.3&&fwd>200];
}
function nextPlan(c){
  var d=c.dir,x=c.x,y=c.y,i,j,opts,turn;
  if(d===0||d===2){
    i=c.road;var lane=c.lane;
    j=-1;if(d===0){for(var k=HY.length-1;k>=0;k--)if((HY[k]+2)*T<=y+2){j=k;break;}}else{for(k=0;k<HY.length;k++)if(HY[k]*T>=y-2){j=k;break;}}
    if(j<0)return null;var edge=d===0?(HY[j]+2)*T:HY[j]*T;if(Math.abs(y-edge)>T*1.2)return null;
    opts=[];if(d===0?j>0:j<HY.length-1)opts.push(d);if(i<VX.length-1)opts.push(1);if(i>0)opts.push(3);
    turn=pick(opts);if(turn===d)return {dir:d,at:d===0?HY[j]*T-4:(HY[j]+2)*T+4,road:i,lane:lane,straight:true};
    return {dir:turn,at:LANE[turn](j),road:j,lane:LANE[turn](j)};
  }else{
    j=c.road;lane=c.lane;i=-1;
    if(d===1){for(k=0;k<VX.length;k++)if(VX[k]*T>=x-2){i=k;break;}}else{for(k=VX.length-1;k>=0;k--)if((VX[k]+2)*T<=x+2){i=k;break;}}
    if(i<0)return null;edge=d===1?VX[i]*T:(VX[i]+2)*T;if(Math.abs(x-edge)>T*1.2)return null;
    opts=[0,2];if(d===1?i<VX.length-1:true)opts.push(d);if(d===3&&i===0)opts=[0,2];
    turn=pick(opts);if(turn===d)return {dir:d,at:d===1?(VX[i]+2)*T+4:VX[i]*T-4,road:j,lane:lane,straight:true};
    return {dir:turn,at:LANE[turn](i),road:i,lane:LANE[turn](i)};
  }
}
function trafficAI(c,dt){
  var dx=Math.cos(ANG[c.dir]),dy=Math.sin(ANG[c.dir]);
  if(!c.plan)c.plan=nextPlan(c);
  // Тормозим перед препятствием.
  var want=c.cruise,look=c.type==='police'?60:75;
  function blocks(o,r){var ox=o.x-c.x,oy=o.y-c.y,f=ox*dx+oy*dy,l=Math.abs(-ox*dy+oy*dx);return f>0&&f<look+r&&l<16+r;}
  for(var i=0;i<cars.length;i++){var o=cars[i];if(o!==c&&blocks(o,o.len*0.4)){want=0;if(o===player.car&&hyp(o.vx,o.vy)<30&&(c.honk-=dt)<0){c.honk=2.5;if(hyp(c.x-player.x,c.y-player.y)<T*8)tone(330,0.25,'square',0.03);}break;}}
  if(want&&!player.car&&blocks(player,8))want=0;
  if(want)for(i=0;i<peds.length;i++)if(peds[i].state!=='down'&&blocks(peds[i],6)){want=0;break;}
  c.speed=lerp(c.speed,want,dt*(want<c.speed?4:1.2));
  var p=c.plan;
  if(p){
    var pos=(c.dir===0||c.dir===2)?c.y:c.x,sign=(c.dir===0||c.dir===3)?-1:1;
    if((p.at-pos)*sign<=0){
      if(!p.straight){if(c.dir===0||c.dir===2)c.y=p.at;else c.x=p.at;c.dir=p.dir;c.road=p.road;c.lane=p.lane;}
      c.plan=null;
    }
  }
  var ta=ANG[c.dir];c.a+=angDiff(c.a,ta)*Math.min(1,dt*9);
  dx=Math.cos(ANG[c.dir]);dy=Math.sin(ANG[c.dir]);
  // Держимся полосы.
  if(c.dir===0||c.dir===2)c.x=lerp(c.x,c.lane,dt*4);else c.y=lerp(c.y,c.lane,dt*4);
  c.vx=dx*c.speed;c.vy=dy*c.speed;c.x+=c.vx*dt;c.y+=c.vy*dt;c.brake=c.speed<c.cruise*0.6;
  if(c.x<0||c.y<0||c.x>MW*T||c.y>MH*T)c.gone=true;
}
// Поле расстояний до игрока по дорогам: полиция едет по нему, а не сквозь дома.
var flow=new Int16Array(MW*MH),queue=new Int32Array(MW*MH);
function buildFlow(){
  flow.fill(-1);var t=player.car||player,sx=clamp(Math.floor(t.x/T),0,MW-1),sy=clamp(Math.floor(t.y/T),0,MH-1),h=0,q=0;
  flow[sy*MW+sx]=0;queue[q++]=sy*MW+sx;
  while(h<q){var cur=queue[h++],cx=cur%MW,cy=(cur-cx)/MW,d=flow[cur];if(d>90)continue;
    for(var i=0;i<4;i++){var nx=cx+DIRS[i][0],ny=cy+DIRS[i][1];if(nx<0||ny<0||nx>=MW||ny>=MH)continue;var n=ny*MW+nx;if(flow[n]>=0||solid(grid[n]))continue;flow[n]=d+1;queue[q++]=n;}}
}
function flowDir(c){
  var cx=Math.floor(c.x/T),cy=Math.floor(c.y/T),bx=cx,by=cy,best=flow[cy*MW+cx];if(best<0)best=9999;
  for(var step=0;step<2;step++){var nb=-1;
    for(var i=0;i<4;i++){var nx=bx+DIRS[i][0],ny=by+DIRS[i][1];if(nx<0||ny<0||nx>=MW||ny>=MH)continue;var v=flow[ny*MW+nx];if(v>=0&&v<best){best=v;nb=i;}}
    if(nb<0)break;bx+=DIRS[nb][0];by+=DIRS[nb][1];}
  return Math.atan2((by+.5)*T-c.y,(bx+.5)*T-c.x);
}
function copAI(c,dt){
  var t=player.car||player,dx=t.x-c.x,dy=t.y-c.y,d=hyp(dx,dy),ang;
  if(c.ai==='leave'){drive(c,dt,0,0,true);if(d>T*16)c.gone=true;return;}
  c.boost=1+G.wanted*0.04;
  if(d<T*4.5){var lead=0.35;ang=Math.atan2(t.y+t.vy*lead-c.y,t.x+t.vx*lead-c.x);}else ang=flowDir(c);
  var s=steerTo(c,ang,d<T*2&&!player.car?0.2:1);
  var fwd=c.vx*Math.cos(c.a)+c.vy*Math.sin(c.a);
  if(s[0]>0&&Math.abs(fwd)<25){c.stuck+=dt;if(c.stuck>1.1){c.stuck=0;c.rev=0.7;}}else c.stuck=Math.max(0,c.stuck-dt);
  drive(c,dt,s[0],s[1],s[2]||(d<T*1.6&&!player.car));
  c.x+=c.vx*dt;c.y+=c.vy*dt;
  // Полицейские выходят из машины рядом с игроком.
  if(G.wanted>=2&&d<T*4&&Math.abs(fwd)<90&&c.officers<1&&peds.filter(function(p){return p.cop&&p.state==='chase';}).length<G.wanted*2){
    var sx=-Math.sin(c.a),sy=Math.cos(c.a),o=spawnPed(c.x+sx*(c.wid/2+10),c.y+sy*(c.wid/2+10),true);if(o){o.state='chase';c.officers++;}
  }
}
function updateCar(c,dt){
  if(c.fire>0){c.fire-=dt;if(Math.random()<dt*30)parts.push({x:c.x+rnd(-8,8),y:c.y+rnd(-8,8),vx:rnd(-15,15),vy:rnd(-50,-20),life:0.5,max:0.5,size:rnd(5,9),color:pick(['#ffb347','#ff6a1a','#ffd23f']),glow:true});if(c.fire<=0)explode(c);}
  else if(!c.wreck&&c.hp<TYPES[c.type].hp*0.35&&Math.random()<dt*8)parts.push({x:c.x+Math.cos(c.a)*c.len*0.35,y:c.y+Math.sin(c.a)*c.len*0.35,vx:rnd(-10,10),vy:rnd(-40,-10),life:1,max:1,size:rnd(6,10),color:'rgba(70,70,80,.45)',smoke:true});
  if(c===player.car&&player.car){
    var v=inputVec(),thr=0,st=0,br=btn.brake||keys.Space&&player.ammo<=0;
    if(v.kb){thr=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0);st=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0);}
    else if(v.m>0){var s=steerTo(c,Math.atan2(v.y,v.x),v.m);thr=s[0];st=s[1];}
    drive(c,dt,thr,st,br);c.x+=c.vx*dt;c.y+=c.vy*dt;
  }else if(c.ai==='traffic')trafficAI(c,dt);
  else if(c.ai==='chase'||c.ai==='leave')copAI(c,dt);
  else{drive(c,dt,0,0,true);c.x+=c.vx*dt;c.y+=c.vy*dt;}
  if(c.wreck){c.vx*=0.9;c.vy*=0.9;}
  var imp=carVsTiles(c);if(imp>80)damageCar(c,(imp-80)*0.1);
  if(c.ai==='traffic'&&imp>40){c.ai='none';}
}
function carVsCar(a,b){
  var dx=b.x-a.x,dy=b.y-a.y;if(dx*dx+dy*dy>Math.pow((a.len+b.len)*0.55,2))return;
  carCircles(a,circA);carCircles(b,circB);var r=(a.wid+b.wid)*0.5,hit=false,nx=0,ny=0,pen=0;
  for(var i=0;i<6;i+=2)for(var j=0;j<6;j+=2){var ex=circB[j]-circA[i],ey=circB[j+1]-circA[i+1],d=hyp(ex,ey);if(d<r&&r-d>pen){pen=r-d;nx=ex/(d||1);ny=ey/(d||1);hit=true;}}
  if(!hit)return;
  var ma=a.ai==='traffic'?3:1,mb=b.ai==='traffic'?3:1,sum=ma+mb;
  a.x-=nx*pen*mb/sum;a.y-=ny*pen*mb/sum;b.x+=nx*pen*ma/sum;b.y+=ny*pen*ma/sum;
  var rv=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;if(rv>=0)return;
  var imp=-rv,jv=1.4*imp/sum;
  if(a.ai!=='traffic'){a.vx-=nx*jv*mb;a.vy-=ny*jv*mb;}
  if(b.ai!=='traffic'){b.vx+=nx*jv*ma;b.vy+=ny*jv*ma;}
  if(imp>60){
    var cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;damageCar(a,(imp-60)*0.09,cx,cy);damageCar(b,(imp-60)*0.09,cx,cy);
    [a,b].forEach(function(k){if(k.ai==='traffic'){k.ai='none';k.vx=nx*(k===b?1:-1)*imp*0.4;k.vy=ny*(k===b?1:-1)*imp*0.4;}});
    if((a===player.car&&b.type==='police'||b===player.car&&a.type==='police')&&imp>110&&G.wanted<2)crime(4,'таран полиции');
  }
}
function carVsPed(c,p){
  var dx=p.x-c.x,dy=p.y-c.y;if(dx*dx+dy*dy>Math.pow(c.len*0.6+8,2))return;
  carCircles(c,circA);var r=c.wid*0.5+7;
  for(var i=0;i<6;i+=2){var ex=p.x-circA[i],ey=p.y-circA[i+1],d=hyp(ex,ey);if(d>=r)continue;
    var nx=ex/(d||1),ny=ey/(d||1),sp=hyp(c.vx,c.vy);p.x+=nx*(r-d);p.y+=ny*(r-d);
    if(sp>90&&p.state!=='down'){var who=c===player.car?'car':'other';if(who==='car')hurtPed(p,sp*0.4,c.vx*0.6+nx*80,c.vy*0.6+ny*80,'car');else{p.state='down';p.down=8;p.vx=c.vx*0.5;p.vy=c.vy*0.5;}crash(0.1,0.2,700);}
    return;}
}
function playerVsCars(){
  if(player.car)return;
  cars.forEach(function(c){var dx=player.x-c.x,dy=player.y-c.y;if(dx*dx+dy*dy>Math.pow(c.len*0.6+8,2))return;carCircles(c,circA);var r=c.wid*0.5+8;
    for(var i=0;i<6;i+=2){var ex=player.x-circA[i],ey=player.y-circA[i+1],d=hyp(ex,ey);if(d>=r)continue;var nx=ex/(d||1),ny=ey/(d||1);player.x+=nx*(r-d);player.y+=ny*(r-d);var sp=hyp(c.vx,c.vy);if(sp>140&&player.inv<=0){hurtPlayer(sp*0.08);player.vx=c.vx*0.8;player.vy=c.vy*0.8;player.inv=0.6;}return;}});
}

// ───────────── Появление машин и людей вокруг игрока ─────────────
function view(){var w=stage.clientWidth/cam.zoom,h=stage.clientHeight/cam.zoom;return {x0:cam.x-w/2,y0:cam.y-h/2,x1:cam.x+w/2,y1:cam.y+h/2,w:w,h:h};}
function offscreen(x,y,m){var v=view();return x<v.x0-m||x>v.x1+m||y<v.y0-m||y>v.y1+m;}
function spawnTraffic(police){
  for(var tries=0;tries<30;tries++){
    var vertical=Math.random()<.55,dir,road,lane,x,y;
    if(vertical){road=Math.floor(Math.random()*VX.length);dir=Math.random()<.5?0:2;lane=LANE[dir](road);x=lane;y=player.y+(Math.random()<.5?-1:1)*rnd(T*9,T*18);if(y<(HY[0]+2)*T||y>HY[HY.length-1]*T)continue;}
    else{road=Math.floor(Math.random()*HY.length);dir=Math.random()<.5?1:3;lane=LANE[dir](road);y=lane;x=player.x+(Math.random()<.5?-1:1)*rnd(T*6,T*14);if(x<10*T)continue;}
    if(x<0||y<0||x>MW*T||y>MH*T||!offscreen(x,y,T)||at(Math.floor(x/T),Math.floor(y/T))!==ROAD)continue;
    var tx=Math.floor(x/T),ty=Math.floor(y/T);if(isV[tx]&&isH[ty])continue;
    if(cars.some(function(c){return hyp(c.x-x,c.y-y)<T*2;}))continue;
    var c=addCar(police?'police':pick(TRAFFIC),x,y,ANG[dir],'traffic');c.dir=dir;c.road=road;c.lane=lane;c.cruise=police?170:rnd(120,175);c.speed=c.cruise;
    return c;
  }
  return null;
}
function spawnCop(){
  var t=player.car||player;
  for(var tries=0;tries<40;tries++){
    var p=randTile([ROAD],T*11,T*18,t);if(!p||!offscreen(p.x,p.y,T))continue;
    var c=addCar('police',p.x,p.y,Math.atan2(t.y-p.y,t.x-p.x),'chase');c.lights=true;return c;
  }
}
function population(dt){
  var t=player.car||player;
  // Убираем всё, что далеко позади.
  cars=cars.filter(function(c){if(c===player.car)return true;var d=hyp(c.x-t.x,c.y-t.y);if(c.gone&&offscreen(c.x,c.y,T))return false;if((c.ai==='traffic'||c.ai==='none'&&!c.parked0)&&d>T*24)return false;if(c.wreck&&d>T*20)return false;if((c.ai==='chase'||c.ai==='leave')&&d>T*30)return false;return true;});
  peds=peds.filter(function(p){var d=hyp(p.x-t.x,p.y-t.y);if(p.state==='down'&&p.down<=0&&offscreen(p.x,p.y,T))return false;if(p.state==='leave'&&offscreen(p.x,p.y,T))return false;return d<T*20;});
  var traffic=cars.filter(function(c){return c.ai==='traffic';}).length,patrol=cars.filter(function(c){return c.type==='police'&&c.ai==='traffic';}).length;
  if(traffic<16&&Math.random()<dt*6)spawnTraffic(patrol<1&&Math.random()<0.25);
  var civ=peds.filter(function(p){return !p.cop;}).length;
  if(civ<26&&Math.random()<dt*8){var s=randTile([WALK,PLAZA],T*7,T*15,t);if(s&&offscreen(s.x,s.y,T*0.5))spawnPed(s.x,s.y,false);}
  if(G.wanted>0){var chasing=cars.filter(function(c){return c.ai==='chase';}).length,need=[0,1,2,3,4,6][G.wanted];if(chasing<need&&Math.random()<dt*(0.5+G.wanted*0.3))spawnCop();}
}

// ───────────── Задания ─────────────
var NAMES={hills:'Пальм-Хиллз',city:'Даунтаун',port:'Порт'};
function area(y){return y<30*T?NAMES.hills:y<72*T?NAMES.city:NAMES.port;}
function startJob(j){
  var type=player.car?pick(['delivery','taxi','taxi','steal']):pick(['delivery','delivery','steal']);
  var from=player.car||player;
  if(type==='steal'){
    var spot=null;for(var i=0;i<300&&!spot;i++){var s=randTile([LOT],T*18,T*48,from);if(s&&!cars.some(function(c){return hyp(c.x-s.x,c.y-s.y)<T*1.5;}))spot=s;}
    if(!spot)type='delivery';
    else{var car=addCar('gold',spot.x,spot.y,-Math.PI/2,'none');car.mark=true;car.parked0=true;
      G.mission={type:'steal',stage:'find',target:{x:spot.x,y:spot.y},car:car,reward:350,timer:0,title:'Угон на заказ'};
      feed('📞 Заказ: золотое купе в районе '+area(spot.y),'info');jobs.splice(jobs.indexOf(j),1);return;}
  }
  var drop=randTile([WALK,PLAZA],T*22,T*55,from);if(!drop)return;
  var dist=hyp(drop.x-from.x,drop.y-from.y)/T;
  if(type==='taxi'){
    G.mission={type:'taxi',stage:'ride',target:{x:drop.x,y:drop.y},reward:Math.round(60+dist*5),timer:Math.round(dist/6.5+22),title:'Такси'};
    feed('🚕 Пассажир сел: '+area(drop.y),'info');
  }else{
    G.mission={type:'delivery',stage:'go',target:{x:drop.x,y:drop.y},reward:Math.round(50+dist*6),timer:Math.round(dist/(player.car?6.5:3.2)+25),title:'Доставка'};
    feed('📦 Посылка у вас. Доставьте: '+area(drop.y),'info');
  }
  jobs.splice(jobs.indexOf(j),1);tone(880,0.1,'square',0.05);tone(1175,0.14,'square',0.05);haptic('light');
}
function completeMission(){
  var m=G.mission,bonus=m.timer>0?Math.round(m.timer*3):0;if(m.type==='steal')bonus=Math.round((m.car.hp/TYPES.gold.hp)*150);
  G.mission=null;G.missions++;money(m.reward+bonus);feed('✅ '+m.title+': +$'+(m.reward+bonus),'good');haptic('success');
  tone(784,0.12,'square',0.06);setTimeout(function(){tone(1046,0.12,'square',0.06);},110);setTimeout(function(){tone(1568,0.2,'square',0.06);},220);
  saveStats();
}
function failMission(why){if(!G.mission)return;if(G.mission.car)G.mission.car.mark=false;G.mission=null;feed('❌ '+why,'bad');haptic('error');tone(300,0.3,'sawtooth',0.06,120);}
function updateMission(dt){
  var m=G.mission,t=player.car||player;
  G.jobsT-=dt;if(G.jobsT<=0){G.jobsT=2;jobs=jobs.filter(function(j){return hyp(j.x-t.x,j.y-t.y)<T*60;});makeJobs();}
  if(!m){for(var i=0;i<jobs.length;i++)if(hyp(jobs[i].x-t.x,jobs[i].y-t.y)<(player.car?36:24)){startJob(jobs[i]);break;}return;}
  if(m.type!=='steal'){m.timer-=dt;if(m.timer<=0){failMission('Время вышло');return;}}
  if(m.type==='steal'){if(m.car.hp<=0||m.car.wreck){failMission('Заказанная машина уничтожена');return;}if(m.stage==='find'){m.target={x:m.car.x,y:m.car.y};return;}
    if(player.car!==m.car){m.target={x:m.car.x,y:m.car.y};return;}m.target={x:garage.x,y:garage.y};
    var tx=Math.floor(m.car.x/T),ty=Math.floor(m.car.y/T);if(at(tx,ty)===GARAGE&&hyp(m.car.vx,m.car.vy)<120){var c=m.car;player.car=null;player.x=c.x;player.y=c.y-T*1.4;c.gone=true;c.mark=false;cars.splice(cars.indexOf(c),1);completeMission();}return;}
  if(m.type==='taxi'&&!player.car){failMission('Пассажир ушёл');return;}
  if(hyp(m.target.x-t.x,m.target.y-t.y)<(player.car?44:26)&&(!player.car||hyp(player.car.vx,player.car.vy)<160))completeMission();
}

// ───────────── Основной цикл ─────────────
function update(dt){
  G.time+=dt;G.clock=(G.clock+dt)%(24*60);
  player.attackT-=dt;player.inv-=dt;
  if(btn.attack||keys.Space&&(player.ammo>0||!player.car))attack();
  var p=player;
  if(!p.car){
    var v=inputVec(),sp=118;
    p.vx=lerp(p.vx,v.x*v.m*sp,Math.min(1,dt*10));p.vy=lerp(p.vy,v.y*v.m*sp,Math.min(1,dt*10));
    if(v.m>0)p.a=Math.atan2(v.y,v.x);
    p.x+=p.vx*dt;p.y+=p.vy*dt;p.walk+=hyp(p.vx,p.vy)*dt*0.12;pushOut(p,8);
  }else{p.x=p.car.x;p.y=p.car.y;p.vx=p.car.vx;p.vy=p.car.vy;}
  for(var i=0;i<cars.length;i++)updateCar(cars[i],dt);
  for(i=0;i<cars.length;i++)for(var j=i+1;j<cars.length;j++)carVsCar(cars[i],cars[j]);
  for(i=0;i<peds.length;i++){updatePed(peds[i],dt);for(j=0;j<cars.length;j++)carVsPed(cars[j],peds[i]);}
  playerVsCars();
  // Пули.
  bullets=bullets.filter(function(b){
    b.life-=dt;var steps=3;for(var s=0;s<steps;s++){b.x+=b.vx*dt/steps;b.y+=b.vy*dt/steps;
      if(solid(tileAt(b.x,b.y))){parts.push({x:b.x,y:b.y,vx:0,vy:0,life:0.1,max:0.1,size:4,color:'#ffd27a',glow:true});return false;}
      if(b.from==='player'){
        for(var k=0;k<peds.length;k++){var q=peds[k];if(q.state!=='down'&&hyp(q.x-b.x,q.y-b.y)<10){hurtPed(q,b.dmg,b.vx*0.15,b.vy*0.15,'gun');return false;}}
        for(k=0;k<cars.length;k++){var c=cars[k];if(c!==player.car&&hyp(c.x-b.x,c.y-b.y)<c.len*0.45){damageCar(c,6,b.x,b.y);if(c.type==='police'&&G.wanted<2)crime(4,'стрельба по полиции');return false;}}
      }else{
        var tg=player.car||player;if(hyp(tg.x-b.x,tg.y-b.y)<(player.car?player.car.len*0.45:10)){if(player.car)damageCar(player.car,5,b.x,b.y);else hurtPlayer(b.dmg);return false;}
      }}
    return b.life>0;
  });
  parts=parts.filter(function(q){q.life-=dt;q.x+=q.vx*dt;q.y+=q.vy*dt;if(q.smoke){q.size+=dt*10;q.vx*=0.98;q.vy*=0.98;}else if(!q.text){q.vx*=0.92;q.vy*=0.92;}return q.life>0;});
  if(parts.length>500)parts.splice(0,parts.length-500);
  // Подборы.
  var me=p.car||p;
  pickups=pickups.filter(function(k){
    if(k.drop>0)k.drop-=dt;
    if(hyp(k.x-me.x,k.y-me.y)>(p.car?30:20))return true;
    if(k.kind==='cash'){money(k.amount,k.x,k.y);}
    else if(k.kind==='gun'){p.ammo+=k.amount;feed('🔫 Пистолет: +'+k.amount+' патронов','good');tone(500,0.08,'square',0.05);tone(700,0.1,'square',0.05);}
    else if(k.kind==='health'){if(p.hp>=100)return true;p.hp=Math.min(100,p.hp+k.amount);floatText(k.x,k.y-10,'+'+k.amount+' ❤','#ff8a9a');tone(660,0.15,'sine',0.08,990);}
    if(!k.fixed&&!k.drop)setTimeout(function(){if(running)spawnPickup(k.kind);},45000);
    if(k.fixed){k.cool=30;setTimeout(function(){pickups.push(k);},30000);}
    return false;
  });
  // Покрасочная.
  if(p.car){var tx=Math.floor(p.car.x/T),ty=Math.floor(p.car.y/T);
    if(at(tx,ty)===PAINT&&G.time-G.lastPaint>6){
      var c2=p.car,damaged=c2.hp<TYPES[c2.type].hp;
      if(G.wanted>0||damaged){var cost=G.wanted>0?100:50;
        if(G.money>=cost){G.lastPaint=G.time;money(-cost);clearWanted();c2.hp=TYPES[c2.type].hp;c2.color=pick(TYPES.sedan.colors.concat(TYPES.sport.colors));feed('🎨 Перекрашено и починено: −$'+cost+(cost===100?', розыск снят':''),'good');haptic('success');tone(523,0.1,'square',0.05);tone(784,0.2,'square',0.05);}
        else if(G.time-G.lastPaint>6){G.lastPaint=G.time-3;feed('Нужно $'+cost+' на покраску','bad');}}}}
  // Розыск остывает, если полиции рядом нет.
  if(G.wanted>0){
    if(!copsNear(me.x,me.y,T*13)){G.cool+=dt;if(G.cool>5+G.wanted*2.5){G.cool=0;G.wanted--;G.heat=G.wanted?STEPS[G.wanted-1]:0;if(!G.wanted){feed('Розыск снят. Вы скрылись','good');clearWanted();}}}
    else G.cool=Math.max(0,G.cool-dt*2);
    G.flowT-=dt;if(G.flowT<=0){G.flowT=0.45;buildFlow();}
  }
  // Арест: полиция рядом, а игрок стоит.
  var slow=!p.car||hyp(p.car.vx,p.car.vy)<40;
  if(G.wanted>0&&slow&&(peds.some(function(q){return q.cop&&q.state==='chase'&&hyp(q.x-me.x,q.y-me.y)<26;})||(!p.car&&cars.some(function(c){return c.type==='police'&&c.ai==='chase'&&hyp(c.x-me.x,c.y-me.y)<34;})))){p.bust+=dt;if(p.bust>1.8){gameOver('busted');return;}}
  else p.bust=Math.max(0,p.bust-dt);
  if(p.hp<=0){gameOver('dead');return;}
  updateMission(dt);
  population(dt);
  // Подсказки на кнопках.
  var near=!p.car&&nearestCar(42);$('btn-action').classList.toggle('hot',!!near);
  G.shake*=Math.pow(0.02,dt);
}
function gameOver(kind){
  running=false;paused=false;if(G.mission)failMission(kind==='busted'?'Задержан':'Вы ранены');
  var lost=Math.round(G.money*(kind==='busted'?0.3:0.2));G.money-=lost;
  $('over-title').textContent=kind==='busted'?'Задержан':'Вы в больнице';
  $('over-text').textContent=(kind==='busted'?'Полиция забрала $':'Лечение обошлось в $')+lost+'. На счету: $'+G.money+'.';
  haptic('error');tone(220,0.5,'sawtooth',0.08,70);
  showScreen('over');syncButtons();saveStats();
}
function respawn(){
  var s=hospital.spawn;player.car=null;player.x=s.x;player.y=s.y;player.hp=100;player.bust=0;player.inv=2;if(player.ammo>0)player.ammo=Math.floor(player.ammo/2);
  clearWanted();cars=cars.filter(function(c){return c.ai!=='chase'&&c.ai!=='leave';});peds=peds.filter(function(p){return !p.cop;});
  cam.x=s.x;cam.y=s.y;
}

// ───────────── Рисование ─────────────
var W=0,H=0,DPR=1;
function resize(){DPR=Math.min(2,window.devicePixelRatio||1);W=stage.clientWidth;H=stage.clientHeight;cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);}
addEventListener('resize',resize);
function darkness(){var h=G.clock/60,n=0.74;if(h>=21||h<5)return n;if(h>=18)return (h-18)/3*n;if(h<7)return (7-h)/2*n;return 0;}
function sunset(){var h=G.clock/60;return h>=16.5&&h<20.5?Math.sin((h-16.5)/4*Math.PI)*0.22:h>=5&&h<7.5?Math.sin((h-5)/2.5*Math.PI)*0.12:0;}
function rrect(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();}
function drawCar(c){
  ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.a);
  var L=c.len,Wd=c.wid;
  ctx.fillStyle='rgba(0,0,0,.35)';rrect(ctx,-L/2+3,-Wd/2+4,L,Wd,6);ctx.fill();
  ctx.fillStyle=c.wreck?'#2a2a2e':c.color;rrect(ctx,-L/2,-Wd/2,L,Wd,6);ctx.fill();
  if(!c.wreck){
    ctx.fillStyle='rgba(255,255,255,.18)';rrect(ctx,-L/2+3,-Wd/2+2,L-6,3,2);ctx.fill();
    ctx.fillStyle='rgba(15,20,35,.85)';ctx.beginPath();ctx.moveTo(L*0.18,-Wd/2+3);ctx.lineTo(L*0.34,-Wd/2+4.5);ctx.lineTo(L*0.34,Wd/2-4.5);ctx.lineTo(L*0.18,Wd/2-3);ctx.closePath();ctx.fill();
    ctx.fillRect(-L*0.38,-Wd/2+4,L*0.12,Wd-8);
    ctx.fillStyle=c.type==='van'?'rgba(255,255,255,.12)':'rgba(0,0,0,.12)';rrect(ctx,-L*0.24,-Wd/2+3,L*0.42,Wd-6,4);ctx.fill();
    if(c.type==='taxi'){ctx.fillStyle='#222';ctx.fillRect(-3,-5,8,10);ctx.fillStyle='#fff';ctx.fillRect(-2,-4,6,8);}
    if(c.type==='sport'||c.type==='muscle'){ctx.fillStyle='rgba(255,255,255,.55)';ctx.fillRect(-L/2,-2.5,L,2);ctx.fillRect(-L/2,1,L,2);}
    if(c.type==='gold'){ctx.strokeStyle='#fff6c8';ctx.lineWidth=1.5;rrect(ctx,-L/2+1,-Wd/2+1,L-2,Wd-2,5);ctx.stroke();}
    if(c.type==='police'){ctx.fillStyle='#16213e';ctx.fillRect(-L/2,-Wd/2,L*0.22,Wd);ctx.fillRect(L*0.36,-Wd/2,L*0.14,Wd);var on=c.ai==='chase'||c.lights;var ph=Math.floor(G.time*8)%2;ctx.fillStyle=on&&ph?'#ff2a4a':'#8a1020';ctx.fillRect(-5,-Wd/2+2,6,Wd/2-2);ctx.fillStyle=on&&!ph?'#2a7bff':'#10307a';ctx.fillRect(-5,0,6,Wd/2-2);}
    ctx.fillStyle='#fff8d0';ctx.fillRect(L/2-3,-Wd/2+2,3,4);ctx.fillRect(L/2-3,Wd/2-6,3,4);
    ctx.fillStyle=c.brake?'#ff3030':'#8a1a1a';ctx.fillRect(-L/2,-Wd/2+2,2.5,4);ctx.fillRect(-L/2,Wd/2-6,2.5,4);
  }
  ctx.restore();
  if(c.mark){var pulse=0.5+Math.sin(G.time*6)*0.5;ctx.strokeStyle='rgba(255,210,63,'+(0.4+pulse*0.5)+')';ctx.lineWidth=3;ctx.beginPath();ctx.arc(c.x,c.y,c.len*0.7+pulse*4,0,TAU);ctx.stroke();}
}
function drawPed(p,isPlayer){
  ctx.save();ctx.translate(p.x,p.y);
  if(p.state==='down'){ctx.globalAlpha=clamp(p.down/3,0,1);ctx.rotate(p.a);ctx.fillStyle=p.shirt;rrect(ctx,-9,-5,18,10,4);ctx.fill();ctx.fillStyle=p.skin;ctx.beginPath();ctx.arc(11,0,4.5,0,TAU);ctx.fill();ctx.restore();return;}
  if(isPlayer){ctx.strokeStyle='rgba(39,227,255,.6)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,13,0,TAU);ctx.stroke();}
  ctx.fillStyle='rgba(0,0,0,.3)';ctx.beginPath();ctx.ellipse(2,3,9,7,0,0,TAU);ctx.fill();
  ctx.rotate(p.a);var sw=Math.sin(p.anim||p.walk||0)*4;
  ctx.fillStyle='#22222c';ctx.fillRect(-2+sw,-5,6,3);ctx.fillRect(-2-sw,2,6,3);
  ctx.fillStyle=p.shirt;rrect(ctx,-5,-8,10,16,4);ctx.fill();
  ctx.fillStyle=p.skin;ctx.beginPath();ctx.arc(0,0,4.6,0,TAU);ctx.fill();
  ctx.fillStyle=p.hair;ctx.beginPath();ctx.arc(-1,0,4.6,Math.PI*0.5,Math.PI*1.5);ctx.fill();
  if(p.cop){ctx.fillStyle='#0b1a3a';ctx.fillRect(-3,-5,7,10);ctx.fillStyle='#f3c945';ctx.fillRect(1,-1,2,2);}
  if(isPlayer&&player.ammo>0){ctx.fillStyle='#111';ctx.fillRect(5,3,8,3);}
  ctx.restore();
}
function drawPalm(t){
  var s=t.s;ctx.save();ctx.translate(t.x,t.y);
  ctx.fillStyle='rgba(0,0,0,.22)';ctx.beginPath();ctx.ellipse(10*s,10*s,16*s,10*s,0,0,TAU);ctx.fill();
  if(t.palm){ctx.fillStyle='#2fa35a';for(var i=0;i<7;i++){ctx.save();ctx.rotate(i/7*TAU+t.x*0.01);ctx.beginPath();ctx.ellipse(10*s,0,12*s,4*s,0,0,TAU);ctx.fill();ctx.restore();}ctx.fillStyle='#1f7a42';ctx.beginPath();ctx.arc(0,0,4*s,0,TAU);ctx.fill();}
  else{ctx.fillStyle='#2e7d40';ctx.beginPath();ctx.arc(0,0,14*s,0,TAU);ctx.fill();ctx.fillStyle='#3d9a52';ctx.beginPath();ctx.arc(-3*s,-3*s,9*s,0,TAU);ctx.fill();}
  ctx.restore();
}
var dark=document.createElement('canvas'),dg=dark.getContext('2d');
function render(){
  var z=cam.zoom,sx=(Math.random()-.5)*G.shake,sy=(Math.random()-.5)*G.shake;
  ctx.setTransform(DPR,0,0,DPR,0,0);ctx.fillStyle='#0a2f5c';ctx.fillRect(0,0,W,H);
  ctx.setTransform(DPR*z,0,0,DPR*z,DPR*(W/2-cam.x*z+sx),DPR*(H/2-cam.y*z+sy));
  var v=view(),cs=CH*T;
  for(var cy=Math.floor(v.y0/cs);cy<=Math.floor((v.y1+40)/cs);cy++)for(var cx=Math.floor(v.x0/cs);cx<=Math.floor(v.x1/cs);cx++){
    if(cx<0||cy<0||cx*CH>=MW||cy*CH>=MH)continue;ctx.drawImage(getChunk(cx,cy),cx*cs,cy*cs,cs,cs);}
  // Блики на воде.
  if(v.x0<9*T){ctx.strokeStyle='rgba(255,255,255,.18)';ctx.lineWidth=2;for(var wy=Math.floor(v.y0/60)*60;wy<v.y1;wy+=60){var off=Math.sin(G.time*1.5+wy*0.05)*14;ctx.beginPath();ctx.moveTo(40+off,wy);ctx.lineTo(90+off,wy+6);ctx.stroke();ctx.beginPath();ctx.moveTo(150-off,wy+30);ctx.lineTo(200-off,wy+36);ctx.stroke();}}
  var inV=function(o,m){return o.x>v.x0-m&&o.x<v.x1+m&&o.y>v.y0-m&&o.y<v.y1+m;};
  // Маркеры заданий и подборы.
  var pulse=0.5+Math.sin(G.time*5)*0.5;
  if(!G.mission)jobs.forEach(function(j){if(!inV(j,30))return;ctx.fillStyle='rgba(255,210,63,'+(0.18+pulse*0.15)+')';ctx.beginPath();ctx.arc(j.x,j.y,20+pulse*4,0,TAU);ctx.fill();ctx.strokeStyle='#ffd23f';ctx.lineWidth=2.5;ctx.stroke();ctx.font='18px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('📞',j.x,j.y-2-pulse*3);});
  if(G.mission&&G.mission.target&&(G.mission.type!=='steal'||G.mission.stage==='deliver'&&player.car===G.mission.car)){var m=G.mission.target;ctx.fillStyle='rgba(61,255,154,'+(0.15+pulse*0.15)+')';ctx.beginPath();ctx.arc(m.x,m.y,26+pulse*5,0,TAU);ctx.fill();ctx.strokeStyle='#3dff9a';ctx.lineWidth=3;ctx.stroke();ctx.font='20px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('🏁',m.x,m.y-3);}
  pickups.forEach(function(k){if(!inV(k,20))return;var b=Math.sin(G.time*4+k.x)*3;ctx.font=(k.kind==='cash'?15:18)+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='rgba(0,0,0,.3)';ctx.beginPath();ctx.ellipse(k.x,k.y+8,8,3,0,0,TAU);ctx.fill();ctx.fillText(k.kind==='cash'?'💵':k.kind==='gun'?'🔫':'❤️',k.x,k.y+b);});
  peds.forEach(function(p){if(p.state==='down'&&inV(p,20))drawPed(p);});
  var list=[];cars.forEach(function(c){if(inV(c,60))list.push(c);});peds.forEach(function(p){if(p.state!=='down'&&inV(p,20))list.push(p);});
  if(!player.car)list.push(player);
  list.sort(function(a,b){return a.y-b.y;});
  list.forEach(function(o){if(o.len)drawCar(o);else drawPed(o,o===player);});
  if(!player.car&&player.ammo<=0&&player.attackT>0.2){ctx.strokeStyle='rgba(255,255,255,.6)';ctx.lineWidth=3;ctx.beginPath();ctx.arc(player.x,player.y,18,player.a-0.6,player.a+0.6);ctx.stroke();}
  ctx.lineCap='round';bullets.forEach(function(b){ctx.strokeStyle=b.from==='cop'?'#ff9b9b':'#fff2a8';ctx.lineWidth=2.2;ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-b.vx*0.025,b.y-b.vy*0.025);ctx.stroke();});ctx.lineCap='butt';
  trees.forEach(function(t){if(inV(t,30))drawPalm(t);});
  parts.forEach(function(q){if(!inV(q,30))return;var a=clamp(q.life/q.max,0,1);
    if(q.text){ctx.globalAlpha=a;ctx.font='bold 15px sans-serif';ctx.textAlign='center';ctx.fillStyle='#000';ctx.fillText(q.text,q.x+1,q.y+1);ctx.fillStyle=q.color;ctx.fillText(q.text,q.x,q.y);ctx.globalAlpha=1;return;}
    ctx.globalAlpha=q.smoke?a*0.9:a;ctx.fillStyle=q.color;ctx.beginPath();ctx.arc(q.x,q.y,q.size*(q.smoke?1:a+0.3),0,TAU);ctx.fill();ctx.globalAlpha=1;});
  // Ночь и закат.
  var dk=darkness(),ss=sunset();
  ctx.setTransform(DPR,0,0,DPR,0,0);
  if(ss>0){ctx.fillStyle='rgba(255,90,140,'+ss+')';ctx.globalCompositeOperation='soft-light';ctx.fillRect(0,0,W,H);ctx.globalCompositeOperation='source-over';ctx.fillStyle='rgba(255,120,80,'+ss*0.35+')';ctx.fillRect(0,0,W,H);}
  if(dk>0.02){
    var dw=Math.ceil(W/2),dh=Math.ceil(H/2);if(dark.width!==dw||dark.height!==dh){dark.width=dw;dark.height=dh;}
    dg.globalCompositeOperation='source-over';dg.clearRect(0,0,dw,dh);dg.fillStyle='rgba(8,6,30,'+dk+')';dg.fillRect(0,0,dw,dh);dg.globalCompositeOperation='destination-out';
    var toS=function(x,y){return [(W/2+(x-cam.x)*z)/2,(H/2+(y-cam.y)*z)/2];};
    var light=function(x,y,r,s){var p=toS(x,y),rr=r*z/2;if(p[0]<-rr||p[1]<-rr||p[0]>dw+rr||p[1]>dh+rr)return;var gr=dg.createRadialGradient(p[0],p[1],0,p[0],p[1],rr);gr.addColorStop(0,'rgba(0,0,0,'+s+')');gr.addColorStop(1,'rgba(0,0,0,0)');dg.fillStyle=gr;dg.fillRect(p[0]-rr,p[1]-rr,rr*2,rr*2);};
    lamps.forEach(function(l){light(l.x,l.y,95,0.75);});
    light(player.x,player.y,90,0.7);
    cars.forEach(function(c){if(c.wreck||!inV(c,200))return;var fx=Math.cos(c.a),fy=Math.sin(c.a);light(c.x+fx*c.len*1.4,c.y+fy*c.len*1.4,70,0.9);light(c.x+fx*c.len*2.6,c.y+fy*c.len*2.6,60,0.6);});
    neons.forEach(function(n){var b=n.b;light((b.x+b.w/2)*T,(b.y+b.h/2)*T-b.hgt,Math.max(b.w,b.h)*T*0.7,0.5);});
    parts.forEach(function(q){if(q.glow)light(q.x,q.y,q.size*6,0.8);});
    ctx.drawImage(dark,0,0,W,H);
    // Неон и мигалки поверх темноты.
    ctx.globalCompositeOperation='lighter';
    ctx.setTransform(DPR*z,0,0,DPR*z,DPR*(W/2-cam.x*z),DPR*(H/2-cam.y*z));
    neons.forEach(function(n){var b=n.b;if(!inV({x:(b.x+b.w/2)*T,y:b.y*T},Math.max(b.w,b.h)*T))return;ctx.strokeStyle=n.c;ctx.globalAlpha=dk*1.2;ctx.lineWidth=3;ctx.shadowColor=n.c;ctx.shadowBlur=14;ctx.strokeRect(b.x*T+4,b.y*T-b.hgt+4,b.w*T-8,b.h*T-8);});
    ctx.shadowBlur=0;
    cars.forEach(function(c){if(c.type!=='police'||!(c.ai==='chase'||c.lights)||!inV(c,60))return;var ph=Math.floor(G.time*8)%2;var gr=ctx.createRadialGradient(c.x,c.y,0,c.x,c.y,70);gr.addColorStop(0,ph?'rgba(255,40,70,.45)':'rgba(40,110,255,.45)');gr.addColorStop(1,'rgba(0,0,0,0)');ctx.globalAlpha=1;ctx.fillStyle=gr;ctx.fillRect(c.x-70,c.y-70,140,140);});
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.setTransform(DPR,0,0,DPR,0,0);
  }
  drawObjective();drawMinimap();
  if(player.bust>0){ctx.fillStyle='rgba(30,60,255,'+player.bust*0.15+')';ctx.fillRect(0,0,W,H);}
  if(player.hp<30){ctx.fillStyle='rgba(255,0,40,'+(0.12+Math.sin(G.time*6)*0.06)+')';ctx.fillRect(0,0,W,H);}
}
function target(){var m=G.mission;if(!m)return null;return m.target;}
function drawObjective(){
  var t=target();if(!t)return;var z=cam.zoom,sx=W/2+(t.x-cam.x)*z,sy=H/2+(t.y-cam.y)*z,me=player.car||player,dist=Math.round(hyp(t.x-me.x,t.y-me.y)/T*5);
  var m=46;if(sx>m&&sx<W-m&&sy>m+60&&sy<H*0.55)return;
  var a=Math.atan2(sy-H/2,sx-W/2),r=Math.min(W/2-34,H/2-90),px=W/2+Math.cos(a)*r,py=H/2+Math.sin(a)*r;
  px=clamp(px,30,W-30);py=clamp(py,110,H-60);
  ctx.save();ctx.translate(px,py);ctx.rotate(a);ctx.fillStyle=G.mission.type==='steal'&&G.mission.stage==='find'?'#ffd23f':'#3dff9a';ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=10;ctx.beginPath();ctx.moveTo(16,0);ctx.lineTo(-8,-11);ctx.lineTo(-3,0);ctx.lineTo(-8,11);ctx.closePath();ctx.fill();ctx.restore();
  ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.fillStyle='#fff';ctx.fillText(dist+' м',px,py+26);
}
function drawMinimap(){
  var R=50,cx=R+12,cy=H-(H*0.46)-R-6;if(cy<150)cy=150;
  var me=player.car||player,scale=2/T*1.4;
  ctx.save();ctx.beginPath();ctx.arc(cx,cy,R,0,TAU);ctx.fillStyle='rgba(5,4,14,.75)';ctx.fill();ctx.clip();
  ctx.globalAlpha=0.95;ctx.drawImage(mini,cx-me.x*scale,cy-me.y*scale,MW*T*scale,MH*T*scale);ctx.globalAlpha=1;
  var dot=function(x,y,col,s){var px=cx+(x-me.x)*scale,py=cy+(y-me.y)*scale;var d=hyp(px-cx,py-cy);if(d>R-5){px=cx+(px-cx)/d*(R-5);py=cy+(py-cy)/d*(R-5);}ctx.fillStyle=col;ctx.beginPath();ctx.arc(px,py,s||3,0,TAU);ctx.fill();};
  if(!G.mission)jobs.forEach(function(j){dot(j.x,j.y,'#ffd23f',3.5);});
  var t=target();if(t)dot(t.x,t.y,G.mission.type==='steal'&&G.mission.stage==='find'?'#ffd23f':'#3dff9a',4.5);
  cars.forEach(function(c){if(c.type==='police'&&c.ai==='chase')dot(c.x,c.y,Math.floor(G.time*6)%2?'#ff2a4a':'#2a7bff',3);});
  paintZones.forEach(function(p){dot((p.x0+p.x1)/2*T,(p.y0+p.y1)/2*T,'#ff3d9a',3);});
  ctx.restore();
  ctx.save();ctx.translate(cx,cy);ctx.rotate((player.car?player.car.a:player.a)+Math.PI/2);ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(0,-6);ctx.lineTo(5,5);ctx.lineTo(0,2);ctx.lineTo(-5,5);ctx.closePath();ctx.fill();ctx.restore();
  ctx.strokeStyle='rgba(255,255,255,.35)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,cy,R,0,TAU);ctx.stroke();
  ctx.font='bold 10px sans-serif';ctx.fillStyle='#fff';ctx.textAlign='center';ctx.fillText(area(me.y),cx,cy+R+13);
}
function updateCamera(dt){
  var t=player.car||player,sp=hyp(t.vx,t.vy),base=W/(T*10.5);
  var tz=base*(player.car?1-clamp(sp/700,0,0.22):1.08);cam.zoom=lerp(cam.zoom,tz,Math.min(1,dt*2));
  var lx=clamp(t.vx*0.45,-160,160),ly=clamp(t.vy*0.45,-200,200);
  cam.x=lerp(cam.x,t.x+lx,Math.min(1,dt*4));cam.y=lerp(cam.y,t.y+ly-H*0.08/cam.zoom,Math.min(1,dt*4));
}

// ───────────── Интерфейс ─────────────
var last={};
function hud(){
  var set=function(k,v,fn){if(last[k]!==v){last[k]=v;fn(v);}};
  set('money',G.money,function(v){$('money').textContent='$'+v.toLocaleString('ru-RU');});
  set('stars',G.wanted+'|'+(G.cool>0&&G.wanted>0),function(){$('stars').innerHTML='<b>'+'★'.repeat(G.wanted)+'</b>'+'☆'.repeat(5-G.wanted);$('stars').classList.toggle('cool',G.cool>1&&G.wanted>0);});
  set('hp',Math.round(player.hp),function(v){$('hp').style.width=clamp(v,0,100)+'%';});
  var car=player.car;set('car',car?Math.round(car.hp/TYPES[car.type].hp*100):-1,function(v){$('car-bar').hidden=v<0;if(v>=0)$('car-hp').style.width=clamp(v,0,100)+'%';});
  set('weapon',player.ammo>0?'🔫 '+player.ammo:'👊',function(v){$('weapon').textContent=v;});
  var h=Math.floor(G.clock/60),mm=Math.floor(G.clock%60);set('clock',h,function(){$('clock').textContent=(h<10?'0':'')+h+':'+(mm<10?'0':'')+mm;});
  set('inCar',!!car,function(v){$('btn-action').innerHTML=v?'🚶<small>Выйти</small>':'🚗<small>Сесть</small>';$('btn-brake').hidden=!v;});
  set('atk',player.ammo>0?'gun':'fist',function(v){$('btn-attack').innerHTML=v==='gun'?'🔫<small>Огонь</small>':'👊<small>Удар</small>';});
  var m=G.mission,text=m?(m.type==='steal'?(m.stage==='find'?'🚗 Найдите <em>золотое купе</em>':'🏁 Гоните купе в <em>гараж на заказ</em>'):(m.type==='taxi'?'🚕 Отвезите пассажира':'📦 Доставьте посылку')+' · <em>'+Math.max(0,Math.ceil(m.timer))+' с</em> · $'+m.reward):(G.time<14?'📞 Жёлтые маркеры — заказы. Подойдите к одному':'');
  set('mission',text,function(v){$('mission').hidden=!v;$('mission').innerHTML=v;});
}
function showScreen(name){['title','pause','over'].forEach(function(s){$(s).hidden=s!==name;});var playing=!name;$('hud').hidden=!running&&name==='title';$('controls').hidden=!playing;}
function syncButtons(){
  if(!WA)return;
  try{
    var title=!$('title').hidden;
    if(title&&inCipherion){WA.MainButton.setParams({text:'ИГРАТЬ',color:'#ff3d9a',text_color:'#ffffff',is_visible:true,is_active:true});}else WA.MainButton.hide();
    if(running&&!paused||!$('pause').hidden)WA.BackButton.show();else WA.BackButton.hide();
    if(running||!$('pause').hidden||!$('over').hidden)WA.enableClosingConfirmation();else WA.disableClosingConfirmation();
  }catch(e){}
}
function start(){
  audio();if(ac&&ac.state==='suspended')ac.resume();
  if(!G||!$('title').hidden){fresh();games++;}
  running=true;paused=false;showScreen(null);syncButtons();last={};
  if(G.time<1)setTimeout(function(){feed('Вы в Неон-Бэе. Найдите машину!','info');},400);
}
function pause(){if(!running)return;paused=true;running=false;
  $('pause-stats').textContent='💰 $'+G.money+'   📦 заказов: '+G.missions+'\n🚨 макс. розыск: '+'★'.repeat(G.maxWanted||0)+(G.maxWanted?'':'—')+'   ⏱ '+Math.floor(G.time/60)+' мин';
  showScreen('pause');syncButtons();if(engGain)engGain.gain.value=0;if(sirGain)sirGain.gain.value=0;}
function resume(){paused=false;running=true;showScreen(null);syncButtons();}
function finish(){
  var result={money:G.money,earned:G.earned,wanted:G.maxWanted,missions:G.missions,time:Math.round(G.time)};
  if(G.money>best)best=G.money;saveStats();
  running=false;paused=false;
  if(inCipherion){try{WA.disableClosingConfirmation();}catch(e){}WA.sendData(JSON.stringify(result));return;}
  showScreen('title');$('best').textContent='Рекорд: $'+best+' · откройте игру в Cipherion, чтобы отправить результат в чат';syncButtons();
}
function saveStats(){if(!inCipherion)return;try{WA.CloudStorage.setItem('neonbay',JSON.stringify({best:Math.max(best,G?G.money:0),games:games,sound:soundOn})).catch(function(){});}catch(e){}}
function setSound(on){soundOn=on;['sound','sound2'].forEach(function(id){$(id).textContent=on?'🔊 Звук: вкл':'🔈 Звук: выкл';});if(master)master.gain.value=on?0.5:0;}
$('play').onclick=start;$('resume').onclick=resume;$('again').onclick=function(){respawn();start();};
$('finish').onclick=finish;$('finish2').onclick=finish;
$('sound').onclick=$('sound2').onclick=function(){setSound(!soundOn);audio();saveStats();};
if(WA){
  WA.MainButton.onClick(function(){if(!$('title').hidden)start();});
  WA.BackButton.onClick(function(){if(running)pause();else if(!$('pause').hidden)resume();});
  if(inCipherion){$('play').hidden=true;WA.CloudStorage.getItem('neonbay').then(function(v){try{var s=JSON.parse(v||'{}');best=s.best||0;games=s.games||0;if(s.sound===false)setSound(false);if(best)$('best').textContent='Ваш рекорд: $'+best.toLocaleString('ru-RU');}catch(e){}}).catch(function(){});}
  var u=WA.initDataUnsafe&&WA.initDataUnsafe.user;if(u&&u.name)$('best').textContent=$('best').textContent||('Привет, '+u.name+'!');
  WA.ready();WA.expand();
}
document.addEventListener('visibilitychange',function(){if(document.hidden&&running)pause();});

var prev=performance.now(),acc=0,STEP=1/60;
function frame(now){
  var dt=Math.min(0.1,(now-prev)/1000);prev=now;
  if(running){acc+=dt;var n=0;while(acc>=STEP&&n<5){update(STEP);acc-=STEP;n++;if(!running)break;}if(acc>STEP*5)acc=0;}
  var title=!running&&!$('title').hidden;
  // На заставке город медленно проплывает за меню.
  if(title){cam.zoom=W/(T*10.5);cam.x=hospital.spawn.x+Math.sin(now/9000)*T*8;cam.y=hospital.spawn.y+Math.cos(now/11000)*T*12;G.clock=(G.clock+dt*4)%(24*60);}
  else updateCamera(dt);
  render();hud();
  if(ac&&soundOn){var car=player&&player.car;engGain.gain.value=running&&car?0.035+Math.min(0.04,hyp(car.vx,car.vy)/9000):0;if(car)engOsc.frequency.value=45+hyp(car.vx,car.vy)*0.22;
    var cop=running&&G.wanted>0&&cars.some(function(c){return c.type==='police'&&c.ai==='chase'&&hyp(c.x-player.x,c.y-player.y)<T*12;});sirGain.gain.value=cop?0.018:0;if(cop)sirOsc.frequency.value=Math.floor(G.time*2.5)%2?960:700;}
  requestAnimationFrame(frame);
}
resize();fresh();showScreen('title');syncButtons();
requestAnimationFrame(frame);
})();
