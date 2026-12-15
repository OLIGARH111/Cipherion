// Cipherion Mini Apps SDK. Include it on your page:
//   <script src="https://<cipherion>/miniapps/sdk.js"></script>
// and use window.Cipherion.WebApp. The page talks to Cipherion with postMessage; launch data comes
// in the URL fragment. initData is signed with Ed25519: check it on your server with the bot API
// method validateWebAppInitData, or with the key from /api/miniapps/public-key.
(function(){
  'use strict';
  if(window.Cipherion&&window.Cipherion.WebApp)return;
  var hash=new URLSearchParams(location.hash.slice(1));
  var initData=hash.get('cipherionWebAppData')||'';
  // Keep launch data out of the address that links and history would show.
  try{if(initData)history.replaceState(null,'',location.pathname+location.search);}catch(e){}
  var unsafe={};try{new URLSearchParams(initData).forEach(function(v,k){unsafe[k]=/^(user|chat|receiver)$/.test(k)?JSON.parse(v):k==='auth_date'?Number(v):v;});}catch(e){}
  var theme={};try{theme=JSON.parse(hash.get('cipherionWebAppThemeParams')||'{}');}catch(e){}
  var inside=window.parent!==window;
  var handlers={},seq=0,pending={};
  function post(type,payload,req){if(inside)window.parent.postMessage({cipherion:'webapp',type:type,payload:payload||{},req:req},'*');}
  function emit(name,arg){(handlers[name]||[]).slice().forEach(function(fn){try{fn.call(WebApp,arg);}catch(e){setTimeout(function(){throw e;});}});}
  function applyTheme(){
    var root=document.documentElement;
    Object.keys(theme).forEach(function(k){if(/_color$/.test(k))root.style.setProperty('--cipherion-'+k.replace(/_/g,'-'),theme[k]);});
    WebApp.colorScheme=theme.color_scheme||'dark';
  }
  window.addEventListener('message',function(e){
    if(e.source!==window.parent)return;
    var d=e.data;if(!d||d.cipherion!=='webapp'||!d.event)return;
    var p=d.payload||{};
    switch(d.event){
      case 'theme_changed':theme=p.theme_params||theme;WebApp.themeParams=theme;applyTheme();emit('themeChanged');break;
      case 'viewport_changed':WebApp.viewportHeight=WebApp.viewportStableHeight=p.height||window.innerHeight;emit('viewportChanged',{isStateStable:true});break;
      case 'main_button_pressed':emit('mainButtonClicked');break;
      case 'back_button_pressed':emit('backButtonClicked');break;
      case 'popup_closed':{var cb=pending.popup;pending.popup=null;if(cb)cb(p.button_id||null);emit('popupClosed',{button_id:p.button_id||null});break;}
      case 'storage_result':case 'invoke_result':{var r=pending[p.req];delete pending[p.req];if(r)r(p.error?new Error(p.error):null,p.result);break;}
      case 'bot_event':emit('botEvent',p.data);break;
      case 'reconnected':emit('reconnected');break;
    }
  });

  function button(kind,defaults){
    var state=Object.assign({is_visible:false},defaults);
    var api={
      get isVisible(){return state.is_visible;},
      show:function(){state.is_visible=true;sync();return api;},
      hide:function(){state.is_visible=false;sync();return api;},
      onClick:function(fn){return on(kind==='main_button'?'mainButtonClicked':'backButtonClicked',fn),api;},
      offClick:function(fn){return off(kind==='main_button'?'mainButtonClicked':'backButtonClicked',fn),api;}
    };
    function sync(){post(kind,state);}
    if(kind==='main_button'){
      Object.defineProperties(api,{text:{get:function(){return state.text;},set:function(v){state.text=String(v);sync();}},
        color:{get:function(){return state.color;},set:function(v){state.color=v;sync();}},
        textColor:{get:function(){return state.text_color;},set:function(v){state.text_color=v;sync();}},
        isActive:{get:function(){return state.is_active;}},isProgressVisible:{get:function(){return state.is_progress_visible;}}});
      api.setText=function(t){state.text=String(t);sync();return api;};
      api.enable=function(){state.is_active=true;sync();return api;};
      api.disable=function(){state.is_active=false;sync();return api;};
      api.showProgress=function(){state.is_progress_visible=true;sync();return api;};
      api.hideProgress=function(){state.is_progress_visible=false;sync();return api;};
      api.setParams=function(o){o=o||{};if('text' in o)state.text=String(o.text);if('color' in o)state.color=o.color;if('text_color' in o)state.text_color=o.text_color;if('is_active' in o)state.is_active=!!o.is_active;if('is_visible' in o)state.is_visible=!!o.is_visible;sync();return api;};
    }
    return api;
  }
  function on(name,fn){(handlers[name]=handlers[name]||[]).push(fn);}
  function off(name,fn){handlers[name]=(handlers[name]||[]).filter(function(x){return x!==fn;});}
  function storage(op,args,cb){
    var req='s'+(++seq);
    return new Promise(function(resolve,reject){
      pending[req]=function(err,result){if(cb)cb(err,result);if(err)reject(err);else resolve(result);};
      post('storage',Object.assign({op:op},args),req);
      if(!inside)pending[req](new Error('Откройте приложение в Cipherion'));
    });
  }

  var WebApp={
    initData:initData,initDataUnsafe:unsafe,version:hash.get('cipherionWebAppVersion')||'1.0',
    platform:hash.get('cipherionWebAppPlatform')||'unknown',themeParams:theme,colorScheme:theme.color_scheme||'dark',
    isExpanded:true,viewportHeight:window.innerHeight,viewportStableHeight:window.innerHeight,isClosingConfirmationEnabled:false,
    isInsideCipherion:inside&&!!initData,
    MainButton:button('main_button',{text:'',is_active:true}),
    BackButton:button('back_button',{}),
    HapticFeedback:{
      impactOccurred:function(style){post('haptic',{style:style||'light'});return WebApp.HapticFeedback;},
      notificationOccurred:function(type){post('haptic',{style:type||'success'});return WebApp.HapticFeedback;},
      selectionChanged:function(){post('haptic',{style:'selection'});return WebApp.HapticFeedback;}
    },
    CloudStorage:{
      setItem:function(key,value,cb){return storage('set',{key:key,value:String(value)},cb);},
      getItem:function(key,cb){return storage('get',{key:key},cb);},
      getItems:function(keys,cb){return storage('get',{keys:keys},cb);},
      removeItem:function(key,cb){return storage('remove',{key:key},cb);},
      removeItems:function(keys,cb){return storage('remove',{keys:keys},cb);},
      getKeys:function(cb){return storage('keys',{},cb);}
    },
    ready:function(){post('ready');},
    expand:function(){post('expand');},
    close:function(){post('close');},
    sendData:function(data){post('send_data',{data:String(data)});},
    // Calls the bot (built-in bots answer inside Cipherion). Resolves with its result.
    invokeBot:function(method,params){var req='i'+(++seq);return new Promise(function(resolve,reject){pending[req]=function(err,result){if(err)reject(err);else resolve(result);};post('invoke',{method:String(method),params:params||{}},req);if(!inside)pending[req](new Error('Откройте приложение в Cipherion'));});},
    openLink:function(url){post('open_link',{url:String(url)});},
    setHeaderColor:function(c){post('header_color',{color:c});},
    setBackgroundColor:function(c){post('background_color',{color:c});},
    enableClosingConfirmation:function(){WebApp.isClosingConfirmationEnabled=true;post('closing_behavior',{need_confirmation:true});},
    disableClosingConfirmation:function(){WebApp.isClosingConfirmationEnabled=false;post('closing_behavior',{need_confirmation:false});},
    showPopup:function(params,cb){pending.popup=cb||null;post('popup',{title:params&&params.title,message:params&&params.message,buttons:params&&params.buttons});},
    showAlert:function(message,cb){WebApp.showPopup({message:message,buttons:[{id:'ok',type:'ok'}]},function(){if(cb)cb();});},
    showConfirm:function(message,cb){WebApp.showPopup({message:message,buttons:[{id:'cancel',type:'cancel'},{id:'ok',type:'ok'}]},function(id){if(cb)cb(id==='ok');});},
    onEvent:on,offEvent:off
  };
  applyTheme();
  window.Cipherion=window.Cipherion||{};window.Cipherion.WebApp=WebApp;
  post('request_theme');
})();
