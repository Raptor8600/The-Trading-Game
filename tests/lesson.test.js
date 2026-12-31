// Replays the walkthrough through the game's real trading rules. Run: node tests/lesson.test.js
const assert = require('assert'), TG = require('../game.js');
TG.setTraders(4);
const want = [{ fills: [[0, 'buy', 62], [3, 'buy', 62]], T: 74, pnl: 24 }, { fills: [[0, 'buy', 52], [3, 'sell', 65]], T: 40, pnl: 13 }];
TG.LESSON.rounds.forEach((L, r) => {
    [...L.start, ...L.fills, ...L.end].filter(x => x.quiz).forEach(x => assert.strictEqual(x.options.filter(o => o[1]).length, 1));
    const cards = [L.deal.you, ...L.deal.ai, ...L.deal.centre];
    assert.strictEqual(new Set(cards).size, 8); cards.forEach(c => assert(TG.DECK.includes(c)));
    const T = cards.reduce((a, b) => a + b), qs = L.quotes.map((_, i) => TG.lessonQuote(r, i)), you = { ...L.need, mid: (L.need.bid + L.need.ask) / 2 };
    const imp = m => Math.max(-10, Math.min(20, (m - TG.FV_BASE) / TG.FV_SLOPE)), d = TG.DIFFS.easy;
    assert(you.ask - you.bid <= d.maxSpread); console.log('round', r + 1, 'total', T, 'fair', TG.fairValue(L.deal.you).toFixed(1), 'crossed', JSON.stringify(TG.bestArb(qs)));
    // the lesson uses one fixed seed; the others just show how typical that outcome is
    let same = 0; const SEEDS = 300;
    for (let s = 0; s <= SEEDS; s++) {
        const rng = s ? TG.seeded('try', s, r) : TG.seeded('lesson', r + 1), fills = [];
        TG.LESSON.seats.forEach(([, kind], i) => {
            const p = TG.PERSONAS[kind], w = Math.min(0.95, p.trust * d.sharp);
            const reads = qs.map((q, j) => ({ j, v: imp(q.mid), w: w * 0.6 })).filter(x => x.j !== i); reads.push({ v: imp(you.mid), w: w * TG.repTrust('unknown', r, r) });
            const t = TG.decideTrade(p, d, L.deal.ai[i], qs[i], you, reads, rng, false, true); if (!s) console.log(' ', kind, JSON.stringify(t)); if (t.side) fills.push({ seat: i, side: t.side, price: t.price });
        });
        const ok = JSON.stringify(fills.map(f => [f.seat, f.side, f.price])) === JSON.stringify(want[r].fills);
        if (!s) { assert(ok, JSON.stringify(fills)); const st = TG.settle(fills, T); assert.strictEqual(st.total, want[r].pnl); assert.strictEqual(T, want[r].T); } else same += ok;
    }
    console.log('  same fills with other random seeds:', same + '/' + SEEDS);
});
console.log('walkthrough trades and pays as described');
