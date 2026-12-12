/* prod 로더: data/bundle.bin, img/*.bin 을 비밀번호에서 만든 키로 복호화 (AES-256-GCM, PBKDF2-SHA256) */
(function () {
  var STORE = 'resp-final-key-v1';
  var key = null, bundle = null, kdfP = null;
  var cache = new Map();
  function b64d(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function b64e(buf) { var u = new Uint8Array(buf), s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function kdf() { return kdfP || (kdfP = fetch('data/kdf.json', { cache: 'no-cache' }).then(function (r) { return r.json(); })); }
  function getStore(k) { try { return localStorage.getItem(k) || sessionStorage.getItem(k); } catch (e) { return null; } }
  function clearStore() { try { localStorage.removeItem(STORE); sessionStorage.removeItem(STORE); } catch (e) {} }
  async function derive(pw) {
    var k = await kdf();
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64d(k.salt), iterations: k.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  }
  async function dec(url) {
    var r = await fetch(url);
    if (!r.ok) throw new Error('fetch ' + url + ' ' + r.status);
    var buf = new Uint8Array(await r.arrayBuffer());
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));
  }
  async function loadBundle() {
    var pt = await dec('data/bundle.bin');
    bundle = JSON.parse(new TextDecoder().decode(pt));
  }
  window.RESP = {
    mode: 'prod',
    hasSavedKey: function () { return !!getStore(STORE); },
    tryAuto: async function () {
      var raw = getStore(STORE);
      if (!raw) return false;
      try {
        key = await crypto.subtle.importKey('raw', b64d(raw), 'AES-GCM', true, ['decrypt']);
        await loadBundle();
        return true;
      } catch (e) { key = null; bundle = null; clearStore(); return false; }
    },
    unlock: async function (pw, remember) {
      var k = await derive(String(pw || ''));
      key = k;
      try { await loadBundle(); } catch (e) { key = null; bundle = null; throw new Error('bad-password'); }
      try {
        var raw = b64e(await crypto.subtle.exportKey('raw', key));
        (remember ? localStorage : sessionStorage).setItem(STORE, raw);
      } catch (e) {}
    },
    data: async function () { if (!bundle) throw new Error('locked'); return bundle; },
    img: function (name) {
      if (cache.has(name)) return cache.get(name);
      var p = dec('img/' + name + '.bin').then(function (pt) { return URL.createObjectURL(new Blob([pt], { type: 'image/jpeg' })); });
      p.catch(function () { cache.delete(name); });
      cache.set(name, p);
      return p;
    },
    lock: function () { clearStore(); key = null; bundle = null; }
  };
})();
