// Estante de CDs — interface. JavaScript compatível com Chromium 59 (sem ?. ?? nem spread de objeto).
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var DEMO = /[?&]demo\b/.test(location.search);
  var api = DEMO ? Demo.api : Api;
  var S = { all: [], view: [], focus: 0, filter: { t: 'all' }, q: '', player: null, playerAt: 0, album: null, tracks: {}, afterSheet: null };
  var crate = $('crate'), spines = $('spines');
  var CW = 200, CH = 180, STEP = 60, RANGE = 7;
  var live = {}, pool = [];

  // ---------- utilidades ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function mmss(ms) { ms = Math.max(0, ms || 0); var s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + pad2(s % 60); }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function noop() {}
  function toast(msg, ms) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.h);
    toast.h = setTimeout(function () { t.hidden = true; }, ms || 3500);
  }
  function errMsg(e) {
    if (!navigator.onLine) return 'O tablet está sem internet.';
    var body = e && e.body ? (typeof e.body === 'string' ? e.body : JSON.stringify(e.body)) : '';
    if (/premium/i.test(body)) return 'O Spotify só libera a estante para contas Premium ativas. Se o Premium foi ativado agora, pode levar algumas horas.';
    if (e && e.status === 429) return 'O Spotify pediu para ir mais devagar. Tente em instantes.';
    if (e && e.status === 403) return 'O Spotify recusou esse comando.';
    return 'Algo deu errado' + (e && e.status ? ' (' + e.status + ')' : '') + '. Tente de novo.';
  }
  function devIcon(type) {
    type = String(type || '').toLowerCase();
    if (type === 'tv' || type === 'castvideo' || type === 'stb') return 'tv';
    if (type === 'computer') return 'computer';
    if (type === 'smartphone' || type === 'tablet') return 'phone';
    return 'speaker';
  }
  function typeName(type) {
    var t = String(type || '').toLowerCase();
    return { tv: 'TV', computer: 'computador', smartphone: 'celular', tablet: 'tablet', speaker: 'caixa de som', castvideo: 'TV', castaudio: 'caixa de som', stb: 'TV box', avr: 'receiver' }[t] || 'aparelho';
  }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d; }

  // ---------- início ----------
  function boot() {
    $('bFind').innerHTML = ICON('search');
    $('bAdd').innerHTML = ICON('plus');
    $('bMenu').innerHTML = ICON('menu');
    $('bFindClose').innerHTML = ICON('x');
    $('bPrev').innerHTML = ICON('prev');
    $('bNext').innerHTML = ICON('next');
    $('bPlay').innerHTML = ICON('play');
    $('backIcon').innerHTML = ICON('back');
    $('bAlPlay').innerHTML = ICON('play') + 'Tocar CD';
    $('bAlShelf').innerHTML = ICON('shelf') + 'Prateleiras';
    $('bAlRemove').innerHTML = ICON('trash') + 'Tirar da estante';
    $('devIcon').innerHTML = ICON('tv');
    bindEvents();

    if (DEMO) { startApp(); return; }
    if (!CONFIG.CLIENT_ID) { showLogin('Falta configurar o Client ID do Spotify (arquivo config.js).', true); return; }
    Auth.handleRedirect().then(function () {
      if (Auth.has()) startApp(); else showLogin();
    }, function (e) {
      showLogin('Não consegui entrar: ' + e.message);
    });
  }

  function showLogin(msg, noButton) {
    S.started = false;
    $('app').hidden = true;
    $('album').hidden = true;
    $('login').hidden = false;
    if (msg) $('loginMsg').textContent = msg;
    $('bLogin').hidden = !!noButton;
  }

  function startApp() {
    S.started = true;
    $('login').hidden = true;
    $('app').hidden = false;
    S.all = Store.all();
    layout();
    applyFilter();
    if (!S.all.length) $('empty').textContent = 'Trazendo seus álbuns do Spotify…';
    refreshLibrary(false);
    pollPlayer();
    setInterval(pollPlayer, 5000);
    setInterval(tick, 1000);
    setInterval(function () { refreshLibrary(false); }, 6 * 3600 * 1000);
    if (!DEMO) setInterval(function () { Auth.token().catch(noop); }, 10 * 60 * 1000);
    keepAwake();
  }

  function refreshLibrary(verbose) {
    if (verbose) toast('Atualizando a biblioteca…');
    clearTimeout(refreshLibrary.retry);
    api.savedAlbums().then(function (lib) {
      S.libErr = '';
      Store.setLibrary(lib);
      reloadAll();
      if (verbose) toast(lib.length + ' álbuns na sua biblioteca do Spotify');
    }, function (e) {
      if (e && e.message === 'nologin') { showLogin('Sua sessão do Spotify terminou. Entre de novo.'); return; }
      if (verbose) toast('Não consegui buscar a biblioteca. ' + errMsg(e));
      S.libErr = 'Não consegui buscar seus álbuns. ' + errMsg(e) + ' A estante tenta de novo sozinha a cada 15 minutos.';
      if (!S.all.length) renderCrate();
      refreshLibrary.retry = setTimeout(function () { refreshLibrary(false); }, 15 * 60 * 1000);
    });
  }

  function reloadAll() {
    var cur = S.view[S.focus];
    S.all = Store.all();
    applyFilter(cur ? cur.id : null);
  }

  // ---------- filtros ----------
  function applyFilter(keepId) {
    var f = S.filter, list = S.all;
    if (f.t === 'shelf') {
      var sh = Store.shelves().filter(function (x) { return x.id === f.id; })[0];
      if (!sh) { S.filter = { t: 'all' }; return applyFilter(keepId); }
      var order = {};
      sh.ids.forEach(function (id, i) { order[id] = i + 1; });
      list = list.filter(function (a) { return order[a.id]; });
    } else if (f.t === 'artist') {
      list = list.filter(function (a) { return a.artist === f.name; });
    }
    if (S.q) {
      var q = norm(S.q);
      list = list.filter(function (a) { return norm(a.name + ' ' + a.artist).indexOf(q) >= 0; });
    }
    S.view = list;
    var idx = 0;
    if (keepId) for (var i = 0; i < list.length; i++) if (list[i].id === keepId) { idx = i; break; }
    S.focus = Math.min(idx, Math.max(0, list.length - 1));
    renderChips();
    buildSpines();
    resetCrate();
    renderCrate();
    renderFocus();
  }

  function renderChips() {
    var f = S.filter;
    function chip(k, label, on) {
      return '<button class="chip' + (on ? ' on' : '') + '" data-k="' + esc(k) + '">' + esc(label) + '</button>';
    }
    var h = chip('all', 'Tudo', f.t === 'all');
    h += chip('artist', f.t === 'artist' ? f.name : 'Por artista', f.t === 'artist');
    Store.shelves().forEach(function (s) { h += chip('shelf:' + s.id, s.name, f.t === 'shelf' && f.id === s.id); });
    h += '<button class="chip add" data-k="new">' + ICON('plus') + 'Prateleira</button>';
    $('chips').innerHTML = h;
  }

  function onChip(k) {
    if (k === 'all') { S.filter = { t: 'all' }; applyFilter(); }
    else if (k === 'artist') openArtists();
    else if (k === 'new') {
      promptText('Nova prateleira', 'Nome (ex.: Rock, Para estudar)', '', function (name) {
        var s = Store.addShelf(name);
        S.filter = { t: 'shelf', id: s.id };
        applyFilter();
      });
    } else if (k.indexOf('shelf:') === 0) { S.filter = { t: 'shelf', id: k.slice(6) }; applyFilter(); }
  }

  // ---------- caixa de CDs (folhear) ----------
  function layout() {
    var h = crate.clientHeight, w = crate.clientWidth;
    if (!h || !w) return;
    CH = Math.round(Math.min(h - 12, w * 0.3));
    CW = Math.round(CH * 1.12);
    crate.style.setProperty('--ch', CH + 'px');
    crate.style.setProperty('--cw', CW + 'px');
    STEP = Math.max(40, CW * 0.3);
    renderCrate(true);
    if (S.album) layoutAlbum();
  }

  function target(o) {
    var cx = (crate.clientWidth - CW) / 2;
    if (o === 0) return { x: cx, z: 40, r: 0, sh: 0 };
    var s = o > 0 ? 1 : -1, a = Math.abs(o);
    return { x: cx + s * (CW * 0.6 + (a - 1) * CW * 0.19), z: -a * 6, r: -s * 66, sh: Math.min(0.6, 0.18 + a * 0.06) };
  }
  function tf(t) { return 'translate3d(' + t.x.toFixed(1) + 'px,0,' + t.z + 'px) rotateY(' + t.r + 'deg)'; }

  function caseEl() {
    var e = pool.pop();
    if (e) return e;
    e = document.createElement('div');
    e.className = 'case';
    e.innerHTML = '<img class="cov" alt="" draggable="false"><div class="hinge"></div><div class="glare"></div><div class="shade"></div>';
    return e;
  }
  function resetCrate() {
    for (var k in live) { crate.removeChild(live[k]); live[k].firstChild.removeAttribute('src'); pool.push(live[k]); }
    live = {};
  }
  function renderCrate(instant) {
    var f = S.focus, n = S.view.length, keep = {}, i;
    var empty = $('empty');
    empty.hidden = n > 0;
    if (!n) {
      empty.textContent = S.q ? 'Nenhum CD encontrado para "' + S.q + '".'
        : S.filter.t === 'shelf' ? 'Esta prateleira está vazia. Abra um CD e toque em "Prateleiras" para guardá-lo aqui.'
        : S.libErr && !S.all.length ? S.libErr
        : 'Sua estante está vazia. Toque em + para adicionar álbuns.';
    }
    for (i = Math.max(0, f - RANGE); i <= Math.min(n - 1, f + RANGE); i++) {
      keep[i] = 1;
      var e = live[i], t = target(i - f);
      if (!e) {
        e = caseEl();
        e.firstChild.src = S.view[i].img || '';
        e.classList.add('now');
        crate.appendChild(e);
        live[i] = e;
      } else if (instant) e.classList.add('now');
      e.setAttribute('data-i', i);
      e.style.transform = tf(t);
      e.style.webkitTransform = tf(t);
      e.style.zIndex = 100 - Math.abs(i - f);
      e.lastChild.style.opacity = t.sh;
    }
    for (var k in live) {
      if (!keep[k]) {
        var old = live[k];
        crate.removeChild(old);
        old.firstChild.removeAttribute('src');
        pool.push(old);
        delete live[k];
      }
    }
    void crate.offsetWidth; // aplica as posições sem animação antes de religar a transição
    for (var k2 in live) live[k2].classList.remove('now');
  }

  function setFocus(i) {
    var n = S.view.length;
    if (!n) return;
    i = Math.max(0, Math.min(n - 1, i));
    if (i === S.focus) return;
    var old = S.focus;
    S.focus = i;
    renderCrate();
    markSpine(old, i);
    renderFocus();
  }

  function renderFocus() {
    var a = S.view[S.focus];
    $('fTitle').textContent = a ? a.name : '';
    $('fMeta').textContent = a ? [a.artist, a.year, a.n + ' faixas', pad2(S.focus + 1) + '/' + pad2(S.view.length)].filter(Boolean).join('  ·  ') : '';
  }

  // arrastar / tocar na caixa
  var drag = null, glideId = 0;
  function glide(n) {
    var dir = n > 0 ? 1 : -1, left = Math.abs(n), id = ++glideId;
    (function step() {
      if (id !== glideId || left-- <= 0) return;
      setFocus(S.focus + dir);
      setTimeout(step, 60 + (Math.abs(n) - left) * 8);
    })();
  }
  crate.addEventListener('pointerdown', function (e) {
    glideId++;
    drag = { x: e.clientX, f: S.focus, moved: false, lx: e.clientX, lt: Date.now(), v: 0 };
    try { crate.setPointerCapture(e.pointerId); } catch (_) {}
  });
  crate.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, now = Date.now();
    if (Math.abs(dx) > 10) drag.moved = true;
    if (now - drag.lt > 15) { drag.v = (e.clientX - drag.lx) / (now - drag.lt); drag.lx = e.clientX; drag.lt = now; }
    if (drag.moved) setFocus(drag.f - Math.round(dx / STEP));
  });
  crate.addEventListener('pointerup', function (e) {
    if (!drag) return;
    var d = drag;
    drag = null;
    if (!d.moved) {
      var hit = document.elementFromPoint(e.clientX, e.clientY);
      var c = hit && hit.closest ? hit.closest('.case') : null;
      if (!c) return;
      var i = +c.getAttribute('data-i');
      if (i === S.focus) openAlbum(S.view[i]); else setFocus(i);
      return;
    }
    if (Date.now() - d.lt < 80 && Math.abs(d.v) > 0.5) glide(Math.round(-d.v * 5));
  });
  crate.addEventListener('pointercancel', function () { drag = null; });
  crate.addEventListener('wheel', function (e) {
    e.preventDefault();
    var dd = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(dd) > 4) setFocus(S.focus + (dd > 0 ? 1 : -1));
  });

  // ---------- lombadas ----------
  var io = null;
  function buildSpines() {
    var h = '';
    S.view.forEach(function (a, i) {
      h += '<button class="spine' + (i === S.focus ? ' on' : '') + '" data-i="' + i + '"><span>' + esc(a.name) + '</span></button>';
    });
    spines.innerHTML = h;
    if (io) io.disconnect();
    var kids = Array.prototype.slice.call(spines.children);
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          var a = S.view[+en.target.getAttribute('data-i')];
          if (a) en.target.style.backgroundImage = 'url("' + (a.sm || a.img) + '")';
          io.unobserve(en.target);
        });
      }, { root: spines, rootMargin: '0px 400px' });
      kids.forEach(function (c) { io.observe(c); });
    } else {
      kids.forEach(function (c) { var a = S.view[+c.getAttribute('data-i')]; c.style.backgroundImage = 'url("' + (a.sm || a.img) + '")'; });
    }
    centerSpine(true);
  }
  function markSpine(o, n) {
    var a = spines.children[o], b = spines.children[n];
    if (a) a.classList.remove('on');
    if (b) b.classList.add('on');
    centerSpine();
  }
  function centerSpine(inst) {
    var e = spines.children[S.focus];
    if (!e) return;
    animScroll(spines, e.offsetLeft - spines.clientWidth / 2 + e.offsetWidth / 2, inst);
  }
  var scrollId = 0;
  function animScroll(box, to, inst) {
    to = Math.max(0, Math.min(to, box.scrollWidth - box.clientWidth));
    if (inst) { box.scrollLeft = to; return; }
    var from = box.scrollLeft, t0 = Date.now(), id = ++scrollId;
    (function f() {
      if (id !== scrollId) return;
      var p = Math.min(1, (Date.now() - t0) / 260);
      box.scrollLeft = from + (to - from) * (1 - Math.pow(1 - p, 3));
      if (p < 1) requestAnimationFrame(f);
    })();
  }

  // ---------- tocando agora ----------
  var polling = false;
  function pollPlayer() {
    if (!S.started || document.hidden || polling) return;
    polling = true;
    api.player().then(function (st) {
      polling = false;
      S.player = st;
      S.playerAt = Date.now();
      renderNow();
    }, function (e) {
      polling = false;
      if (e && e.message === 'nologin') showLogin('Sua sessão do Spotify terminou. Entre de novo.');
    });
  }
  function pollSoon() { setTimeout(pollPlayer, 700); setTimeout(pollPlayer, 2200); }

  var lastMini = '';
  function renderNow() {
    var st = S.player, it = st && st.item, playing = !!(st && st.is_playing);
    $('bPlay').innerHTML = ICON(playing ? 'pause' : 'play');
    var md = $('miniDisc');
    md.classList.toggle('spin', playing);
    var mini = '';
    if (!it) {
      $('lcdTrack').textContent = '--';
      $('lcdText').textContent = st && st.device ? 'Pronto em ' + st.device.name : 'Nada tocando';
      $('lcdTime').textContent = '--:--';
    } else {
      $('lcdTrack').textContent = pad2(it.track_number || 0);
      $('lcdText').textContent = it.name + ' — ' + (it.artists || []).map(function (x) { return x.name; }).join(', ');
      var imgs = (it.album && it.album.images) || [];
      mini = imgs.length ? imgs[imgs.length - 1].url : '';
      tick();
    }
    if (mini !== lastMini) { md.style.backgroundImage = mini ? 'url("' + mini + '")' : ''; lastMini = mini; }
    var dev = (st && st.device) || Store.device();
    $('devName').textContent = dev ? dev.name : 'escolher aparelho';
    $('devIcon').innerHTML = ICON(devIcon(dev && dev.type));
    syncAlbum();
  }
  function tick() {
    var st = S.player, it = st && st.item;
    if (!it) return;
    var p = st.progress_ms + (st.is_playing ? Date.now() - S.playerAt : 0);
    if (p >= it.duration_ms && st.is_playing && !tick.wait) { tick.wait = true; setTimeout(function () { tick.wait = false; }, 3000); pollSoon(); }
    p = Math.min(p, it.duration_ms);
    $('lcdTime').textContent = mmss(p) + ' / ' + mmss(it.duration_ms);
  }

  function devId() {
    var d = Store.device();
    if (d) return d.id;
    return S.player && S.player.device ? S.player.device.id : null;
  }
  function handleErr(e, retry) {
    if (e && e.message === 'nologin') { showLogin('Sua sessão do Spotify terminou. Entre de novo.'); return; }
    if (e && e.status === 404) {
      var d = Store.device();
      openDevices(retry, d ? 'Não achei "' + d.name + '". Abra o Spotify nele (na Mi Box, abra o app do Spotify) e toque em "Procurar de novo", ou escolha outro aparelho.'
        : 'Escolha onde o som vai sair.');
      return;
    }
    toast(errMsg(e));
  }
  function cmd(p, retry) { return p.then(pollSoon, function (e) { handleErr(e, retry); }); }

  function playAlbum(a, pos) {
    var retry = function () { playAlbum(a, pos); };
    var id = devId();
    if (!id) { openDevices(retry, 'Escolha onde o som vai sair.'); return; }
    toast('Colocando "' + a.name + '" para tocar…', 2000);
    cmd(api.play(id, a.uri, pos || 0), retry);
  }
  function togglePlay() {
    var st = S.player;
    if (st && st.is_playing) {
      st.progress_ms += Date.now() - S.playerAt; S.playerAt = Date.now(); st.is_playing = false; renderNow();
      cmd(api.pause());
    } else if (st && st.item) {
      st.is_playing = true; S.playerAt = Date.now(); renderNow();
      cmd(api.resume(devId()), togglePlay);
    } else if (S.view[S.focus]) {
      playAlbum(S.view[S.focus], 0);
    }
  }

  // ---------- aparelhos ----------
  function openDevices(after, msg) {
    var body = el('');
    openSheet('Onde tocar', body);
    function load() {
      body.innerHTML = '<div class="msg">Procurando aparelhos…</div>';
      api.devices().then(function (list) {
        var cur = Store.device();
        var h = msg ? '<div class="msg warn">' + esc(msg) + '</div>' : '';
        if (!list.length) h += '<div class="msg">Nenhum aparelho encontrado.<br>Abra o Spotify na TV (Mi Box) ou em outro aparelho e toque em "Procurar de novo".</div>';
        list.forEach(function (d, i) {
          h += '<button class="row' + (cur && cur.id === d.id ? ' on' : '') + '" data-i="' + i + '">' + ICON(devIcon(d.type)) +
            '<span class="grow">' + esc(d.name) + '</span><span class="sub">' + (d.is_active ? 'ativo agora' : esc(typeName(d.type))) + '</span></button>';
        });
        h += '<button class="row" data-r="1">' + ICON('refresh') + '<span class="grow">Procurar de novo</span></button>';
        body.innerHTML = h;
        body.onclick = function (e) {
          var b = e.target.closest('button');
          if (!b) return;
          if (b.getAttribute('data-r')) { msg = ''; load(); return; }
          var d = list[+b.getAttribute('data-i')];
          Store.setDevice({ id: d.id, name: d.name, type: d.type });
          closeSheet();
          renderNow();
          if (after) after();
          else { toast('Som indo para ' + d.name); cmd(api.transfer(d.id, S.player && S.player.is_playing)); }
        };
      }, function (e) {
        body.innerHTML = '<div class="msg">' + esc(errMsg(e)) + '</div>';
      });
    }
    load();
  }

  // ---------- página do álbum ----------
  function openAlbum(a) {
    if (!a) return;
    S.album = a;
    $('alCov').src = a.big || a.img;
    $('alDiscFace').style.backgroundImage = 'url("' + (a.big || a.img) + '")';
    $('alTitle').textContent = a.name;
    $('alMeta').textContent = [a.artist, a.year, a.n + ' faixas'].filter(Boolean).join('  ·  ');
    $('bAlRemove').hidden = !Store.isExtra(a.id);
    var disc = $('alDisc');
    disc.classList.remove('out');
    $('album').hidden = false;
    layoutAlbum();
    void disc.offsetWidth;
    setTimeout(function () { disc.classList.add('out'); }, 30);
    if (history.state === null || !history.state.al) history.pushState({ al: 1 }, '');
    loadTracks(a);
    syncAlbum();
  }
  function closeAlbum(fromPop) {
    if (!S.album) return;
    S.album = null;
    $('album').hidden = true;
    $('alDiscFace').classList.remove('spin');
    if (!fromPop && history.state && history.state.al) history.back();
  }
  function layoutAlbum() {
    var art = $('alArt'), h = art.clientHeight, w = art.clientWidth;
    var ch = Math.round(Math.min(h * 0.8, w / 1.62));
    art.style.setProperty('--ch', ch + 'px');
    art.style.setProperty('--cw', Math.round(ch * 1.12) + 'px');
  }
  function loadTracks(a) {
    var box = $('alTracks');
    if (S.tracks[a.id]) { renderTracks(a); return; }
    box.innerHTML = '<div class="msg">Carregando faixas…</div>';
    api.album(a.id).then(function (list) {
      S.tracks[a.id] = list;
      if (S.album === a) renderTracks(a);
    }, function (e) {
      if (S.album === a) box.innerHTML = '<div class="msg">Não consegui carregar as faixas. ' + esc(errMsg(e)) + '</div>';
    });
  }
  function curUri() { return S.player && S.player.item ? S.player.item.uri : ''; }
  function renderTracks(a) {
    var cur = curUri(), h = '';
    (S.tracks[a.id] || []).forEach(function (t, i) {
      h += '<button class="trk' + (t.uri === cur ? ' on' : '') + '" data-i="' + i + '" data-u="' + esc(t.uri) + '">' +
        '<span class="n mono">' + pad2(t.n) + '</span><span class="nm">' + esc(t.name) + '</span><span class="d mono">' + mmss(t.ms) + '</span></button>';
    });
    $('alTracks').innerHTML = h || '<div class="msg">Sem faixas.</div>';
  }
  function syncAlbum() {
    var a = S.album;
    if (!a) return;
    var it = S.player && S.player.item;
    var mine = !!(it && it.album && it.album.id === a.id);
    $('alDiscFace').classList.toggle('spin', mine && S.player.is_playing);
    var cur = curUri();
    Array.prototype.forEach.call($('alTracks').children, function (b) {
      if (b.classList.contains('trk')) b.classList.toggle('on', b.getAttribute('data-u') === cur);
    });
  }

  // ---------- janelas ----------
  function openSheet(title, body) {
    var box = $('sheetBox');
    box.innerHTML = '<div class="sh-head"><div class="sh-title">' + esc(title) + '</div><button class="ibtn" data-close="1" aria-label="Fechar">' + ICON('x') + '</button></div>';
    var b = document.createElement('div');
    b.className = 'sh-body';
    b.appendChild(body);
    box.appendChild(b);
    $('sheet').hidden = false;
  }
  function closeSheet() {
    if ($('sheet').hidden) return;
    $('sheet').hidden = true;
    $('sheetBox').innerHTML = '';
    var f = S.afterSheet;
    S.afterSheet = null;
    if (f) f();
  }
  function promptText(title, placeholder, value, cb) {
    var w = el('<div class="field"><input maxlength="40"><button class="btn primary">Salvar</button></div><div class="msg" hidden></div>');
    var inp = w.querySelector('input'), msg = w.querySelector('.msg');
    inp.placeholder = placeholder;
    inp.value = value || '';
    function go() {
      var v = inp.value.trim();
      if (!v) { msg.hidden = false; msg.className = 'msg warn'; msg.textContent = 'Digite um nome.'; inp.focus(); return; }
      closeSheet();
      cb(v);
    }
    w.querySelector('button').onclick = go;
    inp.onkeydown = function (e) { if (e.keyCode === 13) go(); };
    inp.oninput = function () { msg.hidden = true; };
    openSheet(title, w);
    setTimeout(function () { inp.focus(); }, 50);
  }

  function openArtists() {
    var count = {};
    S.all.forEach(function (a) { count[a.artist] = (count[a.artist] || 0) + 1; });
    var names = Object.keys(count).sort(function (x, y) { return x.localeCompare(y, 'pt'); });
    var h = names.length ? '' : '<div class="msg">Nenhum artista ainda.</div>';
    names.forEach(function (n, i) {
      h += '<button class="row' + (S.filter.t === 'artist' && S.filter.name === n ? ' on' : '') + '" data-i="' + i + '">' + ICON('user') +
        '<span class="grow">' + esc(n) + '</span><span class="sub">' + count[n] + (count[n] > 1 ? ' cds' : ' cd') + '</span></button>';
    });
    var w = el(h);
    w.onclick = function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      S.filter = { t: 'artist', name: names[+b.getAttribute('data-i')] };
      closeSheet();
      applyFilter();
    };
    openSheet('Por artista', w);
  }

  function openShelfPicker(a) {
    var w = el('');
    function render() {
      var sh = Store.shelves(), h = '';
      if (!sh.length) h += '<div class="msg">Você ainda não tem prateleiras. Crie a primeira:</div>';
      sh.forEach(function (s) {
        var on = s.ids.indexOf(a.id) >= 0;
        h += '<button class="row' + (on ? ' on' : '') + '" data-id="' + esc(s.id) + '">' + ICON(on ? 'check' : 'shelf') +
          '<span class="grow">' + esc(s.name) + '</span><span class="sub">' + s.ids.length + (s.ids.length === 1 ? ' cd' : ' cds') + '</span></button>';
      });
      h += '<div class="field" style="margin-top:14px"><input placeholder="Nova prateleira (ex.: Rock)" maxlength="40"><button class="btn" data-new="1">Criar</button></div>';
      w.innerHTML = h;
      var inp = w.querySelector('input');
      inp.onkeydown = function (e) { if (e.keyCode === 13) createNew(); };
    }
    function createNew() {
      var inp = w.querySelector('input'), v = inp.value.trim();
      if (!v) { inp.focus(); return; }
      var s = Store.addShelf(v);
      Store.toggleInShelf(s.id, a.id);
      render();
      renderChips();
    }
    render();
    w.onclick = function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.getAttribute('data-new')) { createNew(); return; }
      Store.toggleInShelf(b.getAttribute('data-id'), a.id);
      render();
      renderChips();
    };
    S.afterSheet = function () { if (S.filter.t === 'shelf') reloadAll(); };
    openSheet('Guardar "' + a.name + '" em…', w);
  }

  function openAdd() {
    var w = el('<div class="field"><input type="search" placeholder="Nome do álbum ou artista" autocomplete="off"><button class="btn primary">Buscar</button></div><div class="results"></div>');
    var inp = w.querySelector('input'), res = w.querySelector('.results'), changed = false, list = [];
    function go() {
      var q = inp.value.trim();
      if (!q) { res.innerHTML = '<div class="msg warn">Digite o nome de um álbum ou artista.</div>'; inp.focus(); return; }
      inp.blur();
      res.innerHTML = '<div class="msg">Buscando…</div>';
      api.search(q).then(function (found) {
        list = found;
        if (!list.length) { res.innerHTML = '<div class="msg">Nada encontrado.</div>'; return; }
        var have = {};
        S.all.forEach(function (x) { have[x.id] = 1; });
        res.innerHTML = list.map(function (a, i) {
          return '<div class="res"><img src="' + esc(a.img) + '" alt=""><div class="t">' + esc(a.name) + '</div><div class="a">' + esc(a.artist) + (a.year ? ' · ' + esc(a.year) : '') +
            '</div><button class="add' + (have[a.id] ? ' done' : '') + '" data-i="' + i + '">' + (have[a.id] ? 'Na estante' : 'Adicionar') + '</button></div>';
        }).join('');
      }, function (e) {
        res.innerHTML = '<div class="msg">' + esc(errMsg(e)) + '</div>';
      });
    }
    w.querySelector('.btn').onclick = go;
    inp.onkeydown = function (e) { if (e.keyCode === 13) go(); };
    res.onclick = function (e) {
      var b = e.target.closest('button.add');
      if (!b || b.classList.contains('done')) return;
      Store.addExtra(list[+b.getAttribute('data-i')]);
      b.classList.add('done');
      b.textContent = 'Na estante';
      changed = true;
    };
    S.afterSheet = function () { if (changed) reloadAll(); };
    openSheet('Adicionar à estante', w);
    setTimeout(function () { inp.focus(); }, 50);
  }

  function openManageShelves() {
    var w = el(''), armed = null;
    function render() {
      var sh = Store.shelves(), h = '';
      if (!sh.length) h = '<div class="msg">Nenhuma prateleira ainda. Use o botão "+ Prateleira" no topo da estante.</div>';
      sh.forEach(function (s) {
        h += '<div class="row">' + ICON('shelf') + '<span class="grow">' + esc(s.name) + '</span><span class="sub">' + s.ids.length + ' cds</span>' +
          '<button class="mini" data-ren="' + esc(s.id) + '" aria-label="Renomear">' + ICON('edit') + '</button>' +
          (armed === s.id ? '<button class="mini warn" data-del="' + esc(s.id) + '">Apagar?</button>'
            : '<button class="mini" data-arm="' + esc(s.id) + '" aria-label="Apagar">' + ICON('trash') + '</button>') + '</div>';
      });
      w.innerHTML = h;
    }
    render();
    w.onclick = function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var id;
      if ((id = b.getAttribute('data-arm'))) { armed = id; render(); setTimeout(function () { if (armed === id) { armed = null; render(); } }, 3000); }
      else if ((id = b.getAttribute('data-del'))) { Store.deleteShelf(id); armed = null; render(); renderChips(); }
      else if ((id = b.getAttribute('data-ren'))) {
        var s = Store.shelves().filter(function (x) { return x.id === id; })[0];
        promptText('Renomear prateleira', 'Novo nome', s ? s.name : '', function (name) { Store.renameShelf(id, name); renderChips(); openManageShelves(); });
      }
    };
    S.afterSheet = function () { reloadAll(); };
    openSheet('Organizar prateleiras', w);
  }

  function openMenu() {
    var items = [
      ['device', 'tv', 'Escolher aparelho de som'],
      ['refresh', 'refresh', 'Atualizar biblioteca do Spotify'],
      ['shelves', 'shelf', 'Organizar prateleiras'],
      ['full', 'expand', 'Tela cheia'],
      ['backup', 'download', 'Salvar cópia das prateleiras'],
      ['restore', 'upload', 'Restaurar cópia das prateleiras'],
      ['logout', 'logout', DEMO ? 'Sair da demonstração' : 'Sair da conta do Spotify']
    ];
    var w = el(items.map(function (x) { return '<button class="row" data-k="' + x[0] + '">' + ICON(x[1]) + '<span class="grow">' + esc(x[2]) + '</span></button>'; }).join('') +
      '<input type="file" accept=".json,application/json" hidden>');
    var file = w.querySelector('input');
    file.onchange = function () {
      var f = file.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try { Store.restore(JSON.parse(r.result)); closeSheet(); reloadAll(); toast('Prateleiras restauradas'); }
        catch (e) { toast(e.message || 'Arquivo inválido'); }
      };
      r.readAsText(f);
    };
    w.onclick = function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var k = b.getAttribute('data-k');
      if (k === 'device') { closeSheet(); openDevices(null); }
      else if (k === 'refresh') { closeSheet(); refreshLibrary(true); }
      else if (k === 'shelves') { closeSheet(); openManageShelves(); }
      else if (k === 'full') { closeSheet(); goFull(); }
      else if (k === 'backup') { downloadBackup(); }
      else if (k === 'restore') { file.click(); }
      else if (k === 'logout') {
        if (DEMO) { location.href = location.pathname; return; }
        if (b.getAttribute('data-sure')) { Auth.logout(); location.reload(); return; }
        b.setAttribute('data-sure', '1');
        b.querySelector('.grow').textContent = 'Toque de novo para sair (as prateleiras continuam salvas)';
      }
    };
    openSheet('Menu', w);
  }

  function downloadBackup() {
    var data = JSON.stringify(Store.backup(), null, 2);
    try {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      a.download = 'estante-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast('Cópia salva em Downloads');
    } catch (e) { toast('Não consegui salvar a cópia neste navegador.'); }
  }

  // ---------- tela cheia e tela ligada ----------
  function goFull() {
    var d = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    var f = d.requestFullscreen || d.webkitRequestFullscreen;
    if (!f) return;
    try { var p = f.call(d); if (p && p.catch) p.catch(noop); } catch (e) {}
  }
  function keepAwake() {
    if (!('wakeLock' in navigator)) return; // no tablet a tela ligada vem da configuração do Android
    var req = function () { if (!document.hidden) navigator.wakeLock.request('screen').catch(noop); };
    req();
    document.addEventListener('visibilitychange', req);
  }

  // ---------- eventos ----------
  function bindEvents() {
    $('bLogin').onclick = function () { Auth.login().catch(function (e) { toast('Não consegui abrir o login: ' + e.message); }); };
    $('chips').onclick = function (e) { var b = e.target.closest('.chip'); if (b) onChip(b.getAttribute('data-k')); };
    spines.onclick = function (e) { var b = e.target.closest('.spine'); if (b) setFocus(+b.getAttribute('data-i')); };
    $('bFind').onclick = function () { $('findbar').hidden = false; $('find').focus(); layout(); };
    $('bFindClose').onclick = function () { $('find').value = ''; S.q = ''; $('findbar').hidden = true; applyFilter(); layout(); };
    var ft = 0;
    $('find').oninput = function () { clearTimeout(ft); ft = setTimeout(function () { S.q = $('find').value.trim(); applyFilter(); }, 250); };
    $('bAdd').onclick = openAdd;
    $('bMenu').onclick = openMenu;
    $('bDevice').onclick = function () { openDevices(null); };
    $('bPlay').onclick = togglePlay;
    $('bNext').onclick = function () { cmd(api.next()); };
    $('bPrev').onclick = function () { cmd(api.prev()); };
    $('lcd').onclick = function () {
      var it = S.player && S.player.item;
      if (!it || !it.album) return;
      var a = S.all.filter(function (x) { return x.id === it.album.id; })[0];
      if (a) openAlbum(a);
    };
    $('bBack').onclick = function () { closeAlbum(); };
    $('bAlPlay').onclick = function () { if (S.album) playAlbum(S.album, 0); };
    $('bAlShelf').onclick = function () { if (S.album) openShelfPicker(S.album); };
    $('bAlRemove').onclick = function () {
      var a = S.album;
      if (!a) return;
      Store.removeExtra(a.id);
      closeAlbum();
      reloadAll();
      toast('"' + a.name + '" saiu da estante');
    };
    $('alTracks').onclick = function (e) {
      var b = e.target.closest('.trk');
      if (b && S.album) playAlbum(S.album, +b.getAttribute('data-i'));
    };
    $('sheet').addEventListener('click', function (e) {
      if (e.target === this || e.target.closest('[data-close]')) closeSheet();
    });
    window.addEventListener('popstate', function () {
      if (!$('sheet').hidden) closeSheet();
      if (S.album) closeAlbum(true);
    });
    window.addEventListener('resize', function () { clearTimeout(layout.t); layout.t = setTimeout(layout, 120); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) pollPlayer(); });
    document.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT') return;
      if (!$('sheet').hidden) { if (e.keyCode === 27) closeSheet(); return; }
      if (S.album) { if (e.keyCode === 27 || e.keyCode === 8) closeAlbum(); return; }
      if (e.keyCode === 37) setFocus(S.focus - 1);
      else if (e.keyCode === 39) setFocus(S.focus + 1);
      else if (e.keyCode === 13) openAlbum(S.view[S.focus]);
      else if (e.keyCode === 32) { e.preventDefault(); togglePlay(); }
    });
    if ('ontouchstart' in window) {
      document.addEventListener('touchend', function once() { goFull(); document.removeEventListener('touchend', once); });
    }
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(noop);
  }
  boot();
})();
