import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {androidFingerprints,assetLinks,androidPages,androidOrigins} from '../server/android.js';

const FP='AB:'.repeat(31)+'CD';
function response(){const r={status:0,headers:{},body:'',writeHead(s,h){r.status=s;r.headers=h;},end(b=''){r.body=String(b);}};return r;}

test('fingerprints are normalized, deduplicated and invalid values dropped',()=>{
  assert.deepEqual(androidFingerprints(`${FP.toLowerCase()}, ${FP.replaceAll(':','')} nonsense 12:34`),[FP]);
  assert.deepEqual(androidFingerprints(''),[]);
});

test('assetlinks.json lists the Android package only when a signing certificate is configured',()=>{
  assert.equal(assetLinks({}),null);
  const links=assetLinks({ANDROID_CERT_SHA256:FP});
  assert.equal(links[0].target.package_name,'com.cipherion.messenger');
  assert.deepEqual(links[0].relation,['delegate_permission/common.handle_all_urls','delegate_permission/common.get_login_creds']);
  // The native app is listed too, so it can open links and use this site's passkeys.
  assert.equal(links[1].target.package_name,'io.cipherion.app');
  assert.deepEqual(links[1].target.sha256_cert_fingerprints,[FP]);
  assert.equal(assetLinks({ANDROID_CERT_SHA256:FP,ANDROID_PACKAGE:'bad name'})[0].target.package_name,'com.cipherion.messenger');
  assert.equal(assetLinks({ANDROID_CERT_SHA256:FP,ANDROID_PACKAGE:'org.example.chat'})[0].target.package_name,'org.example.chat');
  let r=response();assert.equal(androidPages({res:r,path:'/.well-known/assetlinks.json',env:{}}),true);assert.equal(r.status,404);
  r=response();androidPages({res:r,path:'/.well-known/assetlinks.json',env:{ANDROID_CERT_SHA256:FP}});
  assert.equal(r.status,200);assert.equal(JSON.parse(r.body)[0].target.sha256_cert_fingerprints[0],FP);
});

test('passkeys from the Android apps are accepted only for configured signing keys',()=>{
  assert.deepEqual(androidOrigins({}),[]);
  const [origin]=androidOrigins({ANDROID_CERT_SHA256:FP});
  assert.equal(origin,'android:apk-key-hash:'+Buffer.from(FP.replaceAll(':',''),'hex').toString('base64url'));
  assert.ok(!origin.includes('='));
});

test('/android redirects only to an https download link',()=>{
  let r=response();assert.equal(androidPages({res:r,path:'/android',env:{}}),false);
  assert.equal(androidPages({res:r,path:'/android',env:{ANDROID_APK_URL:'javascript:alert(1)'}}),false);
  r=response();assert.equal(androidPages({res:r,path:'/android',env:{ANDROID_APK_URL:'https://example.com/c.apk'}}),true);
  assert.equal(r.status,302);assert.equal(r.headers.Location,'https://example.com/c.apk');
});

test('Android app opens the configured host, delegates notifications and accepts shared text',async()=>{
  const manifest=await readFile(new URL('../android-twa/app/src/main/AndroidManifest.xml',import.meta.url),'utf8');
  const gradle=await readFile(new URL('../android-twa/app/build.gradle',import.meta.url),'utf8');
  const launcher=await readFile(new URL('../android-twa/app/src/main/java/com/cipherion/messenger/LauncherActivity.java',import.meta.url),'utf8');
  const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
  assert.match(manifest,/android:host="\$\{hostName\}"/);
  assert.match(manifest,/TRUSTED_WEB_ACTIVITY_SERVICE/);
  assert.match(manifest,/FALLBACK_STRATEGY" android:value="webview"/);
  assert.match(manifest,/android.intent.action.SEND/);
  assert.match(gradle,/applicationId 'com.cipherion.messenger'/);
  assert.match(launcher,/share-text=/);
  assert.match(app,/link\.get\('share-text'\)/);
  assert.match(app,/function shareIntoChat\(/);
});

test('Android and desktop clients default to the production origin cipherion.ru',async()=>{
  const files={
    nativeGradle:await readFile(new URL('../android/gradle.properties',import.meta.url),'utf8'),
    nativeBuild:await readFile(new URL('../android/app/build.gradle.kts',import.meta.url),'utf8'),
    nativeWorkflow:await readFile(new URL('../.github/workflows/android.yml',import.meta.url),'utf8'),
    twaGradle:await readFile(new URL('../android-twa/gradle.properties',import.meta.url),'utf8'),
    twaBuild:await readFile(new URL('../android-twa/app/build.gradle',import.meta.url),'utf8'),
    twaWorkflow:await readFile(new URL('../.github/workflows/android-twa.yml',import.meta.url),'utf8'),
    desktopGradle:await readFile(new URL('../desktop/gradle.properties',import.meta.url),'utf8'),
    desktopBuild:await readFile(new URL('../desktop/build.gradle.kts',import.meta.url),'utf8'),
    desktopWorkflow:await readFile(new URL('../.github/workflows/desktop.yml',import.meta.url),'utf8'),
    nativeManifest:await readFile(new URL('../android/app/src/main/AndroidManifest.xml',import.meta.url),'utf8'),
    twaManifest:await readFile(new URL('../android-twa/app/src/main/AndroidManifest.xml',import.meta.url),'utf8'),
  };
  assert.match(files.nativeGradle,/^cipherionOrigin=https:\/\/cipherion\.ru$/m);
  assert.match(files.nativeBuild,/findProperty\("cipherionOrigin"\) \?: "https:\/\/cipherion\.ru"/);
  assert.match(files.nativeWorkflow,/https:\/\/cipherion\.ru/);
  assert.match(files.twaGradle,/^cipherionHost=cipherion\.ru$/m);
  assert.match(files.twaBuild,/findProperty\('cipherionHost'\) \?: 'cipherion\.ru'/);
  assert.match(files.twaWorkflow,/cipherion\.ru/);
  assert.match(files.desktopGradle,/^cipherionOrigin=https:\/\/cipherion\.ru$/m);
  assert.match(files.desktopBuild,/findProperty\("cipherionOrigin"\) \?: "https:\/\/cipherion\.ru"/);
  assert.match(files.desktopWorkflow,/https:\/\/cipherion\.ru/);
  assert.match(files.nativeManifest,/android:autoVerify="true"/);
  assert.match(files.nativeManifest,/android:host="\$\{originHost\}"/);
  assert.match(files.twaManifest,/android:autoVerify="true"/);
  assert.match(files.twaManifest,/android:host="\$\{hostName\}"/);
  for(const [name,text] of Object.entries(files)){
    assert.equal(text.includes('cipherion-messenger.onrender.com'),false,name+' still points at the old Render host');
    assert.equal(text.includes('chat.centrpravamironova.ru'),false,name+' still points at the old chat host');
  }
});
