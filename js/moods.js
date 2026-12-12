// Moods: escolhe, dentro da estante, os CDs que combinam com o clima do dia.
// Cada gênero diz um pouco sobre o clima; a nota do CD é a média dos gêneros dele.
var Moods = (function () {
  var LIST = [
    { k: 'A', name: 'Animado', sub: 'Pra dançar e levantar', icon: 'sun', c: '#b8691c' },
    { k: 'R', name: 'Relaxar', sub: 'Sem pressa nenhuma', icon: 'leaf', c: '#3f7d62' },
    { k: 'O', name: 'Romântico', sub: 'A dois, luz baixa', icon: 'heart', c: '#b8475f' },
    { k: 'F', name: 'Foco', sub: 'Trabalhar e estudar', icon: 'target', c: '#3d6a9c' },
    { k: 'E', name: 'Energia', sub: 'Volume lá em cima', icon: 'bolt', c: '#c24a2c' },
    { k: 'M', name: 'Pensativo', sub: 'Dia cinza, introspectivo', icon: 'rain', c: '#5a5f86' },
    { k: 'N', name: 'Nostalgia', sub: 'Viagem no tempo', icon: 'tape', c: '#86663a' },
    { k: 'P', name: 'Em paz', sub: 'Fé e gratidão', icon: 'spark', c: '#5f7080' }
  ];
  // a primeira regra que combina com o gênero é a que vale
  var RULES = [
    [/quiet storm|ballad|romantic/, 'O1 R.7 M.4'],
    [/soft rock|yacht|\baor\b|adult contemporary|blue-eyed/, 'R.9 O.7 N.6'],
    [/gospel|christian|worship|praise|\bccm\b|religious|spiritual|louvor/, 'P1 R.2'],
    [/city pop/, 'N.9 A.6 R.6'],
    [/bossa/, 'R1 O.8 F.4'],
    [/bolero|danz[oó]n|\bfado|tango/, 'O.9 N.6 M.5'],
    [/samba|pagode|salsa|cumbia|forr[oó]|\bax[eé]\b|mambo|merengue|reggaeton|son cubano|descarga|guajira|rumba/, 'A1 N.4'],
    [/latin|afro-cuban/, 'A.7 R.4 N.4'],
    [/mpb/, 'R.7 O.5 N.4 M.3'],
    [/\bswing\b(?!beat)|big band/, 'A.8 N.8'],
    [/new jack|disco|boogie|dance|club|house|party|funk|hi-nrg/, 'A1 E.5'],
    [/trance|techno|drum and bass|\bedm\b|electropop/, 'A.8 E.7'],
    [/vocal jazz/, 'R.8 O.9 N.7'],
    [/lounge|easy listening|smooth jazz|downtempo|chill|new age/, 'R1 O.6 F.6'],
    [/instrumental|ambient|classical|piano|orchestral|minimal|post-rock|space rock/, 'F1 R.6 M.2'],
    [/fusion/, 'F.7 E.3 A.3'],
    [/jazz/, 'F.8 R.7 N.4'],
    [/soundtrack|score/, 'F.5'],
    [/melanchol|\bsad|longing|\bemo\b|gothic|slowcore|shoegaze|darkwave/, 'M1'],
    [/grunge/, 'E.9 M.8'],
    [/metal|punk|hardcore|hard rock|industrial|heavy|angry|energetic/, 'E1'],
    [/alternative|indie/, 'E.5 M.6'],
    [/blues/, 'M.8 R.3 N.4'],
    [/pop soul/, 'A.7 O.6'],
    [/r&b|rnb|\bsoul|motown/, 'O.8 R.5 A.3'],
    [/folk|acoustic|singer-songwriter|country|americana/, 'R.8 M.6 F.3'],
    [/reggae|\bdub\b|\bska\b/, 'R.8 A.6'],
    [/\brap\b|hip.?hop|\btrap\b/, 'E.7 A.6'],
    [/synth|new wave/, 'A.7 N.7'],
    [/classic rock|progressive|psychedelic|rock and roll/, 'E.5 N.8'],
    [/\b[56789]0s\b|oldies/, 'N1'],
    [/pop.?rock/, 'A.6 E.4'],
    [/rock/, 'E.7 A.2'],
    [/pop/, 'A.7'],
    [/electronic/, 'A.5 F.4 E.3']
  ].map(function (r) {
    var m = {};
    r[1].split(' ').forEach(function (x) { m[x.charAt(0)] = +x.slice(1); });
    return [r[0], m];
  });
  // palavras no nome do disco ou do artista que já entregam o clima
  var WORDS = /gospel|worship|louvor|big band|jazz|samba|bossa|blues|acoustic|unplugged|piano|disco|soundtrack/g;

  function rule(t) { for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(t)) return RULES[i][1]; return null; }

  // tags: {gênero: peso}. Devolve a nota (0 a 1, mais ou menos) do CD naquele mood.
  function score(a, tags, mood) {
    var sum = 0, tot = 0, t, m, s = 0, y = +a.year || 0;
    for (t in tags || {}) { m = rule(t); if (m) { sum += tags[t] * (m[mood] || 0); tot += tags[t]; } }
    var p = tot ? tot * 0.35 : 1;
    ((a.name + ' ' + a.artist).toLowerCase().match(WORDS) || []).forEach(function (w) {
      m = rule(w);
      if (m) { sum += p * (m[mood] || 0); tot += p; }
    });
    if (tot) s = sum / tot;
    if (mood === 'N' && y) s = s * 0.5 + (y < 1980 ? 0.6 : y < 1990 ? 0.55 : y < 2000 ? 0.3 : 0);
    return s;
  }

  // quando faltam CDs bem no clima, completa com os do clima vizinho
  var NEAR = { A: 'E', R: 'O', O: 'R', F: 'R', E: 'A', M: 'R', N: 'R', P: 'R' };

  // escolhe "n" CDs. skip: ids que não podem sair; keep: CDs que já ficam (para variar o artista)
  function pick(all, tagsOf, mood, n, skip, keep) {
    var out = [], used = {};
    function who(a) { return a.artist1 || a.artist; }
    (keep || []).forEach(function (a) { used[who(a)] = (used[who(a)] || 0) + 1; });
    var l = all.filter(function (a) { return !skip[a.id]; }).map(function (a) {
      return { a: a, s: score(a, tagsOf(a.id), mood) + 0.2 * score(a, tagsOf(a.id), NEAR[mood]) + Math.random() * 0.1 }; // um pouco de acaso, para não sair sempre igual
    });
    while (out.length < n && l.length) {
      var b = 0, bs = -9;
      for (var i = 0; i < l.length; i++) {
        var s = l[i].s - 0.22 * (used[who(l[i].a)] || 0);
        if (s > bs) { bs = s; b = i; }
      }
      var a = l.splice(b, 1)[0].a;
      used[who(a)] = (used[who(a)] || 0) + 1;
      out.push(a);
    }
    return out;
  }
  // ids dos CDs que combinam de verdade com o mood (perto do melhor da estante)
  function good(all, tagsOf, mood) {
    var s = all.map(function (a) { return score(a, tagsOf(a.id), mood); }), max = Math.max.apply(null, s.concat(0));
    return all.filter(function (a, i) { return s[i] > 0.12 && s[i] >= max * 0.35; });
  }
  function get(k) { return LIST.filter(function (m) { return m.k === k; })[0] || null; }
  return { list: LIST, get: get, score: score, pick: pick, good: good };
})();
