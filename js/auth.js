// Login no Spotify com PKCE (sem segredo) e renovação automática do token.
// O refresh token fica salvo no próprio tablet (localStorage).
var Auth = (function () {
  var KEY = 'estante.auth';
  var PK = 'estante.pkce';

  function redirectUri() {
    return location.origin + location.pathname.replace(/index\.html$/, '');
  }
  function b64url(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function rnd(n) {
    var a = new Uint8Array(n);
    crypto.getRandomValues(a);
    return b64url(a);
  }
  function form(o) {
    return Object.keys(o).map(function (k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(o[k]);
    }).join('&');
  }
  function load() {
    var t = null;
    try { t = JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { t = null; }
    // Login feito com outro app do Spotify (outro Client ID) não vale mais.
    if (t && t.cid !== CONFIG.CLIENT_ID) { localStorage.removeItem(KEY); return null; }
    return t;
  }
  function save(t) { localStorage.setItem(KEY, JSON.stringify(t)); }

  async function login() {
    var v = rnd(48), st = rnd(12);
    localStorage.setItem(PK, JSON.stringify({ v: v, s: st }));
    var dig = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
    location.href = 'https://accounts.spotify.com/authorize?' + form({
      client_id: CONFIG.CLIENT_ID,
      response_type: 'code',
      redirect_uri: redirectUri(),
      code_challenge_method: 'S256',
      code_challenge: b64url(new Uint8Array(dig)),
      scope: CONFIG.SCOPES,
      state: st,
      // Sempre mostra a tela de permissão, com o "Não é você?" para trocar de conta.
      show_dialog: 'true'
    });
  }

  async function tokenReq(params) {
    var r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form(params)
    });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) {
      var e = new Error(j.error_description || j.error || ('http ' + r.status));
      e.status = r.status;
      e.code = j.error;
      throw e;
    }
    return j;
  }

  function keep(j, old) {
    var t = {
      cid: CONFIG.CLIENT_ID,
      access: j.access_token,
      refresh: j.refresh_token || (old && old.refresh),
      exp: Date.now() + (j.expires_in || 3600) * 1000
    };
    save(t);
    return t;
  }

  async function handleRedirect() {
    var q = new URLSearchParams(location.search);
    var code = q.get('code'), err = q.get('error');
    if (!code && !err) return false;
    history.replaceState(null, '', redirectUri());
    var pk = null;
    try { pk = JSON.parse(localStorage.getItem(PK)); } catch (e) { pk = null; }
    localStorage.removeItem(PK);
    if (err) throw new Error(err === 'access_denied' ? 'Você cancelou o login.' : err);
    if (!pk || pk.s !== q.get('state')) throw new Error('O login expirou. Tente de novo.');
    var j = await tokenReq({
      grant_type: 'authorization_code',
      code: code,
      redirect_uri: redirectUri(),
      client_id: CONFIG.CLIENT_ID,
      code_verifier: pk.v
    });
    keep(j);
    return true;
  }

  var refreshing = null;
  function token() {
    var t = load();
    if (!t || !t.refresh) return Promise.reject(new Error('nologin'));
    if (Date.now() < t.exp - 120000) return Promise.resolve(t.access);
    if (!refreshing) {
      refreshing = tokenReq({
        grant_type: 'refresh_token',
        refresh_token: t.refresh,
        client_id: CONFIG.CLIENT_ID
      }).then(function (j) {
        refreshing = null;
        return keep(j, t).access;
      }, function (e) {
        refreshing = null;
        if (e.code === 'invalid_grant') {
          localStorage.removeItem(KEY);
          throw new Error('nologin');
        }
        throw e;
      });
    }
    return refreshing;
  }

  return {
    login: login,
    handleRedirect: handleRedirect,
    token: token,
    redirectUri: redirectUri,
    has: function () { var t = load(); return !!(t && t.refresh); },
    invalidate: function () { var t = load(); if (t) { t.exp = 0; save(t); } },
    logout: function () { localStorage.removeItem(KEY); }
  };
})();
