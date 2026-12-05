// Android app (Trusted Web Activity in android/). Digital Asset Links tell Android and Chrome that the
// app signed with these certificates may show this site full screen, without the browser's address bar,
// and open its links directly.
const FINGERPRINT=/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function androidFingerprints(value=''){
  return [...new Set(String(value).split(/[\s,;]+/).map(item=>{
    const hex=item.trim().toUpperCase().replace(/[^0-9A-F]/g,'');
    return hex.length===64?hex.match(/../g).join(':'):'';
  }).filter(item=>FINGERPRINT.test(item)))];
}

export function assetLinks(env=process.env){
  const fingerprints=androidFingerprints(env.ANDROID_CERT_SHA256);
  if(!fingerprints.length)return null;
  const packageName=/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/.test(env.ANDROID_PACKAGE||'')?env.ANDROID_PACKAGE:'com.cipherion.messenger';
  return [{relation:['delegate_permission/common.handle_all_urls'],target:{namespace:'android_app',package_name:packageName,sha256_cert_fingerprints:fingerprints}}];
}

// Answers /.well-known/assetlinks.json and /android (a link to download the APK). Returns true when handled.
export function androidPages({res,path,env=process.env}){
  if(path==='/.well-known/assetlinks.json'){
    const links=assetLinks(env);
    if(!links){res.writeHead(404,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-cache'});res.end('[]');return true;}
    const body=JSON.stringify(links);
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=3600','Access-Control-Allow-Origin':'*','Content-Length':Buffer.byteLength(body)});
    res.end(body);return true;
  }
  if(path==='/android'||path==='/android/'){
    const target=String(env.ANDROID_APK_URL||'');
    if(!/^https:\/\/[^\s]+$/.test(target))return false;
    res.writeHead(302,{Location:target,'Cache-Control':'no-cache'});res.end();return true;
  }
  return false;
}
