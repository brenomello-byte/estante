// Estante de CDs — interface. JavaScript compatível com Chromium 59 (sem ?. ?? nem spread de objeto).
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var DEMO = /[?&]demo\b/.test(location.search);
  var api = DEMO ? Demo.api : Api;
  var S = { all: [], view: [], focus: 0, filter: { t: 'all' }, q: '', player: null, playerAt: 0, album: null, tracks: {}, tags: {}, afterSheet: null };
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
    $('bFind').innerHTML = ICON('search') + 'Buscar na estante';
    $('bAdd').innerHTML = ICON('plus') + 'Adicionar álbum';
    $('bMenu').innerHTML = ICON('menu') + 'Ajustes';
    $('bPanel').innerHTML = ICON('grid');
    $('soBackIcon').innerHTML = ICON('back');
    $('bSoAlbum').innerHTML = ICON('disc') + 'Ver o álbum';
    $('bSoQueue').innerHTML = ICON('order') + 'Ver a fila misturada';
    $('bPanelX').innerHTML = ICON('x');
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
    $('bMood').innerHTML = ICON('sun') + 'Mood do dia';
    $('bMoPlay').innerHTML = ICON('play') + 'Tocar misturado';
    $('quBackIcon').innerHTML = ICON('back');
    $('bQuMix').innerHTML = ICON('refresh') + 'Misturar de novo';
    $('bTrPlay').innerHTML = ICON('play') + 'Tocar';
    $('bTrAll').innerHTML = ICON('refresh') + 'Trocar todos';
    $('bMoSwap').innerHTML = ICON('swap') + 'Trocar CDs';
    $('bOrder').innerHTML = ICON('order') + 'Organizar ordem';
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
    $('organize').hidden = true;
    org = null;
    stage = null;
    $('app').classList.remove('stage', 'done');
    $('queue').hidden = $('song').hidden = true;
    qu.open = so.open = false;
    $('bPanel').style.visibility = '';
    $('panel').hidden = true;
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
      S.tags = {};
      setTimeout(allTags, 800);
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
  // os CDs da estante com esses ids, nessa ordem
  function byIds(ids) {
    var by = {};
    S.all.forEach(function (a) { by[a.id] = a; });
    return ids.map(function (id) { return by[id]; }).filter(Boolean);
  }
  function applyFilter(keepId) {
    if (stage) return;
    var f = S.filter, list = S.all;
    if (f.t === 'shelf') {
      var sh = Store.shelves().filter(function (x) { return x.id === f.id; })[0];
      if (!sh) { S.filter = { t: 'all' }; return applyFilter(keepId); }
      list = byIds(sh.ids);
    } else if (f.t === 'mood') {
      var mo = Store.moment();
      list = mo ? byIds(mo.ids) : [];
      if (!list.length) { S.filter = { t: 'all' }; return applyFilter(keepId); }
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
    var mo = Store.moment(), md = mo && Moods.get(mo.m);
    if (md) h += chip('mood', md.name, f.t === 'mood').replace('>', '><span class="dot" style="background:' + md.c + '"></span>');
    h += chip('artist', f.t === 'artist' ? f.name : 'Por artista', f.t === 'artist');
    Store.shelves().forEach(function (s) { h += chip('shelf:' + s.id, s.name, f.t === 'shelf' && f.id === s.id); });
    h += '<button class="chip add" data-k="new">' + ICON('plus') + 'Prateleira</button>';
    $('chips').innerHTML = h;
    $('fiMood').hidden = f.t !== 'mood';
    $('bOrder').disabled = S.view.length < 2;
    // na tela, só aparece o que está filtrando (e um toque volta a mostrar tudo)
    var sv = f.t === 'shelf' && Store.shelves().filter(function (s) { return s.id === f.id; })[0];
    var label = f.t === 'mood' && md ? md.name : f.t === 'artist' ? f.name : sv ? sv.name : '';
    $('bView').hidden = !label;
    $('bView').innerHTML = '<span class="nm">' + esc(label) + '</span>' + ICON('x');
  }

  function onChip(k) {
    if (k === 'all') { S.filter = { t: 'all' }; applyFilter(); }
    else if (k === 'mood') showMoment();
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
    CH = Math.round(Math.min(h * 0.94, w * 0.42));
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
      if (gap && i === gap.i) continue;
      var t = target(i - pos - (gap && i > gap.i ? gap.k * gap.k * (3 - 2 * gap.k) : 0));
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
    if (empty.hidden !== (n > 0 || !!stage)) empty.hidden = n > 0 || !!stage;
    if (!n && !stage) {
      empty.textContent = S.q ? 'Nenhum CD encontrado para "' + S.q + '".'
        : S.filter.t === 'shelf' ? 'Esta prateleira está vazia. Abra um CD e toque em "Prateleiras" para guardá-lo aqui.'
        : S.libErr && !S.all.length ? S.libErr
        : 'Sua estante está vazia. Abra as opções, no canto de baixo, e toque em "Adicionar álbum".';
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
    dt = Math.min(auto || gap ? 120 : 64, Math.max(1, dt)) / 1000;
    if (gap || auto) {
      if (gap) gapStep(dt); else autoStep(dt);
      draw();
      if (!raf) raf = requestAnimationFrame(frame);
      return;
    }
    if (drag && drag.moved) {
      // segue o dedo; o pequeno filtro tira o tremor do toque
      var lag = drag.want - pos, still = Math.abs(lag) < 0.0005;
      pos += lag * (1 - Math.exp(-dt * 60));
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
    if (!S.view.length || auto || gap) return;
    dest = clampPos(Math.round(i));
    soft = false;
    setMoving(true);
    kick();
  }

  function renderFocus() {
    var a = S.view[S.focus];
    $('fTitle').textContent = a ? a.name : '';
    $('fMeta').textContent = a ? [a.artist, a.year].filter(Boolean).join('  ·  ') : '';
  }

  // arrastar / tocar na caixa
  var drag = null;
  crate.addEventListener('pointerdown', function (e) {
    if (!S.view.length || drag || auto || gap || (stage && stage.busy)) return;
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
      if (hit && !stage && hit.i === S.focus && Math.abs(pos - hit.i) < 0.3) { setFocus(hit.i); openAlbum(S.view[hit.i]); }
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
      // logo depois de avançar, o Spotify ainda pode contar o ponto antigo: vale o que a pessoa escolheu
      if (Date.now() < so.hold && st && st.item && st.item.uri === so.uri && S.player && S.player.item) st.progress_ms = curMs();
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
    $('lcd').style.visibility = it ? '' : 'hidden'; // nada tocando: nada na tela
    var mini = '';
    if (!it) {
      $('lcdText').innerHTML = '';
    } else {
      $('lcdText').innerHTML = '<b>' + esc(it.name) + '</b><i>' + esc((it.artists || []).map(function (x) { return x.name; }).join(', ')) + '</i>';
      var imgs = (it.album && it.album.images) || [];
      mini = imgs.length ? imgs[imgs.length - 1].url : '';
      tick();
    }
    if (mini !== lastMini) { md.style.backgroundImage = mini ? 'url("' + mini + '")' : ''; lastMini = mini; }
    var dev = (st && st.device) || Store.device();
    $('devName').textContent = dev ? dev.name : 'Escolher aparelho';
    $('devIcon').innerHTML = ICON(devIcon(dev && dev.type));
    syncAlbum();
    syncQueue();
    syncSong();
    renderVol();
  }
  function curMs() { var st = S.player; return st.progress_ms + (st.is_playing ? Date.now() - S.playerAt : 0); }
  function tick() {
    var st = S.player, it = st && st.item;
    if (!it) return;
    var p = curMs();
    paintPos();
    if (p >= it.duration_ms && st.is_playing && !tick.wait) { tick.wait = true; setTimeout(function () { tick.wait = false; }, 3000); pollSoon(); }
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
    syncBar();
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
    syncBar();
    $('alDiscFace').classList.remove('spin');
    if (!fromPop && history.state && history.state.al) { S.ignorePop = true; history.back(); }
  }
  function layoutAlbum() { layoutArt($('alArt')); }
  function layoutArt(art) {
    var h = art.clientHeight, w = art.clientWidth;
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
  // a mesma música pode ter outro código no Spotify do Brasil; "linked_from" é o original
  function isCur(u) { var it = S.player && S.player.item; return !!it && (it.uri === u || !!(it.linked_from && it.linked_from.uri === u)); }
  // o álbum da música que está tocando, esteja ele na estante ou não
  function playingAlbum() {
    var it = S.player && S.player.item, al = it && it.album;
    if (!al || !al.id) return null;
    var b = Api.mapAlbum(al), ctx = S.player.context && S.player.context.uri;
    function k(x) { return norm(mainArtist(x) + '|' + x.name); }
    return S.all.filter(function (x) { return x.id === b.id || (ctx && x.uri === ctx); })[0] ||
      S.all.filter(function (x) { return k(x) === k(b); })[0] || b;
  }
  function renderTracks(a) {
    var h = '';
    (S.tracks[a.id] || []).forEach(function (t, i) {
      h += '<button class="trk' + (isCur(t.uri) ? ' on' : '') + '" data-i="' + i + '" data-u="' + esc(t.uri) + '">' +
        '<span class="n mono">' + pad2(t.n) + '</span><span class="nm">' + esc(t.name) + '</span><span class="d mono">' + mmss(t.ms) + '</span></button>';
    });
    $('alTracks').innerHTML = h || '<div class="msg">Sem faixas.</div>';
  }
  function syncAlbum() {
    var a = S.album;
    if (!a) return;
    var p = playingAlbum(), mine = !!p && p.id === a.id;
    $('alDiscFace').classList.toggle('spin', mine && S.player.is_playing);
    Array.prototype.forEach.call($('alTracks').children, function (b) {
      if (b.classList.contains('trk')) b.classList.toggle('on', isCur(b.getAttribute('data-u')));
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

  // ---------- mood do dia ----------
  function tagsOf(id) { return S.tags[id] || null; }
  var tagP = {}; // pedidos em andamento
  function loadTags(a) {
    if (tagsOf(a.id)) return Promise.resolve();
    if (tagP[a.id]) return tagP[a.id];
    var c = DEMO ? null : Similar.tagsCached(a.id);
    if (c) { S.tags[a.id] = c; return Promise.resolve(); }
    var p = DEMO ? api.tags(a.id) : (S.tracks[a.id] ? Promise.resolve(S.tracks[a.id]) : api.album(a.id)).then(function (l) {
      return Similar.tags(a.id, mainArtist(a), l.map(function (t) { return t.name; }));
    });
    // sem resposta: segue sem ele e tenta de novo na próxima atualização da biblioteca
    return (tagP[a.id] = p.then(function (v) { S.tags[a.id] = v; }, function () { S.tags[a.id] = {}; }).then(function () { delete tagP[a.id]; }));
  }
  // descobre o clima de todos os CDs em segundo plano, para o mood abrir na hora.
  // O resultado fica guardado no tablet; nas próximas vezes não precisa perguntar de novo.
  function allTags() {
    var l = S.all.filter(function (a) { return !tagsOf(a.id); }), i = 0;
    function worker() {
      if (i >= l.length) return Promise.resolve();
      var slow = i >= 40;
      return loadTags(l[i++]).then(function () { return slow ? wait(1500) : null; }).then(worker);
    }
    return Promise.all([worker(), worker(), worker(), worker()]);
  }

  var moOut = {}; // CDs já recusados neste mood, para não voltarem logo
  function showMoment() {
    S.filter = { t: 'mood' };
    var mo = Store.moment();
    applyFilter(mo && mo.ids[1]); // começa com o do meio na frente
  }
  function openMoods() {
    if (!S.all.length) { toast('Adicione CDs à estante primeiro.'); return; }
    allTags(); // já vai adiantando enquanto a pessoa escolhe
    if (GLR) S.all.slice(0, 30).forEach(function (a) { GLR.preload(a); });
    var mo = Store.moment();
    var w = el('<div class="mo-grid">' + Moods.list.map(function (m) {
      return '<button class="mo' + (mo && mo.m === m.k ? ' on' : '') + '" data-m="' + m.k + '" style="background:' + m.c + '">' + ICON(m.icon) + '<b>' + m.name + '</b><i>' + m.sub + '</i></button>';
    }).join('') + '</div>');
    w.onclick = function (e) {
      var b = e.target.closest('.mo');
      if (b) { closeSheet(); openStage(b.getAttribute('data-m')); }
    };
    openSheet('Qual é o seu mood hoje?', w, true);
  }

  // ---------- a escolha, folheando ----------
  // A caixa folheia sozinha, para num CD, e ele sai voando para a bandeja (3 lugares).
  // stage: { m: mood, ids: [3 CDs], busy }
  var stage = null, auto = null, gap = null;
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // folheia sozinha, do CD que está na frente direto até o CD "to"
  function glide(to) {
    var d = Math.abs(to - pos), legs = [{ a: pos, b: to, ms: 380 + 85 * Math.min(d, 12) }];
    return new Promise(function (ok) {
      auto = { legs: legs, t: 0, to: to, ok: ok };
      vel = 0;
      setMoving(true);
      kick();
    });
  }
  function autoStep(dt) {
    var g = auto.legs[0], last = auto.legs.length === 1, u;
    auto.t += dt * 1000;
    u = Math.min(1, auto.t / g.ms);
    if (last) u = 1 - Math.pow(1 - u, 1.5); // chega macio no CD escolhido
    u = u * u * (3 - 2 * u);
    var d = Math.abs(g.b - g.a), s = g.b < g.a ? -1 : 1, v;
    if (d > 22) { v = u * 22; pos = v < 11 ? g.a + s * v : g.b - s * (22 - v); } // estante grande: corta caminho no meio
    else pos = g.a + s * d * u;
    if (auto.t < g.ms) return;
    auto.t = 0;
    auto.legs.shift();
    if (auto.legs.length) return;
    var ok = auto.ok;
    pos = dest = auto.to;
    auto = null;
    setMoving(false);
    ok();
  }
  // o CD saiu da caixa: os da direita deslizam e fecham o espaço
  function gapStep(dt) {
    gap.k = Math.min(1, gap.k + dt / 0.28);
    if (gap.k < 1) return;
    var ok = gap.ok;
    S.view.splice(gap.i, 1);
    gap = null;
    if (!GLR) resetCrate();
    dest = clampPos(Math.round(pos));
    ok();
  }
  function closeGap(i) { return new Promise(function (ok) { gap = { i: i, k: 0, ok: ok }; kick(); }); }

  function coverImg(a) { var im = new Image(); if (!/^data:/.test(a.img)) im.crossOrigin = 'anonymous'; im.src = a.img || ''; im.alt = ''; return im; }
  // voo da caixinha entre a caixa e um lugar da bandeja
  function fly(a, slot, back) {
    var c = crate.getBoundingClientRect(), s = slot.getBoundingClientRect(), f = document.createElement('div');
    var k = CW / s.width, x = c.left + CX - CW / 2 - s.left, y = c.top + c.height - 4 - CH - s.top;
    var big = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) scale(' + k.toFixed(3) + ')';
    f.className = 'dc-cv fly';
    f.style.left = s.left + 'px';
    f.style.top = s.top + 'px';
    f.appendChild(coverImg(a));
    f.style.transform = back ? 'none' : big;
    document.body.appendChild(f);
    void f.offsetWidth;
    f.style.transform = back ? 'translate(' + (x * 0.8).toFixed(1) + 'px,' + (y * 0.8).toFixed(1) + 'px) scale(' + (k * 0.8).toFixed(3) + ')' : 'none';
    if (back) f.style.opacity = 0;
    return wait(440).then(function () { return f; });
  }
  function slotEl(i) { return $('trSlots').children[i]; }
  function fillSlot(i, a) {
    var b = slotEl(i), cv = b.querySelector('.dc-cv');
    b.className = 'tr-s' + (a ? ' full' : '');
    cv.innerHTML = a ? '<span class="sw">' + ICON('swap') + '</span>' : '<span class="no">' + (i + 1) + '</span>';
    if (a) cv.insertBefore(coverImg(a), cv.firstChild);
    b.querySelector('.t').textContent = a ? a.name : '';
    b.querySelector('.a').textContent = a ? a.artist : '';
  }
  // bandeja grande (os 3 escolhidos) ou pequena (enquanto a caixa folheia); os CDs crescem e encolhem no caminho
  function bigTray(on, still) {
    var app = $('app');
    if (app.classList.contains('done') === on) return Promise.resolve();
    var cv = Array.prototype.slice.call($('trSlots').querySelectorAll('.dc-cv')), r = cv.map(function (c) { return c.getBoundingClientRect(); });
    app.classList.toggle('done', on);
    layout();
    if (still) return Promise.resolve();
    cv.forEach(function (c, i) {
      var n = c.getBoundingClientRect();
      c.style.transition = 'none';
      c.style.transformOrigin = '0 0';
      c.style.transform = 'translate(' + (r[i].left - n.left).toFixed(1) + 'px,' + (r[i].top - n.top).toFixed(1) + 'px) scale(' + (r[i].width / n.width).toFixed(3) + ')';
    });
    void app.offsetWidth;
    cv.forEach(function (c) { c.style.transition = 'transform .4s cubic-bezier(.3,.1,.2,1)'; c.style.transform = 'none'; });
    return wait(420).then(function () { cv.forEach(function (c) { c.style.transition = c.style.transform = ''; }); });
  }
  function trayText(t) { $('trHint').textContent = t; }

  // folheia até o CD, puxa e põe no lugar "i" da bandeja
  function pull(st, i, a) {
    var at = S.view.indexOf(a);
    if (GLR) for (var j = Math.max(0, at - 5); j <= Math.min(S.view.length - 1, at + 5); j++) GLR.preload(S.view[j]);
    coverImg(a); // deixa a capa pronta para o voo
    return glide(at).then(function () { return wait(120); }).then(function () {
      if (stage !== st) return null;
      var landed = fly(a, slotEl(i).querySelector('.dc-cv')).then(function (f) {
        if (stage === st) fillSlot(i, a);
        setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 60);
      });
      st.landed = landed;
      return closeGap(at);
    });
  }
  function pullAll(st, slots) {
    var p = Promise.resolve();
    st.busy = true;
    $('tray').classList.add('busy');
    slots.forEach(function (i) {
      p = p.then(function () { return stage === st ? pull(st, i, byIds([st.ids[i]])[0]) : null; });
    });
    return p.then(function () { return st.landed; }).then(function () {
      if (stage !== st) return;
      st.busy = false;
      $('tray').classList.remove('busy');
      trayText('Não é esse? Toque no CD para trocar.');
      bigTray(true);
    });
  }
  // a caixa sem os CDs que já estão na bandeja
  function stageView(out) {
    S.view = S.all.filter(function (a) { return out.indexOf(a.id) < 0; });
    resetCrate();
    pos = dest = clampPos(Math.round(pos));
    vel = 0;
  }

  // põe os CDs na ordem da caixa, para ela folhear num sentido só, sem ir e voltar.
  // Se há escolhidos dos dois lados do CD da frente, começa um pouco antes do primeiro.
  function route(ids) {
    var at = {}, p = Math.round(pos);
    S.view.forEach(function (x, i) { at[x.id] = i; });
    ids.sort(function (x, y) { return at[x] - at[y]; });
    var lo = at[ids[0]], hi = at[ids[ids.length - 1]];
    if (hi <= p - 3) ids.reverse();
    else if (lo < p + 3) { pos = dest = Math.max(0, lo - 6); vel = 0; }
    return ids;
  }

  // ready: abre com os CDs de antes já na bandeja, sem escolher de novo
  function openStage(k, ready) {
    var md = Moods.get(k), fresh = !stage, mo = Store.moment(), st = { m: k, ids: [], busy: true };
    var keep = S.view[S.focus];
    endAuto();
    stage = st;
    moOut = {};
    if (S.q) { S.q = ''; $('find').value = ''; $('findbar').hidden = true; }
    $('app').classList.add('stage');
    $('bTrPlay').disabled = !ready;
    $('trMood').innerHTML = '<span class="dot" style="background:' + md.c + '"></span>' + md.name;
    for (var i = 0; i < 3; i++) fillSlot(i, null);
    if (fresh) history.pushState({ mood: 1 }, '');
    $('app').classList.toggle('done', !!ready);
    layout();
    if (ready) {
      st.ids = byIds(mo.ids).map(function (a) { return a.id; });
      st.busy = false;
      $('tray').classList.remove('busy');
      stageView(st.ids);
      byIds(st.ids).forEach(function (a, i) { fillSlot(i, a); });
      trayText('Toque num CD para trocar.');
      draw();
      return;
    }
    S.view = S.all.slice();
    resetCrate();
    pos = dest = Math.max(0, S.view.indexOf(keep));
    vel = 0;
    $('tray').classList.add('busy');
    trayText('Procurando na sua estante…');
    draw();
    // já sabe o clima de quase todos? escolhe na hora. Senão espera um instante, com a caixa parada.
    var t0 = Date.now();
    function known() { return S.all.filter(function (a) { return tagsOf(a.id); }).length >= S.all.length * 0.8; }
    allTags();
    (function go() {
      if (stage !== st) return;
      if (!known() && Date.now() - t0 < 1500) { setTimeout(go, 60); return; }
      st.ids = route(Moods.pick(S.all, tagsOf, k, 3, {}).map(function (a) { return a.id; }));
      Store.setMoment({ m: k, ids: st.ids });
      $('bTrPlay').disabled = false;
      draw();
      pullAll(st, st.ids.map(function (x, i) { return i; }));
    })();
  }
  // troca os CDs dos lugares "at": voltam para a caixa, e ela folheia de novo
  function swapCds(at) {
    var st = stage;
    if (!st || st.busy) return;
    if (S.all.length <= st.ids.length) { toast('Sua estante só tem esses CDs.'); return; }
    var old = at.map(function (i) { return st.ids[i]; }), keep = byIds(st.ids).filter(function (a) { return old.indexOf(a.id) < 0; });
    old.forEach(function (id) { moOut[id] = 1; });
    function choose(from) {
      var skip = {}, id;
      st.ids.forEach(function (x) { skip[x] = 1; });
      for (id in moOut) skip[id] = 1;
      return Moods.pick(from, tagsOf, st.m, at.length, skip, keep);
    }
    // primeiro os que combinam e ainda não apareceram; depois, recomeça por eles; só então o resto
    var fit = Moods.good(S.all, tagsOf, st.m), n = at.length, got = choose(fit);
    if (got.length < n && fit.length >= n + 3) { moOut = {}; got = choose(fit); }
    if (got.length < n) got = choose(S.all);
    if (got.length < n) { moOut = {}; got = choose(S.all); }
    at = at.slice(0, got.length);
    if (!at.length) { toast('Sua estante não tem outro CD para trocar.'); return; }
    st.busy = true;
    $('tray').classList.add('busy');
    trayText('Procurando outro…');
    if (n > 1) { // a caixa está escondida atrás dos CDs grandes: acerta o ponto de partida agora
      var order = route(got.map(function (a) { return a.id; }));
      got = byIds(order);
    }
    // encolhe a bandeja, devolve os CDs para a caixa e folheia de novo
    bigTray(false).then(function () {
      if (stage !== st) return null;
      at.forEach(function (i, j) {
        var a = byIds([st.ids[i]])[0];
        fly(a, slotEl(i).querySelector('.dc-cv'), true).then(function (f) { if (f.parentNode) f.parentNode.removeChild(f); });
        fillSlot(i, null);
        st.ids[i] = got[j].id;
      });
      Store.setMoment({ m: st.m, ids: st.ids });
      return wait(200);
    }).then(function () {
      if (stage !== st) return;
      // os CDs devolvidos voltam para o lugar deles, sem mexer no que está na tela
      var cur = S.view[Math.round(pos)], inTray = st.ids.filter(function (id, i) { return at.indexOf(i) < 0; });
      S.view = S.all.filter(function (a) { return inTray.indexOf(a.id) < 0; });
      resetCrate();
      pos = dest = Math.max(0, S.view.indexOf(cur));
      pullAll(st, at);
    });
  }
  function endAuto() {
    auto = null;
    gap = null;
    setMoving(false);
    Array.prototype.forEach.call(document.querySelectorAll('.fly'), function (f) { f.parentNode.removeChild(f); });
  }
  function closeStage(fromPop) {
    if (!stage) return;
    stage = null;
    endAuto();
    $('app').classList.remove('stage', 'done');
    layout();
    if (Store.moment()) showMoment(); else applyFilter(); // a prateleira do momento fica na frente
    if (!fromPop && history.state && history.state.mood) { S.ignorePop = true; history.back(); }
  }

  // mistura as músicas dos CDs: sorteia a ordem e evita duas seguidas do mesmo CD
  function mixTracks(lists) {
    lists = lists.map(function (l) { return shuffle(l.slice()); });
    var out = [], prev = -1;
    for (;;) {
      var left = 0, other = 0;
      lists.forEach(function (l, i) { left += l.length; if (i !== prev) other += l.length; });
      if (!left) return out;
      var r = Math.random() * (other || left), pick = prev;
      if (other) for (var i = 0; i < lists.length; i++) {
        if (i === prev) continue;
        r -= lists[i].length; // CD com mais músicas sobrando tem mais chance: espalha por igual
        if (r < 0) { pick = i; break; }
      }
      // um CD com mais da metade do que falta precisa sair já, senão sobra sozinho no fim
      lists.forEach(function (l, i) { if (i !== prev && l.length * 2 > left) pick = i; });
      out.push(lists[pick].pop());
      prev = pick;
    }
  }
  function playMoment() {
    var mo = Store.moment(), l = mo ? byIds(mo.ids) : [];
    if (!l.length) return;
    if (!devId()) { openDevices(playMoment, 'Escolha onde o som vai sair.'); return; }
    toast(l.length > 1 ? 'Misturando as músicas dos ' + l.length + ' CDs…' : 'Colocando o CD para tocar…', 2500);
    Promise.all(l.map(function (a) {
      return S.tracks[a.id] || api.album(a.id).then(function (t) { S.tracks[a.id] = t; return t; });
    })).then(function (t) {
      var list = mixTracks(t.map(function (x, i) {
        return x.map(function (y) { return { name: y.name, ms: y.ms, uri: y.uri, al: l[i].id }; });
      })).slice(0, 300);
      Store.setMix({ m: mo.m, list: list });
      playMix(0);
      openQueue();
    }, function (e) { handleErr(e, playMoment); });
  }

  // ---------- fila misturada ----------
  var qu = { open: false, i: 0, until: 0 };
  // toca a fila a partir da música "i"
  function playMix(i) {
    var mix = Store.mix(), retry = function () { playMix(i); };
    if (!mix) return;
    if (!devId()) { openDevices(retry, 'Escolha onde o som vai sair.'); return; }
    qu.i = i;
    qu.until = Date.now() + 5000; // o Spotify leva um instante para contar o que está tocando
    syncQueue();
    // a fila já vem misturada: com o "aleatório" do Spotify ligado, a ordem não bateria com a da tela
    var off = S.player && S.player.shuffle_state ? api.shuffle(false).catch(noop) : Promise.resolve();
    qu.sh = false;
    cmd(off.then(function () { return api.playTracks(devId(), mix.list.map(function (t) { return t.uri; }), i); }), retry);
  }
  // posição da música atual na fila, ou -1 se o que toca agora não é a fila misturada
  function mixAt() {
    var mix = Store.mix(), st = S.player, it = st && st.item;
    if (!mix || !it || (st.context && /:(album|playlist|artist|show):/.test(st.context.uri || ''))) return -1;
    var from = it.linked_from && it.linked_from.uri;
    function same(t) { return t.uri === it.uri || t.uri === from; }
    if (mix.list[qu.i] && same(mix.list[qu.i])) return qu.i;
    for (var i = 0; i < mix.list.length; i++) if (same(mix.list[i])) return i;
    return -1;
  }
  function openQueue(push) {
    var mix = Store.mix(), md = mix && Moods.get(mix.m), by = {};
    if (!mix) return;
    S.all.forEach(function (a) { by[a.id] = a; });
    qu.by = by;
    qu.cover = '';
    $('quTitle').textContent = 'Fila misturada' + (md ? ': ' + md.name : '');
    $('quList').innerHTML = mix.list.map(function (t, i) {
      var a = by[t.al] || {};
      return '<button class="trk qt" data-i="' + i + '"><span class="n mono">' + pad2(i + 1) + '</span><img loading="lazy" alt="" src="' + esc(a.sm || a.img || '') + '">' +
        '<span class="nm">' + esc(t.name) + '<i>' + esc([a.artist, a.name].filter(Boolean).join(' · ')) + '</i></span><span class="d mono">' + mmss(t.ms) + '</span></button>';
    }).join('');
    $('queue').hidden = false;
    layoutArt($('quArt'));
    if (!qu.open) {
      qu.open = true;
      // vindo da tela do mood, a fila toma o lugar dela no botão "voltar"
      if (history.state && push !== true) history.replaceState({ q: 1 }, ''); else history.pushState({ q: 1 }, '');
    }
    syncBar();
    syncQueue(true);
  }
  function closeQueue(fromPop) {
    if (!qu.open) return;
    qu.open = false;
    $('queue').hidden = true;
    syncBar();
    $('quFace').classList.remove('spin');
    if (!fromPop && history.state && history.state.q) { S.ignorePop = true; history.back(); }
  }
  function syncQueue(jump) {
    var i = mixAt();
    if (i >= 0 && Date.now() > qu.until - 3500) qu.i = i;
    if (i >= 0 && S.player.shuffle_state && !qu.sh) { qu.sh = true; api.shuffle(false).catch(noop); }
    if (!qu.open) return;
    var mix = Store.mix(), t = mix && mix.list[qu.i], a = t && qu.by[t.al], box = $('quList'), row = box.children[qu.i];
    var live = i >= 0 || Date.now() < qu.until;
    Array.prototype.forEach.call(box.querySelectorAll('.on'), function (b) { if (b !== row || !live) b.classList.remove('on'); });
    if (row && live && !row.classList.contains('on')) { row.classList.add('on'); jump = true; }
    if (row && jump) box.scrollTop = Math.max(0, row.offsetTop - box.offsetTop - box.clientHeight / 3);
    if (a && qu.cover !== a.id) {
      qu.cover = a.id;
      $('quCov').src = a.big || a.img;
      $('quFace').style.backgroundImage = 'url("' + (a.big || a.img) + '")';
    }
    $('quFace').classList.toggle('spin', i >= 0 && S.player.is_playing);
  }

  // ---------- tela da música ----------
  var so = { open: false, drag: false, hold: 0, uri: '', cover: '' };
  // o botão de opções é da estante: some quando há outra tela por cima
  function syncBar() { $('bPanel').style.visibility = S.album || qu.open || so.open ? 'hidden' : ''; }
  function openSong() {
    if (so.open || !S.player || !S.player.item) return;
    so.open = true;
    so.drag = false;
    $('song').hidden = false;
    layoutArt($('soArt'));
    syncBar();
    history.pushState({ so: 1 }, '');
    syncSong();
    pollPlayer();
  }
  function closeSong(fromPop) {
    if (!so.open) return;
    so.open = false;
    $('song').hidden = true;
    $('soFace').classList.remove('spin');
    syncBar();
    if (!fromPop && history.state && history.state.so) { S.ignorePop = true; history.back(); }
  }
  // sai da música (e do que estava embaixo dela) e abre outra tela no lugar
  function songTo(fn) {
    var n = 1 + (S.album ? 1 : 0) + (qu.open ? 1 : 0);
    closeSong(true); closeAlbum(true); closeQueue(true);
    S.ignorePop = true;
    S.afterPop = fn;
    history.go(-n);
  }
  function syncSong() {
    var it = S.player && S.player.item;
    if (it && it.uri !== so.uri) { so.uri = it.uri; so.drag = false; so.hold = 0; }
    if (!so.open) return;
    $('soFace').classList.toggle('spin', !!(it && S.player.is_playing));
    $('soPos').disabled = !it;
    if (!it) return;
    var al = it.album, im = ((al && al.images) || []).slice().sort(function (x, y) { return (y.width || 0) - (x.width || 0); })[0], url = im ? im.url : '';
    $('soTitle').textContent = it.name;
    $('soMeta').textContent = [(it.artists || []).map(function (x) { return x.name; }).join(', '), al && al.name].filter(Boolean).join('  ·  ');
    if (url !== so.cover) { so.cover = url; $('soCov').src = url; $('soFace').style.backgroundImage = url ? 'url("' + url + '")' : ''; }
    $('bSoAlbum').hidden = !(al && al.id);
    $('bSoQueue').hidden = mixAt() < 0;
    $('soPos').max = it.duration_ms;
    $('soEnd').textContent = mmss(it.duration_ms);
    paintPos();
  }
  function paintPos(to) {
    var it = S.player && S.player.item;
    if (!so.open || !it || (so.drag && to === undefined)) return;
    var p = Math.max(0, Math.min(it.duration_ms, to === undefined ? curMs() : to)), r = $('soPos');
    if (to === undefined) r.value = p;
    r.style.setProperty('--v', (p / it.duration_ms * 100).toFixed(2) + '%');
    $('soNow').textContent = mmss(p);
  }
  function seekTo(ms) {
    var st = S.player, it = st && st.item;
    so.drag = false;
    if (!it) return;
    ms = Math.round(Math.max(0, Math.min(it.duration_ms - 1000, ms)));
    var before = curMs(), at = Date.now();
    st.progress_ms = ms; S.playerAt = at; so.hold = at + 3000;
    paintPos();
    api.seek(ms, st.device && st.device.id).then(pollSoon, function (e) {
      so.hold = 0;
      if (S.player && S.player.item && S.player.item.uri === it.uri) { S.player.progress_ms = before + (S.player.is_playing ? Date.now() - at : 0); S.playerAt = Date.now(); paintPos(); }
      if (e && e.status === 403) toast('Este aparelho não deixou mudar o ponto da música.');
      else handleErr(e, function () { seekTo(ms); });
    });
  }

  // ---------- organizar a ordem dos CDs ----------
  // Cada CD tem um lugar na grade, calculado pela posição; arrastar só muda os números,
  // e os outros deslizam para abrir espaço.
  var org = null, ORHINT = 'Segure um CD e arraste para o lugar que quiser.';
  function openOrganize() {
    var f = S.filter, l = S.view.slice();
    if (l.length < 2) return;
    var md = f.t === 'mood' && Moods.get(Store.moment().m), sh = f.t === 'shelf' && Store.shelves().filter(function (x) { return x.id === f.id; })[0];
    $('orTitle').textContent = 'Organizar' + (md ? ': ' + md.name : sh ? ': ' + sh.name : f.t === 'artist' ? ': ' + f.name : ' a estante');
    $('orHint').textContent = ORHINT;
    $('orSel').hidden = true;
    var g = $('orGrid');
    g.innerHTML = '';
    org = { list: l.map(function (a) {
      var e = el('<img alt="" loading="lazy" draggable="false"><div class="t">' + esc(a.name) + '</div><div class="a">' + esc(a.artist) + '</div>');
      e.className = 'or-it';
      e.firstChild.src = a.img || '';
      g.appendChild(e);
      return { a: a, e: e };
    }), sel: null, d: null };
    $('organize').hidden = false;
    $('orBody').scrollTop = 0;
    layoutOrg();
    history.pushState({ org: 1 }, '');
  }
  function closeOrganize(save, fromPop) {
    if (!org) return;
    var ids = org.list.map(function (x) { return x.a.id; }), f = S.filter, cur = S.view[S.focus];
    if (org.d) { cancelAnimationFrame(org.d.raf); clearTimeout(org.d.hold); }
    org = null;
    $('organize').hidden = true;
    $('orGrid').innerHTML = '';
    if (save) {
      var inView = {}, i = 0;
      ids.forEach(function (id) { inView[id] = 1; });
      // quem não está na tela (busca, artista) fica onde estava
      var merge = function (full) { return full.map(function (id) { return inView[id] ? ids[i++] : id; }); };
      if (f.t === 'mood') { var mo = Store.moment(); mo.ids = merge(mo.ids); Store.setMoment(mo); }
      else if (f.t === 'shelf') Store.setShelfOrder(f.id, merge(Store.shelves().filter(function (x) { return x.id === f.id; })[0].ids));
      else { Store.setOrder(merge(S.all.map(function (a) { return a.id; }))); S.all = Store.all(); }
      applyFilter(cur && cur.id);
      toast('Ordem salva', 1800);
    }
    if (!fromPop && history.state && history.state.org) { S.ignorePop = true; history.back(); }
  }
  function layoutOrg() {
    if (!org) return;
    var w = $('orGrid').clientWidth, n = Math.max(3, Math.floor(w / 150));
    org.n = n;
    org.w = Math.floor(w / n);
    org.h = org.w + 48;
    $('orGrid').style.height = Math.ceil(org.list.length / n) * org.h + 'px';
    org.list.forEach(function (x) { x.e.style.width = org.w + 'px'; });
    placeOrg();
  }
  function placeOrg() {
    org.list.forEach(function (x, i) {
      if (org.d && org.d.on && org.d.it === x) return;
      var t = 'translate(' + (i % org.n) * org.w + 'px,' + Math.floor(i / org.n) * org.h + 'px)';
      if (x.t !== t) { x.t = t; x.e.style.transform = t; }
    });
  }
  function selOrg(x) {
    if (org.sel) org.sel.e.classList.remove('sel');
    org.sel = x;
    if (x) x.e.classList.add('sel');
    $('orSel').hidden = !x;
    $('orHint').textContent = x ? x.a.name : ORHINT;
  }
  function moveOrg(x, to) {
    var i = org.list.indexOf(x);
    if (i === to) return;
    org.list.splice(i, 1);
    org.list.splice(to, 0, x);
    placeOrg();
  }
  function sortOrg(fn) {
    selOrg(null);
    org.list.sort(fn);
    placeOrg();
  }
  function bindOrganize() {
    var body = $('orBody'), grid = $('orGrid');
    function lift() {
      var d = org && org.d;
      if (!d || d.on) return;
      selOrg(null);
      d.on = true;
      var i = org.list.indexOf(d.it), r = grid.getBoundingClientRect();
      d.gx = d.x - r.left - (i % org.n) * org.w;
      d.gy = d.y - r.top - Math.floor(i / org.n) * org.h;
      d.it.e.classList.add('lift');
      loop();
    }
    function loop() {
      var d = org && org.d;
      if (!d || !d.on) return;
      // perto da borda, a lista rola sozinha
      var b = body.getBoundingClientRect(), up = b.top + 60 - d.y, dn = d.y - (b.bottom - 60);
      if (up > 0) body.scrollTop -= Math.min(16, up / 4); else if (dn > 0) body.scrollTop += Math.min(16, dn / 4);
      step(d);
      d.raf = requestAnimationFrame(loop);
    }
    function step(d) {
      var r = grid.getBoundingClientRect(), x = d.x - r.left - d.gx, y = d.y - r.top - d.gy;
      d.it.e.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) scale(1.07)';
      var c = Math.max(0, Math.min(org.n - 1, Math.round(x / org.w))), l = Math.max(0, Math.round(y / org.h));
      moveOrg(d.it, Math.min(org.list.length - 1, l * org.n + c));
    }
    function drop(tap) {
      var d = org && org.d;
      if (!d) return;
      clearTimeout(d.hold);
      cancelAnimationFrame(d.raf);
      if (d.on) step(d); // usa a posição exata de onde o dedo soltou
      org.d = null;
      if (d.on) { d.it.e.classList.remove('lift'); d.it.t = ''; placeOrg(); }
      else if (tap) selOrg(org.sel === d.it ? null : d.it);
    }
    body.addEventListener('pointerdown', function (e) {
      if (!org || org.d) return;
      var t = e.target.closest('.or-it'), it = t && org.list.filter(function (x) { return x.e === t; })[0];
      if (!it) return;
      org.d = { it: it, id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, on: false, mouse: e.pointerType === 'mouse' };
      if (!org.d.mouse) org.d.hold = setTimeout(lift, 220);
      else try { body.setPointerCapture(e.pointerId); } catch (_) {}
    });
    body.addEventListener('pointermove', function (e) {
      var d = org && org.d;
      if (!d || d.id !== e.pointerId) return;
      if (!d.on && Math.abs(e.clientX - d.x0) + Math.abs(e.clientY - d.y0) > 12) {
        if (d.mouse) lift(); else { drop(false); return; } // moveu antes de segurar: é rolagem
      }
      d.x = e.clientX;
      d.y = e.clientY;
    });
    body.addEventListener('pointerup', function (e) { if (org && org.d && org.d.id === e.pointerId) drop(true); });
    body.addEventListener('pointercancel', function (e) { if (org && org.d && org.d.id === e.pointerId) drop(false); });
    // enquanto um CD está na mão, a tela não rola junto
    body.addEventListener('touchmove', function (e) { if (org && org.d && org.d.on && e.cancelable) e.preventDefault(); }, { passive: false });
    body.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    $('bOrder').onclick = openOrganize;
    $('bOrOk').onclick = function () { closeOrganize(true); };
    $('bOrBack').onclick = function () { closeOrganize(false); };
    $('bOrFirst').onclick = function () { if (org.sel) { moveOrg(org.sel, 0); body.scrollTop = 0; } };
    $('bOrLast').onclick = function () { if (org.sel) { moveOrg(org.sel, org.list.length - 1); body.scrollTop = body.scrollHeight; } };
    $('bOrNew').onclick = function () { sortOrg(function (x, y) { return (y.a.addedAt || 0) - (x.a.addedAt || 0); }); };
    $('bOrArt').onclick = function () { sortOrg(function (x, y) { return x.a.artist.localeCompare(y.a.artist, 'pt') || (+x.a.year || 0) - (+y.a.year || 0); }); };
  }

  // ---------- janelas ----------
  function openSheet(title, body, wide) {
    var box = $('sheetBox');
    box.classList.toggle('wide', !!wide);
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
      ['order', 'order', 'Organizar a ordem dos CDs'],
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
      else if (k === 'order') { closeSheet(); openOrganize(); }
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
    openSheet('Ajustes', w);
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
    $('lcd').onclick = function () { if (so.open) closeSong(); else openSong(); };
    $('bSoBack').onclick = function () { closeSong(); };
    $('bSoAlbum').onclick = function () {
      var al = playingAlbum();
      if (!al) return;
      if (S.album && S.album.id === al.id && !qu.open) closeSong(); // já estava aberto embaixo
      else songTo(function () { openAlbum(al); });
    };
    $('bSoQueue').onclick = function () { if (qu.open) closeSong(); else songTo(function () { openQueue(true); }); };
    $('soPos').oninput = function () { so.drag = true; paintPos(+this.value); };
    $('soPos').onchange = function () { seekTo(+this.value); };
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
      if (S.ignorePop) { var fn = S.afterPop; S.ignorePop = false; S.afterPop = null; if (fn) fn(); return; }
      $('panel').hidden = true;
      if (!$('sheet').hidden) closeSheet();
      if (so.open) closeSong(true);
      else if (org) closeOrganize(true, true); // o botão voltar também salva
      else if (S.album) closeAlbum(true);
      else if (qu.open) closeQueue(true);
      else if (stage) closeStage(true);
      else if (dc.open) closeDiscover(true);
    });
    $('bPanel').onclick = function () { $('panel').hidden = false; };
    $('bView').onclick = function () { onChip('all'); };
    // qualquer opção tocada fecha a janela e segue
    $('panel').addEventListener('click', function (e) { if (e.target === this || e.target.closest('button')) this.hidden = true; }, true);
    $('bMood').onclick = openMoods;
    $('bMoPlay').onclick = playMoment;
    $('bQuBack').onclick = function () { closeQueue(); };
    $('bQuMix').onclick = playMoment;
    $('quList').onclick = function (e) { var b = e.target.closest('.qt'); if (b) playMix(+b.getAttribute('data-i')); };
    $('bMoSwap').onclick = function () { var mo = Store.moment(); if (mo) openStage(mo.m, true); };
    $('trSlots').onclick = function (e) {
      var b = e.target.closest('.tr-s');
      if (b && b.classList.contains('full')) swapCds([+b.getAttribute('data-i')]);
    };
    $('bTrAll').onclick = function () { if (stage) swapCds(stage.ids.map(function (x, i) { return i; })); };
    $('bTrMood').onclick = openMoods;
    $('bTrOk').onclick = function () { closeStage(); };
    $('bTrPlay').onclick = function () { if (stage && stage.ids.length) { closeStage(true); playMoment(); } };
    bindOrganize();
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
    window.addEventListener('resize', function () { clearTimeout(layout.t); layout.t = setTimeout(function () { layout(); layoutOrg(); if (qu.open) layoutArt($('quArt')); if (so.open) layoutArt($('soArt')); }, 120); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) pollPlayer(); });
    document.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT') return;
      if (!$('panel').hidden) { if (e.keyCode === 27) $('panel').hidden = true; return; }
      if (!$('sheet').hidden) { if (e.keyCode === 27) closeSheet(); return; }
      if (so.open) { if (e.keyCode === 27) closeSong(); return; }
      if (qu.open) { if (e.keyCode === 27) closeQueue(); return; }
      if (stage) { if (e.keyCode === 27) closeStage(); return; }
      if (org) { if (e.keyCode === 27) closeOrganize(false); return; }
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
