// Estante de CDs — interface. JavaScript compatível com Chromium 59 (sem ?. ?? nem spread de objeto).
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var DEMO = /[?&]demo\b/.test(location.search);
  var api = DEMO ? Demo.api : Api;
  var S = { all: [], view: [], focus: 0, filter: { t: 'all' }, q: '', player: null, playerAt: 0, album: null, tracks: {}, afterSheet: null };
  var crate = $('crate');
  var CW = 200, CH = 180, STEP = 60, RANGE = 6;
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
    $('bAlAdd').innerHTML = ICON('plus') + 'Pôr na estante';
    $('bAlSimilar').innerHTML = ICON('spark') + 'Parecidos';
    $('bDisc').innerHTML = ICON('compass') + 'Descobrir';
    $('dcBackIcon').innerHTML = ICON('back');
    $('bVol').innerHTML = ICON('vol');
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
    $('discover').hidden = true;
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
    resetCrate();
    pos = dest = S.focus;
    vel = 0;
    draw();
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
  // "pos" é a posição contínua na caixa (1.0 = um CD). Tudo é redesenhado a cada quadro
  // (requestAnimationFrame): durante o arraste os CDs seguem o dedo; ao soltar, deslizam
  // com inércia e encaixam suavemente no CD mais próximo.
  var pos = 0, dest = 0, vel = 0, soft = false, raf = 0, lastT = 0, CX = 0, TH = 12;
  var cvs = document.createElement('canvas');
  cvs.className = 'gl';
  crate.appendChild(cvs);
  var GLR = CrateGL.create(cvs, function () { kick(); });
  if (!GLR) { crate.removeChild(cvs); RANGE = 4; crate.classList.add('lite'); } // sem WebGL: versão simples
  else RANGE = 7;

  function layout() {
    var h = crate.clientHeight, w = crate.clientWidth;
    if (!h || !w) return;
    CH = Math.round(Math.min(h * 0.94, w * 0.385));
    CW = Math.round(CH * 1.12);
    TH = Math.max(6, Math.round(CW * 0.078)); // espessura da caixinha (~1 cm num CD real)
    CX = w / 2;
    crate.style.setProperty('--ch', CH + 'px');
    crate.style.setProperty('--cw', CW + 'px');
    crate.style.setProperty('--th', TH + 'px');
    STEP = Math.max(50, CW * 0.34);
    if (GLR) GLR.size(w, h, CW, CH, TH, h - 4 - CH);
    draw();
    if (S.album) layoutAlbum();
  }

  function clampPos(p) { return Math.max(0, Math.min(S.view.length - 1, p)); }

  // posição de um CD a "o" CDs de distância do centro (o pode ser fracionário)
  function target(o) {
    var s = o < 0 ? -1 : 1, a = Math.abs(o), k = Math.min(a, 1), r, x, sh;
    k = k * k * (3 - 2 * k); // sai e chega macio no centro
    r = 1.16 * k;
    x = CW * 0.74 * k + Math.max(0, a - 1) * CW * 0.235;
    sh = a <= 1 ? 0.16 * k : Math.min(0.72, 0.16 + (a - 1) * 0.085);
    // o canto mais próximo fica sempre na linha da prateleira
    return { x: CX + s * x, z: -Math.sin(r) * CW / 2 - Math.max(0, a - 1) * 10, r: -s * r, sh: sh, a: a };
  }

  function caseEl() {
    var e = pool.pop();
    if (e) return e;
    e = document.createElement('div');
    e.className = 'jc';
    e.innerHTML = '<div class="case"><img class="cov" alt="" draggable="false"><div class="hinge"></div><div class="shade"></div></div>';
    e._img = e.querySelector('.cov');
    e._sh = e.querySelector('.shade');
    return e;
  }
  function freeCase(e) {
    crate.removeChild(e);
    e._img.removeAttribute('src');
    pool.push(e);
  }
  function resetCrate() {
    for (var k in live) freeCase(live[k]);
    live = {};
  }

  // do mais distante ao mais próximo do centro (o da frente é desenhado por último)
  function visible() {
    var n = S.view.length, c = Math.round(pos), l = [];
    for (var i = Math.max(0, c - RANGE); i <= Math.min(n - 1, c + RANGE); i++) {
      var t = target(i - pos);
      t.i = i;
      t.a0 = t.a;
      t.a = S.view[i];
      l.push(t);
    }
    return l.sort(function (x, y) { return y.a0 - x.a0; });
  }
  function drawDom(l) {
    var keep = {};
    l.forEach(function (t, order) {
      var e = live[t.i];
      keep[t.i] = 1;
      if (!e) {
        e = caseEl();
        e._img.src = t.a.img || '';
        e.setAttribute('data-i', t.i);
        crate.appendChild(e);
        live[t.i] = e;
      }
      e.style.transform = 'translate3d(' + (t.x - CW / 2).toFixed(1) + 'px,0,' + t.z.toFixed(1) + 'px) rotateY(' + t.r.toFixed(4) + 'rad)';
      e.style.zIndex = order + 1;
      e._sh.style.opacity = t.sh.toFixed(2);
    });
    for (var k in live) if (!keep[k]) { freeCase(live[k]); delete live[k]; }
  }
  function draw() {
    var n = S.view.length, empty = $('empty');
    if (empty.hidden !== n > 0) empty.hidden = n > 0;
    if (!n) {
      empty.textContent = S.q ? 'Nenhum CD encontrado para "' + S.q + '".'
        : S.filter.t === 'shelf' ? 'Esta prateleira está vazia. Abra um CD e toque em "Prateleiras" para guardá-lo aqui.'
        : S.libErr && !S.all.length ? S.libErr
        : 'Sua estante está vazia. Toque em + para adicionar álbuns.';
    }
    var l = visible();
    if (GLR) GLR.render(l); else drawDom(l);
    var f = n ? Math.max(0, Math.min(n - 1, Math.round(pos))) : 0;
    if (f !== S.focus) { S.focus = f; lazyFocus(); }
  }
  function renderCrate() { draw(); }

  // o texto embaixo muda no máximo 8 vezes por segundo (mexer em texto é caro no tablet)
  var focusT = 0;
  function lazyFocus() {
    if (focusT) return;
    focusT = setTimeout(function () { focusT = 0; renderFocus(); }, 120);
  }

  // ---------- fluidez: mede os quadros e, se o aparelho não acompanhar, reduz a resolução ----------
  var perf = { n: 0, t: 0, q: 1, fps: 0 }, QK = 'estante.quality';
  try { perf.q = Math.max(0.55, Math.min(1, +localStorage.getItem(QK) || 1)); } catch (e) { perf.q = 1; }
  if (GLR) GLR.quality(perf.q);
  function measure(dt) {
    if (dt > 250) return; // aba escondida ou outra pausa
    perf.n++;
    perf.t += dt;
    if (perf.n < 45) return;
    var avg = perf.t / perf.n;
    perf.fps = Math.round(1000 / avg);
    perf.n = perf.t = 0;
    perf.slow = avg > 21 ? (perf.slow || 0) + 1 : 0;
    if (GLR && perf.slow >= 2 && perf.q > 0.56) {
      perf.slow = 0;
      perf.q = Math.max(0.55, perf.q - 0.15);
      GLR.quality(perf.q);
      try { localStorage.setItem(QK, perf.q.toFixed(2)); } catch (e) { /* ignora */ }
    }
  }

  // Física: mola com amortecimento crítico. Ao soltar, continua na velocidade do dedo, sem tranco,
  // vai perdendo força e encaixa exatamente num CD.
  function frame(ts) {
    raf = 0;
    var dt = lastT ? ts - lastT : 16;
    if (lastT) measure(dt);
    lastT = ts;
    dt = Math.min(64, Math.max(1, dt)) / 1000;
    if (drag && drag.moved) {
      // segue o dedo; o pequeno filtro tira o tremor do toque
      var gap = drag.want - pos, still = Math.abs(gap) < 0.0005;
      pos += gap * (1 - Math.exp(-dt * 60));
      draw();
      if (still) { lastT = 0; return; }
      raf = requestAnimationFrame(frame);
      return;
    }
    var d = pos - dest, w = soft && Math.abs(d) > 0.7 ? 3.6 : 9.5;
    if (Math.abs(d) < 0.001 && Math.abs(vel) < 0.02) { pos = dest; vel = 0; setMoving(false); draw(); lastT = 0; return; }
    var k = (vel + w * d) * dt, e = Math.exp(-w * dt);
    pos = dest + (d + k) * e;
    vel = (vel - w * k) * e;
    draw();
    raf = requestAnimationFrame(frame);
  }
  function setMoving(m) {
    S.moving = m;
    if (!GLR) return;
    GLR.moving = m;
    if (!m) for (var i = 1; i <= 5; i++) [S.focus - RANGE - i, S.focus + RANGE + i].forEach(function (k) { if (S.view[k]) GLR.preload(S.view[k]); });
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }

  function setFocus(i) {
    if (!S.view.length) return;
    dest = clampPos(Math.round(i));
    soft = false;
    setMoving(true);
    kick();
  }

  function renderFocus() {
    var a = S.view[S.focus];
    $('fTitle').textContent = a ? a.name : '';
    $('fMeta').textContent = a ? [a.artist, a.year, a.n + ' faixas', pad2(S.focus + 1) + '/' + pad2(S.view.length)].filter(Boolean).join('  ·  ') : '';
  }

  // arrastar / tocar na caixa
  var drag = null;
  crate.addEventListener('pointerdown', function (e) {
    if (!S.view.length || drag) return;
    // tocar com a caixa em movimento "segura" os CDs, como a mão
    drag = { id: e.pointerId, x: e.clientX, p: pos, want: pos, moved: false, caught: Math.abs(vel) > 0.8, hist: [[e.clientX, e.timeStamp]] };
    vel = 0;
    dest = pos;
    try { crate.setPointerCapture(e.pointerId); } catch (_) {}
  });
  crate.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag.hist.push([e.clientX, e.timeStamp]);
    if (drag.hist.length > 12) drag.hist.shift();
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.x) < 8) return;
      drag.moved = true;
      drag.x = e.clientX; // começa daqui, sem pulo
      setMoving(true);
    }
    var p = drag.p - (e.clientX - drag.x) / STEP, max = S.view.length - 1;
    // nas pontas, resiste como um elástico
    if (p < 0) p = p * 0.35; else if (p > max) p = max + (p - max) * 0.35;
    drag.want = p;
    kick();
  });
  function endDrag(e, cancel) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    drag = null;
    if (!d.moved) {
      var hit = null;
      if (!cancel && !d.caught) {
        var b = crate.getBoundingClientRect(), l = visible();
        if (GLR) hit = GLR.hit(l, e.clientX - b.left, e.clientY - b.top);
        else {
          var el0 = document.elementFromPoint(e.clientX, e.clientY), c = el0 && el0.closest ? el0.closest('.jc') : null;
          if (c) hit = { i: +c.getAttribute('data-i') };
        }
      }
      if (hit && hit.i === S.focus && Math.abs(pos - hit.i) < 0.3) { setFocus(hit.i); openAlbum(S.view[hit.i]); }
      else setFocus(hit ? hit.i : pos);
      return;
    }
    // velocidade dos últimos ~90 ms do dedo
    var h = d.hist, last = h[h.length - 1], j = h.length - 1;
    while (j > 0 && last[1] - h[j - 1][1] < 90) j--;
    var ms = last[1] - h[j][1], v = 0;
    if (!cancel && ms > 8 && e.timeStamp - last[1] < 70) v = (h[j][0] - last[0]) / ms * 1000 / STEP;
    v = Math.max(-45, Math.min(45, v));
    vel = v;
    soft = Math.abs(v) > 2.5;
    var to = Math.round(pos + v / (soft ? 3.6 : 9.5));
    // um peteleco curto sempre passa pelo menos um CD
    if (Math.abs(v) > 1.2 && to === Math.round(d.p)) to += v > 0 ? 1 : -1;
    dest = clampPos(to);
    kick();
  }
  crate.addEventListener('pointerup', function (e) { endDrag(e, false); });
  crate.addEventListener('pointercancel', function (e) { endDrag(e, true); });
  var wheelAt = 0;
  crate.addEventListener('wheel', function (e) {
    e.preventDefault();
    var dd = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY, now = Date.now();
    if (Math.abs(dd) > 4 && now - wheelAt > 60) { wheelAt = now; setFocus(dest + (dd > 0 ? 1 : -1)); }
  });

  // ---------- tocando agora ----------
  var polling = false;
  function pollPlayer() {
    if (!S.started || document.hidden || polling || S.moving || drag) return;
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
    renderVol();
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
    var mine = inShelf(a.id);
    $('bBack').lastChild.nodeValue = dc.open ? 'Voltar' : 'Estante';
    $('bAlRemove').hidden = !Store.isExtra(a.id);
    $('bAlAdd').hidden = mine;
    $('bAlShelf').hidden = !mine;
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
    if (!fromPop && history.state && history.state.al) { S.ignorePop = true; history.back(); }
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

  // ---------- volume (do aparelho que está tocando) ----------
  var vol = { t: 0, want: -1, busyUntil: 0, prev: 40 };
  function playerDev() { return (S.player && S.player.device) || null; }
  function paintVol(v) {
    var r = $('vol');
    if (v != null) { r.value = v; r.style.setProperty('--v', v + '%'); }
    $('bVol').innerHTML = ICON(v === 0 ? 'mute' : 'vol');
  }
  function renderVol() {
    if (Date.now() < vol.busyUntil) return;
    var d = playerDev(), v = d && d.volume_percent != null ? d.volume_percent : null;
    $('vol').disabled = !d || d.supports_volume === false;
    paintVol(v);
  }
  function setVol(v) {
    var d = playerDev();
    if (!d) { openDevices(null, 'Escolha um aparelho para controlar o volume.'); return; }
    if (d.supports_volume === false) { toast('Este aparelho não deixa mudar o volume pelo app.'); return; }
    v = Math.max(0, Math.min(100, Math.round(v)));
    vol.busyUntil = Date.now() + 2500;
    d.volume_percent = v;
    paintVol(v);
    vol.want = v;
    if (vol.t) return; // já tem um envio marcado: ele leva o valor mais novo
    vol.t = setTimeout(function () {
      vol.t = 0;
      api.setVolume(vol.want, d.id).then(function () { vol.busyUntil = Date.now() + 1500; }, function (e) {
        vol.busyUntil = 0;
        if (e && e.status === 403) toast('Este aparelho não deixa mudar o volume pelo app.');
        else handleErr(e);
      });
    }, 220);
  }

  // ---------- descobrir ----------
  var dc = { open: false, gen: 0, map: {} };
  function inShelf(id) { for (var i = 0; i < S.all.length; i++) if (S.all[i].id === id) return true; return false; }
  function mainArtist(a) { return a.artist1 || String(a.artist || '').split(', ')[0]; }
  function shuffle(l) {
    for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; }
    return l;
  }
  function similarNames(name) { return DEMO ? api.similarArtists(name) : Similar.artists(name); }

  function showDiscover(replace) {
    if (dc.open) return;
    dc.open = true;
    $('discover').hidden = false;
    if (replace) history.replaceState({ dc: 1 }, ''); else history.pushState({ dc: 1 }, '');
  }
  function closeDiscover(fromPop) {
    if (!dc.open) return;
    dc.open = false;
    dc.gen++;
    $('discover').hidden = true;
    if (!fromPop && history.state && history.state.dc) { S.ignorePop = true; history.back(); }
  }

  function secHtml(id, title) {
    return '<section class="dc-sec" id="' + id + '"><h3>' + esc(title) + '</h3><div class="dc-row"><div class="msg">Procurando…</div></div></section>';
  }
  function fillSec(id, list, emptyMsg) {
    var sec = $(id);
    if (!sec) return;
    var row = sec.querySelector('.dc-row'), seen = {};
    list = list.filter(function (a) { var k = norm(mainArtist(a) + '|' + a.name.replace(/\s*[\(\[].*$/, '')); if (seen[k]) return false; seen[k] = 1; return true; });
    if (!list.length) { row.innerHTML = '<div class="msg">' + esc(emptyMsg || 'Nada encontrado.') + '</div>'; return; }
    row.innerHTML = list.map(function (a) {
      dc.map[a.id] = a;
      return '<button class="dc-al" data-id="' + esc(a.id) + '"><span class="dc-cv"><img src="' + esc(a.img) + '" alt=""></span>' +
        '<span class="t">' + esc(a.name) + '</span><span class="a">' + esc(a.artist) + (a.year ? ' · ' + esc(a.year) : '') + '</span>' +
        (inShelf(a.id) ? '<span class="have">na estante</span>' : '') + '</button>';
    }).join('');
  }
  // o álbum mais popular de cada artista da lista (3 buscas por vez)
  function albumsFromArtists(names, max, skip) {
    names = names.slice(0, max);
    var out = [], i = 0;
    function worker() {
      if (i >= names.length) return Promise.resolve();
      var k = i++;
      return api.albumsByArtist(names[k]).then(function (l) {
        out[k] = l.filter(function (a) { return !skip[a.id]; })[0] || null;
      }, function () { out[k] = null; }).then(worker);
    }
    return Promise.all([worker(), worker(), worker()]).then(function () { return out.filter(Boolean); });
  }

  // discos com som parecido: {genres, sound, more} (nomes; ainda sem procurar no Spotify)
  function soundalike(a) {
    if (DEMO) return api.soundalike(a);
    var tr = S.tracks[a.id] ? Promise.resolve(S.tracks[a.id]) : api.album(a.id).then(function (l) { S.tracks[a.id] = l; return l; });
    return tr.then(function (l) { return Similar.album(a.id, mainArtist(a), l.map(function (t) { return t.name; })); });
  }
  // troca os nomes por álbuns do Spotify, mostrando aos poucos, na ordem
  function resolveAlbums(list, max, skip, alive, onPart) {
    if (DEMO) return Promise.resolve(list.slice(0, max));
    var out = [], i = 0, done = 0;
    function have() { return out.filter(Boolean).filter(function (x) { return !skip[x.id]; }); }
    function worker() {
      if (i >= list.length || !alive() || have().length >= max) return Promise.resolve();
      var k = i++;
      return api.findAlbum(list[k].artist, list[k].album).then(function (x) { out[k] = x; }, function () { out[k] = null; }).then(function () {
        if (++done % 4 === 0 && onPart && alive() && have().length) onPart(have().slice(0, max));
        return worker();
      });
    }
    return Promise.all([worker(), worker(), worker()]).then(function () { return have().slice(0, max); });
  }
  function genreName(g) { return g.charAt(0).toUpperCase() + g.slice(1); }

  function discoverHome() {
    showDiscover();
    var g = ++dc.gen, skip = {}, usedArt = {}, found = 0;
    function alive() { return g === dc.gen; }
    S.all.forEach(function (a) { skip[a.id] = 1; });
    // até 6 discos da estante (de artistas diferentes), até achar 3 com parecidos
    var picks = shuffle(S.all.slice()).filter(function (a) { var n = norm(mainArtist(a)); if (usedArt[n]) return false; usedArt[n] = 1; return true; }).slice(0, 6);
    $('dcTitle').textContent = 'Descobrir';
    $('dcBody').innerHTML = '<div class="msg dc-wait" id="dcWait">Procurando discos com o som dos seus…</div>' + secHtml('dcnew', 'Lançamentos');
    $('dcBody').scrollTop = 0;
    var p = Promise.resolve();
    picks.forEach(function (a, i) {
      p = p.then(function () {
        if (!alive() || found >= 3) return null;
        return soundalike(a).then(function (r) {
          if (!alive()) return null;
          return resolveAlbums(r.sound.concat(r.more), 10, skip, alive).then(function (l) {
            if (!alive() || l.length < 3) return;
            found++;
            l.forEach(function (x) { skip[x.id] = 1; });
            $('dcWait').insertAdjacentHTML('beforebegin', secHtml('dcs' + i, 'No som de ' + a.name + (r.genres.length ? '  ·  ' + r.genres.slice(0, 2).join(', ') : '')));
            fillSec('dcs' + i, l);
          });
        }).catch(noop);
      });
    });
    p.then(function () {
      var wait = $('dcWait');
      if (!alive() || !wait) return;
      if (found) wait.parentNode.removeChild(wait);
      else wait.textContent = S.all.length ? 'Não consegui achar discos parecidos agora. Tente mais tarde, ou abra um CD e toque em "Parecidos".' : 'Adicione CDs à estante para receber sugestões.';
    });
    api.newReleases().then(function (l) { if (alive()) fillSec('dcnew', l); },
      function (e) { if (alive()) fillSec('dcnew', [], errMsg(e)); });
  }

  function discoverSimilar(a, replace) {
    showDiscover(replace);
    var g = ++dc.gen, name = mainArtist(a), skip = {};
    function alive() { return g === dc.gen; }
    skip[a.id] = 1;
    $('dcTitle').textContent = 'Parecidos com ' + a.name;
    $('dcBody').innerHTML = secHtml('dcsim', 'Com o mesmo som');
    $('dcBody').scrollTop = 0;
    function byArtist() {
      // disco pouco conhecido, sem dados de gênero: usa os artistas mais próximos
      return similarNames(name).then(function (n) { return albumsFromArtists(n, 14, skip); }).then(function (l) {
        if (alive()) fillSec('dcsim', l, 'Este disco é raro: não achei parecidos com ele.');
      });
    }
    soundalike(a).then(function (r) {
      if (!alive()) return null;
      if (!r.sound.length && !r.more.length) return byArtist();
      // poucos parecidos pelo som: junta com os do mesmo gênero numa lista só
      if (r.sound.length < 5) r = { genres: r.genres, sound: [], more: r.sound.concat(r.more) };
      var two = r.sound.length > 0 && r.more.length > 0;
      if (r.genres.length) $('dcsim').querySelector('h3').textContent = (r.sound.length ? 'Com o mesmo som' : 'Mais do mesmo gênero') + '  ·  ' + r.genres.slice(0, 3).map(genreName).join(', ');
      return resolveAlbums(r.sound.length ? r.sound : r.more, 14, skip, alive, function (l) { fillSec('dcsim', l); }).then(function (l) {
        if (!alive()) return null;
        fillSec('dcsim', l, 'Não achei esses discos no Spotify.');
        l.forEach(function (x) { skip[x.id] = 1; });
        if (!two) return null;
        $('dcBody').insertAdjacentHTML('beforeend', secHtml('dcgen', 'Mais de ' + r.genres.slice(0, 2).map(genreName).join(' e ')));
        return resolveAlbums(r.more, 12, skip, alive).then(function (m) { if (alive()) fillSec('dcgen', m, 'Nada novo por aqui.'); });
      });
    }).catch(function () { if (alive()) fillSec('dcsim', [], 'Não consegui buscar parecidos agora. Tente mais tarde.'); });
  }

  function discoverSearch() {
    var q = $('dcFind').value.trim();
    if (!q) { $('dcFind').focus(); return; }
    $('dcFind').blur();
    var g = ++dc.gen;
    $('dcTitle').textContent = 'Busca';
    $('dcBody').innerHTML = secHtml('dcq', 'Resultados para "' + q + '"');
    api.search(q).then(function (l) { if (g === dc.gen) fillSec('dcq', l, 'Nada encontrado para "' + q + '".'); },
      function (e) { if (g === dc.gen) fillSec('dcq', [], errMsg(e)); });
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
    if (perf.fps) w.insertAdjacentHTML('beforeend', '<div class="msg">Fluidez do folhear: ' + perf.fps + ' quadros por segundo' + (GLR ? ' · resolução ' + Math.round(perf.q * 100) + '%' : ' · modo simples') + '</div>');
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
      if (S.ignorePop) { S.ignorePop = false; return; }
      if (!$('sheet').hidden) closeSheet();
      if (S.album) closeAlbum(true);
      else if (dc.open) closeDiscover(true);
    });
    $('bDisc').onclick = function () { discoverHome(); };
    $('bDcBack').onclick = function () { closeDiscover(); };
    $('bDcFind').onclick = discoverSearch;
    $('dcFind').onkeydown = function (e) { if (e.keyCode === 13) discoverSearch(); };
    $('dcBody').onclick = function (e) {
      var b = e.target.closest('.dc-al');
      if (b) openAlbum(dc.map[b.getAttribute('data-id')]);
    };
    $('bAlSimilar').onclick = function () {
      var a = S.album;
      if (!a) return;
      if (dc.open) { closeAlbum(); discoverSimilar(a); }
      else { closeAlbum(true); discoverSimilar(a, true); }
    };
    $('bAlAdd').onclick = function () {
      var a = S.album;
      if (!a) return;
      Store.addExtra(a);
      reloadAll();
      $('bAlAdd').hidden = true;
      $('bAlShelf').hidden = false;
      $('bAlRemove').hidden = false;
      toast('"' + a.name + '" entrou na estante');
    };
    $('vol').oninput = function () { setVol(+this.value); };
    $('bVol').onclick = function () {
      var d = playerDev(), v = d && d.volume_percent != null ? d.volume_percent : null;
      if (v === null) { setVol(50); return; }
      if (v > 0) { vol.prev = v; setVol(0); } else setVol(vol.prev || 40);
    };
    window.addEventListener('resize', function () { clearTimeout(layout.t); layout.t = setTimeout(layout, 120); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) pollPlayer(); });
    document.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT') return;
      if (!$('sheet').hidden) { if (e.keyCode === 27) closeSheet(); return; }
      if (S.album) { if (e.keyCode === 27 || e.keyCode === 8) closeAlbum(); return; }
      if (dc.open) { if (e.keyCode === 27) closeDiscover(); return; }
      if (e.keyCode === 37) setFocus(dest - 1);
      else if (e.keyCode === 39) setFocus(dest + 1);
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
