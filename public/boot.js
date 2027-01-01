// Tiny first script: register the offline worker, then load CSS and the right JS bundle.
// Some VPS paths stall every response after ~16 KB, so large files are fetched in Range slices
// and the module is started from a blob URL. Repeat visits are served from the service worker.
(() => {
  const CHUNK = 16384;
  const STALL_MS = 1400;
  const script = document.currentScript;
  const base = script && script.src ? script.src.replace(/[^/]+$/, '') : '/';
  const versioned = /\/v\/[a-f0-9]{12}\/$/.test(base);
  const asset = name => (versioned ? base : '/') + name;

  const concat = parts => {
    const size = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(size);
    let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
  };

  const totalOf = response => {
    const range = response.headers.get('content-range');
    const match = range && /\/(\d+)\s*$/.exec(range);
    return match ? Number(match[1]) : Number(response.headers.get('content-length')) || 0;
  };

  async function fetchRanges(url, first, total) {
    const parts = [first];
    for (let start = first.length; start < total; start += CHUNK) {
      const end = Math.min(total, start + CHUNK) - 1;
      const response = await fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {Range: 'bytes=' + start + '-' + end}});
      if (response.status === 200) return new Uint8Array(await response.arrayBuffer());
      if (response.status !== 206) throw new Error('range');
      parts.push(new Uint8Array(await response.arrayBuffer()));
    }
    return concat(parts);
  }

  async function readWithStall(response) {
    if (!response.body || !response.body.getReader) return new Uint8Array(await response.arrayBuffer());
    const reader = response.body.getReader();
    const parts = [];
    for (;;) {
      let timer;
      const chunk = await Promise.race([
        reader.read(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('stall'), {stall: true, parts})), STALL_MS); }),
      ]).finally(() => clearTimeout(timer));
      if (chunk.done) return concat(parts);
      parts.push(chunk.value);
    }
  }

  async function fetchResilient(url) {
    const probe = await fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {Range: 'bytes=0-' + (CHUNK - 1)}});
    if (probe.status === 206) {
      const first = new Uint8Array(await probe.arrayBuffer());
      const total = totalOf(probe) || first.length;
      return total > first.length ? fetchRanges(url, first, total) : first;
    }
    if (!probe.ok) throw new Error('fetch');
    try { return await readWithStall(probe); }
    catch (error) {
      if (!error.stall) throw error;
      const partial = concat(error.parts || []);
      if (partial.length) {
        const again = await fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {Range: 'bytes=0-' + (CHUNK - 1)}});
        if (again.status === 206) {
          const first = new Uint8Array(await again.arrayBuffer());
          return fetchRanges(url, first, totalOf(again) || first.length);
        }
      }
      throw error;
    }
  }

  async function loadCss(url) {
    const css = new TextDecoder().decode(await fetchResilient(url));
    const style = document.createElement('style');
    style.dataset.cipherion = 'bundle';
    style.textContent = css;
    document.head.append(style);
  }

  async function loadModule(url) {
    const bytes = await fetchResilient(url);
    const blob = new Blob([bytes], {type: 'text/javascript'});
    const href = URL.createObjectURL(blob);
    try { await import(href); }
    finally { URL.revokeObjectURL(href); }
  }

  function remembered() {
    try { return !!localStorage.getItem('cipherion-active-account'); } catch { return false; }
  }

  try {
    const account = localStorage.getItem('cipherion-active-account');
    const lang = ((account && localStorage.getItem('accounts/' + account + '/language')) || localStorage.getItem('cipherion-language')) === 'en' ? 'en' : 'ru';
    document.documentElement.lang = lang;
    if (lang === 'en') {
      document.title = 'Cipherion — messenger with AI, chats and calls';
      const launch = document.getElementById('launch');
      if (launch) {
        launch.setAttribute('aria-label', 'Loading Cipherion');
        const line = launch.querySelector('p');
        if (line) line.textContent = 'Your space to talk';
      }
    }
  } catch {}

  async function start() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    const css = asset('bundle.css');
    const app = asset('bundle.js');
    const auth = asset('auth.js');
    await loadCss(css);
    if (document.documentElement.lang === 'en') {
      try { await import(asset('i18n-en.js')); } catch {}
    }
    if (remembered()) {
      await loadModule(app);
      return;
    }
    try { await loadModule(auth); }
    catch { await loadModule(app); }
    fetch(app, {credentials: 'same-origin'}).catch(() => {});
  }

  start().catch(() => {
    const launch = document.getElementById('launch');
    if (launch) launch.innerHTML = document.documentElement.lang === 'en' ? '<p>Could not load Cipherion. Refresh the page.</p>' : '<p>Не удалось загрузить Cipherion. Обновите страницу.</p>';
  });
})();
