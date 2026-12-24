import {createAccountSessionManager} from './accounts.js';
import {renderAuth} from './auth-screen.js';

// Logged-out start: draw registration without downloading the messenger bundle.
const accountManager = createAccountSessionManager({
  activate: async id => { if (id) location.reload(); else show(); },
});

function show() {
  renderAuth({
    accountManager,
    onSignedIn: async r => { await accountManager.refresh(); await accountManager.switchTo(r.user.id); },
  });
  document.getElementById('launch')?.remove();
}

accountManager.initialize().then(id => {
  if (id) { location.reload(); return; }
  show();
}).catch(() => show());
