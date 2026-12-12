// Discos parecidos pelo SOM e pelo GÊNERO (não só pelo artista).
// O Spotify não libera mais gêneros nem recomendações para apps pessoais, então usamos o ListenBrainz,
// serviço público e gratuito, sem conta. Para cada álbum:
//   1. descobre os gêneros do disco (ex.: grunge, alternative rock);
//   2. pega as músicas do disco e busca as músicas mais parecidas com cada uma delas;
//   3. junta por álbum e dá nota: quanto mais o gênero combina e mais músicas batem, mais alto fica;
//   4. completa com os discos mais ouvidos dos mesmos gêneros.
// Só nomes de artista e de música são enviados. O resultado fica guardado no tablet por 14 dias.
var Similar = (function () {
  var KEY = 'estante.sim.', DAYS14 = 14 * 86400000;
  var LB = 'https://labs.api.listenbrainz.org/similar-artists/json?algorithm=' +
    'session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30&artist_mbids=';
  var queue = Promise.resolve(); // o MusicBrainz pede no máximo 1 pedido por segundo

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); }
  function pause() { return new Promise(function (r) { setTimeout(r, 1100); }); }
  function getJson(url, tries) {
    return fetch(url).then(function (r) {
      // 503/429 = "devagar": espera um pouco e tenta de novo
      if ((r.status === 503 || r.status === 429) && (tries || 0) < 3) {
        return new Promise(function (ok) { setTimeout(ok, 1500 * ((tries || 0) + 1)); }).then(function () { return getJson(url, (tries || 0) + 1); });
      }
      if (!r.ok) { var e = new Error('http ' + r.status); e.status = r.status; throw e; }
      return r.json();
    });
  }
  // o apelido (alias) acha artistas japoneses escritos no nosso alfabeto
  function findArtist(name) {
    var p = queue.then(function () {
      var q = name.replace(/"/g, '');
      return getJson('https://musicbrainz.org/ws/2/artist?limit=3&fmt=json&query=' + encodeURIComponent('artist:"' + q + '" OR alias:"' + q + '"'));
    });
    queue = p.then(pause, pause);
    return p.then(function (j) {
      var list = (j && j.artists) || [], n = norm(name);
      var exact = list.filter(function (a) { return norm(a.name) === n; })[0];
      var best = exact || list[0];
      return best && (exact || best.score >= 90) ? best : null;
    });
  }

  function artists(name) {
    var k = KEY + norm(name);
    try {
      var c = JSON.parse(localStorage.getItem(k));
      if (c && c.list.length && Date.now() - c.t < DAYS14) return Promise.resolve(c.list);
    } catch (e) { /* ignora */ }
    return findArtist(name).then(function (who) {
      if (!who) return [];
      return getJson(LB + who.id).then(function (list) {
        var n = norm(name), seen = {};
        return (list || []).map(function (x) { return x && x.name; }).filter(function (x) {
          var m = norm(x);
          if (!x || m === n || seen[m]) return false;
          seen[m] = 1;
          return true;
        }).slice(0, 16);
      });
    }).then(function (out) {
      try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), list: out })); } catch (e) { /* ignora */ }
      return out;
    });
  }

  // ---------- por gênero e som ----------
  var API = 'https://api.listenbrainz.org/1', LABS = 'https://labs.api.listenbrainz.org';
  var SIMREC = 'session_based_days_7500_session_300_contribution_5_threshold_15_limit_50_skip_30';
  // gêneros largos demais dizem pouco sobre o som: pesam menos
  var BROAD = { rock: 0.25, pop: 0.3, electronic: 0.35, jazz: 0.5, 'hip hop': 0.5, metal: 0.5, folk: 0.5, soul: 0.6, classical: 0.5, soundtrack: 0.4, 'alternative rock': 0.6, 'indie rock': 0.75, 'pop rock': 0.6, latin: 0.5, country: 0.6, 'r&b': 0.6, instrumental: 0.2, aor: 0.7 };

  function postJson(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
  }
  function clean(t) { return String(t || '').replace(/\s+-\s+.*(remaster|version|mix|edit|live|mono|stereo).*$/i, '').replace(/\s*[\(\[][^\)\]]*(remaster|version|deluxe|edition|feat|mix|live|bonus|mono|stereo|anniversary|soundtrack)[^\)\]]*[\)\]]/ig, '').trim(); }
  function chunks(l, n) { var o = []; for (var i = 0; i < l.length; i += n) o.push(l.slice(i, i + n)); return o; }

  // informações das músicas (gêneros e/ou disco), em blocos
  function meta(ids, inc) {
    return Promise.all(chunks(ids, 40).map(function (c) {
      return getJson(API + '/metadata/recording/?inc=' + inc + '&recording_mbids=' + c.join(','));
    })).then(function (l) {
      var o = {};
      l.forEach(function (j) { for (var k in j) o[k] = j[k]; });
      return o;
    });
  }
  // gêneros de uma música: os do disco valem mais que os do artista
  function genreVec(list) {
    var v = {}, w = { recording: 1, release_group: 1.5, artist: 0.6 };
    list.forEach(function (m) {
      var t = (m && m.tag) || {};
      for (var k in w) {
        var arr = (t[k] || []).filter(function (x) { return x.genre_mbid && x.count > 0; });
        var max = arr.reduce(function (a, x) { return Math.max(a, x.count); }, 0);
        arr.forEach(function (x) { v[x.tag] = (v[x.tag] || 0) + w[k] * x.count / max * (BROAD[x.tag] || 1); });
      }
    });
    return v;
  }
  function cosine(a, b) {
    var d = 0, x = 0, y = 0, k;
    for (k in a) { x += a[k] * a[k]; if (b[k]) d += a[k] * b[k]; }
    for (k in b) y += b[k] * b[k];
    return x && y ? d / Math.sqrt(x * y) : 0;
  }
  function albumKey(artist, album) { return norm(artist) + '|' + norm(clean(album)); }
  // no máximo "per" discos de cada artista, para variar
  function spread(list, per, max) {
    var n = {};
    return list.filter(function (x) { var k = norm(x.artist); n[k] = (n[k] || 0) + 1; return n[k] <= per; }).slice(0, max);
  }

  // discos mais ouvidos que têm todos esses gêneros
  function byGenres(genres, not, from) {
    var u = API + '/lb-radio/tags?operator=AND&pop_begin=' + (from === undefined ? 55 : from) + '&pop_end=100&count=80' + genres.map(function (g) { return '&tag=' + encodeURIComponent(g); }).join('');
    return getJson(u).then(function (l) {
      var ids = (l || []).map(function (x) { return x.recording_mbid; }).filter(Boolean);
      if (!ids.length) return [];
      return meta(ids, 'artist%20release').then(function (m) {
        var by = {};
        ids.forEach(function (id) {
          var x = m[id], ar = x && x.artist && x.artist.name, rl = x && x.release;
          if (!ar || !rl || !rl.name || norm(rl.album_artist_name || ar) !== norm(ar) || norm(ar) === not) return;
          var k = albumKey(ar, rl.name);
          if (!by[k]) by[k] = { artist: ar, album: clean(rl.name), n: 0 };
          by[k].n++;
        });
        return spread(Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.n - a.n; }), 1, 16);
      });
    });
  }

  // disco raro, sem dados das músicas: usa os gêneros do artista
  function rare(artist, res) {
    return findArtist(artist).then(function (who) {
      var t = ((who && who.tags) || []).filter(function (x) { return x.count > 0 && x.name !== 'singer-songwriter' && !/^(japanese|brazilian|american|british|male|female)/.test(x.name); });
      t.forEach(function (x) { x.w = x.count * (BROAD[x.name] || 1); });
      t.sort(function (a, b) { return b.w - a.w; });
      res.genres = t.slice(0, 2).map(function (x) { return x.name; });
      return Promise.all(res.genres.map(function (g) { return byGenres([g], norm(artist), 25).catch(function () { return []; }); }));
    }).then(function (l) {
      // alterna entre os gêneros, sem repetir artista
      for (var i = 0; i < 16; i++) l.forEach(function (x) { if (x[i]) res.more.push({ artist: x[i].artist, album: x[i].album }); });
      res.more = spread(res.more, 1, 24);
      return res;
    });
  }

  // artist: artista principal; tracks: nomes das faixas
  function album(id, artist, tracks) {
    var k = KEY + 'alb2.' + id, me = norm(artist);
    try {
      var c = JSON.parse(localStorage.getItem(k));
      if (c && Date.now() - c.t < DAYS14) return Promise.resolve(c.r);
    } catch (e) { /* ignora */ }
    var res = { genres: [], sound: [], more: [] }, seen = {};
    var names = tracks.map(clean).filter(function (t) { var n = norm(t); if (!t || seen[n]) return false; seen[n] = 1; return true; }).slice(0, 12);
    return postJson(LABS + '/acr-lookup/json', names.map(function (t) { return { artist_credit_name: artist, recording_name: t }; })).then(function (l) {
      var ids = (l || []).map(function (x) { return x.recording_mbid; }).filter(Boolean);
      if (!ids.length) return rare(artist, res);
      return Promise.all([
        meta(ids, 'tag'),
        postJson(LABS + '/similar-recordings/json', [{ recording_mbids: ids, algorithm: SIMREC }]).catch(function () { return []; })
      ]).then(function (r) {
        var mine = genreVec(Object.keys(r[0]).map(function (x) { return r[0][x]; }));
        res.genres = Object.keys(mine).sort(function (a, b) { return mine[b] - mine[a]; }).slice(0, 4);
        // junta as músicas parecidas por disco; cada faixa do álbum tem o mesmo peso
        var top = {}, by = {};
        (r[1] || []).forEach(function (x) { top[x.reference_mbid] = Math.max(top[x.reference_mbid] || 0, x.score); });
        (r[1] || []).forEach(function (x) {
          if (!x.release_name || !x.artist_credit_name || norm(x.artist_credit_name) === me) return;
          var kk = albumKey(x.artist_credit_name, x.release_name);
          var o = by[kk] || (by[kk] = { artist: x.artist_credit_name, album: clean(x.release_name), s: 0, rec: x.recording_mbid });
          o.s += x.score / top[x.reference_mbid];
        });
        var cand = Object.keys(by).map(function (x) { return by[x]; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 80);
        // trilhas sonoras: o mesmo disco aparece com vários cantores; não é "parecido", é o mesmo
        var credits = {};
        cand.forEach(function (x) { var n = norm(x.album); credits[n] = (credits[n] || 0) + 1; });
        cand = cand.filter(function (x) { return credits[norm(x.album)] < 3; });
        var max = cand.length ? cand[0].s : 1;
        var pair = res.genres.slice(0, 2);
        return Promise.all([
          cand.length ? meta(cand.map(function (x) { return x.rec; }), 'tag') : {},
          pair.length ? byGenres(pair, me).then(function (g) { return g.length >= 5 || pair.length < 2 ? g : byGenres(pair.slice(0, 1), me); }).catch(function () { return []; }) : []
        ]).then(function (q) {
          cand.forEach(function (x) {
            x.g = cosine(mine, genreVec([q[0][x.rec]]));
            x.f = x.g * (0.4 + 0.6 * Math.sqrt(x.s / max)); // o gênero manda; as músicas em comum desempatam
          });
          if (res.genres.length) cand = cand.filter(function (x) { return x.g >= 0.3; }).sort(function (a, b) { return b.f - a.f; });
          res.sound = spread(cand, 2, 16).map(function (x) { return { artist: x.artist, album: x.album }; });
          res.more = q[1].map(function (x) { return { artist: x.artist, album: x.album }; });
          return res;
        });
      });
    }).then(function (r) {
      if (r.sound.length || r.more.length) try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), r: r })); } catch (e) { /* ignora */ }
      return r;
    });
  }

  // gêneros e climas de um álbum, para os moods: {tag: peso}
  function tagsCached(id) {
    try {
      var c = JSON.parse(localStorage.getItem(KEY + 'tags.' + id));
      if (c && Date.now() - c.t < (Object.keys(c.v).length ? 90 : 5) * 86400000) return c.v;
    } catch (e) { /* ignora */ }
    return null;
  }
  function tags(id, artist, tracks) {
    var names = tracks.map(clean).filter(Boolean).slice(0, 12);
    return postJson(LABS + '/acr-lookup/json', names.map(function (t) { return { artist_credit_name: artist, recording_name: t }; })).then(function (l) {
      var ids = (l || []).map(function (x) { return x.recording_mbid; }).filter(Boolean), v = {};
      function add(list, w) {
        list = (list || []).filter(function (x) { return x.count > 0; });
        var max = list.reduce(function (a, x) { return Math.max(a, x.count); }, 0);
        list.forEach(function (x) { var n = String(x.tag || x.name).toLowerCase(); v[n] = (v[n] || 0) + w * x.count / max * (BROAD[n] || 1); });
      }
      if (!ids.length) return findArtist(artist).then(function (who) { if (who) add(who.tags, 1); return v; });
      return meta(ids, 'tag').then(function (m) {
        for (var k in m) { var t = m[k].tag || {}; add(t.recording, 1); add(t.release_group, 1.5); add(t.artist, 0.6); }
        return v;
      });
    }).then(function (v) {
      var out = {};
      Object.keys(v).sort(function (a, b) { return v[b] - v[a]; }).slice(0, 25).forEach(function (k) { out[k] = +v[k].toFixed(2); });
      try { localStorage.setItem(KEY + 'tags.' + id, JSON.stringify({ t: Date.now(), v: out })); } catch (e) { /* ignora */ }
      return out;
    });
  }

  return { artists: artists, album: album, clean: clean, tags: tags, tagsCached: tagsCached };
})();
