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
  const valid=name=>/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/.test(name||'');
  const packageName=valid(env.ANDROID_PACKAGE)?env.ANDROID_PACKAGE:'com.cipherion.messenger';
  // The native app (android/) has its own package; it shares the signing key with the web shell.
  const nativePackage=valid(env.ANDROID_NATIVE_PACKAGE)?env.ANDROID_NATIVE_PACKAGE:'io.cipherion.app';
  // get_login_creds lets the apps use this site's passkeys (Android Credential Manager).
  const relation=['delegate_permission/common.handle_all_urls','delegate_permission/common.get_login_creds'];
  return [...new Set([packageName,nativePackage])].map(name=>({relation,target:{namespace:'android_app',package_name:name,sha256_cert_fingerprints:fingerprints}}));
}

// Origins Android reports in WebAuthn clientDataJSON for apps signed with these certificates:
// "android:apk-key-hash:" + base64url(SHA-256 of the certificate). Only configured keys are accepted.
export function androidOrigins(env=process.env){
  return androidFingerprints(env.ANDROID_CERT_SHA256).map(f=>'android:apk-key-hash:'+Buffer.from(f.replace(/:/g,''),'hex').toString('base64url'));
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
