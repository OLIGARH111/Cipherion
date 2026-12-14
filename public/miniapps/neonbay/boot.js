// «Залив Неона» — загрузчик. Он работает до основного кода игры (game.js):
// 1) хранилище: localStorage в браузере; в Cipherion мини-приложение открыто в песочнице без
//    localStorage, поэтому прогресс хранится в CloudStorage бота (ключ "zn", до 4 КБ);
// 2) горизонтальный режим: если экран стоит вертикально, вся игра поворачивается на 90°,
//    и телефон просто держат боком (iOS не даёт странице зафиксировать ориентацию);
// 3) Cipherion: ready/expand и кнопка «Итог», которая отправляет результат боту через sendData.
'use strict';
var WA=window.Cipherion&&window.Cipherion.WebApp||null;
var inCipherion=!!(WA&&WA.isInsideCipherion);

var ZS=(function(){
  var ls=null;
  try{ls=window.localStorage;ls.setItem('zn._','1');ls.removeItem('zn._');}catch(e){ls=null;}
  var mem={},timer=0;
  function pack(){var o={};Object.keys(mem).forEach(function(k){if(k.indexOf('zn.')===0)o[k.slice(3)]=mem[k];});return JSON.stringify(o);}
  function flush(){clearTimeout(timer);timer=0;if(!inCipherion)return Promise.resolve();
    var s=pack();if(s.length>4000)s=JSON.stringify(Object.assign(JSON.parse(s),{homes:'{}'}));
    try{return WA.CloudStorage.setItem('zn',s).catch(function(){});}catch(e){return Promise.resolve();}}
  return {
    getItem:function(k){if(k in mem)return mem[k];if(ls){try{return ls.getItem(k);}catch(e){}}return null;},
    setItem:function(k,v){v=String(v);mem[k]=v;if(ls){try{ls.setItem(k,v);}catch(e){}}if(inCipherion&&!timer)timer=setTimeout(flush,1500);},
    removeItem:function(k){delete mem[k];if(ls){try{ls.removeItem(k);}catch(e){}}},
    load:function(json){try{var o=JSON.parse(json||'{}');Object.keys(o).forEach(function(k){mem['zn.'+k]=String(o[k]);});}catch(e){}},
    flush:flush
  };
})();

// --- горизонтальный режим ---
var ROT=false;
function VW(){return ROT?innerHeight:innerWidth;}
function VH(){return ROT?innerWidth:innerHeight;}
// Координаты касания в системе повёрнутой игры.
function PX(e){return ROT?e.clientY:e.clientX;}
function PY(e){return ROT?innerWidth-e.clientX:e.clientY;}
function layout(){
  var r=document.getElementById('root');if(!r)return;
  ROT=innerHeight>innerWidth*1.05;
  document.documentElement.classList.toggle('rot',ROT);
  if(ROT){r.style.width=innerHeight+'px';r.style.height=innerWidth+'px';r.style.transform='translateX('+innerWidth+'px) rotate(90deg)';}
  else{r.style.width=r.style.height=r.style.transform='';}
}
addEventListener('resize',layout);
addEventListener('orientationchange',function(){setTimeout(layout,60);});
layout();
// В браузере на Android: на весь экран и зафиксировать горизонтальную ориентацию.
function goLandscape(){
  var d=document.documentElement;
  try{if(!document.fullscreenElement&&d.requestFullscreen&&matchMedia('(pointer:coarse)').matches)
    d.requestFullscreen({navigationUI:'hide'}).then(function(){if(screen.orientation&&screen.orientation.lock)return screen.orientation.lock('landscape');}).catch(function(){});}catch(e){}
}

// --- Cipherion ---
// Перезапуск (смена графики). SDK убирает данные запуска из адреса, поэтому в Cipherion их
// возвращают в адрес перед перезагрузкой, иначе игра потеряет связь с ботом и прогресс.
function reloadGame(){
  ZS.flush().then(function(){
    if(inCipherion){var h=new URLSearchParams();h.set('cipherionWebAppData',WA.initData);h.set('cipherionWebAppVersion',WA.version);
      h.set('cipherionWebAppPlatform',WA.platform);h.set('cipherionWebAppThemeParams',JSON.stringify(WA.themeParams||{}));
      location.replace(location.pathname+'#'+h.toString());}
    location.reload();
  });
}
function sendResult(){
  if(!inCipherion)return;
  WA.showConfirm('Закончить игру и отправить результат боту? Деньги и прогресс сохранятся.',function(ok){
    if(!ok)return;
    var result=window.gameResult?window.gameResult():{money:0,wanted:0,missions:0};
    ZS.flush().then(function(){try{WA.disableClosingConfirmation();}catch(e){}WA.sendData(JSON.stringify(result));});
  });
}

function startGame(){
  var s=document.createElement('script');s.src='game.js';document.body.appendChild(s);
  if(inCipherion){var b=document.getElementById('bEnd');b.hidden=false;b.addEventListener('click',sendResult);}
}
if(inCipherion){
  try{WA.ready();WA.expand();}catch(e){}
  var done=false,go=function(v){if(done)return;done=true;if(typeof v==='string')ZS.load(v);startGame();};
  try{WA.CloudStorage.getItem('zn').then(go,function(){go();});}catch(e){go();}
  setTimeout(go,3000);
  addEventListener('pagehide',function(){ZS.flush();});
  document.addEventListener('visibilitychange',function(){if(document.hidden)ZS.flush();});
}else startGame();
