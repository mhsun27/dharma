// Guided Meditation page: recordings list and audio player bar.
(function () {

  // ---- Recordings -------------------------------------------------------
  // Add a recording: put the MP3 in /audio and fill in an entry below.
  // level groups the list (Beginner, Intermediate, Advanced); theme is the filter tag.
  // Leave src empty to show the entry as "coming soon".
  var TRACKS = [
    { title: 'Preliminary practice I - Breathing exercise & Body Scanning', level: 'Beginner', theme: 'Foundations', length: '12 min', src: 'audio/breathing-body-scan.m4a' },
    { title: 'Preliminary practice II - Your Spiritual Teacher', level: 'Beginner', theme: 'Foundations', length: '16 min', src: 'audio/spiritual-teacher.m4a' },
    { title: 'Loving-kindness meditation I - The strangers our lives depend on', level: 'Beginner', theme: 'Love/Compassion', length: '18 min', src: 'audio/loving-kindness-strangers.m4a' },
    { title: 'Loving-kindness meditation II', level: 'Beginner', theme: 'Love/Compassion', length: '— min', src: '' },
    { title: 'Tonglen meditation', level: 'Intermediate', theme: 'Love/Compassion', length: '— min', src: '' },
    { title: 'Single-point focus meditation', level: 'Intermediate', theme: 'Concentration', length: '— min', src: '' }
  ];
  var LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

  // ---- Listen counter ---------------------------------------------------
  // Counts plays with GoatCounter (free, no cookies). Put the account code here,
  // e.g. 'minghao' for https://minghao.goatcounter.com. Empty = nothing is sent.
  var GOATCOUNTER = 'minghao';
  var SPEEDS = [0.75, 1, 1.25, 1.5];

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
    if (audio.duration && audio.currentTime / audio.duration > 0.9) count('finish');
  });
  range.addEventListener('input', function () { seeking = true; });
  range.addEventListener('change', function () {
    if (audio.duration) audio.currentTime = (range.value / 1000) * audio.duration;
    seeking = false;
  });

  // back 15 seconds
  document.getElementById('p-back').addEventListener('click', function () {
    audio.currentTime = Math.max(0, audio.currentTime - 15);
  });

  // playback speed, remembered between visits
  var speedBtn = document.getElementById('p-speed');
  var speed = 1;
  try { var saved = Number(localStorage.getItem('speed')); if (SPEEDS.indexOf(saved) >= 0) speed = saved; } catch (e) {}
  function setSpeed(v) {
    speed = v;
    audio.playbackRate = v;
    audio.defaultPlaybackRate = v;
    speedBtn.textContent = v + '×';
    speedBtn.setAttribute('aria-label', 'Playback speed ' + v + '×');
    try { localStorage.setItem('speed', v); } catch (e) {}
  }
  setSpeed(speed);
  audio.addEventListener('loadedmetadata', function () { audio.playbackRate = speed; });
  speedBtn.addEventListener('click', function () {
    setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]);
  });

  // lock-screen and headphone controls on phones
  if ('mediaSession' in navigator) {
    var ms = navigator.mediaSession;
    ms.setActionHandler('play', function () { audio.play(); });
    ms.setActionHandler('pause', function () { audio.pause(); });
    try { ms.setActionHandler('seekbackward', function () { audio.currentTime = Math.max(0, audio.currentTime - 15); }); } catch (e) {}
    try { ms.setActionHandler('seekforward', function () { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 15); }); } catch (e) {}
    audio.addEventListener('play', function () {
      ms.metadata = new MediaMetadata({ title: TRACKS[current].title, artist: 'Minghao', album: 'Guided meditation' });
    });
  }

  // count a play once per track per page visit, and a finish at 90%
  var counted = {};
  audio.addEventListener('playing', function () { count('listen'); });
  function count(kind) {
    if (!GOATCOUNTER || current < 0) return;
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return; // don't count local testing
    var slug = TRACKS[current].src.split('/').pop().replace(/\.[^.]+$/, '');
    var key = kind + '/' + slug;
    if (counted[key]) return;
    counted[key] = true;
    var url = 'https://' + GOATCOUNTER + '.goatcounter.com/count?e=true' +
      '&p=' + encodeURIComponent(key) +
      '&t=' + encodeURIComponent((kind === 'listen' ? 'Played: ' : 'Finished: ') + TRACKS[current].title) +
      '&rnd=' + Math.random().toString(36).slice(2);
    new Image().src = url;
  }
})();
