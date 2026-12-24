// Interface language: Russian is the source text, English is looked up in i18n-en.js.
// User-generated content is never passed through t(); only UI chrome is translated.
// English strings live in i18n-en.js and are loaded before the app when that language is selected.
const EN = (typeof globalThis !== 'undefined' && globalThis.CIPHERION_EN) || {};

const KEY='cipherion-language';
const ACCOUNT_KEY=id=>'accounts/'+id+'/language';
const listeners=new Set();

const readStored=()=>{
  try{
    const account=localStorage.getItem('cipherion-active-account');
    const per=account&&localStorage.getItem(ACCOUNT_KEY(account));
    const value=per||localStorage.getItem(KEY);
    return value==='en'?'en':'ru';
  }catch{return 'ru';}
};

let current=typeof localStorage==='undefined'?'ru':readStored();

export const language=()=>current;
export const locale=()=>current==='en'?'en':'ru';
export const languageName=code=>code==='en'?'English':'Русский';

export function t(value){
  if(value==null)return '';
  const text=String(value);
  if(current!=='en'||!text)return text;
  return Object.prototype.hasOwnProperty.call(EN,text)?EN[text]:text;
}

// Tagged templates keep interpolations (names, counts, HTML) and translate only the static parts.
export function tx(strings,...values){
  let out='';
  for(let i=0;i<strings.length;i++){
    out+=t(strings[i]);
    if(i<values.length)out+=values[i];
  }
  return out;
}

export function applyDocumentLanguage(){
  if(typeof document==='undefined')return;
  const en=current==='en';
  document.documentElement.lang=en?'en':'ru';
  const title=en?'Cipherion — messenger with AI, chats and calls':'Cipherion — мессенджер с AI, чатами и звонками';
  if(document.title!==title)document.title=title;
  const description=en?'Cipherion is a modern messenger for chats, groups, calls, files and AI features.':'Cipherion — современный мессенджер для общения: личные чаты, группы, звонки, файлы и AI-функции.';
  document.querySelector('meta[name=description]')?.setAttribute('content',description);
  document.querySelector('meta[property="og:title"]')?.setAttribute('content',title);
  document.querySelector('meta[name="twitter:title"]')?.setAttribute('content',title);
  document.querySelector('meta[property="og:description"]')?.setAttribute('content',description);
  document.querySelector('meta[name="twitter:description"]')?.setAttribute('content',en?'A modern messenger for chats, calls, files and AI features.':'Современный мессенджер для общения: чаты, звонки, файлы и AI-функции.');
  const launch=document.getElementById('launch');
  if(launch){
    launch.setAttribute('aria-label',en?'Loading Cipherion':'Загрузка Cipherion');
    const p=launch.querySelector('p');
    if(p)p.textContent=en?'Your space to talk':'Ваше пространство для общения';
  }
}

export function onLanguageChange(fn){listeners.add(fn);return()=>listeners.delete(fn);}

function persist(code,account){
  try{
    localStorage.setItem(KEY,code);
    const id=account||localStorage.getItem('cipherion-active-account');
    if(id)localStorage.setItem(ACCOUNT_KEY(id),code);
  }catch{}
}

export function setLanguage(code,{account,notify=true}={}){
  const next=code==='en'?'en':'ru';
  persist(next,account);
  if(next===current){applyDocumentLanguage();return current;}
  current=next;
  applyDocumentLanguage();
  if(notify){
    for(const fn of listeners)try{fn(current);}catch{}
    if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('language-changed',{detail:current}));
  }
  return current;
}

// After /me: the account setting wins, so a language chosen on another device follows the user.
export function syncLanguageFromSettings(settings,account){
  const wanted=settings?.language==='en'||settings?.language==='ru'?settings.language:null;
  if(wanted)return setLanguage(wanted,{account,notify:true});
  if(account)persist(current,account);
  return current;
}

if(typeof document!=='undefined')applyDocumentLanguage();
