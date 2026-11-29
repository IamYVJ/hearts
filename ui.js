/* Hearts UI: rendering, input, persistence. Rules live in engine.js, bots in ai.js. */
(function () {
  'use strict';
  var E = window.HeartsEngine, AI = window.HeartsAI;
  var NAMES = ['You', 'West', 'North', 'East'];
  var DIRS = { 1: 'left', 3: 'right', 2: 'across', 0: 'hold' };
  var GLYPH = ['♣︎', '♦︎', '♠︎', '♥︎'];
  var SUITWORD = ['clubs', 'diamonds', 'spades', 'hearts'];
  var RANK = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var $ = function (id) { return document.getElementById(id); };
  var el = { hud: $('hud'), meta: $('meta'), status: $('status'), trick: $('trick'), hand: $('hand'),
    pass: $('b-pass'), overlay: $('overlay'), live: $('live'), sound: $('b-sound'), pause: $('b-pause') };

  var state = null, sel = [], holding = null, overlay = null, timer = 0, flashTimer = 0, flash = '';
  var recorded = false, prevTrick = {}, soundOn = false, actx = null;
  var stats = load('hearts.stats', { played: 0, won: 0, moons: 0, best: null });

  // ---------- storage ----------
  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function drop(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function saved() {
    var g = load('hearts.game', null);
    return g && g.v === 1 && g.phase !== 'gameOver' && g.hands ? g : null;
  }
  function persist() { if (state.phase === 'gameOver') drop('hearts.game'); else save('hearts.game', state); }

  // ---------- helpers ----------
  function cardName(c) { var r = E.rankOf(c); return (RANK[r] || r) + ' of ' + SUITWORD[E.suitOf(c)]; }
  function say(t) { el.live.textContent = t; }
  function setFlash(t) {
    flash = t; render(); clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { flash = ''; render(); }, 1600);
  }
  function roundTaken(p) { return state.taken[p].reduce(function (a, c) { return a + E.points(c); }, 0); }

  function cardEl(c, cls) {
    var s = E.suitOf(c), r = E.rankOf(c), b = document.createElement('button');
    b.type = 'button'; b.dataset.id = c;
    b.className = 'card' + (s === 1 || s === 3 ? ' red' : '') + (c === E.QS ? ' qs' : '') + (cls ? ' ' + cls : '');
    b.setAttribute('aria-label', cardName(c));
    b.innerHTML = '<span class="r">' + (RANK[r] || r) + '</span><span class="s">' + GLYPH[s] + '</span><span class="pip">' + GLYPH[s] + '</span>';
    return b;
  }

  // ---------- render ----------
  function render() {
    if (!state) return;
    var s = state, i;

    // HUD
    var low = Math.min.apply(null, s.scores), h = '';
    for (i = 0; i < 4; i++) {
      var t = s.phase === 'play' ? roundTaken(i) : 0;
      h += '<div class="hud__item' + (s.scores[i] === low && s.history.length ? ' lead' : '') + '"><span class="hud__k">' + NAMES[i] +
        '</span><span class="hud__v">' + s.scores[i] + (t ? '<small>+' + t + '</small>' : '') + '</span></div>';
    }
    el.hud.innerHTML = h;

    // meta + status
    var dir = DIRS[s.passDir];
    el.meta.textContent = 'Round ' + (s.round + 1) + ' · ' + (dir === 'hold' ? 'No pass' : 'Pass ' + dir) +
      (s.phase === 'play' || s.phase === 'roundEnd' ? ' · Trick ' + Math.min(s.tricksDone + (holding ? 0 : 1), 13) + '/13' : '') +
      (s.heartsBroken ? ' · Hearts broken' : '');
    var msg = '';
    if (flash) msg = flash;
    else if (s.phase === 'pass') msg = s.passSel[0] ? 'Waiting for the others…' : 'Choose three cards to pass ' + dir + '.';
    else if (holding) msg = '<b>' + NAMES[holding.winner] + '</b> takes the trick' + trickPts(holding);
    else if (s.phase === 'play') msg = s.turn === 0 ? (s.firstTrick ? 'Your lead. Open with the 2♣︎.' : 'Your turn.') : '<b>' + NAMES[s.turn] + '</b> is thinking…';
    el.status.innerHTML = msg;

    // seats
    for (i = 1; i < 4; i++) {
      var seat = $('seat-' + i), n = s.hands[i].length, ticks = '';
      for (var k = 0; k < n; k++) ticks += '<i></i>';
      var took = s.phase === 'play' ? roundTaken(i) : 0;
      seat.className = 'seat seat--' + 'xwne'[i] + (s.phase === 'play' && !holding && s.turn === i ? ' turn' : '');
      seat.innerHTML = '<span class="seat__name">' + NAMES[i] + '</span><span class="backs" aria-hidden="true">' + ticks +
        '</span><span class="seat__took">' + (took ? 'took <b>' + took + '</b>' : '') + '</span>';
    }

    renderTrick();
    renderHand();
  }

  function trickPts(t) {
    var p = t.cards.reduce(function (a, x) { return a + E.points(x.card); }, 0);
    return p ? ' · <b>+' + p + '</b>' : '';
  }

  function renderTrick() {
    var cards = holding ? holding.cards : state.trick.cards, now = {};
    el.trick.innerHTML = '';
    cards.forEach(function (p) {
      var c = cardEl(p.card, 't-' + p.seat + (prevTrick[p.card] ? ' old' : '') + (holding && holding.winner === p.seat ? ' win' : ''));
      c.tabIndex = -1; c.setAttribute('aria-hidden', 'true'); c.disabled = true;
      now[p.card] = 1; el.trick.appendChild(c);
    });
    prevTrick = now;
  }

  function renderHand() {
    var s = state, hand = s.hands[0], focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : null;
    var legal = s.phase === 'play' && s.turn === 0 && !holding ? E.legalMoves(s, 0) : null;
    el.hand.innerHTML = '';
    el.hand.className = 'hand' + (s.phase === 'play' && !legal ? ' wait' : '');
    hand.forEach(function (c) {
      var cls = '';
      if (s.phase === 'pass' && !s.passSel[0] && sel.indexOf(c) >= 0) cls = 'sel';
      else if (legal) cls = legal.indexOf(c) >= 0 ? 'legal' : 'off';
      var b = cardEl(c, cls);
      if (cls === 'off') b.setAttribute('aria-disabled', 'true');
      if (s.phase === 'play' && s.tricksDone < 2 && s.received[0].indexOf(c) >= 0) b.insertAdjacentHTML('beforeend', '<span class="tag" title="Received"></span>');
      el.hand.appendChild(b);
    });
    var first = el.hand.firstChild;
    if (first) {
      var cw = first.offsetWidth, avail = el.hand.clientWidth, n = hand.length;
      var step = n > 1 ? Math.min(cw * 0.72, (avail - cw - 2) / (n - 1)) : 0;
      el.hand.style.setProperty('--ml', (step - cw) + 'px');
    }
    if (focused) { var f = el.hand.querySelector('[data-id="' + focused + '"]'); if (f) f.focus({ preventScroll: true }); }

    var canPass = s.phase === 'pass' && !s.passSel[0];
    el.pass.hidden = !(canPass && sel.length === 3);
    el.pass.textContent = 'Pass ' + DIRS[s.passDir];
  }

  // ---------- flow ----------
  function blocked() { return overlay !== null; }

  function advance() {
    clearTimeout(timer);
    render();
    if (!state || blocked() || holding) return;
    var s = state;
    if (s.phase === 'pass') {
      for (var p = 1; p < 4; p++) if (!state.passSel[p]) state = E.submitPass(state, p, AI.choosePass(state.hands[p]));
      persist(); render();
    } else if (s.phase === 'play') {
      if (s.turn !== 0) timer = setTimeout(botStep, reduced ? 250 : 620);
    } else if (s.phase === 'roundEnd' || s.phase === 'gameOver') {
      showRoundEnd();
    }
  }

  function botStep() {
    if (blocked() || holding || !state || state.phase !== 'play' || state.turn === 0) return;
    play(state.turn, AI.chooseCard(state, state.turn));
  }

  function play(seat, card) {
    var before = state.tricksDone;
    state = E.playCard(state, seat, card);
    say(NAMES[seat] + ' plays ' + cardName(card));
    blip(card === E.QS ? 'thud' : 'tick');
    persist();
    if (state.tricksDone > before) {
      holding = state.lastTrick;
      say(NAMES[holding.winner] + ' takes the trick');
      render();
      clearTimeout(timer);
      timer = setTimeout(function () { holding = null; advance(); }, reduced ? 800 : 1050);
    } else advance();
  }

  function onHand(e) {
    var b = e.target.closest('.card'); if (!b || !state) return;
    var c = +b.dataset.id, s = state;
    if (s.phase === 'pass' && !s.passSel[0]) {
      var i = sel.indexOf(c);
      if (i >= 0) sel.splice(i, 1); else if (sel.length < 3) sel.push(c);
      render();
    } else if (s.phase === 'play' && s.turn === 0 && !holding && !blocked()) {
      if (E.legalMoves(s, 0).indexOf(c) >= 0) play(0, c); else setFlash(why(c));
    }
  }

  function why(c) {
    var s = state;
    if (s.firstTrick && !s.trick.cards.length) return 'The 2♣︎ opens the round.';
    if (!s.trick.cards.length) return 'Hearts have not been broken yet.';
    var led = E.suitOf(s.trick.cards[0].card);
    if (E.suitOf(c) !== led) return 'Follow suit: ' + SUITWORD[led] + '.';
    return 'No points on the first trick.';
  }

  function doPass() {
    if (!state || state.phase !== 'pass' || sel.length !== 3) return;
    var mine = sel.slice(); sel = [];
    state = E.submitPass(state, 0, mine);
    say('Passed three cards ' + DIRS[state.passDir]);
    persist(); advance();
  }

  function startGame() {
    clearTimeout(timer); holding = null; sel = []; prevTrick = {}; recorded = false; flash = '';
    state = E.newGame(); persist(); closeOverlay(true); advance();
  }
  function resumeGame(g) {
    clearTimeout(timer); holding = null; sel = []; prevTrick = {}; recorded = false;
    state = g; closeOverlay(true); advance();
  }

  // ---------- overlays ----------
  function open(kind, html) {
    overlay = kind; el.overlay.innerHTML = html; el.overlay.hidden = false;
    clearTimeout(timer);
    el.pause.textContent = kind === 'pause' ? 'Resume' : 'Pause';
    var b = el.overlay.querySelector('[data-act]'); if (b) b.focus({ preventScroll: true });
  }
  function closeOverlay(silent) {
    if (overlay === null) return;
    overlay = null; el.overlay.hidden = true; el.overlay.innerHTML = '';
    el.pause.textContent = 'Pause';
    if (!silent) advance();
  }
  function btn(act, label, primary) { return '<button class="btn' + (primary ? ' primary' : '') + '" type="button" data-act="' + act + '">' + label + '</button>'; }

  function sheet(withNow) {
    var s = state, h = s.history, rows = '', i;
    h.forEach(function (r, n) {
      rows += '<tr><td>' + (n + 1) + '</td>';
      for (i = 0; i < 4; i++) rows += '<td' + (r.moon === i ? ' class="moon">' + r.pts[i] + '<small> moon</small>' : '>' + r.pts[i]) + '</td>';
      rows += '</tr>';
    });
    if (!h.length) rows = '<tr><td colspan="5">No rounds finished yet.</td></tr>';
    return '<div class="scroll"><table class="sheet"><thead><tr><th>Round</th>' + NAMES.map(function (n) { return '<th>' + n + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows + '</tbody><tfoot><tr><td>Total</td>' + s.scores.map(function (v) { return '<td>' + v + '</td>'; }).join('') + '</tr></tfoot></table></div>';
  }

  function showScores() { if (!state) return; open('scores', '<p class="label">Score sheet</p><h2 class="h2">Lowest wins.</h2>' + sheet() + '<div class="actions">' + btn('close', 'Close', true) + '</div>'); }
  function showRules() {
    open('rules', '<p class="label">How it plays</p><h2 class="h2">Rules</h2><ul class="rules">' +
      '<li>Four players, thirteen cards each. Play thirteen tricks per round.</li>' +
      '<li>Every heart you take costs 1 point. The queen of spades costs 13. Aim for the lowest total.</li>' +
      '<li>Each round begins by passing three cards: left, right, across, then none, and around again.</li>' +
      '<li>Whoever holds the 2♣︎ opens. Follow the led suit if you can; otherwise play anything, except no points on the first trick.</li>' +
      '<li>Hearts cannot lead until a heart or the queen of spades has been played, unless you hold only hearts.</li>' +
      '<li>Take every heart and the queen in one round and you shoot the moon: you score 0 and the others score 26 each.</li>' +
      '<li>The game ends when someone reaches 100. The lowest score wins.</li></ul>' +
      '<div class="actions">' + btn('close', 'Close', true) + '</div>');
  }
  function showIntro() {
    var g = saved();
    open('intro', '<p class="label">A small game</p><h2 class="display">Hearts<span class="accent">.</span></h2>' +
      '<p class="sub">Four players. Thirteen tricks. Take as little as you can.</p>' +
      '<div class="actions">' + (g ? btn('continue', 'Continue', true) + btn('new', 'New game') : btn('new', 'Play', true)) + btn('rules', 'Rules') + '</div>');
    el.overlay.__saved = g;
  }
  function showConfirm() {
    open('confirm', '<p class="label">New game</p><h2 class="h2">Start over?</h2><p class="sub">The current game will be lost.</p>' +
      '<div class="actions">' + btn('new', 'New game', true) + btn('close', 'Cancel') + '</div>');
  }
  function showPause() { open('pause', '<p class="label">Paused</p><h2 class="h2">Take a breath.</h2><div class="actions">' + btn('close', 'Resume', true) + '</div>'); }

  function showRoundEnd() {
    var s = state, last = s.history[s.history.length - 1], over = s.phase === 'gameOver', body;
    if (over) {
      var w = E.winners(s.scores)[0];
      if (!recorded) {
        recorded = true; stats.played++;
        if (w === 0) stats.won++;
        if (s.history.some(function (r) { return r.moon === 0; })) stats.moons++;
        if (stats.best === null || s.scores[0] < stats.best) stats.best = s.scores[0];
        save('hearts.stats', stats); drop('hearts.game');
      }
      body = '<p class="label">Game over</p><h2 class="display">' + (w === 0 ? 'You win' : NAMES[w] + ' wins') + '<span class="accent">.</span></h2>' + sheet() +
        '<p class="label">Played ' + stats.played + ' · Won ' + stats.won + ' · Moons ' + stats.moons + ' · Best ' + stats.best + '</p>' +
        '<div class="actions">' + btn('new', 'New game', true) + '</div>';
    } else {
      var note = last.moon >= 0 ? (last.moon === 0 ? 'You shot the moon.' : NAMES[last.moon] + ' shot the moon.') : 'Round ' + s.history.length + ' complete.';
      body = '<p class="label">Round ' + s.history.length + '</p><h2 class="h2">' + note + '</h2>' + sheet() +
        '<div class="actions">' + btn('next', 'Next round', true) + '</div>';
    }
    open(over ? 'gameOver' : 'roundEnd', body);
  }

  el.overlay.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var a = b.dataset.act;
    if (a === 'close') closeOverlay();
    else if (a === 'new') startGame();
    else if (a === 'continue') resumeGame(el.overlay.__saved);
    else if (a === 'rules') showRules();
    else if (a === 'next') { state = E.nextRound(state); sel = []; prevTrick = {}; persist(); closeOverlay(true); advance(); }
  });

  // ---------- sound / theme ----------
  function blip(kind) {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain(), f = kind === 'thud' ? 110 : 520, d = kind === 'thud' ? .25 : .06;
      o.type = 'sine'; o.frequency.value = f; g.gain.value = .08;
      g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + d);
      o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + d);
    } catch (e) {}
  }
  function setSound(on) { soundOn = on; el.sound.textContent = on ? 'Sound on' : 'Sound off'; save('hearts.sound', on); if (on) blip('tick'); }
  function toggleTheme() {
    var root = document.documentElement, cur = root.getAttribute('data-theme') ||
      (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var next = cur === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('hearts.theme', next); } catch (e) {}
  }

  // ---------- wiring ----------
  function togglePause() { if (overlay === 'pause') closeOverlay(); else if (overlay === null && state && state.phase === 'play') showPause(); }
  function newClicked() {
    if (overlay === 'confirm') return closeOverlay();
    if (state && state.phase !== 'gameOver' && overlay !== 'intro') showConfirm(); else startGame();
  }
  el.hand.addEventListener('click', onHand);
  el.pass.addEventListener('click', doPass);
  $('b-new').addEventListener('click', newClicked);
  el.pause.addEventListener('click', togglePause);
  $('b-scores').addEventListener('click', function () { if (overlay === 'scores') closeOverlay(); else if (overlay === null) showScores(); });
  $('b-rules').addEventListener('click', function () { if (overlay === 'rules') closeOverlay(); else if (overlay === null || overlay === 'intro') showRules(); });
  el.sound.addEventListener('click', function () { setSound(!soundOn); });
  $('b-theme').addEventListener('click', toggleTheme);
  window.addEventListener('resize', function () { if (state) renderHand(); });

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key;
    if (k === 'Escape' && overlay && overlay !== 'intro' && overlay !== 'roundEnd' && overlay !== 'gameOver') { closeOverlay(); return; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      var cards = [].slice.call(el.hand.querySelectorAll('.card')); if (!cards.length || overlay) return;
      var i = cards.indexOf(document.activeElement);
      i = i < 0 ? (k === 'ArrowRight' ? 0 : cards.length - 1) : Math.max(0, Math.min(cards.length - 1, i + (k === 'ArrowRight' ? 1 : -1)));
      cards[i].focus(); e.preventDefault(); return;
    }
    if (overlay === 'intro') return;
    k = k.toLowerCase();
    if (k === 'p') togglePause();
    else if (k === 'n') newClicked();
    else if (k === 's') { if (overlay === 'scores') closeOverlay(); else if (overlay === null) showScores(); }
    else if (k === '?' || k === '/') { if (overlay === 'rules') closeOverlay(); else if (overlay === null) showRules(); }
    else if (k === 'm') setSound(!soundOn);
    else if (k === 't') toggleTheme();
  });

  // Pause automatically when the tab is hidden mid-game.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && overlay === null && state && state.phase === 'play') showPause();
  });

  // ---------- boot ----------
  soundOn = !!load('hearts.sound', false);
  el.sound.textContent = soundOn ? 'Sound on' : 'Sound off';
  var g0 = saved();
  state = g0 || E.newGame();
  render();
  showIntro();
})();
