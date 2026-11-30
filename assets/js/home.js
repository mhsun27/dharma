// Home: an old ink-and-silk landscape mounted across the page like a handscroll, barely moving.
// Mist drifts along the foot of the hills and, where the whole painting doesn't fit, the view
// slides very slowly along it. The mist thickens and thins with the breathing cue (4s in,
// 6s out). In dark mode the same scene is seen at night.
(function () {
  var cv = document.getElementById('field');
  var cue = document.getElementById('cue');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SRC = 'assets/img/xiao-xiang.jpg', IMG_ASPECT = 2000 / 708;
  var INHALE = 4, EXHALE = 6, CYCLE = INHALE + EXHALE;
  var phase = 'in';

  function ease(x) { return 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x))); }
  function breath(t) {
    var c = t % CYCLE;
    return c < INHALE ? ease(c / INHALE) : 1 - ease((c - INHALE) / EXHALE);
  }
  function setCue(t) {
    var next = (t % CYCLE) < INHALE ? 'in' : 'out';
    if (next === phase) return;
    phase = next;
    cue.classList.add('out');
    setTimeout(function () {
      cue.textContent = next === 'in' ? 'breathe in' : 'breathe out';
      cue.classList.remove('out');
    }, 700);
  }
  function isNight() {
    var t = document.documentElement.dataset.theme;
    return t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  var gl = cv.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) { document.body.classList.add('home-still'); return; }   // CSS shows the still painting

  var VERT = 'attribute vec2 p; varying vec2 v; void main(){ v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }';
  var FRAG = [
    'precision highp float;',
    'varying vec2 v;',
    'uniform sampler2D tex;',
    'uniform float time, view, imgAspect, pan, breath, night, reveal;',
    'uniform vec3 paper;',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }',
    'float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * noise(p); p *= 2.02; a *= 0.5; } return s; }',
    'void main(){',
    // fit the painting to the screen: fill the height and slide along its width, like a handscroll
    '  vec2 uv = vec2(v.x, 1.0 - v.y);',
    '  float f = min(1.0, view / imgAspect);',
    '  vec2 p = vec2(pan * (1.0 - f) + uv.x * f, uv.y);',
    '  if (view > imgAspect) p.y = 0.5 + (uv.y - 0.5) * imgAspect / view;',
    '  vec3 col = texture2D(tex, p).rgb * 1.08;',
    // mist drifting along the foot of the hills, thicker on the in-breath
    '  float band = smoothstep(0.20, 0.36, p.y) * (1.0 - smoothstep(0.50, 0.70, p.y));',
    '  float m = fbm(vec2(p.x * 3.2 - time * 0.006, p.y * 7.0 + time * 0.002));',
    '  float mist = smoothstep(0.42, 0.78, m) * band * (0.22 + 0.10 * breath);',
    '  vec3 silk = vec3(0.70, 0.64, 0.47);',
    '  col = mix(col, silk, mist);',
    // the same scene by night
    '  float l2 = dot(col, vec3(0.299, 0.587, 0.114));',
    '  vec3 dusk = vec3(0.30, 0.37, 0.56) * l2 * 0.95 + vec3(0.012, 0.016, 0.03);',
    '  col = mix(col, dusk, night);',
    // the ink soaking into the bare page as it opens
    '  float soak = smoothstep(0.0, 0.35, reveal * 1.35 - fbm(p * vec2(5.0, 2.5)) * 0.35);',
    '  gl_FragColor = vec4(mix(paper, col, soak), 1.0);',
    '}'
  ].join('\n');

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    return s;
  }
  var prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { document.body.classList.add('home-still'); return; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  var U = {};
  ['time', 'view', 'imgAspect', 'pan', 'breath', 'night', 'reveal', 'paper'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
  gl.uniform1f(U.imgAspect, IMG_ASPECT);

  function size() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(cv.clientWidth * dpr);
    cv.height = Math.round(cv.clientHeight * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform1f(U.view, cv.width / cv.height);
    readPaper();
  }
  // the page's own background colour, so the painting can emerge from it
  function readPaper() {
    var m = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || [251, 249, 245];
    gl.uniform3f(U.paper, m[0] / 255, m[1] / 255, m[2] / 255);
  }

  var night = isNight() ? 1 : 0, t0 = null, ready = false;
  function draw(t, since) {
    night += ((isNight() ? 1 : 0) - night) * 0.04;
    gl.uniform1f(U.time, t);
    // one slow pass along the scroll and back, about five minutes each way
    gl.uniform1f(U.pan, 0.5 - 0.42 * Math.cos(since / 300 * Math.PI + 0.9));
    gl.uniform1f(U.breath, breath(t));
    gl.uniform1f(U.night, night);
    gl.uniform1f(U.reveal, Math.min(1, since / 4.5));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function frame(ts) {
    if (t0 === null) t0 = ts;
    var t = ts / 1000;
    draw(t, (ts - t0) / 1000);
    setCue(t);
    requestAnimationFrame(frame);
  }
  function still() { night = isNight() ? 1 : 0; draw(0, 60); }

  var img = new Image();
  img.onload = function () {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    ready = true;
    size();
    document.body.classList.add('home-ready');
    if (reduce) still(); else requestAnimationFrame(frame);
  };
  img.onerror = function () { document.body.classList.add('home-still'); };
  img.src = SRC;

  window.addEventListener('resize', function () { if (!ready) return; size(); if (reduce) still(); });
  document.addEventListener('themechange', function () { if (!ready) return; setTimeout(readPaper, 700); if (reduce) still(); });
})();
