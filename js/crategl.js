// Desenho da caixa de CDs em WebGL: uma única tela, desenhada pela placa de vídeo.
// Cada caixinha usa uma só textura, preparada uma vez (capa + acrílico + lombada), e uma
// só chamada de desenho por quadro. É isso que mantém o folhear leve num tablet antigo.
var CrateGL = (function () {
  var TEX = 512, FRONT = 457;          // a frente ocupa 512x457 da textura; embaixo vão as bordas
  var SP0 = 462, SP1 = 484, ED0 = 489, ED1 = 509;
  var MAXTEX = 36;                     // capas guardadas na memória de vídeo
  var P = 1300;                        // distância do "olho"

  var VS = [
    'attribute vec3 p; attribute vec2 uv; attribute float f;',
    'uniform vec4 box; uniform vec4 eye; uniform vec4 rot; uniform float top;',
    'varying vec2 v; varying float lit; varying float front;',
    'void main(){',
    '  float lx=(p.x-.5)*box.x, lz=-p.z*box.z;',
    '  float X=rot.x+lx*rot.z+lz*rot.w, Z=rot.y-lx*rot.w+lz*rot.z, Y=top+p.y*box.y;',
    '  float w=1.-Z/' + P + '.;',
    '  gl_Position=vec4((X-eye.x)*2./eye.z+(eye.x*2./eye.z-1.)*w, -((Y-eye.y)*2./eye.w+(eye.y*2./eye.w-1.)*w), 0., w);',
    '  v=uv; front=f; lit=f>.5?1.:(.72+.28*abs(rot.w));',
    '}'].join('\n');
  var FS = [
    'precision mediump float;',
    'varying vec2 v; varying float lit; varying float front;',
    'uniform sampler2D t; uniform float shade; uniform float glare;',
    'void main(){',
    '  vec4 c=texture2D(t,v);',
    // brilho do plástico: uma faixa que corre pela tampa conforme ela gira
    '  float g=max(0.,1.-abs(v.x*.8+v.y*.45-glare)*5.)*.2*front;',
    '  gl_FragColor=vec4(c.rgb*shade*lit+g*shade, min(1.,c.a+g));',
    '}'].join('\n');

  function geometry() {
    var f = FRONT / TEX, s0 = SP0 / TEX, s1 = SP1 / TEX, e0 = ED0 / TEX, e1 = ED1 / TEX, o = [];
    function quad(a, b, c, d, fr) { [a, b, c, a, c, d].forEach(function (x) { o.push(x[0], x[1], x[2], x[3], x[4], fr); }); }
    // x, y, z(0 frente, 1 fundo), u, v
    quad([0, 0, 1, 0, e1], [1, 0, 1, 1, e1], [1, 0, 0, 1, e0], [0, 0, 0, 0, e0], 0);   // em cima
    quad([0, 0, 1, 0, s1], [0, 0, 0, 0, s0], [0, 1, 0, 1, s0], [0, 1, 1, 1, s1], 0);   // lombada
    quad([1, 0, 0, 0, e0], [1, 0, 1, 0, e1], [1, 1, 1, 1, e1], [1, 1, 0, 1, e0], 0);   // lado que abre
    quad([0, 0, 0, 0, 0], [1, 0, 0, 1, 0], [1, 1, 0, 1, f], [0, 1, 0, 0, f], 1);       // frente
    return new Float32Array(o);
  }

  // ---------- textura de uma caixinha ----------
  var cv = null, cx = null;
  function bake(a, img) {
    if (!cv) { cv = document.createElement('canvas'); cv.width = cv.height = TEX; cx = cv.getContext('2d'); }
    var c = cx, g, i;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, TEX, TEX);
    // plástico transparente
    c.fillStyle = 'rgba(150,172,180,.26)';
    c.fillRect(0, 0, TEX, FRONT);
    // capa (encarte)
    var X = 64, Y = 9, W = 439;
    c.fillStyle = '#232327';
    c.fillRect(X, Y, W, W);
    if (img) c.drawImage(img, X, Y, W, W);
    else {
      c.fillStyle = 'rgba(255,255,255,.55)';
      c.font = '500 30px sans-serif';
      c.textAlign = 'center';
      c.fillText(a.name, X + W / 2, Y + W / 2, W - 50);
      c.textAlign = 'left';
    }
    // dobradiça: frisos verticais da tampa
    g = c.createLinearGradient(0, 0, 62, 0);
    [[0, .62], [.06, .62], [.1, .2], [.45, .1], [.62, .16], [.66, .62], [.71, .62], [.75, .14], [.86, .2], [.9, .5], [.95, .5], [1, .08]].forEach(function (s) {
      g.addColorStop(s[0], 'rgba(236,248,250,' + s[1] + ')');
    });
    c.fillStyle = g;
    c.fillRect(0, 0, 62, FRONT);
    // pinos da dobradiça e presilhas que seguram o encarte
    function tab(x, y, w, h, al) {
      c.fillStyle = 'rgba(240,250,252,' + al + ')';
      c.fillRect(x, y, w, h);
      c.strokeStyle = 'rgba(255,255,255,.5)';
      c.lineWidth = 1;
      c.strokeRect(x + .5, y + .5, w - 1, h - 1);
    }
    tab(8, 8, 24, 30, .25); tab(8, FRONT - 38, 24, 30, .25);
    for (i = 0; i < 2; i++) { tab(150 + i * 220, 4, 46, 11, .3); tab(150 + i * 220, FRONT - 15, 46, 11, .3); }
    // contorno brilhante do acrílico
    c.strokeStyle = 'rgba(244,252,253,.75)'; c.lineWidth = 3; c.strokeRect(1.5, 1.5, TEX - 3, FRONT - 3);
    c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 1; c.strokeRect(5.5, 5.5, TEX - 11, FRONT - 11);

    // lombada: cor média da capa, com artista e título, como num CD de verdade
    var r = 44, gr = 44, b = 50;
    if (img) {
      try {
        c.drawImage(img, 0, 0, img.naturalWidth || img.width, img.naturalHeight || img.height, 0, 511, 1, 1);
        var d = c.getImageData(0, 511, 1, 1).data;
        r = d[0] * .8 | 0; gr = d[1] * .8 | 0; b = d[2] * .8 | 0;
      } catch (e) { /* capa sem permissão de leitura: fica a cor neutra */ }
    }
    c.fillStyle = 'rgb(' + r + ',' + gr + ',' + b + ')';
    c.fillRect(0, SP0 - 3, TEX, SP1 - SP0 + 5);
    c.fillStyle = r * .3 + gr * .59 + b * .11 > 140 ? '#151517' : '#f4f2ec';
    c.font = '600 14px sans-serif';
    c.textBaseline = 'middle';
    c.fillText(String(a.artist || '').toUpperCase() + '   ' + a.name, 22, (SP0 + SP1) / 2 + 1, TEX - 44);
    c.textBaseline = 'alphabetic';
    c.fillStyle = 'rgba(255,255,255,.6)'; c.fillRect(0, SP0 - 3, TEX, 5);
    c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(0, SP1 - 2, TEX, 4);

    // borda de acrílico: tampa fina, friso claro e bandeja
    g = c.createLinearGradient(0, ED0, 0, ED1);
    [[0, .85], [.1, .5], [.26, .4], [.3, .95], [.38, .95], [.42, .24], [.85, .34], [.92, .8], [1, .8]].forEach(function (s) {
      g.addColorStop(s[0], 'rgba(206,224,230,' + s[1] + ')');
    });
    c.fillStyle = g;
    c.clearRect(0, ED0 - 2, TEX, TEX - ED0 + 2);
    c.fillRect(0, ED0 - 2, TEX, TEX - ED0 + 2);
    return cv;
  }

  function create(canvas, onChange) {
    var gl = null, opt = { alpha: true, antialias: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' };
    try { gl = canvas.getContext('webgl', opt) || canvas.getContext('experimental-webgl', opt); } catch (e) { gl = null; }
    if (!gl) return null;

    var U = {}, tex = {}, blank = null, stamp = 0, jobs = [], waiting = {}, timer = 0, lost = false, aniso = null;
    var G = { w: 1, h: 1, cw: 1, ch: 1, th: 1, top: 0, eyeX: 0, eyeY: 0, q: 1 };
    var R = { moving: false };

    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    function upload(a, img) {
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bake(a, img));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      gl.generateMipmap(gl.TEXTURE_2D);
      return t;
    }
    function init() {
      var pr = gl.createProgram();
      gl.attachShader(pr, shader(gl.VERTEX_SHADER, VS));
      gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link');
      gl.useProgram(pr);
      ['box', 'eye', 'rot', 'top', 'shade', 'glare'].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, geometry(), gl.STATIC_DRAW);
      [['p', 3, 0], ['uv', 2, 12], ['f', 1, 20]].forEach(function (x) {
        var l = gl.getAttribLocation(pr, x[0]);
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, x[1], gl.FLOAT, false, 24, x[2]);
      });
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.CULL_FACE);
      gl.frontFace(gl.CW); // y cresce para baixo na geometria
      gl.clearColor(0, 0, 0, 0);
      aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      tex = {}; jobs = []; waiting = {};
      blank = upload({ name: '', artist: '' }, null);
    }

    // ---------- fila de capas ----------
    function want(a) {
      var t = tex[a.id];
      if (t) { t.at = ++stamp; return t.t; }
      if (!waiting[a.id]) {
        waiting[a.id] = 1;
        load(a, false);
      }
      return blank;
    }
    function load(a, again) {
      if (!a.img) { push(a, null); return; }
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () {
        if (im.decode) im.decode().then(function () { push(a, im); }, function () { push(a, im); });
        else push(a, im);
      };
      im.onerror = function () {
        if (!again && a.img.indexOf('data:') !== 0) load({ id: a.id, name: a.name, artist: a.artist, img: a.img + (a.img.indexOf('?') < 0 ? '?' : '&') + 'c=1' }, true);
        else push(a, null);
      };
      im.src = a.img;
    }
    function push(a, im) { jobs.push({ a: a, im: im }); arm(); }
    function arm() { if (!timer && jobs.length) timer = setTimeout(work, R.moving ? 140 : 16); }
    function work() {
      timer = 0;
      if (lost || !jobs.length) return;
      var j = jobs.shift(); // uma capa por vez, para não engasgar a animação
      tex[j.a.id] = { t: upload(j.a, j.im), at: ++stamp };
      delete waiting[j.a.id];
      var ids = Object.keys(tex);
      if (ids.length > MAXTEX) {
        ids.sort(function (x, y) { return tex[x].at - tex[y].at; });
        gl.deleteTexture(tex[ids[0]].t);
        delete tex[ids[0]];
      }
      onChange();
      arm();
    }

    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', function () { lost = false; init(); fit(); onChange(); });

    function fit() {
      var d = Math.min(window.devicePixelRatio || 1, 2) * G.q;
      canvas.width = Math.max(1, Math.round(G.w * d));
      canvas.height = Math.max(1, Math.round(G.h * d));
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    R.size = function (w, h, cw, ch, th, top) {
      G.w = w; G.h = h; G.cw = cw; G.ch = ch; G.th = th; G.top = top;
      G.eyeX = w / 2;
      G.eyeY = top - ch * 0.16; // olho um pouco acima: dá para ver a espessura de cima
      fit();
    };
    R.quality = function (q) { G.q = q; fit(); };
    R.preload = function (a) { if (!lost) want(a); };
    // list: do mais distante ao mais próximo, {a, x (centro), z, r (radianos), sh}
    R.render = function (list) {
      if (lost) return;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(U.box, G.cw, G.ch, G.th, 0);
      gl.uniform4f(U.eye, G.eyeX, G.eyeY, G.w, G.h);
      gl.uniform1f(U.top, G.top);
      for (var i = 0; i < list.length; i++) {
        var t = list[i];
        gl.bindTexture(gl.TEXTURE_2D, want(t.a));
        gl.uniform4f(U.rot, t.x, t.z, Math.cos(t.r), Math.sin(t.r));
        gl.uniform1f(U.shade, 1 - t.sh);
        gl.uniform1f(U.glare, 0.78 + t.r * 0.75);
        gl.drawArrays(gl.TRIANGLES, 0, 24);
      }
    };
    function proj(t, lx) {
      var X = t.x + lx * Math.cos(t.r), Z = t.z - lx * Math.sin(t.r), w = 1 - Z / P;
      return { x: (X - G.eyeX) / w + G.eyeX, y0: (G.top - G.eyeY) / w + G.eyeY, y1: (G.top + G.ch - G.eyeY) / w + G.eyeY };
    }
    // qual caixinha está sob o dedo (a lista vem do fundo para a frente)
    R.hit = function (list, x, y) {
      for (var i = list.length - 1; i >= 0; i--) {
        var a = proj(list[i], -G.cw / 2), b = proj(list[i], G.cw / 2);
        if (x >= Math.min(a.x, b.x) - 4 && x <= Math.max(a.x, b.x) + 4 && y >= Math.min(a.y0, b.y0) && y <= Math.max(a.y1, b.y1)) return list[i];
      }
      return null;
    };

    try { init(); } catch (e) { return null; }
    return R;
  }

  return { create: create };
})();
