// Tudo que fica salvo no tablet: biblioteca em cache, álbuns extras, prateleiras e aparelho.
var Store = (function () {
  var P = /[?&]demo\b/.test(location.search) ? 'estante.demo.' : 'estante.';

  function get(k, d) {
    try { var v = localStorage.getItem(P + k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
  }
  function set(k, v) {
    try { localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) { console.warn('Não consegui salvar', k, e); }
  }

  return {
    library: function () { return get('library', []); },
    setLibrary: function (l) { set('library', l); },
    hasLibrary: function () { return localStorage.getItem(P + 'library') !== null; },

    isExtra: function (id) { return get('extras', []).some(function (x) { return x.id === id; }); },
    addExtra: function (a) {
      var ex = get('extras', []);
      if (ex.some(function (x) { return x.id === a.id; })) return;
      var copy = JSON.parse(JSON.stringify(a));
      copy.addedAt = Date.now();
      ex.unshift(copy);
      set('extras', ex);
    },
    removeExtra: function (id) {
      set('extras', get('extras', []).filter(function (x) { return x.id !== id; }));
    },

    all: function () {
      var seen = {}, out = [];
      get('library', []).concat(get('extras', [])).forEach(function (a) {
        if (!seen[a.id]) { seen[a.id] = 1; out.push(a); }
      });
      // ordem escolhida à mão; CDs novos (ainda sem lugar) entram na frente
      var at = {};
      get('order', []).forEach(function (id, i) { at[id] = i + 1; });
      out.sort(function (a, b) {
        var x = at[a.id] || 0, y = at[b.id] || 0;
        return x || y ? x - y : (b.addedAt || 0) - (a.addedAt || 0);
      });
      return out;
    },

    setOrder: function (ids) { set('order', ids); },
    setShelfOrder: function (id, ids) {
      var s = get('shelves', []);
      s.forEach(function (x) { if (x.id === id) x.ids = ids; });
      set('shelves', s);
    },
    // prateleira do momento: { m: mood, ids: [3 CDs] }
    moment: function () { return get('moment', null); },
    setMoment: function (m) { set('moment', m); },

    // última fila misturada: { m: mood, list: [{ name, ms, uri, al: id do álbum }] }
    mix: function () { return get('mix', null); },
    setMix: function (m) { set('mix', m); },

    shelves: function () { return get('shelves', []); },
    addShelf: function (name) {
      var s = get('shelves', []);
      var sh = { id: 's' + Date.now().toString(36), name: name, ids: [] };
      s.push(sh);
      set('shelves', s);
      return sh;
    },
    renameShelf: function (id, name) {
      var s = get('shelves', []);
      s.forEach(function (x) { if (x.id === id) x.name = name; });
      set('shelves', s);
    },
    deleteShelf: function (id) {
      set('shelves', get('shelves', []).filter(function (x) { return x.id !== id; }));
    },
    toggleInShelf: function (id, albumId) {
      var s = get('shelves', []), now = false;
      s.forEach(function (x) {
        if (x.id !== id) return;
        var i = x.ids.indexOf(albumId);
        if (i >= 0) x.ids.splice(i, 1); else { x.ids.unshift(albumId); now = true; }
      });
      set('shelves', s);
      return now;
    },

    device: function () { return get('device', null); },
    setDevice: function (d) { set('device', d); },

    backup: function () {
      return { app: 'estante', v: 1, date: new Date().toISOString(), shelves: get('shelves', []), extras: get('extras', []), order: get('order', []), moment: get('moment', null), device: get('device', null) };
    },
    restore: function (o) {
      if (!o || o.app !== 'estante') throw new Error('Esse arquivo não é uma cópia da estante.');
      set('shelves', o.shelves || []);
      set('extras', o.extras || []);
      set('order', o.order || []);
      set('moment', o.moment || null);
      if (o.device) set('device', o.device);
    }
  };
})();
