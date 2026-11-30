// Guided Meditation page: recordings list, audio player bar, and the meditation timer.
(function () {

  // ---- Recordings -------------------------------------------------------
  // Add a recording: put the MP3 in /audio and fill in an entry below.
  // level groups the list (Beginner, Intermediate, Advanced); theme is the filter tag.
  // Leave src empty to show the entry as "coming soon".
  var TRACKS = [
    { title: 'Breathing exercise', level: 'Beginner', theme: 'Breath', length: '— min', src: '' },
    { title: 'Preliminary meditation', level: 'Beginner', theme: 'Foundations', length: '— min', src: '' },
    { title: 'Loving-kindness meditation I', level: 'Beginner', theme: 'Love', length: '— min', src: '' },
    { title: 'Loving-kindness meditation II', level: 'Beginner', theme: 'Love', length: '— min', src: '' },
    { title: 'Tonglen meditation', level: 'Intermediate', theme: 'Compassion', length: '— min', src: '' },
    { title: 'Single-point focus meditation', level: 'Intermediate', theme: 'Concentration', length: '— min', src: '' }
  ];
  var LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

  var ICON_PLAY = '<svg viewBox="0 0 12 12"><path d="M2.5 1.2v9.6L10.5 6z"/></svg>';
  var ICON_PAUSE = '<svg viewBox="0 0 12 12"><path d="M2.5 1.5h2.4v9H2.5zM7.1 1.5h2.4v9H7.1z"/></svg>';

  var list = document.getElementById('tracks');
  document.getElementById('track-count').textContent = TRACKS.length + ' recordings';

  // the list, grouped by level
  LEVELS.forEach(function (level) {
    var inLevel = TRACKS.filter(function (tr) { return tr.level === level; });
    if (!inLevel.length) return;
    var head = document.createElement('li');
    head.className = 'level-head mono';
    head.dataset.level = level;
    head.textContent = level;
    list.appendChild(head);
    inLevel.forEach(function (tr) {
      var i = TRACKS.indexOf(tr);
      var li = document.createElement('li');
      li.className = 'track';
      li.dataset.i = i;
      li.dataset.theme = tr.theme;
      li.dataset.level = level;
      var soon = !tr.src;
      var meta = soon ? 'Coming soon' : tr.length;
      li.innerHTML =
        '<span class="idx mono">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<div><div class="t-title' + (tr.title.charAt(0) === '[' ? ' ph' : '') + '"></div>' +
        '<div class="t-sub mono"></div></div>' +
        '<span class="t-meta mono"></span>' +
        '<button class="play" ' + (soon ? 'disabled aria-label="Recording coming soon"' : 'aria-label="Play"') + '>' + ICON_PLAY + '</button>';
      li.querySelector('.t-title').textContent = tr.title;
      li.querySelector('.t-sub').textContent = meta;
      li.querySelector('.t-meta').textContent = meta;
      li.querySelector('.play').addEventListener('click', function () { playTrack(i); });
      list.appendChild(li);
    });
  });

  // theme filter: All, then each theme in the order it first appears
  var chips = document.getElementById('theme-chips');
  var themes = ['All'];
  TRACKS.forEach(function (tr) { if (themes.indexOf(tr.theme) < 0) themes.push(tr.theme); });
  themes.forEach(function (th) {
    var b = document.createElement('button');
    b.className = 'chip';
    b.textContent = th;
    b.setAttribute('aria-pressed', th === 'All' ? 'true' : 'false');
    b.addEventListener('click', function () {
      chips.querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); });
      var shown = {};
      list.querySelectorAll('.track').forEach(function (row) {
        var on = th === 'All' || row.dataset.theme === th;
        row.hidden = !on;
        if (on) shown[row.dataset.level] = true;
      });
      list.querySelectorAll('.level-head').forEach(function (h) { h.hidden = !shown[h.dataset.level]; });
    });
    chips.appendChild(b);
  });

  // ---- Player bar -------------------------------------------------------
  var audio = new Audio();
  audio.preload = 'metadata';
  var current = -1;
  var bar = document.getElementById('player');
  var toggle = document.getElementById('p-toggle');
  var range = document.getElementById('p-range');
  var timeEl = document.getElementById('p-time');
  var seeking = false;

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function syncIcons() {
    var playing = !audio.paused;
    toggle.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    toggle.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    list.querySelectorAll('.track').forEach(function (row) {
      var on = Number(row.dataset.i) === current && playing;
      row.classList.toggle('playing', on);
      var b = row.querySelector('.play');
      if (!b.disabled) { b.innerHTML = on ? ICON_PAUSE : ICON_PLAY; b.setAttribute('aria-label', on ? 'Pause' : 'Play'); }
    });
  }
  function playTrack(i) {
    if (i === current) { audio.paused ? audio.play() : audio.pause(); return; }
    current = i;
    audio.src = TRACKS[i].src;
    document.getElementById('p-title').textContent = TRACKS[i].title;
    bar.classList.add('show');
    audio.play();
  }
  toggle.addEventListener('click', function () { if (current >= 0) playTrack(current); });
  audio.addEventListener('play', syncIcons);
  audio.addEventListener('pause', syncIcons);
  audio.addEventListener('ended', syncIcons);
  audio.addEventListener('timeupdate', function () {
    if (!seeking && audio.duration) range.value = (audio.currentTime / audio.duration) * 1000;
    timeEl.textContent = fmt(audio.currentTime) + ' / ' + fmt(audio.duration);
  });
  range.addEventListener('input', function () { seeking = true; });
  range.addEventListener('change', function () {
    if (audio.duration) audio.currentTime = (range.value / 1000) * audio.duration;
    seeking = false;
  });

  // ---- Bell (synthesised singing bowl) ----------------------------------
  var ac = null;
  function ensureAudio() {
    if (!ac) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function bell(delay) {
    if (!ac) return;
    var when = ac.currentTime + 0.03 + (delay || 0);
    var master = ac.createGain();
    master.gain.value = 0.32;
    master.connect(ac.destination);
    var f0 = 196;
    // [frequency ratio, amplitude, decay seconds]
    var partials = [[1, 1, 8], [2.71, 0.42, 5.5], [5.15, 0.2, 3.5], [8.43, 0.09, 2.2], [12.4, 0.04, 1.4]];
    partials.forEach(function (p) {
      [0, 1].forEach(function (beat) {
        var o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine';
        o.frequency.value = f0 * p[0] * (beat ? 1.0032 : 1);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(p[1] * (beat ? 0.45 : 1) * 0.5, when + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, when + p[2]);
        o.connect(g); g.connect(master);
        o.start(when); o.stop(when + p[2] + 0.1);
      });
    });
  }
  document.getElementById('test-bell').addEventListener('click', function () { ensureAudio(); bell(); });

  // ---- Timer ------------------------------------------------------------
  var minutes = 10, interval = 0;
  var preview = document.getElementById('timer-preview');
  var custom = document.getElementById('dur-custom');

  function press(group, btn) {
    group.querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', c === btn); });
  }
  function showPreview() { preview.textContent = minutes + ':00'; }

  var durChips = document.getElementById('dur-chips');
  durChips.querySelectorAll('.chip').forEach(function (c) {
    c.addEventListener('click', function () {
      minutes = +c.dataset.min; custom.value = ''; press(durChips, c); showPreview();
    });
  });
  custom.addEventListener('input', function () {
    var v = Math.round(+custom.value);
    if (v >= 1 && v <= 180) { minutes = v; press(durChips, null); showPreview(); }
  });
  var intChips = document.getElementById('int-chips');
  intChips.querySelectorAll('.chip').forEach(function (c) {
    c.addEventListener('click', function () { interval = +c.dataset.int; press(intChips, c); });
  });

  var sit = document.getElementById('sit');
  var sitTime = document.getElementById('sit-time');
  var sitStatus = document.getElementById('sit-status');
  var pauseBtn = document.getElementById('sit-pause');
  var endBtn = document.getElementById('sit-end');
  var total, elapsedBefore, startedAt, running, finished, lastInterval, tick, wakeLock = null;

  function requestWake() {
    if (!('wakeLock' in navigator)) return;
    navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }).catch(function () {});
  }
  function releaseWake() { if (wakeLock) { wakeLock.release().catch(function () {}); wakeLock = null; } }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && running) requestWake();
  });

  function elapsed() { return elapsedBefore + (running ? (Date.now() - startedAt) / 1000 : 0); }

  function update() {
    var el = elapsed();
    var remaining = Math.max(0, total - el);
    sitTime.textContent = fmt(Math.ceil(remaining));
    if (interval > 0) {
      var count = Math.floor(el / (interval * 60));
      if (count > lastInterval && remaining > 3) { lastInterval = count; bell(); }
    }
    if (remaining <= 0 && !finished) finish();
  }

  function begin() {
    ensureAudio();
    total = minutes * 60;
    elapsedBefore = 0; startedAt = Date.now();
    running = true; finished = false; lastInterval = 0;
    sitStatus.textContent = '';
    pauseBtn.hidden = false; pauseBtn.textContent = 'Pause';
    endBtn.textContent = 'End';
    sit.classList.remove('paused');
    sit.hidden = false;
    requestAnimationFrame(function () { sit.classList.add('open'); });
    bell(0.6);
    requestWake();
    update();
    tick = setInterval(update, 250);
  }
  function finish() {
    finished = true; running = false;
    clearInterval(tick);
    sitTime.textContent = '0:00';
    sitStatus.textContent = 'session complete · ' + minutes + ' min';
    pauseBtn.hidden = true;
    endBtn.textContent = 'Close';
    sit.classList.add('paused');
    bell(0); bell(3.5); bell(7);
    releaseWake();
  }
  function close() {
    clearInterval(tick);
    running = false;
    releaseWake();
    sit.classList.remove('open');
    setTimeout(function () { sit.hidden = true; }, 900);
  }

  document.getElementById('timer-start').addEventListener('click', begin);
  pauseBtn.addEventListener('click', function () {
    if (running) {
      elapsedBefore = elapsed(); running = false;
      pauseBtn.textContent = 'Resume'; sitStatus.textContent = 'paused';
      sit.classList.add('paused');
    } else {
      startedAt = Date.now(); running = true;
      pauseBtn.textContent = 'Pause'; sitStatus.textContent = '';
      sit.classList.remove('paused');
    }
  });
  endBtn.addEventListener('click', close);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sit.hidden) close(); });
})();
