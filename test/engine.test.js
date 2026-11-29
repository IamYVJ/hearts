'use strict';
const assert = require('assert');
const E = require('../engine.js');
const AI = require('../ai.js');

// deal
let s = E.newGame(42);
assert.strictEqual(new Set([].concat(...s.hands)).size, 52);
s.hands.forEach(h => assert.strictEqual(h.length, 13));
assert.strictEqual(s.passDir, 1);

// pass left: cards move to seat+1
const sel = [0, 1, 2, 3].map(p => s.hands[p].slice(0, 3));
let t = s;
for (let p = 0; p < 4; p++) t = E.submitPass(t, p, sel[p]);
assert.strictEqual(t.phase, 'play');
sel[0].forEach(c => assert(t.hands[1].includes(c)));
t.hands.forEach(h => assert.strictEqual(h.length, 13));

// 2C leads
assert.deepStrictEqual(E.legalMoves(t, t.turn), [0]);
assert.throws(() => E.playCard(t, (t.turn + 1) % 4, 0));

// pass cycle
assert.deepStrictEqual([0, 1, 2, 3, 4].map(E.passDirection), [1, 3, 2, 0, 1]);

// scoring
assert.deepStrictEqual(E.scoreRound([[E.QS, 39, 40], [], [], []]).pts, [15, 0, 0, 0]);
const all = [];
for (let c = 0; c < 52; c++) if (E.points(c)) all.push(c);
const moon = E.scoreRound([all, [], [], []]);
assert.deepStrictEqual(moon.pts, [0, 26, 26, 26]);
assert.strictEqual(moon.moon, 0);

// end of game
assert(!E.isGameOver([99, 10, 20, 30]));
assert(E.isGameOver([100, 10, 20, 30]));
assert(!E.isGameOver([100, 10, 10, 30])); // tie for lowest plays on

// fuzz: bot-only games
let rounds = 0;
for (let seed = 1; seed <= 300; seed++) {
  let g = E.newGame(seed), guard = 0;
  while (g.phase !== 'gameOver') {
    if (++guard > 5000) throw new Error('runaway game ' + seed);
    if (g.phase === 'pass') {
      for (let p = 0; p < 4; p++) g = E.submitPass(g, p, AI.choosePass(g.hands[p]));
    } else if (g.phase === 'play') {
      const c = AI.chooseCard(g, g.turn);
      assert(E.legalMoves(g, g.turn).includes(c));
      g = E.playCard(g, g.turn, c);
    } else if (g.phase === 'roundEnd') {
      const last = g.history[g.history.length - 1].pts;
      assert(last.reduce((a, b) => a + b) === 26 || last.reduce((a, b) => a + b) === 78);
      g = E.nextRound(g); rounds++;
    }
  }
}
console.log('ok, ' + rounds + ' rounds fuzzed');
