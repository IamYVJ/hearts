/* Hearts bots. Heuristic, stateless: each decision uses the bot's own hand plus public information only. */
(function (root) {
  'use strict';
  var E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.HeartsEngine;
  var QS = E.QS, SP = E.SPADES, HE = E.HEARTS;
  var suit = E.suitOf, rank = E.rankOf;

  function top(list, n, score) {
    return list.slice().sort(function (a, b) { return score(b) - score(a) || b - a; }).slice(0, n);
  }

  // Three cards to pass: the queen and other high spades, high hearts, then shorten short suits.
  function choosePass(hand) {
    var count = [0, 0, 0, 0];
    hand.forEach(function (c) { count[suit(c)]++; });
    var lowSpades = hand.filter(function (c) { return suit(c) === SP && rank(c) < 12; }).length;
    return top(hand, 3, function (c) {
      var r = rank(c), s = suit(c);
      if (c === E.TWO_CLUBS) return -50;
      if (c === QS) return 100;
      if (s === SP && r > 12) return lowSpades >= 4 ? 10 : 80 - (14 - r);
      if (s === HE) return 20 + r + (r >= 11 ? 10 : 0);
      if (s !== SP && count[s] <= 2) return 30 + r - count[s] * 5;
      return r;
    });
  }

  function seenCards(state) {
    var seen = {};
    state.taken.forEach(function (t) { t.forEach(function (c) { seen[c] = 1; }); });
    state.trick.cards.forEach(function (p) { seen[p.card] = 1; });
    return seen;
  }

  // One opponent holds every point taken so far (and a lot of them): try to stop a moon.
  function moonThreat(state, seat) {
    var holder = -1, total = 0;
    for (var p = 0; p < 4; p++) {
      var pts = state.taken[p].reduce(function (a, c) { return a + E.points(c); }, 0);
      if (pts > 0) { if (holder >= 0) return false; holder = p; total = pts; }
    }
    return holder >= 0 && holder !== seat && total >= 14;
  }

  function chooseCard(state, seat) {
    var legal = E.legalMoves(state, seat);
    if (legal.length === 1) return legal[0];
    var hand = state.hands[seat];
    var seen = seenCards(state);
    var qsOut = !seen[QS] && hand.indexOf(QS) < 0; // queen lurking in someone else's hand
    var holdsBigSpade = hand.some(function (c) { return c === QS || (suit(c) === SP && rank(c) > 12); });
    var cards = state.trick.cards;
    var best;

    if (!cards.length) { // leading
      var count = [0, 0, 0, 0];
      hand.forEach(function (c) { count[suit(c)]++; });
      var sc = function (c) {
        var r = rank(c), s = suit(c), v = r;
        if (s === HE) v += 30;
        if (s === SP) {
          if (c === QS || r > 12) v += 40;
          else if (qsOut && !holdsBigSpade) v -= 6; // smoke the queen out
          else if (holdsBigSpade) v += 25;
        }
        return v - count[s] * 0.3;
      };
      best = legal[0];
      legal.forEach(function (c) { if (sc(c) < sc(best)) best = c; });
      return best;
    }

    var led = suit(cards[0].card);
    var followers = legal.filter(function (c) { return suit(c) === led; });
    if (followers.length) {
      var win = cards[0].card;
      var pts = 0;
      cards.forEach(function (p) {
        pts += E.points(p.card);
        if (suit(p.card) === led && rank(p.card) > rank(win)) win = p.card;
      });
      var last = cards.length === 3;
      var under = followers.filter(function (c) { return rank(c) < rank(win); });
      if (moonThreat(state, seat) && pts > 0) {
        var over = followers.filter(function (c) { return rank(c) > rank(win) && c !== QS; });
        if (over.length) return over.reduce(function (a, b) { return rank(b) > rank(a) ? b : a; });
      }
      if (under.length) return under.reduce(function (a, b) { return rank(b) > rank(a) ? b : a; });
      var safe = followers.filter(function (c) { return c !== QS; });
      var pool = safe.length ? safe : followers;
      if (last && pts === 0) return pool.reduce(function (a, b) { return rank(b) > rank(a) ? b : a; });
      return pool.reduce(function (a, b) { return rank(b) < rank(a) ? b : a; });
    }

    // Void in the led suit: shed the worst cards.
    var dump = function (c) {
      var r = rank(c), s = suit(c);
      if (c === QS) return 200;
      if (s === SP && r > 12 && !seen[QS] && hand.indexOf(QS) < 0) return 90 + r;
      if (s === HE) return 40 + r;
      return r;
    };
    best = legal[0];
    legal.forEach(function (c) { if (dump(c) > dump(best)) best = c; });
    return best;
  }

  var AI = { choosePass: choosePass, chooseCard: chooseCard };
  if (typeof module !== 'undefined' && module.exports) module.exports = AI; else root.HeartsAI = AI;
})(typeof self !== 'undefined' ? self : this);
