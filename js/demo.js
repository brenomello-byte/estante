// Modo demonstração (?demo): álbuns e aparelhos de mentira para testar a estante sem login.
var Demo = (function () {
  var C = [['#D85A30', '#4A1B0C'], ['#185FA5', '#E6F1FB'], ['#EF9F27', '#412402'], ['#3B6D11', '#EAF3DE'],
    ['#534AB7', '#EEEDFE'], ['#F1EFE8', '#2C2C2A'], ['#D4537E', '#4B1528'], ['#0F6E56', '#E1F5EE'],
    ['#A32D2D', '#FCEBEB'], ['#5F5E5A', '#F1EFE8'], ['#BA7517', '#FAEEDA'], ['#993556', '#FBEAF0']];
  var T = [['Noite clara', 'Banda Exemplo'], ['Azul profundo', 'Trio Mar'], ['Sol de inverno', 'Ana Lume'],
    ['Mata', 'Os Quintais'], ['Órbita', 'Coletivo 7'], ['Página branca', 'Silêncio'], ['Rosa elétrica', 'Neon Club'],
    ['Maré', 'Duo Costa'], ['Brasa', 'Fogo Lento'], ['Concreto', 'Cidade Cinza'], ['Café', 'Ana Lume'],
    ['Lenta', 'Duo Costa'], ['Satélite', 'Coletivo 7'], ['Fita cassete', 'Os Quintais'], ['Neblina', 'Trio Mar'],
    ['Varanda', 'Banda Exemplo'], ['Ruído rosa', 'Neon Club'], ['Horizonte', 'Silêncio'], ['Faróis', 'Fogo Lento'],
    ['Vidro', 'Cidade Cinza'], ['Quintal', 'Os Quintais'], ['Domingo', 'Ana Lume'], ['Eco', 'Trio Mar'], ['Cobre', 'Coletivo 7']];
  var NAMES = ['Abertura', 'Rua de cima', 'Vento sul', 'Maré baixa', 'Fim de festa', 'Janela', 'Madrugada',
    'Volta', 'Silêncio', 'Lado de fora', 'Bônus', 'Final'];

  function cover(i, t) {
    var c = C[i % C.length];
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300">' +
      '<rect width="300" height="300" fill="' + c[0] + '"/>' +
      '<circle cx="' + (60 + (i * 47) % 180) + '" cy="' + (70 + (i * 31) % 140) + '" r="' + (40 + (i * 13) % 60) + '" fill="' + c[1] + '" opacity=".25"/>' +
      '<text x="20" y="272" font-family="sans-serif" font-size="28" font-weight="bold" fill="' + c[1] + '">' + t + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  var albums = T.map(function (t, i) {
    var img = cover(i, t[0]);
    return { id: 'd' + i, name: t[0], artist: t[1], year: String(1985 + (i * 7) % 35), n: 7 + (i % 6),
      uri: 'demo:album:' + i, img: img, big: img, sm: img, addedAt: Date.now() - i * 86400000 };
  });
  function tracks(a) {
    var out = [];
    for (var k = 0; k < a.n; k++) out.push({ n: k + 1, disc: 1, name: NAMES[k % NAMES.length], ms: 150000 + ((k * 37) % 9) * 15000, uri: a.uri + ':' + k });
    return out;
  }
  var devices = [
    { id: 'tv', name: 'Mi Box da sala', type: 'TV', is_active: false, volume_percent: 60, supports_volume: true },
    { id: 'pc', name: 'Computador', type: 'Computer', is_active: false, volume_percent: 45, supports_volume: true }
  ];
  var st = null; // { device, album, pos, startedAt, base, playing }

  function later(v) { return new Promise(function (r) { setTimeout(function () { r(v); }, 250); }); }
  function state() {
    if (!st) return null;
    var a = st.album, tr = tracks(a)[st.pos];
    var prog = st.base + (st.playing ? Date.now() - st.startedAt : 0);
    if (prog > tr.ms) { // avança faixa
      if (st.pos < a.n - 1) { st.pos++; st.base = 0; st.startedAt = Date.now(); return state(); }
      st.playing = false; prog = tr.ms;
    }
    return {
      context: st.q ? null : { uri: a.uri }, device: st.device, is_playing: st.playing, progress_ms: prog,
      item: { name: tr.name, uri: tr.uri, track_number: tr.n, duration_ms: tr.ms,
        artists: [{ name: a.artist }], album: { id: a.id, name: a.name, uri: a.uri, total_tracks: a.n, release_date: a.year, artists: [{ name: a.artist }], images: [{ url: a.img, width: 300 }] } }
    };
  }
  function findDev(id) { return devices.filter(function (d) { return d.id === id; })[0]; }

  return {
    albums: albums,
    api: {
      savedAlbums: function () { return later(albums.slice()); },
      search: function (q) {
        q = q.toLowerCase();
        return later(albums.filter(function (a) { return (a.name + ' ' + a.artist).toLowerCase().indexOf(q) >= 0; })
          .map(function (a) { var b = JSON.parse(JSON.stringify(a)); b.id = 'x' + a.id; return b; }));
      },
      album: function (id) {
        var a = albums.filter(function (x) { return x.id === id || 'x' + x.id === id; })[0];
        return later(a ? tracks(a) : []);
      },
      devices: function () { return later(devices.slice()); },
      albumsByArtist: function (name) { return later(albums.filter(function (a) { return a.artist === name; }).map(function (a) { var b = JSON.parse(JSON.stringify(a)); b.id = 'x' + a.id; return b; })); },
      artistAlbums: function () { return later(albums.slice(0, 6)); },
      newReleases: function () { return later(albums.slice(8, 18)); },
      similarArtists: function (name) {
        var seen = {}, out = [];
        albums.forEach(function (a) { if (a.artist !== name && !seen[a.artist]) { seen[a.artist] = 1; out.push(a.artist); } });
        return later(out.slice(0, 8));
      },
      soundalike: function (a) {
        var o = albums.filter(function (x) { return x.artist !== a.artist; });
        return later({ genres: ['city pop', 'rock'], sound: o.slice(0, 10), more: o.slice(10, 18) });
      },
      setVolume: function (v) { if (st && st.device) st.device.volume_percent = v; return later(null); },
      player: function () { return later(state()); },
      play: function (devId, uri, pos) {
        var d = findDev(devId);
        if (!d) { var e = new Error('http 404'); e.status = 404; return Promise.reject(e); }
        var a = albums.filter(function (x) { return x.uri === uri; })[0] || albums[0];
        st = { device: d, album: a, pos: pos || 0, base: 0, startedAt: Date.now(), playing: true };
        return later(null);
      },
      playTracks: function (devId, uris, pos) {
        var r = this.play(devId, uris[pos || 0].replace(/:\d+$/, ''), +uris[pos || 0].split(':').pop());
        if (st) { st.q = uris; st.qi = pos || 0; }
        return r;
      },
      shuffle: function () { return later(null); },
      tags: function (id) {
        var T = ['disco', 'bossa nova', 'soul', 'ambient', 'hard rock', 'grunge', 'city pop', 'gospel', 'vocal jazz', 'folk'], o = {};
        o[T[+id.replace(/\D/g, '') % T.length]] = 1;
        return later(o);
      },
      resume: function () { if (st && !st.playing) { st.playing = true; st.startedAt = Date.now(); } return later(null); },
      pause: function () { if (st && st.playing) { st.base += Date.now() - st.startedAt; st.playing = false; } return later(null); },
      seek: function (ms) { if (st) { st.base = ms; st.startedAt = Date.now(); } return later(null); },
      next: function () {
        if (st && st.q && st.qi < st.q.length - 1) return this.playTracks(st.device.id, st.q, st.qi + 1);
        if (st && st.pos < st.album.n - 1) { st.pos++; st.base = 0; st.startedAt = Date.now(); } return later(null);
      },
      prev: function () { if (st) { st.pos = Math.max(0, st.pos - 1); st.base = 0; st.startedAt = Date.now(); } return later(null); },
      transfer: function (id) { if (st) st.device = findDev(id); return later(null); }
    }
  };
})();
