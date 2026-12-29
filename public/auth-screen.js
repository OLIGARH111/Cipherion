import {t as tr,tx} from './i18n.js';
import {applyTheme} from './settings.js';
import {emailAuthView} from './email-auth.js';
import {passwordResetView,recoveryResetToken} from './password-recovery.js';
import {qrLoginDialog, passkeyLogin, passkeysSupported} from './passwordless.js';
import {authGrowth} from './growth.js';
import {$, icon, guard} from './ui.js';

// Shared registration / sign-in screen. The full messenger is loaded only after a session exists.
export function renderAuth({accountManager, onSignedIn} = {}) {
  applyTheme({theme: 'Emerald'});
  const app = document.getElementById('app');
  app.innerHTML = tr('<main class="auth"><div class="auth-art"><div class="brand"><img class="auth-logo" src="/brand/icon-192-1f66c49421df.png" alt="" width="40" height="40">Cipherion</div><h1>Общение, которое <em>ощущается живым</em></h1><p>Чаты, группы, звонки и AI-помощник — всё в одном спокойном и понятном пространстве.</p><ul class="auth-features"><li><span>💬</span>Личные чаты, группы и каналы</li><li><span>📞</span>Аудио- и видеозвонки</li><li><span>✨</span>AI-помощник прямо в переписке</li></ul><a class="auth-more" href="/welcome">Что такое Cipherion? →</a></div><div class="auth-side"><div id="auth-mount"></div><div class="auth-quick"><button class="secondary" id="auth-qr">') + icon('qr') + tr(' Войти по QR-коду</button>') + (passkeysSupported() ? '<button class="secondary" id="auth-passkey">' + icon('key') + tr(' Войти с ключом доступа</button>') : '') + '</div></div></main>';
  const done = async r => {
    await accountManager.refresh();
    if (onSignedIn) await onSignedIn(r);
    else await accountManager.switchTo(r.user.id);
  };
  $('#auth-qr').onclick = () => qrLoginDialog(done);
  if ($('#auth-passkey')) $('#auth-passkey').onclick = guard(() => passkeyLogin(done));
  const mount = $('#auth-mount'), showAuth = () => emailAuthView(mount, {complete: done});
  const resetToken = recoveryResetToken();
  if (resetToken) passwordResetView(mount, {complete: done, back: showAuth, token: resetToken});
  else if (new URLSearchParams(location.hash.slice(1)).get('guest-call')) authGrowth(mount, {done}).then(ok => { if (!ok) showAuth(); }).catch(showAuth);
  else { showAuth(); authGrowth(mount, {done}).catch(() => {}); }
}
