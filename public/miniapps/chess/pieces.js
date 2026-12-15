// The Cipherion piece set: geometric pieces drawn on a 45×45 grid. pieceSVG('N') is a white knight, pieceSVG('n') a black one.
(function(){
  'use strict';
  var base='<rect x="10" y="35" width="25" height="4.5" rx="2.2"/>';
  var SHAPES={
    p:base+'<path d="M15.5 35c0-5 2.6-8.4 5-10.4h4c2.4 2 5 5.4 5 10.4z"/><rect x="16.5" y="22.3" width="12" height="3" rx="1.5"/><circle cx="22.5" cy="16.2" r="5.6"/>',
    r:base+'<rect x="12" y="31" width="21" height="4" rx="1.2"/><path d="M15 31l1.6-13.5h11.8L30 31z"/><path d="M13 17.5V9h4.2v3.2h3V9h4.6v3.2h3V9H32v8.5z"/>',
    n:base+'<path d="M13.5 35c-.2-4.3 1.2-7.3 4.2-9.6l1.8-1.4c-2.4-.3-4.6.3-6.6 1.4-1.7.9-3.4.3-4-1-.6-1.5-.1-2.8 1-3.9l6.3-6.7 1.4-5.6 3.1 3.4c6.4.4 12 4.8 13.4 12 1 5.2.6 9.4-.9 11.4z"/><path class="detail" d="M24.5 12.5c4 2.2 6.8 6.4 7.2 12.4"/><circle class="eye" cx="17.6" cy="15.6" r="1.25"/>',
    b:base+'<rect x="14" y="30.5" width="17" height="4.5" rx="1.2"/><path d="M15.8 30.5c-2.2-4.2-2.3-9.2 1.4-13.6 2-2.4 4-4 5.3-5.6 1.3 1.6 3.3 3.2 5.3 5.6 3.7 4.4 3.6 9.4 1.4 13.6z"/><path class="detail" d="M25 16.5l-4.4 6.6"/><circle cx="22.5" cy="8.6" r="2.6"/>',
    q:base+'<rect x="13" y="31" width="19" height="4" rx="1.2"/><path d="M13 31L10.2 15l4.6 8L16.2 12l4 9.6 2.3-11.8 2.3 11.8 4-9.6 1.4 11 4.6-8L32 31z"/><circle cx="10" cy="13" r="2.2"/><circle cx="16.2" cy="10" r="2.2"/><circle cx="22.5" cy="7.6" r="2.4"/><circle cx="28.8" cy="10" r="2.2"/><circle cx="35" cy="13" r="2.2"/>',
    k:base+'<rect x="13" y="31" width="19" height="4" rx="1.2"/><path d="M13.4 31c-3.2-4.6-4.4-9.6-1.4-12.8 3-3.1 7.3-1.6 10.5 2.6 3.2-4.2 7.5-5.7 10.5-2.6 3 3.2 1.8 8.2-1.4 12.8z"/><path class="detail" d="M22.5 20.8V31"/><path d="M21 5h3v3.2h3.2v3H24v5.4h-3v-5.4h-3.2v-3H21z"/>'
  };
  window.pieceSVG=function(p){
    var white=p===p.toUpperCase(),shape=SHAPES[p.toLowerCase()];
    return '<svg class="piece '+(white?'pw':'pb')+'" viewBox="0 0 45 45" aria-hidden="true"><g>'+shape+'</g></svg>';
  };
})();
