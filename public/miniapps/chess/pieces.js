// The piece sets of «Шахматы Cipherion», all drawn for Cipherion on a 45×45 grid.
// pieceSVG('N') is a white knight, pieceSVG('n') a black one; the second argument picks a set (default: the current one).
(function(){
  'use strict';
  var base='<rect x="10" y="35" width="25" height="4.5" rx="2.2"/>';
  // Cipherion: geometric, soft corners.
  var ORBIT={
    p:base+'<path d="M15.5 35c0-5 2.6-8.4 5-10.4h4c2.4 2 5 5.4 5 10.4z"/><rect x="16.5" y="22.3" width="12" height="3" rx="1.5"/><circle cx="22.5" cy="16.2" r="5.6"/>',
    r:base+'<rect x="12" y="31" width="21" height="4" rx="1.2"/><path d="M15 31l1.6-13.5h11.8L30 31z"/><path d="M13 17.5V9h4.2v3.2h3V9h4.6v3.2h3V9H32v8.5z"/>',
    n:base+'<path d="M13.5 35c-.2-4.3 1.2-7.3 4.2-9.6l1.8-1.4c-2.4-.3-4.6.3-6.6 1.4-1.7.9-3.4.3-4-1-.6-1.5-.1-2.8 1-3.9l6.3-6.7 1.4-5.6 3.1 3.4c6.4.4 12 4.8 13.4 12 1 5.2.6 9.4-.9 11.4z"/><path class="detail" d="M24.5 12.5c4 2.2 6.8 6.4 7.2 12.4"/><circle class="eye" cx="17.6" cy="15.6" r="1.25"/>',
    b:base+'<rect x="14" y="30.5" width="17" height="4.5" rx="1.2"/><path d="M15.8 30.5c-2.2-4.2-2.3-9.2 1.4-13.6 2-2.4 4-4 5.3-5.6 1.3 1.6 3.3 3.2 5.3 5.6 3.7 4.4 3.6 9.4 1.4 13.6z"/><path class="detail" d="M25 16.5l-4.4 6.6"/><circle cx="22.5" cy="8.6" r="2.6"/>',
    q:base+'<rect x="13" y="31" width="19" height="4" rx="1.2"/><path d="M13 31L10.2 15l4.6 8L16.2 12l4 9.6 2.3-11.8 2.3 11.8 4-9.6 1.4 11 4.6-8L32 31z"/><circle cx="10" cy="13" r="2.2"/><circle cx="16.2" cy="10" r="2.2"/><circle cx="22.5" cy="7.6" r="2.4"/><circle cx="28.8" cy="10" r="2.2"/><circle cx="35" cy="13" r="2.2"/>',
    k:base+'<rect x="13" y="31" width="19" height="4" rx="1.2"/><path d="M13.4 31c-3.2-4.6-4.4-9.6-1.4-12.8 3-3.1 7.3-1.6 10.5 2.6 3.2-4.2 7.5-5.7 10.5-2.6 3 3.2 1.8 8.2-1.4 12.8z"/><path class="detail" d="M22.5 20.8V31"/><path d="M21 5h3v3.2h3.2v3H24v5.4h-3v-5.4h-3.2v-3H21z"/>'
  };
  // Классика: turned, tournament-style silhouettes with a wide foot.
  var foot='<path d="M9.5 39.5c0-2.2 1.3-3.6 3.5-4h19c2.2.4 3.5 1.8 3.5 4z"/>';
  var CLASSIC={
    p:foot+'<path d="M14 35.5c.4-2.8 2.4-4.4 4.6-5.4.9-2.4.9-4.8.2-7.1h7.4c-.7 2.3-.7 4.7.2 7.1 2.2 1 4.2 2.6 4.6 5.4z"/><path d="M16 23c0-1.2.9-2 2-2h9c1.1 0 2 .8 2 2z"/><circle cx="22.5" cy="15.5" r="5.4"/>',
    r:foot+'<path d="M12.5 35.5c0-1.6 1-2.6 2.6-2.8h14.8c1.6.2 2.6 1.2 2.6 2.8z"/><path d="M15.5 32.7l1.3-13.2h11.4l1.3 13.2z"/><path d="M14 19.5V12h3.6v2.6h3.1V12h3.6v2.6h3.1V12H31v7.5z"/><path class="detail" d="M17 19.5h11M16.6 29.5h11.8"/>',
    n:foot+'<path d="M13 35.5c.1-4.6 1.8-7.4 4.9-9.8 1.6-1.2 2.6-2.6 2.6-4.3-1.3 1.3-3 2-5 2.4-1.6.3-2.6 1.3-3.6 2.2-1.6 1.4-4 .4-4.1-1.7-.1-1.5.6-2.6 1.6-3.7 2.6-2.8 4.4-5.3 5.4-8.6l-.6-4.2 3.4 2.6 2-3.2 1.2 3.9c6.4 1.4 10.8 6.6 11.6 14.4.4 3.9-.4 7.4-1.6 10z"/><path class="detail" d="M23.6 11.2c4.4 1.8 7.6 6 8.4 12.6"/><circle class="eye" cx="17.3" cy="15.2" r="1.3"/><circle class="eye" cx="10.8" cy="21.6" r=".7"/>',
    b:foot+'<path d="M13.5 35.5c0-2 1.4-3.2 3.4-3.4h11.2c2 .2 3.4 1.4 3.4 3.4z"/><path d="M17.2 32.1c-2.7-1.5-4.4-4.4-4.4-8 0-4.4 3.6-8.4 9.7-13.4 6.1 5 9.7 9 9.7 13.4 0 3.6-1.7 6.5-4.4 8z"/><path d="M16.5 28.6h12"/><path class="detail" d="M25.4 15.8l-4.2 6.2M19.7 23.6h5.6"/><circle cx="22.5" cy="8.2" r="2.4"/>',
    q:foot+'<path d="M12.5 35.5c0-1.8 1.2-3 3-3.2h14c1.8.2 3 1.4 3 3.2z"/><path d="M14.4 32.3C13.6 27 12 21.6 9.6 16.2l5.4 4.6 1.8-8.2 3.6 7.4 2.1-9 2.1 9 3.6-7.4 1.8 8.2 5.4-4.6c-2.4 5.4-4 10.8-4.8 16.1z"/><path class="detail" d="M15.4 28.6c4.7-1.4 9.5-1.4 14.2 0"/><circle cx="9.4" cy="14.6" r="2"/><circle cx="16.8" cy="10.6" r="2"/><circle cx="22.5" cy="8.4" r="2.2"/><circle cx="28.2" cy="10.6" r="2"/><circle cx="35.6" cy="14.6" r="2"/>',
    k:foot+'<path d="M12.5 35.5c0-1.8 1.2-3 3-3.2h14c1.8.2 3 1.4 3 3.2z"/><path d="M14.6 32.3c-2.5-3.4-4.6-7-4.6-10.4 0-3.6 2.6-5.6 5.6-5.6 2.8 0 5 1.6 6.9 4.2 1.9-2.6 4.1-4.2 6.9-4.2 3 0 5.6 2 5.6 5.6 0 3.4-2.1 7-4.6 10.4z"/><path class="detail" d="M22.5 20.5v11.8M15.2 28.4c4.8-1.4 9.8-1.4 14.6 0"/><path d="M21.2 4.5h2.6v3h3v2.6h-3v6h-2.6v-6h-3V7.5h3z"/>'
  };
  var SETS={orbit:{shapes:ORBIT,cls:''},classic:{shapes:CLASSIC,cls:' set-classic'},flat:{shapes:ORBIT,cls:' set-flat'},neon:{shapes:CLASSIC,cls:' set-neon'},glass:{shapes:CLASSIC,cls:' set-glass'},emerald:{shapes:CLASSIC,cls:' set-emerald'}};
  window.PIECE_SETS=[{id:'orbit',name:'Орбита'},{id:'classic',name:'Классика'},{id:'flat',name:'Плоские'},{id:'neon',name:'Неон'},{id:'glass',name:'Стекло'},{id:'emerald',name:'Изумруд'}];
  window.pieceSet='orbit';
  window.pieceSVG=function(p,set){
    var s=SETS[set||window.pieceSet]||SETS.orbit,white=p===p.toUpperCase(),shape=s.shapes[p.toLowerCase()];
    return '<svg class="piece '+(white?'pw':'pb')+s.cls+'" viewBox="0 0 45 45" aria-hidden="true"><g>'+shape+'</g></svg>';
  };
})();
