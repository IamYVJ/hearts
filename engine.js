/* Hearts engine: pure rules, no DOM. Every function returns a new state.
   Cards are ints 0..51: suit = floor(id/13) (0 clubs, 1 diamonds, 2 spades, 3 hearts), rank = id%13 + 2 (2..14).
   Seats: 0 you (south), 1 west, 2 north, 3 east; play runs clockwise, so the next seat is (s+1)%4. */
(function (root) {
  'use strict';

  var CLUBS = 0, DIAMONDS = 1, SPADES = 2, HEARTS = 3;
  var TWO_CLUBS = 0;
  var QS = SPADES * 13 + 10; // queen of spades
  var LIMIT = 100;

  function suitOf(id) { return Math.floor(id / 13); }
  function rankOf(id) { return id % 13 + 2; }
  function points(id) { return suitOf(id) === HEARTS ? 1 : id === QS ? 13 : 0; }
  function clone(s) { return JSON.parse(JSON.stringify(s)); }
  function sortHand(h) { return h.slice().sort(function (a, b) { return a - b; }); }

  // mulberry32, state kept in s.rngState so a game is reproducible and savable
  function rand(s) {
    var a = (s.rngState = (s.rngState + 0x6D2B79F5) | 0);
    var t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Left = cards go to the next seat clockwise.
  function passDirection(round) { return [1, 3, 2, 0][round % 4]; }

  function newGame(seed) {
    if (seed == null) seed = Math.floor(Math.random() * 4294967296);
    var s = { v: 1, seed: seed, rngState: seed | 0, round: 0, phase: 'pass', scores: [0, 0, 0, 0], history: [] };
    return deal(s);
  }

  function deal(state) {
    var s = clone(state);
    var deck = [], i, j, t;
    for (i = 0; i < 52; i++) deck.push(i);
    for (i = 51; i > 0; i--) { j = Math.floor(rand(s) * (i + 1)); t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
    s.hands = [0, 1, 2, 3].map(function (p) { return sortHand(deck.slice(p * 13, p * 13 + 13)); });
    s.passDir = passDirection(s.round);
    s.passSel = [null, null, null, null];
    s.received = [[], [], [], []];
    s.taken = [[], [], [], []];
    s.roundPts = [0, 0, 0, 0];
    s.moon = -1;
    s.heartsBroken = false;
    s.firstTrick = true;
    s.tricksDone = 0;
    s.roundPlays = [];
    s.lastTrick = null;
    s.trick = { leader: 0, cards: [] };
    s.turn = -1;
    s.phase = 'pass';
    if (s.passDir === 0) startPlay(s);
    return s;
  }

  function startPlay(s) {
    var leader = 0;
    for (var p = 0; p < 4; p++) if (s.hands[p].indexOf(TWO_CLUBS) >= 0) leader = p;
    s.phase = 'play';
    s.turn = leader;
    s.trick = { leader: leader, cards: [] };
  }

  function submitPass(state, seat, cards) {
    if (state.phase !== 'pass') throw new Error('not passing');
    if (state.passSel[seat]) throw new Error('already passed');
    if (cards.length !== 3 || new Set(cards).size !== 3) throw new Error('need three distinct cards');
    cards.forEach(function (c) { if (state.hands[seat].indexOf(c) < 0) throw new Error('card not in hand'); });
    var s = clone(state);
    s.passSel[seat] = cards.slice();
    if (s.passSel.every(Boolean)) {
      var hands = s.hands.map(function (h, p) {
        return h.filter(function (c) { return s.passSel[p].indexOf(c) < 0; });
      });
      for (var p = 0; p < 4; p++) {
        var to = (p + s.passDir) % 4;
        s.received[to] = s.passSel[p].slice();
        hands[to] = hands[to].concat(s.passSel[p]);
      }
      s.hands = hands.map(sortHand);
      startPlay(s);
    }
    return s;
  }

  function legalMoves(state, seat) {
    if (state.phase !== 'play' || state.turn !== seat) return [];
    var hand = state.hands[seat];
    var cards = state.trick.cards;
    var out;
    if (!cards.length) {
      if (state.firstTrick) return [TWO_CLUBS];
      if (state.heartsBroken) return hand.slice();
      out = hand.filter(function (c) { return suitOf(c) !== HEARTS; });
      return out.length ? out : hand.slice();
    }
    var led = suitOf(cards[0].card);
    out = hand.filter(function (c) { return suitOf(c) === led; });
    if (out.length) return out;
    if (state.firstTrick) {
      out = hand.filter(function (c) { return points(c) === 0; });
      if (out.length) return out;
    }
    return hand.slice();
  }

  function trickWinner(trick) {
    var led = suitOf(trick.cards[0].card), best = trick.cards[0];
    trick.cards.forEach(function (p) {
      if (suitOf(p.card) === led && rankOf(p.card) > rankOf(best.card)) best = p;
    });
    return best.seat;
  }

  function scoreRound(taken) {
    var pts = taken.map(function (t) { return t.reduce(function (a, c) { return a + points(c); }, 0); });
    var moon = pts.indexOf(26);
    if (moon >= 0) pts = pts.map(function (_, p) { return p === moon ? 0 : 26; });
    return { pts: pts, moon: moon };
  }

  function playCard(state, seat, card) {
    if (legalMoves(state, seat).indexOf(card) < 0) throw new Error('illegal move');
    var s = clone(state);
    s.hands[seat] = s.hands[seat].filter(function (c) { return c !== card; });
    s.trick.cards.push({ seat: seat, card: card });
    if (suitOf(card) === HEARTS || card === QS) s.heartsBroken = true;
    s.lastTrick = null;
    if (s.trick.cards.length < 4) { s.turn = (seat + 1) % 4; return s; }

    var winner = trickWinner(s.trick);
    s.firstTrick = false;
    s.tricksDone++;
    s.lastTrick = { n: s.tricksDone, cards: s.trick.cards.slice(), winner: winner };
    s.roundPlays.push({ leader: s.trick.leader, cards: s.trick.cards.slice() });
    s.trick.cards.forEach(function (p) { s.taken[winner].push(p.card); });
    s.trick = { leader: winner, cards: [] };
    s.turn = winner;

    if (s.tricksDone === 13) {
      var res = scoreRound(s.taken);
      s.roundPts = res.pts;
      s.moon = res.moon;
      s.scores = s.scores.map(function (v, p) { return v + res.pts[p]; });
      s.history.push({ pts: res.pts.slice(), moon: res.moon });
      s.turn = -1;
      s.phase = isGameOver(s.scores) ? 'gameOver' : 'roundEnd';
    }
    return s;
  }

  function nextRound(state) {
    if (state.phase !== 'roundEnd') throw new Error('round not finished');
    var s = clone(state);
    s.round++;
    return deal(s);
  }

  // Over once someone reaches the limit and the lowest score is not tied.
  function isGameOver(scores) {
    if (Math.max.apply(null, scores) < LIMIT) return false;
    return winners(scores).length === 1;
  }
  function winners(scores) {
    var m = Math.min.apply(null, scores);
    return scores.map(function (v, p) { return v === m ? p : -1; }).filter(function (p) { return p >= 0; });
  }

  var Engine = {
    CLUBS: CLUBS, DIAMONDS: DIAMONDS, SPADES: SPADES, HEARTS: HEARTS, TWO_CLUBS: TWO_CLUBS, QS: QS, LIMIT: LIMIT,
    suitOf: suitOf, rankOf: rankOf, points: points,
    newGame: newGame, deal: deal, passDirection: passDirection, submitPass: submitPass,
    legalMoves: legalMoves, playCard: playCard, trickWinner: trickWinner, scoreRound: scoreRound,
    nextRound: nextRound, isGameOver: isGameOver, winners: winners
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine; else root.HeartsEngine = Engine;
})(typeof self !== 'undefined' ? self : this);
