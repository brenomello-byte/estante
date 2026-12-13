// Chamadas à Web API do Spotify.
var Api = (function () {
  var BASE = 'https://api.spotify.com/v1';
  // a busca com market=from_token exige uma permissão a mais; usamos o país direto
  var MARKET = 'BR';

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); }
  // aspas e hífens tipográficos viram os comuns; "key" compara só letras e números
  function plain(s) { return String(s || '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '').replace(/[\u2010-\u2015]/g, '-').replace(/\u2026/g, '...'); }
  function key(s) { s = norm(plain(s)); return s.replace(/&/g, 'and').replace(/[\s'".,!?:;\-*()\[\]\/]+/g, '') || s; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function mapAlbum(a, addedAt) {
    var im = (a.images || []).slice().sort(function (x, y) { return (y.width || 0) - (x.width || 0); });
    var big = im[0] ? im[0].url : '';
    var mid = im[1] ? im[1].url : big;
    var sm = im.length ? im[im.length - 1].url : mid;
    return {
      id: a.id,
      name: a.name,
      artist: (a.artists || []).map(function (x) { return x.name; }).join(', '),
      year: (a.release_date || '').slice(0, 4),
      n: a.total_tracks || 0,
      uri: a.uri,
      type: a.album_type || '',
      artist1: a.artists && a.artists[0] ? a.artists[0].name : '',
      artistId: a.artists && a.artists[0] ? a.artists[0].id : '',
      img: mid,
      big: big,
      sm: sm,
      addedAt: addedAt ? Date.parse(addedAt) : 0
    };
  }

  async function req(method, path, body, retried) {
    var tk = await Auth.token();
    var url = path.indexOf('http') === 0 ? path : BASE + path;
    var opt = { method: method, headers: { Authorization: 'Bearer ' + tk } };
    if (body !== undefined) {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(body);
    }
    var r = await fetch(url, opt);
    if (r.status === 401 && !retried) { Auth.invalidate(); return req(method, path, body, true); }
    if (r.status === 429 && !retried) {
      var wait = +(r.headers.get('Retry-After') || 1);
      await sleep(Math.min(wait, 10) * 1000);
      return req(method, path, body, true);
    }
    var txt = await r.text();
    if (!r.ok) {
      var e = new Error('http ' + r.status);
      e.status = r.status;
      try { e.body = JSON.parse(txt); } catch (_) { e.body = txt; }
      throw e;
    }
    if (!txt) return null;
    try { return JSON.parse(txt); } catch (_) { return null; }
  }

  function dev(id) { return id ? '?device_id=' + encodeURIComponent(id) : ''; }

  return {
    mapAlbum: mapAlbum,
    savedAlbums: async function (onProgress) {
      var out = [], url = '/me/albums?limit=50';
      while (url) {
        var j = await req('GET', url);
        (j.items || []).forEach(function (it) { if (it.album) out.push(mapAlbum(it.album, it.added_at)); });
        url = j.next;
        if (onProgress) onProgress(out.length, j.total);
      }
      return out;
    },
    search: async function (q) {
      var path = '/search?type=album&limit=20&market=' + MARKET + '&q=' + encodeURIComponent(q);
      var j;
      try { j = await req('GET', path); } catch (e) {
        if (e.status === 400) j = await req('GET', path.replace('limit=20', 'limit=10'));
        else throw e;
      }
      return ((j && j.albums && j.albums.items) || []).filter(Boolean).map(function (a) { return mapAlbum(a); });
    },
    // álbuns de um artista pelo nome (os mais populares primeiro), só do artista principal
    albumsByArtist: async function (name) {
      var j = await req('GET', '/search?type=album&limit=10&market=' + MARKET + '&q=' + encodeURIComponent('artist:"' + name.replace(/"/g, '') + '"'));
      var n = norm(name);
      return ((j && j.albums && j.albums.items) || []).filter(function (a) {
        return a && a.album_type === 'album' && a.artists && a.artists[0] && norm(a.artists[0].name) === n;
      }).map(function (a) { return mapAlbum(a); });
    },
    // acha no Spotify um disco pelo nome e artista
    findAlbum: async function (artist, name) {
      artist = plain(artist); name = plain(name);
      var q = 'album:"' + name.replace(/"/g, '') + '" artist:"' + artist.replace(/"/g, '') + '"';
      var j = await req('GET', '/search?type=album&limit=10&market=' + MARKET + '&q=' + encodeURIComponent(q));
      var n = key(name), ar = key(artist), best = null, bs = 0;
      ((j && j.albums && j.albums.items) || []).forEach(function (a) {
        if (!a || !a.artists || !a.artists[0]) return;
        var an = key(a.name), who = key(a.artists[0].name);
        // artista em japonês etc.: o Spotify mostra o nome no nosso alfabeto; aí vale o título idêntico
        var other = /[^\u0000-\u024f\u2000-\u206f]/.test(artist) && an === n;
        if (!other && who !== ar && ar.indexOf(who) !== 0 && who.indexOf(ar) !== 0) return;
        if (an.indexOf(n) !== 0 && n.indexOf(an) !== 0) return;
        var sc = (an === n ? 3 : 1) + (a.album_type === 'album' ? 3 : 0);
        if (sc > bs) { bs = sc; best = a; }
      });
      return best && best.album_type !== 'single' ? mapAlbum(best) : null;
    },
    artistAlbums: async function (id) {
      var j = await req('GET', '/artists/' + id + '/albums?include_groups=album&limit=10&market=from_token');
      return ((j && j.items) || []).filter(Boolean).map(function (a) { return mapAlbum(a); });
    },
    newReleases: async function () {
      var j = await req('GET', '/search?type=album&limit=10&market=' + MARKET + '&q=' + encodeURIComponent('tag:new'));
      return ((j && j.albums && j.albums.items) || []).filter(function (a) { return a && a.album_type === 'album'; }).map(function (a) { return mapAlbum(a); });
    },
    setVolume: function (pct, deviceId) {
      return req('PUT', '/me/player/volume?volume_percent=' + Math.round(pct) + (deviceId ? '&device_id=' + encodeURIComponent(deviceId) : ''));
    },
    album: async function (id) {
      var a = await req('GET', '/albums/' + id + '?market=from_token');
      var items = a.tracks.items.slice(), next = a.tracks.next;
      while (next) {
        var j = await req('GET', next);
        items = items.concat(j.items);
        next = j.next;
      }
      return items.map(function (t) {
        return { n: t.track_number, disc: t.disc_number, name: t.name, ms: t.duration_ms, uri: t.uri };
      });
    },
    devices: async function () {
      var j = await req('GET', '/me/player/devices');
      return ((j && j.devices) || []).filter(function (d) { return d.id && !d.is_restricted; });
    },
    player: function () { return req('GET', '/me/player?market=from_token'); },
    play: function (deviceId, ctx, pos) {
      return req('PUT', '/me/player/play' + dev(deviceId), { context_uri: ctx, offset: { position: pos || 0 }, position_ms: 0 });
    },
    // várias músicas em sequência (ex.: os 3 CDs do mood)
    playTracks: function (deviceId, uris, pos) {
      return req('PUT', '/me/player/play' + dev(deviceId), { uris: uris, offset: { position: pos || 0 }, position_ms: 0 });
    },
    resume: function (deviceId) { return req('PUT', '/me/player/play' + dev(deviceId)); },
    shuffle: function (on) { return req('PUT', '/me/player/shuffle?state=' + !!on); },
    pause: function () { return req('PUT', '/me/player/pause'); },
    seek: function (ms, deviceId) {
      return req('PUT', '/me/player/seek?position_ms=' + Math.round(ms) + (deviceId ? '&device_id=' + encodeURIComponent(deviceId) : ''));
    },
    next: function () { return req('POST', '/me/player/next'); },
    prev: function () { return req('POST', '/me/player/previous'); },
    transfer: function (deviceId, play) {
      return req('PUT', '/me/player', { device_ids: [deviceId], play: !!play });
    }
  };
})();
