// Artistas parecidos.
// O Spotify não libera mais "artistas relacionados" nem recomendações para apps pessoais,
// então usamos dois serviços públicos e gratuitos (sem conta): o MusicBrainz, para achar o artista,
// e o ListenBrainz, que diz quais artistas costumam ser ouvidos junto com ele.
// Só o nome do artista é enviado. O resultado fica guardado no tablet por 14 dias.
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
  function findArtist(name) {
    var p = queue.then(function () {
      return getJson('https://musicbrainz.org/ws/2/artist?limit=3&fmt=json&query=' +
        encodeURIComponent('artist:"' + name.replace(/"/g, '') + '"'));
    });
    queue = p.then(pause, pause);
    return p.then(function (j) {
      var list = (j && j.artists) || [], n = norm(name);
      var exact = list.filter(function (a) { return norm(a.name) === n; })[0];
      var best = exact || list[0];
      return best && (exact || best.score >= 90) ? best.id : null;
    });
  }

  function artists(name) {
    var k = KEY + norm(name);
    try {
      var c = JSON.parse(localStorage.getItem(k));
      if (c && Date.now() - c.t < DAYS14) return Promise.resolve(c.list);
    } catch (e) { /* ignora */ }
    return findArtist(name).then(function (id) {
      if (!id) return [];
      return getJson(LB + id).then(function (list) {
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

  return { artists: artists };
})();
