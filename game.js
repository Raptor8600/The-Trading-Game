/* =====================================================================
   THE TRADING GAME — quote a two-way market on the sum of 8 cards.
   Vanilla JS, no build step. Part 1 (math + AI) is pure and runs in
   Node for testing; part 2 is the browser UI.
   ===================================================================== */
(function () {
    'use strict';

    /* ================= 1. DECK & MATH ================= */
    const DECK = [-10, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 20];
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const DECK_SUM = sum(DECK);          // 130
    const DECK_N = DECK.length;          // 17
    const N_CENTRE = 3, ROUNDS = 5;
    const TABLE_SIZES = [2, 3, 4, 5];   // AI traders at the table, picked in the menu
    // Table size changes how many cards you can't see, so every number below depends on it.
    // With 4 traders: 8 cards in play, 7 hidden, fair = c + 7 × (130 − c) / 16.
    let N_AI, IN_PLAY, HIDDEN, FV_BASE, FV_SLOPE, NO_INFO;
    function setTraders(n) {
        N_AI = n;
        IN_PLAY = 1 + n + N_CENTRE;                   // cards that make the market
        HIDDEN = IN_PLAY - 1;                         // cards you can't see
        FV_BASE = HIDDEN * DECK_SUM / (DECK_N - 1);   // 56.875 with 4 traders
        FV_SLOPE = 1 - HIDDEN / (DECK_N - 1);         // 9/16 = 0.5625 with 4 traders
        NO_INFO = IN_PLAY * DECK_SUM / DECK_N;        // 61.18 with 4 traders (before you see a card)
    }
    setTraders(4);

    // Expected total given your card c: c + HIDDEN × (130 − c) / 16
    const fairValue = (c) => c + HIDDEN * (DECK_SUM - c) / (DECK_N - 1);
    // Flip it: if a quote is centred on someone's fair value, their card ≈ (mid − 56.875) ÷ 0.5625
    const impliedCard = (mid) => (mid - FV_BASE) / FV_SLOPE;
    const clampCard = (v) => Math.max(-10, Math.min(20, v));
    // Exact expected total when you know some real cards for sure.
    const fairGivenKnown = (known) => { const s = sum(known), n = known.length; return s + (IN_PLAY - n) * (DECK_SUM - s) / (DECK_N - n); };
    // Same idea with "soft" reads: each read {v, w} counts as w of a card worth v.
    function softRead(own, reads) {
        let k = 0, s = own;
        for (const r of reads) { k += r.w; s += r.w * r.v; }
        return s + (HIDDEN - k) * (DECK_SUM - s) / (DECK_N - 1 - k);
    }

    /* ---------- randomness ---------- */
    function shuffle(arr, rng = Math.random) { // Fisher–Yates: every order equally likely
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }
    const sample = (arr, k, rng) => shuffle(arr, rng).slice(0, k); // without replacement
    function gauss(rng = Math.random) { let u = 0; while (!u) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); }
    const uni = (lo, hi, rng) => lo + (hi - lo) * rng();
    // Seeded random for the Daily: everyone gets the same seats, deals, quotes, and tells on the same day.
    function hashStr(str) { let h = 1779033703 ^ str.length; for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); } return h >>> 0; }
    function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const seeded = (...parts) => mulberry32(hashStr(parts.join('|')));
    const DAILY_EPOCH = Date.UTC(2026, 0, 1);
    const dayKey = (dt = new Date()) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const dailyNumber = (key) => { const [y, m, d] = key.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - DAILY_EPOCH) / 86400000) + 1; };
    function deal(rng = Math.random) {
        const d = shuffle(DECK, rng);
        return { you: d[0], ai: d.slice(1, 1 + N_AI), centre: d.slice(1 + N_AI, IN_PLAY) };
    }

    /* ---------- AI traders ---------- */
    const NAMES = ['Jeffrey', 'Riya', 'Marcus', 'Samira', 'Leo', 'Sam', 'Avery', 'Jimmy', 'Todd', 'Ella', 'Nicole', 'Zeke', 'Priya', 'Dmitri', 'Kenji', 'Bianca'];
    const PERSONAS = {
        maker: {
            label: 'Market Maker', emoji: '🎩', color: '#7dd3fc',
            blurb: 'Tight two-wide markets, rarely bluffs, only trades with a clear edge.',
            spread: [2, 2], bluff: 0.12, bluffMag: [3, 5], qNoise: 0.8, edge: 1.5, tNoise: 1, trust: 0.5, wait: 0.15,
            reactLines: [['watched your quote', '"Saw yours. I\'m {q}."'], ['nods at your price', '"Fine. {q}."']],
            // [action shown on the avatar, words in the speech bubble]
            honestLines: [['straightens tie', '"{q}. Two wide, as always."'], ['doesn\'t look up', '"My market: {q}."'], ['sips coffee', '"{q}."'], ['nods once', '"{q}. Standard."']],
            bluffLines: [['pauses a beat too long', '"…{q}."'], ['avoids eye contact', '"{q}."'], ['taps the desk twice', '"{q}. Two wide."'], ['clears throat', '"Ahem. {q}."']],
        },
        shark: {
            label: 'Bluffer', emoji: '🦈', color: '#f472b6',
            blurb: 'Loud and aggressive. Bluffs often and big, trades on thin edges.',
            spread: [3, 5], bluff: 0.55, bluffMag: [5, 9], qNoise: 1.5, edge: 0.5, tNoise: 2, trust: 0.3, wait: 0.25,
            reactLines: [['smirks at your quote', '"Cute. {q}."'], ['cracks knuckles', '"After that? {q}."']],
            honestLines: [['shrugs', '"{q}. Take it or leave it."'], ['checks phone', '"{q}. Boring, I know."'], ['yawns', '"{q}."'], ['leans back', '"{q}. Whatever."']],
            bluffLines: [['slams the desk', '"{q}! Come and get it!"'], ['grins wide', '"{q}. Easiest money all day."'], ['laughs way too loud', '"{q}!"'], ['leans in close', '"{q}. You scared?"']],
        },
        rookie: {
            label: 'Rookie', emoji: '🐣', color: '#fde047',
            blurb: 'Nervous and noisy. Wide, messy quotes that leak their card. Believes what others quote.',
            spread: [5, 8], bluff: 0.15, bluffMag: [3, 5], qNoise: 3, edge: 2.5, tNoise: 3.5, trust: 0.85, wait: 0.1,
            reactLines: [['copies your homework', '"Um… {q}?"'], ['peeks at your quote', '"{q}, like you said?"']],
            honestLines: [['checks notes', '"{q}."'], ['sweating', '"{q}, I think."'], ['looks around', '"Uh… {q}? Is that okay?"'], ['counts on fingers', '"{q}… sorry, {q}."']],
            bluffLines: [['voice cracks', '"{q}!"'], ['fidgets with pen', '"{q}… final answer."'], ['laughs nervously', '"{q}. Ha."'], ['won\'t stop blinking', '"{q}."']],
        },
        quant: {
            label: 'Quant', emoji: '🤖', color: '#86efac',
            blurb: 'Does the math, reads the table, bluffs small and subtle.',
            spread: [3, 3], bluff: 0.25, bluffMag: [2, 4], qNoise: 0.4, edge: 1, tNoise: 0.6, trust: 0.7, readsTable: true, wait: 0.35,
            reactLines: [['feeds your quote to the model', '"Updated: {q}."'], ['recalculates', '"With your quote in: {q}."']],
            honestLines: [['glances at laptop', '"Model says {q}."'], ['types for a second', '"{q}."'], ['adjusts glasses', '"{q}. Probability-weighted."'], ['checks a spreadsheet', '"{q}."']],
            bluffLines: [['closes laptop first', '"{q}."'], ['answers instantly', '"{q}."'], ['smiles slightly', '"{q}. Trust the model."'], ['doesn\'t check the model', '"{q}."']],
        },
        herder: {
            label: 'Herder', emoji: '🐑', color: '#cbd5e1',
            blurb: 'Follows the crowd: quotes near the board average, so their quote says little about their card. Likes to wait and copy.',
            spread: [3, 4], bluff: 0.08, bluffMag: [2, 3], qNoise: 0.8, edge: 2, tNoise: 1.5, trust: 0.95, herds: true, wait: 0.4,
            reactLines: [['copies the room', '"Everyone\'s about there. {q}."'], ['checks your price', '"Following you: {q}."']],
            honestLines: [['looks at the board', '"Same as everyone. {q}."'], ['shrugs', '"{q}, about where the market is."'], ['glances around', '"{q}."'], ['nods along', '"{q}, I guess."']],
            bluffLines: [['doesn\'t look at the board', '"{q}."'], ['hesitates', '"…{q}."'], ['quotes without checking anyone', '"{q}!"'], ['fidgets', '"{q}. Yeah."']],
        },
        tilter: {
            label: 'Tilter', emoji: '😤', color: '#fb923c',
            blurb: 'Steady until they lose money to you. Then they tilt: bigger bluffs, trading on thin edges, no patience.',
            spread: [3, 3], bluff: 0.15, bluffMag: [3, 5], qNoise: 1, edge: 1.5, tNoise: 1.2, trust: 0.6, wait: 0.15,
            reactLines: [['eyes your quote', '"Hm. {q}."'], ['nods slowly', '"{q}."']],
            honestLines: [['cracks neck', '"{q}."'], ['calm for now', '"{q}. Easy."'], ['stretches', '"{q}."'], ['smiles politely', '"{q}."']],
            bluffLines: [['jaw tightens', '"{q}."'], ['taps foot', '"{q}."'], ['stares you down', '"{q}."'], ['forces a laugh', '"{q}, ha."']],
            // after losing TILT_AT or more to you this game:
            tilted: {
                label: 'Tilter · TILTED', bluff: 0.55, bluffMag: [5, 9], edge: 0.4, qNoise: 1.8, tNoise: 2.2, wait: 0.03, spread: [2, 3],
                reactLines: [['snaps at your quote', '"Not again. {q}."'], ['scoffs', '"{q}. Whatever."']],
                honestLines: [['red in the face', '"{q}! Come on!"'], ['shoves chair back', '"{q}. Try me."'], ['mutters', '"{q}…"'], ['glares at you', '"{q}."']],
                bluffLines: [['red in the face', '"{q}! Come ON!"'], ['grits teeth', '"{q}. Take it."'], ['pounds the table', '"{q}!"'], ['won\'t look at you', '"{q}."']],
            },
        },
    };
    // Your starting reputation: how much the table believes your quotes before it has seen you play.
    // prior = starting trust, w = how many rounds of evidence that reputation is worth (a bluffer's name sticks).
    const REPS = {
        honest: { label: 'Straight shooter', emoji: '😇', prior: 1, w: 1, desc: 'The table believes your quotes. Your first bluff lands hard, but each bluff burns trust fast.' },
        unknown: { label: 'Unknown', emoji: '🤷', prior: 0.6, w: 2, desc: 'Nobody knows you yet. Honest rounds build trust; bluffs cost it.' },
        bluffer: { label: 'Known bluffer', emoji: '🃏', prior: 0.25, w: 3, desc: 'They mostly ignore your quotes. Bluffs barely move them, but honest quotes don\'t give your card away either. Rebuilding trust takes a while.' },
    };
    // Trust in your quotes = (reputation × its weight + what they've seen) ÷ (weight + rounds seen).
    const repTrust = (rep, seen, n) => { const r = REPS[rep] || REPS.unknown; return (r.prior * r.w + seen) / (r.w + n); };
    // Seats whose type is hidden talk in neutral lines, so you read them from behaviour, not catchphrases.
    const GENERIC_LINES = {
        honestLines: [['shrugs', '"{q}."'], ['nods', '"{q}."'], ['looks at their card', '"I\'m {q}."'], ['leans back', '"{q}."']],
        bluffLines: [['pauses', '"…{q}."'], ['looks away', '"{q}."'], ['taps the desk', '"{q}."'], ['half-smiles', '"{q}."']],
        reactLines: [['watches your quote', '"{q}."'], ['thinks it over', '"After yours: {q}."']],
    };
    const TILT_AT = 6; // the Tilter tilts once they're down this much to you
    // Seats are drawn at random, at most two of the same personality, so you can't assume one of each.
    function drawKinds(n, rng = Math.random) {
        const kinds = Object.keys(PERSONAS), out = [];
        while (out.length < n) {
            const k = kinds[Math.floor(rng() * kinds.length)];
            if (out.filter((x) => x === k).length < 2) out.push(k);
        }
        return out;
    }
    // maxSpread: desk rule. You must make a real two-way market, so you can't hide behind a huge spread.
    const DIFFS = {
        easy: { label: 'Easy', emoji: '🟢', desc: 'Mostly honest players, loud tells, sloppy trading. Max spread 8.', maxSpread: 8, qNoise: 1, spreadAdd: 0, guard: 0, bluff: 0.5, mag: 0.8, noise: 1.4, edge: 0.8, tell: 0.85, sharp: 0.6, learn: 0.2, wait: 0.5, xp: 1 },
        medium: { label: 'Medium', emoji: '🟡', desc: 'Mixed styles. Tells are right about 70% of the time. Max spread 6.', maxSpread: 6, qNoise: 1.8, spreadAdd: 1, guard: 1, bluff: 1, mag: 0.9, noise: 1, edge: 1, tell: 0.7, sharp: 1, learn: 0.6, wait: 1, xp: 1.25 },
        hard: { label: 'Hard', emoji: '🔴', desc: 'Strategic bluffers, sharp traders, tells barely help. They learn your bluffs. Max spread 4.', maxSpread: 4, qNoise: 1.6, spreadAdd: 1, guard: 2, bluff: 1.35, mag: 0.75, noise: 0.6, edge: 1.3, tell: 0.55, sharp: 1.25, learn: 0.9, wait: 1.3, xp: 1.5 },
    };
    // Endless: starts at Medium and gets sharper every 5 rounds (level), up past Hard.
    function endlessDiff(level) {
        const k = Math.min(1.4, level * 0.25), m = DIFFS.medium, h = DIFFS.hard, mix = (a, b) => a + (b - a) * k;
        const o = {};
        Object.keys(m).forEach((key) => { o[key] = typeof m[key] === 'number' ? mix(m[key], h[key]) : m[key]; });
        return Object.assign(o, { label: `Endless L${level + 1}`, emoji: '♾️', desc: 'AIs learn how you play.', maxSpread: Math.max(3, 6 - level), spreadAdd: Math.round(o.spreadAdd), tell: Math.max(0.5, o.tell), xp: 1.25 + 0.1 * level });
    }

    // An AI's quote. prevQuotes = quotes already on the board (the quant reads them).
    // o (optional, Endless learning): bluffMult, magMult, trustOf(seat) → how much they believe that seat's quote.
    function makeQuote(p, d, card, prevQuotes, rng = Math.random, o = {}) {
        const fair = fairValue(card);
        let est = fair;
        let crowd = null;
        if (p.herds) { // copies the board: 80% crowd average, 20% own card
            crowd = prevQuotes.length ? prevQuotes.reduce((a, q) => a + q.mid, 0) / prevQuotes.length : NO_INFO;
            est = 0.8 * crowd + 0.2 * fair;
        } else if (o.react) est = softRead(card, o.react);   // quoted after you: reads your quote and everyone else's
        else if (p.readsTable && prevQuotes.length) {
            const w = Math.min(0.95, p.trust * d.sharp) * 0.6;
            est = softRead(card, prevQuotes.map((q) => ({ v: clampCard(impliedCard(q.mid)), w: w * (o.trustOf ? o.trustOf(q.seat) : 1) })));
        }
        est += gauss(rng) * p.qNoise * d.qNoise;
        const bluff = !o.noBluff && rng() < Math.min(0.9, p.bluff * d.bluff * (o.bluffMult || 1));
        let offset = 0;
        if (bluff) { // hide the card: high card quotes low, low card quotes high
            const dir = card >= 10 ? -1 : card <= 5 ? 1 : (rng() < 0.5 ? -1 : 1);
            offset = dir * uni(p.bluffMag[0], p.bluffMag[1], rng) * d.mag * (o.magMult || 1);
        }
        // a bluffer widens a little to protect themselves from being picked off (d.guard)
        const spread = p.spread[0] + Math.floor(rng() * (p.spread[1] - p.spread[0] + 1)) + Math.round(d.spreadAdd) + (bluff ? Math.round(d.guard || 0) : 0);
        const bid = Math.round(est + offset - spread / 2);
        const ask = bid + spread;
        return { bid, ask, mid: (bid + ask) / 2, spread, bluff, fair, offset: (bid + ask) / 2 - fair, crowd };
    }

    // Does this AI trade against your quote? side is from YOUR point of view.
    // reads = what the AI believes about other players' cards [{v, w}].
    function decideTrade(p, d, card, aiQ, you, reads, rng = Math.random, late = false, firm = !late) {
        // Quotes are firm: their quote was on the board first, so if yours crosses it
        // you trade at THEIR price (you lift their ask or hit their bid).
        // A late quoter saw yours first, so they only ever trade at YOUR price.
        if (firm && aiQ.ask <= you.bid) return { side: 'buy', price: aiQ.ask, why: 'firm' };
        if (firm && aiQ.bid >= you.ask) return { side: 'sell', price: aiQ.bid, why: 'firm' };
        const est = softRead(card, reads) + gauss(rng) * p.tNoise * d.noise;
        const edge = p.edge * d.edge * (late ? 0.7 : 1); // more information → happy with a thinner edge
        if (est < you.bid - edge) return { side: 'buy', price: you.bid, why: 'value', est }; // they sell to you
        if (est > you.ask + edge) return { side: 'sell', price: you.ask, why: 'value', est }; // they buy from you
        return { side: null, why: 'pass', est };
    }

    // Settle your fills against the true total T. P&L = position × (T − price).
    function settle(fills, T) {
        // each fill can be several lots (Bankroll mode): P&L and position scale with qty
        const rows = fills.map((f) => Object.assign({}, f, { pnl: (f.qty || 1) * (f.side === 'buy' ? T - f.price : f.price - T) }));
        const total = sum(rows.map((r) => r.pnl));
        const lots = (side) => fills.filter((f) => f.side === side).flatMap((f) => Array(f.qty || 1).fill(f.price));
        const buys = lots('buy').sort((a, b) => a - b);
        const sells = lots('sell').sort((a, b) => b - a);
        const pairs = Math.min(buys.length, sells.length);
        let locked = 0; // matched buy+sell pairs: profit no matter what T is (arbitrage)
        for (let i = 0; i < pairs; i++) locked += sells[i] - buys[i];
        return { rows, total, position: buys.length - sells.length, pairs, locked, open: total - locked };
    }

    // Best risk-free trade on the AI board: buy one player's ask, sell to another's bid.
    function bestArb(quotes) {
        let best = null;
        quotes.forEach((s, i) => quotes.forEach((b, j) => {
            if (s && b && i !== j && b.bid > s.ask && (!best || b.bid - s.ask > best.profit)) best = { seller: i, buyer: j, buyAt: s.ask, sellAt: b.bid, profit: b.bid - s.ask };
        }));
        return best;
    }

    /* ---------- ranks & badges ---------- */
    const RANKS = [
        { xp: 0, name: 'Intern', emoji: '🧃' }, { xp: 100, name: 'Analyst', emoji: '📊' }, { xp: 300, name: 'Associate', emoji: '💼' },
        { xp: 650, name: 'Trader', emoji: '📈' }, { xp: 1100, name: 'VP', emoji: '🏦' }, { xp: 1700, name: 'Portfolio Manager', emoji: '🧠' },
        { xp: 2500, name: 'Managing Director', emoji: '💎' }, { xp: 3500, name: 'Legend', emoji: '👑' },
    ];
    const rankIndex = (xp) => { let i = 0; RANKS.forEach((r, k) => { if (xp >= r.xp) i = k; }); return i; };
    const BADGES = [
        ['first_fill', '🤝', 'First Fill', 'Get a trade filled.'],
        ['arb', '⚡', 'Arbitrageur', 'Buy low from one trader and sell high to another in the same round.'],
        ['poker', '🃏', 'Poker Face', 'Quote 4+ away from your fair value and still make money.'],
        ['read', '🎯', 'Perfect Read', 'Quote mid within 2 of the true total.'],
        ['flat', '🧘', 'Flat Book', '2+ fills and a net position of zero.'],
        ['lie', '🕵️', 'Lie Detector', 'Call every bluffer in a round, with no false accusations.'],
        ['streak3', '🔥', 'Hot Hand', '3 profitable rounds in a row.'],
        ['sweep', '🧹', 'Clean Sweep', 'Profit in all 5 rounds of a game.'],
        ['big', '💰', 'Big Swinger', 'Make +60 or more in one game.'],
        ['hard', '🏔️', 'Hard Money', 'Finish a Hard game in profit.'],
        ['comeback', '🔄', 'Comeback Kid', 'Be down 15+ during a game and finish in profit.'],
        ['trader', '📈', 'Made Trader', 'Reach the Trader rank.'],
        ['vet', '🎖️', 'Desk Veteran', 'Play 10 games.'],
        ['legend', '👑', 'Legend', 'Reach Legend rank.'],
        ['bullseye', '🎯', 'Bullseye', 'Quote a mid exactly equal to the true total.'],
        ['penny', '📏', 'Penny Wide', 'Make money with a spread of just 1.'],
        ['fullhouse', '🎰', 'Full House', 'Every trader at a table of 4 or more trades with you in one round.'],
        ['arb3', '⚡', 'Arb Machine', 'Lock in 3 arbitrages in one game.'],
        ['tamer', '🦈', 'Shark Tamer', 'Profit off the Bluffer on a round they bluffed.'],
        ['bk300', '💰', 'Making Bank', 'Grow your Bankroll-mode bankroll to 300.'],
        ['margin', '📞', 'Margin Call', 'Get wiped out in Bankroll mode. Everyone does once.'],
        ['bigsize', '🐋', 'Size Matters', 'Win a Bankroll round at your maximum size.'],
        ['profiler', '🧐', 'Profiler', 'Guess 5 hidden trader types right.'],
        ['tilt', '😤', 'Tilt Master', 'Profit off a Tilter while they\'re on tilt.'],
        ['mental', '🧠', 'Mental Math', 'Finish a game in profit without opening the Math desk.'],
        ['ice', '🧊', 'Ice Cold', 'Finish a game in profit with the 20s clock.'],
        ['flawless', '💯', 'Flawless', 'No losing rounds and +30 or more in one game.'],
        ['sherlock', '🔍', 'Sherlock', 'Catch 25 bluffs in your career.'],
        ['whale', '🐋', 'Whale', 'Reach +500 lifetime P&L.'],
        ['regular', '📅', 'Regular', 'Play on 3 different days.'],
        ['marathon', '♾️', 'Marathon', 'Survive 10 rounds in Endless.'],
        ['institution', '🏛️', 'Institution', 'Survive 25 rounds in Endless.'],
        ['daily', '📅', 'Daily Trader', 'Finish your first scored Daily challenge.'],
        ['dailyGreen', '🌞', 'Good Morning', 'Finish a scored Daily in profit.'],
        ['daily7', '🗓️', 'Week on the Desk', 'Reach a 7-day Daily streak.'],
        ['adapt', '🧬', 'Outsmarted the Machine', 'Profit on an Endless round at level 3 or higher, after the AIs have studied you.'],
    ].map(([id, emoji, name, desc]) => ({ id, emoji, name, desc }));

    /* ---------- the walkthrough ---------- */
    // Two fixed rounds that play the same way every time. Cards, quotes, and your moves are set here;
    // who trades, at what price, and the P&L still come from decideTrade() and settle().
    const LESSON = {
        seats: [['Marcus', 'maker'], ['Ella', 'rookie'], ['Kenji', 'quant'], ['Jimmy', 'shark']],
        rounds: [
            {
                deal: { you: 12, ai: [7, 9, 10, 8], centre: [11, 4, 13] }, need: { bid: 62, ask: 65 },
                quotes: [
                    { bid: 60, ask: 62, act: 'nods once', say: '"{q}. Standard."', tip: '<b>Marcus quotes 60–62.</b> Read it as: "I\'ll buy the total at 60, or sell it at 62." The first number is his <b>bid</b>, the second his <b>ask</b>. The gap between them is his cushion.' },
                    { bid: 59, ask: 64, act: 'checks notes', say: '"{q}."', tip: 'Ella is a rookie, so her quote is wider: 59–64. The middle is what she thinks the total is worth, about 61 or 62.' },
                    { bid: 61, ask: 64, act: 'glances at laptop', say: '"Model says {q}."', tip: 'Kenji quotes 61–64. <b>Quotes leak information.</b> A trader with a high card guesses a higher total, so a higher quote hints at a higher card.' },
                    { bid: 60, ask: 63, act: 'shrugs', say: '"{q}. Take it or leave it."', tip: 'Jimmy says 60–63. All four are close together, so nobody seems to hold anything extreme.' },
                ],
                start: ['You, four traders, and the middle of the table: <b>8 cards</b> in all. You\'re all trading one thing, the <b>total of those 8 cards</b>, and nobody can see it yet. The deck has 17 cards: −10, 1 to 15, and 20.',
                    '<b>What does "buying the total" mean?</b> It\'s a bet on the final number. Say you buy at 60. If the total turns out to be 70, you make 10. If it\'s 55, you lose 5. <b>Selling is the mirror image:</b> sell at 60 and you make money when the total comes in lower. You don\'t need to own anything first, and nobody pays until the cards flip.'],
                card: 'You hold a <b>12</b>. Now estimate the total. The other 16 cards add up to 118, so an average card is worth about 7.4. You can\'t see 7 of the cards in play: 12 + 7 × 7.4 is <b>about 64</b>. That\'s your fair value. The Math desk does this for you in a real game.',
                quote: '<b>Your turn to quote.</b> You think the total is worth about 64. So offer to buy a bit below that and sell a bit above: <b>set BID to 62 and ASK to 65</b>, then press Quote it.',
                fills: ['Your bid of 62 met Marcus\'s ask of 62, so <b>you bought from him at 62</b>. Jimmy also sold to you at 62, because he guessed the total would be lower than that. Ella and Kenji passed. You\'ve bought twice, so you want the total to come in <b>above 62</b>.',
                    '<b>Why did they get to choose?</b> A quote is a promise. By saying 62–65 you agreed to buy at 62 from anyone, and to sell at 65 to anyone. That\'s why you leave a gap around your guess: it\'s your cushion for being a little wrong.',
                    { quiz: 'Quick check: you bought twice at 62. What if the total comes in at 60?', options: [
                        ['I lose 2 on each, 4 in all', true, 'Right. Each one is worth 60 − 62 = −2, and you have two of them.'],
                        ['I make 2', false, 'That would be true if you had sold at 62. Buyers need the total to be higher.'],
                        ['Nothing, I only lose if I sell', false, 'No. Every trade settles against the real total when the cards flip.']] }],
                end: ['The total is <b>74</b>. You bought twice at 62, so you make 74 − 62 = 12 on each, <b>+24</b> in all. That goes into your P&L (profit and loss) at the top, which adds up from round to round.', 'Was that skill or luck? A bit of both. The middle cards ran high, so part of that was luck. The good decision was paying 62 for something you valued at about 64. Do that often enough and luck evens out. The debrief below shows everyone\'s cards.'],
            },
            {
                deal: { you: 5, ai: [-10, 9, 11, 2], centre: [3, 14, 6] }, need: { bid: 57, ask: 65 },
                quotes: [
                    { bid: 50, ask: 52, act: 'doesn\'t look up', say: '"My market: {q}."', tip: 'Marcus is way down at <b>50–52</b>. He rarely bluffs, so he probably holds something very low. Remember that he\'ll <b>sell at 52</b>.' },
                    { bid: 60, ask: 65, act: 'sweating', say: '"{q}, I think."', tip: 'Ella is at 60–65, close to the middle, so probably an ordinary card.' },
                    { bid: 61, ask: 64, act: 'types for a second', say: '"{q}."', tip: 'Kenji: 61–64, a little above the middle.' },
                    { bid: 65, ask: 69, act: 'slams the desk', say: '"{q}! Come and get it!"', bluff: true, tip: 'Jimmy slams the desk: <b>65–69</b>! He\'s the Bluffer, so that may not be his real view. It doesn\'t matter. His quote is firm, so he has to <b>buy at 65</b> if you sell to him.' },
                ],
                start: ['New cards, same traders. This round shows the move that won the real contest\'s early round: <b>arbitrage</b>, a profit that doesn\'t depend on the total.'],
                card: 'You hold a <b>5</b>, so your fair value is about 60. This time, watch the quotes more than your own card.',
                quote: '<b>Look at the board.</b> Marcus sells at 52 and Jimmy buys at 65. Bid at least 52 and you buy from Marcus at his price. Ask 65 or less and you sell to Jimmy at his. <b>Set BID to 57 and ASK to 65</b>, then press Quote it.',
                fills: ['You <b>bought at 52</b> from Marcus and <b>sold at 65</b> to Jimmy. The two cancel out, so you keep the 13-point gap <b>whatever the total is</b>.',
                    { quiz: 'Quick check: you bought at 52 and sold at 65. What do you make if the total is 100?', options: [
                        ['A lot more than 13', false, 'Buying at 52 would make 48, but selling at 65 would lose 35. That leaves 13.'],
                        ['Exactly 13', true, 'Right. Buying makes 48, selling loses 35, and 13 is left. It\'s 13 at any total.'],
                        ['I lose money', false, 'The sale would lose 35, but the purchase makes 48, so you\'re still ahead by 13.']] }],
                end: ['The total is only <b>40</b>. Buying at 52 lost 12, but selling at 65 made 25: <b>+13</b>, exactly the gap. Jimmy was bluffing with a 2, and you never had to work that out.', '<b>That\'s the whole game.</b> Guess the total from your card, read what the quotes tell you, and check whether anyone is selling lower than someone else is buying. In a real game quotes don\'t always cross like this, so you\'ll need both skills: pricing and spotting gaps.'],
            },
        ],
    };
    function lessonQuote(r, i) {
        const q = LESSON.rounds[r].quotes[i], mid = (q.bid + q.ask) / 2, fair = fairValue(LESSON.rounds[r].deal.ai[i]);
        return { bid: q.bid, ask: q.ask, mid, spread: q.ask - q.bid, bluff: !!q.bluff, fair, offset: mid - fair, crowd: null, seat: i, act: q.act, say: q.say, tellTrue: true };
    }

    const TG = { LESSON, lessonQuote, seeded, REPS, repTrust, GENERIC_LINES, TILT_AT, drawKinds, DECK, DECK_SUM, DECK_N, N_CENTRE, TABLE_SIZES, setTraders, get N_AI() { return N_AI; }, get IN_PLAY() { return IN_PLAY; }, get HIDDEN() { return HIDDEN; }, get FV_BASE() { return FV_BASE; }, get FV_SLOPE() { return FV_SLOPE; }, get NO_INFO() { return NO_INFO; }, fairValue, impliedCard, clampCard, fairGivenKnown, softRead, shuffle, sample, gauss, deal, makeQuote, decideTrade, settle, bestArb, NAMES, PERSONAS, DIFFS, endlessDiff, seeded, dayKey, dailyNumber, RANKS, rankIndex, BADGES };
    if (typeof module !== 'undefined' && module.exports) module.exports = TG;
    if (typeof document === 'undefined') return;

    /* ================= 2. BROWSER UI ================= */
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const num = (x, d = 1) => { const p = 10 ** d; const r = Math.round(x * p) / p; return (r < 0 ? '−' : '') + Math.abs(r); };
    const signed = (x, d = 0) => { const p = 10 ** d; const r = Math.round(x * p) / p; return (r > 0 ? '+' : r < 0 ? '−' : '±') + Math.abs(r); };
    const cardTxt = (v) => (v < 0 ? '−' + Math.abs(v) : String(v));
    const qTxt = (q) => `${num(q.bid, 0)}–${num(q.ask, 0)}`;
    const pnlCls = (x) => (x > 0 ? 'pos' : x < 0 ? 'neg' : 'flat');
    const CANCEL = { cancelled: true };

    function md(s) { // same highlight markup as the Mental Math Tricks Trainer
        return esc(s)
            .replace(/\[\[(.+?)\]\]/g, '<b class="chg">$1</b>')
            .replace(/\{\{(.+?)\}\}/g, '<b class="mov">$1</b>')
            .replace(/«(.+?)»/g, '<span class="lbl">$1</span>')
            .replace(/⦅(.+?)⦆/g, '<b class="pa">$1</b>')
            .replace(/⦃(.+?)⦄/g, '<b class="pb">$1</b>')
            .replace(/⦗(.+?)⦘/g, '<b class="pc">$1</b>')
            .replace(/ → /g, ' <span class="arr">→</span> ')
            .replace(/ \| /g, ' <span class="bar">|</span> ');
    }

    /* ---------- storage ---------- */
    const KEY = 'tradingGame.v2';
    const DEFAULT = () => ({ games: 0, wins: 0, rounds: 0, totalPnl: 0, bestGame: null, worstGame: null, xp: 0, bestStreak: 0, arbs: 0, bluffsCaught: 0, badges: {}, history: [], settings: { mode: 'classic', diff: 'medium', timer: 0, sound: true, fast: false, name: '', traders: 4, volume: 0.8, rep: 'unknown', ids: 'some', mates: 'same' }, days: [], endlessBest: null });
    function loadStore() {
        try {
            const s = JSON.parse(localStorage.getItem(KEY));
            if (s && typeof s === 'object') { const d = DEFAULT(); return Object.assign(d, s, { settings: Object.assign(d.settings, s.settings || {}), badges: s.badges || {}, history: Array.isArray(s.history) ? s.history : [] }); }
        } catch (e) { /* corrupted: start fresh */ }
        return DEFAULT();
    }
    let store = loadStore();
    const QS = new URLSearchParams(location.search);
    const DEMO = QS.has('demo'); // preview mode: plays a game without touching your saved stats or making noise
    if (DEMO) store.settings.sound = false;
    const save = () => { if (DEMO) return; try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* private mode */ } };

    /* ---------- sound ---------- */
    const sfx = { click: new Audio('click.mp3'), success: new Audio('success.mp3') };
    function play(name, vol) {
        if (rewinding() || !store.settings.sound) return;
        try { const a = sfx[name].cloneNode(); a.volume = Math.min(1, (vol != null ? vol : name === 'click' ? 0.35 : 0.6) * masterVol()); const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
    }
    const masterVol = () => (store.settings.volume == null ? 0.8 : store.settings.volume);
    let actx = null;
    function beep(f = 660, dur = 0.08, type = 'sine', vol = 0.05) {
        if (rewinding() || !store.settings.sound || masterVol() <= 0) return;
        vol *= masterVol();
        try {
            actx = actx || new (window.AudioContext || window.webkitAudioContext)();
            const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
            o.type = type; o.frequency.setValueAtTime(f, t);
            g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
        } catch (e) { /* no audio */ }
    }

    // Cards, chips, and felt (sound.js). `x` is the centre card's position, or the round's P&L for a win.
    let table = null, tableOut = null;
    function tableSound(name, x) {
        if (rewinding() || !store.settings.sound || masterVol() <= 0) return;
        try {
            actx = actx || new (window.AudioContext || window.webkitAudioContext)();
            if (!table) { const soft = actx.createDynamicsCompressor(); tableOut = actx.createGain(); tableOut.connect(soft).connect(actx.destination); table = window.TABLE_SOUNDS(actx, tableOut); }
            if (actx.state === 'suspended') actx.resume();
            tableOut.gain.value = masterVol(); table[name](actx.currentTime + 0.01, x);
        } catch (e) { /* no audio */ }
    }

    /* ---------- timing (every await checks the game wasn't quit) ---------- */
    let RUN = 0;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const speed = () => (store.settings.fast ? 0.45 : 1) * (reduced ? 0.5 : 1);
    const wait = (ms, id) => rewinding() ? (id === RUN ? Promise.resolve() : Promise.reject(CANCEL)) : new Promise((res, rej) => setTimeout(() => (id === RUN ? res() : rej(CANCEL)), ms * speed()));
    const guard = (p) => p.catch((e) => { if (e !== CANCEL) throw e; });

    /* ---------- game state ---------- */
    let S = { phase: 'start' };
    // Previous, in the walkthrough, replays the script instantly and silently up to step S.target
    const rewinding = () => S.at < S.target;
    const D = () => S.d || DIFFS[S.diff];
    const endless = () => S.mode === 'endless' || S.mode === 'bankroll'; // Bankroll mode is an Endless run with a saved bankroll
    const bkMode = () => S.mode === 'bankroll';
    const BK_START = 100;
    const bkState = () => { store.bk = store.bk && typeof store.bk === 'object' ? store.bk : { bank: BK_START, peak: BK_START, calls: 0, rounds: 0 }; return store.bk; };
    const bank = () => S.startBank + S.gamePnl;
    // Size limit: 1 lot per 40 of bankroll, 1 to 5. Bigger size = bigger swings, and traders want more edge.
    const maxSizeAt = (b) => Math.max(1, Math.min(5, Math.floor(b / 40)));
    const maxSize = () => (bkMode() ? maxSizeAt(bank()) : 1);
    const daily = () => S.mode === 'daily';
    const RNG = { seats: Math.random, deal: Math.random, quote: Math.random, trade: Math.random, floor: Math.random };
    function dailyState() {
        store.daily = store.daily && typeof store.daily === 'object' ? store.daily : { results: {}, streak: 0, best: null, lastScored: null };
        store.daily.results = store.daily.results || {};
        return store.daily;
    }
    function yesterdayKey(key) { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d - 1)); }
    function liveStreak() { const ds = dailyState(), t = dayKey(); return ds.lastScored === t || ds.lastScored === yesterdayKey(t) ? ds.streak : 0; }
    function shareText(key, rec) {
        const sq = rec.rounds.map((x) => (x > 0 ? '🟩' : x < 0 ? '🟥' : '⬜')).join('');
        return `📈 The Trading Game · Daily #${dailyNumber(key)}\n${signed(rec.pnl)} P&L ${sq}${liveStreak() > 1 ? ` · 🔥${liveStreak()}-day streak` : ''}\nhttps://raptor8600.github.io/The-Trading-Game/`;
    }
    const level = () => (S.mode === 'bankroll' ? 3 : 0) + Math.floor(Math.max(0, S.round - 1) / 5); // Bankroll starts past Hard
    const BANKROLL = 100;

    function show(id) {
        const changed = $(id).hidden; // only jump to the top when you actually move to another screen
        ['startScreen', 'gameScreen', 'summaryScreen'].forEach((x) => { $(x).hidden = x !== id; });
        if (changed) window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    /* ================= START SCREEN ================= */
    function renderStart() {
        S.phase = 'start';
        const st = store.settings;
        $('nameIn').value = st.name || '';
        document.querySelectorAll('#diffPick button').forEach((b) => b.classList.toggle('selected', b.dataset.diff === st.diff));
        document.querySelectorAll('#modePick button').forEach((b) => b.classList.toggle('selected', b.dataset.mode === st.mode));
        $('diffField').hidden = st.mode !== 'classic';
        const nT = tableSize();
        setTraders(nT);
        document.querySelectorAll('#tablePick button').forEach((b) => { b.classList.toggle('selected', +b.dataset.n === nT); b.disabled = st.mode === 'daily'; });
        $('tableDesc').innerHTML = (st.mode === 'daily' ? '<span class="muted">The Daily always seats 4 traders so everyone plays the same game.</span> ' : '') +
            `${nT} traders + you + 3 centre = <b>${IN_PLAY} cards</b>. You can't see <b>${HIDDEN}</b>, so fair = card + <b>${HIDDEN}</b> × (130 − card) ÷ 16. ` +
            `<span class="muted">${nT < 4 ? 'Fewer unknowns: your own card matters more, and so does every quote.' : nT > 4 ? 'More unknowns: your card matters less, and the table read matters more.' : 'The classic table.'}</span>`;
        const today = dayKey(), done = dailyState().results[today];
        $('modeDesc').innerHTML = st.mode === 'daily'
            ? `<b>Daily #${dailyNumber(today)}</b>: everyone gets the same 5 deals, the same traders, and the same quotes today (Medium). Your first run of the day is scored (quitting it counts as used); replays are practice. <b>Not live:</b> you play computer traders, and your score stays in this browser.` +
              (done ? ` <span class="pos">Done today: ${signed(done.pnl)} ${done.rounds.map((x) => (x > 0 ? '🟩' : x < 0 ? '🟥' : '⬜')).join('')}</span>` : ' <span class="warn">Not played yet today.</span>') +
              ` <span class="muted">Streak 🔥${liveStreak()} · best ${dailyState().best == null ? '—' : signed(dailyState().best)}</span>`
            : st.mode === 'bankroll'
            ? `<b>Margin Call difficulty.</b> Your bankroll is <b>saved between visits</b>: right now <b class="${bkState().bank >= BK_START ? 'pos' : 'neg'}">${bkState().bank}</b> (peak ${bkState().peak}, margin calls ${bkState().calls}). The floor starts past Hard and keeps getting sharper. Trade bigger size when you're confident: 1 lot per 40 of bankroll, up to 5, and every lot multiplies your P&amp;L. Hit zero and it's a <b>margin call</b>: back to ${BK_START}.`
            : st.mode === 'endless'
            ? `Start with a <b>${BANKROLL}</b> bankroll and play until you bust or cash out. The traders get sharper every 5 rounds and <b>study how you play</b>: your bluffs, your shading, your arbitrage hunting. They watch each other too.${store.endlessBest ? ` <span class="muted">Best run: ${store.endlessBest.rounds} rounds, ${signed(store.endlessBest.pnl)}.</span>` : ''}`
            : `5 rounds. Score as much P&amp;L as you can.`;
        $('diffDesc').textContent = DIFFS[st.diff].desc;
        renderTypes();
        const rp = repSetting(), ids = idsSetting(), dl = st.mode === 'daily';
        document.querySelectorAll('#repPick button').forEach((b) => { b.classList.toggle('selected', b.dataset.rep === rp); b.disabled = dl; });
        document.querySelectorAll('#idsPick button').forEach((b) => { b.classList.toggle('selected', b.dataset.ids === ids); b.disabled = dl; });
        $('repDesc').innerHTML = (dl ? '<span class="muted">The Daily always starts you as Unknown.</span> ' : '') + `${REPS[rp].emoji} ${esc(REPS[rp].desc)} <span class="muted">Starting trust ${Math.round(REPS[rp].prior * 100)}%.</span>`;
        const mt = matesSetting();
        document.querySelectorAll('#matesPick button').forEach((b) => { b.classList.toggle('selected', b.dataset.m === mt); b.disabled = dl; });
        $('matesDesc').innerHTML = (dl ? '<span class="muted">The Daily keeps the same table all game.</span> ' : '') + esc(MATES[mt]);
        $('idsDesc').innerHTML = (dl ? '<span class="muted">The Daily always hides some seats (the same ones for everyone).</span> ' : '') + esc(IDS[ids]);
        document.querySelectorAll('#timerPick button').forEach((b) => b.classList.toggle('selected', +b.dataset.t === st.timer));
        $('fastChk').checked = !!st.fast;
        // One line that says what's set, so the options can stay closed
        $('optSummary').textContent = [`${nT} traders`, mt === 'rotate' ? 'new table every round' : 'same table', `reputation: ${REPS[rp].label.toLowerCase()}`, { shown: 'types shown', some: 'some types hidden', hidden: 'all types hidden' }[ids], st.timer ? `${st.timer}s clock` : 'no clock'].join(', ');
        $('startRank').hidden = !store.games && !store.xp; // nothing to show a first-time player
        const ri = rankIndex(store.xp), r = RANKS[ri];
        $('startRank').innerHTML = `<div class="rank-emoji">${r.emoji}</div><div><div class="muted small">Your desk title</div><div class="rank-name">${esc(r.name)}</div>${xpBar()}</div>` +
            `<div class="mini-stats"><span><b>${store.games}</b> games</span><span><b class="${pnlCls(store.totalPnl)}">${signed(store.totalPnl)}</b> lifetime P&amp;L</span><span><b>${Object.keys(store.badges).length}</b>/${BADGES.length} badges</span></div>`;
        setTicker(['WELCOME TO THE FLOOR', 'DECK: −10, 1–15, 20', 'Σ DECK = 130', `${IN_PLAY} CARDS MAKE THE MARKET`, `NO-INFO FAIR ≈ ${num(NO_INFO)}`, 'QUOTE BID–ASK', 'BLUFF OR BE READ'].map((t) => `<span class="tk">${t}</span>`));
        show('startScreen');
        renderRankChip();
    }
    const repSetting = () => (store.settings.mode === 'daily' ? 'unknown' : REPS[store.settings.rep] ? store.settings.rep : 'unknown');
    const IDS = { shown: 'All types shown from the start.', some: 'About half the seats hide their type until they\'ve had 2 showdowns. Guess early for XP.', hidden: 'Every seat hides its type until 2 showdowns. Read them from how they play.' };
    const idsSetting = () => (store.settings.mode === 'daily' ? 'some' : IDS[store.settings.ids] ? store.settings.ids : 'some');
    const MATES = { same: 'The same traders all game. Their history builds up, and they learn your habits too.', rotate: 'A brand-new table every round. No history on them, and they only know your reputation, not how you played last round.' };
    const matesSetting = () => (store.settings.mode === 'daily' ? 'same' : MATES[store.settings.mates] ? store.settings.mates : 'same');
    const tableSize = () => (store.settings.mode === 'daily' ? 4 : TABLE_SIZES.includes(store.settings.traders) ? store.settings.traders : 4);
    // Main-menu guide to the trader types: what they do, how to read them, how often they wait for you.
    const TYPE_TIPS = {
        maker: 'Their quote is usually close to their real card. Your most honest read.',
        shark: 'Big bluffs. Watch the tells and their bluff history before trusting the quote.',
        rookie: 'Messy and wide, but they leak their card. Easy to read, easy to pick off.',
        quant: 'Reads everyone\'s quotes, yours included. Small, subtle bluffs.',
        herder: 'Copies the board average, so their quote tells you little about their card. Give it less weight.',
        tilter: 'Normal until they lose 6+ to you. Then the seat glows orange: bigger bluffs, reckless trades.',
    };
    const waitWord = (w) => (w >= 0.3 ? 'Often waits for your quote' : w >= 0.15 ? 'Sometimes waits for your quote' : 'Rarely waits for your quote');
    function renderTypes() {
        $('typesList').innerHTML = Object.entries(PERSONAS).map(([k, p]) => `<div class="type" style="--pc:${p.color}"><span class="avatar sm">${p.emoji}</span><div><b>${esc(p.label)}</b><span class="small">${esc(TYPE_TIPS[k] || p.blurb)}</span><span class="small muted">⏳ ${waitWord(p.wait)}${p.tilted ? ' (almost never once tilted)' : ''}</span></div></div>`).join('');
    }
    function xpBar() {
        const ri = rankIndex(store.xp), cur = RANKS[ri], next = RANKS[ri + 1];
        if (!next) return `<div class="xpbar"><i style="width:100%"></i></div><div class="muted small">${store.xp} XP · max rank</div>`;
        const pct = Math.round((store.xp - cur.xp) / (next.xp - cur.xp) * 100);
        return `<div class="xpbar"><i style="width:${pct}%"></i></div><div class="muted small">${store.xp} XP · ${next.xp - store.xp} to ${next.emoji} ${esc(next.name)}</div>`;
    }
    function renderRankChip() {
        const r = RANKS[rankIndex(store.xp)];
        $('rankChip').innerHTML = `<span class="re">${r.emoji}</span><span class="rn">${esc(r.name)}</span><span class="rx">${store.xp} XP</span>`;
        $('soundBtn').textContent = !store.settings.sound || masterVol() === 0 ? '🔇' : masterVol() < 0.4 ? '🔈' : '🔊';
        $('volRange').value = Math.round(masterVol() * 100);
        $('volRange').disabled = !store.settings.sound;
        $('soundBtn').setAttribute('aria-pressed', String(store.settings.sound));
    }

    /* ================= GAME ================= */
    function startGame() {
        const st = store.settings;
        st.name = $('nameIn').value.trim().slice(0, 16);
        save();
        RUN++;
        const key = dayKey();
        RNG.seats = st.mode === 'daily' ? seeded('daily', key, 'seats') : Math.random;
        setTraders(tableSize());
        S = {
            phase: 'deal', mode: st.mode, diff: st.mode === 'daily' ? 'medium' : st.diff, dayKey: key, dailyScored: st.mode === 'daily' && !dailyState().results[key] && dailyState().attempted !== key, timer: st.timer, name: st.name || 'You', round: 0,
            seats: [],
            rounds: [], cum: [0], gamePnl: 0, gameXp: 0, newBadges: [], streak: 0, bestStreakGame: 0, minPnl: 0, yourBluffs: 0,
            hintUsed: false, arbCount: 0, brain: { offs: [], crossTakes: 0 }, rep: repSetting(), ids: idsSetting(), rotate: matesSetting() === 'rotate', tables: 1, size: 1,
        };
        S.startBank = S.mode === 'bankroll' ? bkState().bank : BANKROLL;
        S.seats = makeSeats(RNG.seats);
        if (S.dailyScored) { dailyState().attempted = key; save(); } // one scored try per day: quitting forfeits it
        const today = new Date().toDateString();
        store.days = Array.isArray(store.days) ? store.days : [];
        if (!store.days.includes(today)) { store.days.push(today); if (store.days.length > 10) store.days.shift(); save(); }
        if (store.days.length >= 3) award('regular');
        play('click');
        buildTable();
        show('gameScreen');
        setPhase(0, 'Pull up a chair…');
        if (store.settings.skipBrief) guard(nextRound()); else openBrief(true);
    }
    // "What am I doing?" explainer. Opens by itself before the first deal of a game (can be turned off),
    // and any time from the 📋 pill. Minimizing it before a game starts just deals.
    let briefDeals = false;
    function openBrief(beforeDeal = false) {
        briefDeals = beforeDeal;
        if (beforeDeal) S.phase = 'brief';
        const inGame = !$('gameScreen').hidden;
        $('briefAvg').textContent = Math.round(NO_INFO);
        $('bfHidden').textContent = HIDDEN;
        $('bfHidden2').textContent = HIDDEN;
        ['bdInPlay', 'bdInPlay2', 'bdInPlay3'].forEach((id) => { $(id).textContent = IN_PLAY; });
        $('bdTraders').textContent = N_AI; $('bdOut').textContent = DECK_N - IN_PLAY;
        $('bfHi').textContent = Math.round(fairValue(20)); $('bfLo').textContent = Math.round(fairValue(-10));
        $('bfBase').textContent = FV_BASE.toFixed(1); $('bfSlope').textContent = FV_SLOPE.toFixed(2);
        $('briefSkip').checked = !!store.settings.skipBrief;
        $('briefTitle').textContent = beforeDeal ? '🪑 You just sat down at the table' : '📋 What you\'re doing here';
        $('briefGo').innerHTML = beforeDeal ? 'Deal me in ▶ <kbd>Enter</kbd>' : inGame ? 'Back to the table <kbd>Enter</kbd>' : 'Got it <kbd>Enter</kbd>';
        const now = inGame && !beforeDeal ? $('phaseSay').innerHTML : '';
        $('briefNow').hidden = !now;
        $('briefNow').innerHTML = now ? `<b>Right now:</b> ${now}` : '';
        $('briefPill').hidden = true;
        openModal('briefModal');
        // Always open at the top: focusing the button (at the bottom) would otherwise scroll down to it.
        const card = document.querySelector('#briefModal .modal-card');
        card.scrollTop = 0;
        $('briefGo').focus({ preventScroll: true });
        requestAnimationFrame(() => { card.scrollTop = 0; });
    }
    function closeBrief() {
        if ($('briefModal').hidden) return;
        store.settings.skipBrief = $('briefSkip').checked; save();
        closeModal('briefModal');
        $('briefPill').hidden = false;
        play('click', 0.2);
        if (briefDeals) { briefDeals = false; guard(nextRound()); }
    }

    // A fresh set of traders: random names and types (max two of a type), some types hidden.
    function makeSeats(rng, avoid = []) {
        const pool = NAMES.filter((n) => !avoid.includes(n));
        const names = sample(pool.length >= N_AI ? pool : NAMES, N_AI, rng);
        const kinds = drawKinds(N_AI, rng);
        const seats = names.map((n, i) => ({ name: n, kind: kinds[i], p: PERSONAS[kinds[i]], hist: [], pnl: 0, bluffMult: 1 }));
        // hide some (or all) seat types; seeded in the Daily so everyone hides the same seats
        const nHide = S.ids === 'hidden' ? N_AI : S.ids === 'some' ? Math.max(1, Math.floor(N_AI / 2)) : 0;
        shuffle(seats.map((_, i) => i), rng).slice(0, nHide).forEach((i) => { seats[i].hidden = true; });
        return seats;
    }
    function buildTable() {
        $('table').className = `table t${N_AI}`;
        // Round table: you sit at the bottom (90°), the traders are spaced evenly around the rest of the ellipse.
        const seatAt = (el, deg, rx, ry) => { const r = deg * Math.PI / 180; el.style.setProperty('--x', `${50 + rx * Math.cos(r)}%`); el.style.setProperty('--y', `${50 + ry * Math.sin(r)}%`); };
        const step = 360 / (N_AI + 1);
        $('seats').innerHTML = S.seats.map((s, i) => `
            <div class="seat" id="seat${i}" style="grid-area:s${i};--pc:${s.p.color}">
              <div class="seat-head">
                <div class="avatar-wrap"><div class="avatar" id="av${i}" data-i="${i}"></div><div class="act" id="act${i}"></div></div>
                <div class="who"><div class="sname">${esc(s.name)}</div><div class="stag" id="stag${i}">${esc(s.p.label)}</div></div>
                <button class="callbtn" id="call${i}" data-i="${i}" title="Call ${esc(s.name)} a bluffer (key ${i + 1})" aria-pressed="false">🕵️<kbd>${i + 1}</kbd></button>
              </div>
              <div class="seat-body">
                <div class="cardslot" id="aicard${i}"></div>
                <div class="bubble" id="bubble${i}"><span class="muted">…</span></div>
              </div>
              <div class="seat-foot"><div class="hist" id="hist${i}"></div><div class="stamp" id="stamp${i}"></div></div>
              <div class="chips" id="chips${i}"></div>
            </div>`).join('');
        document.querySelectorAll('.callbtn').forEach((b) => { b.onclick = () => toggleCall(+b.dataset.i); });
        S.seats.forEach((_, i) => { paintSeat(i); $('av' + i).onclick = () => openGuess(i); });
        renderChips();
        S.seats.forEach((_, i) => seatAt($('seat' + i), 90 + step * (i + 1), 37, 35));
        seatAt($('meSeat'), 90, 0, 37);
        $('meName').textContent = S.name;
        $('quitBtn').textContent = endless() ? '💼 Cash out' : '✖ Quit';
        $('intelTitle').textContent = endless() ? '🧬 What the table knows about you' : '🧬 Table read on you';
        renderIntel();
        renderChart($('pnlChart'), S.cum);
    }

    function cardHTML(v, up, extra = '') {
        const cls = v < 0 ? 'neg' : v >= 20 ? 'gold' : v >= 13 ? 'hi' : '';
        return `<div class="pcard ${cls} ${up ? 'up' : ''} ${extra}"><div class="inner">
            <div class="face back"></div>
            <div class="face front"><span class="c tl">${cardTxt(v)}</span><span class="v">${cardTxt(v)}</span><span class="c br">${cardTxt(v)}</span></div>
        </div></div>`;
    }
    const flip = (slot) => { const c = slot.querySelector('.pcard'); if (c) c.classList.add('up'); tableSound('card'); };

    function banner(text, cls = '') { const b = $('banner'); b.className = 'banner show ' + cls; b.innerHTML = text; }
    // Step tracker above the table: which part of the round we're in, in plain words.
    function setPhase(n, say) {
        document.querySelectorAll('#phaseBar li').forEach((li) => { const p = +li.dataset.p; li.className = p < n ? 'done' : p === n ? 'now' : ''; });
        $('phaseSay').innerHTML = say;
    }

    async function nextRound() {
        const id = RUN;
        S.round++;
        S.phase = 'deal';
        if (S.rotate && S.round > 1) { // new tablemates: they leave with their history, new faces sit down
            S.seats = makeSeats(Math.random, S.seats.map((x) => x.name));
            S.tables++;
            buildTable();
            toast('<span class="te">🚪</span><div><b>New table</b><div class="small">Fresh faces. They don\'t know how you played, only your reputation.</div></div>');
        }
        S.d = endless() ? endlessDiff(level()) : DIFFS[S.diff];
        if (bkMode()) S.d = Object.assign({}, S.d, { label: `Bankroll L${level() + 1}`, emoji: '💰', desc: 'Margin Call difficulty: saved bankroll, you pick the size.' });
        ['deal', 'quote', 'trade', 'floor'].forEach((k) => { RNG[k] = daily() ? seeded('daily', S.dayKey, S.round, k) : Math.random; });
        if (endless() && S.round > 1 && (S.round - 1) % 5 === 0) toast(`<span class="te">📈</span><div><b>Level ${level() + 1}: the floor gets sharper</b><div class="small">Bluffs bigger, tells less reliable, max spread ${D().maxSpread}.</div></div>`, 'rank');
        $('diffTag').textContent = `${D().emoji} ${D().label}`;
        const L = S.lesson ? LESSON.rounds[S.round - 1] : null;
        if (L) RNG.trade = seeded('lesson', S.round);
        const dl = L ? L.deal : deal(RNG.deal);
        S.deal = dl; S.quotes = []; S.order = L ? S.seats.map((_, i) => i) : shuffle(S.seats.map((_, i) => i), RNG.deal); S.late = new Set(); S.quotesIn = false; S.floor = []; S.pulled = new Set(); S.snatch = null; S.snatchChecked = false; S.calls = new Set(); S.you = null; S.fills = []; S.hintShown = 0;
        S.fair = fairValue(dl.you);
        $('debrief').hidden = true; $('nextBtn').hidden = true;
        $('blotter').innerHTML = '<li class="muted">No trades yet this round.</li>';
        $('hud').innerHTML = hudHTML();
        S.seats.forEach((s, i) => {
            $('aicard' + i).innerHTML = cardHTML(dl.ai[i], false, 'deal');
            $('aicard' + i).firstElementChild.style.animationDelay = `${i * 110 * speed()}ms`;
            $('bubble' + i).innerHTML = '<span class="muted">waiting…</span>';
            $('bubble' + i).className = 'bubble';
            $('act' + i).className = 'act'; $('act' + i).textContent = '';
            $('stamp' + i).className = 'stamp'; $('stamp' + i).textContent = '';
            $('seat' + i).classList.remove('active', 'filled-buy', 'filled-sell', 'is-bluff', 'is-straight');
            $('call' + i).classList.remove('on', 'right', 'wrong'); $('call' + i).setAttribute('aria-pressed', 'false'); $('call' + i).disabled = false; $('call' + i).title = `Call ${s.name} a bluffer (key ${i + 1})`;
            $('seat' + i).classList.remove('waiting', 'reacted');
            if (s.hidden && s.hist.length >= 2) revealSeat(i, 'auto');
            paintSeat(i);
            if (tilted(i) && !s.tiltShown) { s.tiltShown = true; toast(s.hidden ? `<span class="te">😠</span><div><b>${esc(s.name)} looks rattled</b><div class="small">Down ${-s.pnl} to you. Something reckless might be coming.</div></div>` : `<span class="te">😤</span><div><b>${esc(s.name)} is on tilt</b><div class="small">Down ${-s.pnl} to you. Expect bigger bluffs and reckless trades.</div></div>`); }
            if (!tilted(i)) s.tiltShown = false;
            renderHist(i);
        });
        $('centreCards').innerHTML = dl.centre.map((v, k) => cardHTML(v, false, 'deal').replace('class="pcard', `style="animation-delay:${(450 + k * 110) * speed()}ms" class="pcard`)).join('');
        $('myCard').innerHTML = cardHTML(dl.you, false, 'deal big');
        $('sumVal').textContent = '?'; $('sumBox').className = 'sumbox';
        $('sumSteps').textContent = '';
        lockDesk(true);
        $('deskMsg').innerHTML = '';
        setBoard(); setTicker();
        renderMath();
        banner(`${roundLabel()} · Dealing…`);
        setPhase(1, `Dealing: one card to you, one to each of the ${N_AI} traders, and 3 face-down in the middle. The prize is guessing the <b>total of all ${IN_PLAY} cards</b>.`);
        play('click', 0.25);
        await wait(900, id);
        if (L) await coachAll(L.start, '.table');
        flip($('myCard'));
        banner(`Your card: <b>${cardTxt(dl.you)}</b> · Traders are quoting…`);
        setPhase(2, `Your card is <b>${cardTxt(dl.you)}</b>${dl.you >= 10 ? ' (high: the total is probably above average)' : dl.you <= 4 ? ' (low: the total is probably below average)' : ' (about average)'}. Now each trader calls a price: "<span class="mono">bid–ask</span>" = "I buy at the first number, sell at the second." Watch the Quote Board.`);
        await wait(500, id);
        if (L) await coach(L.card, '#meSeat');

        S.phase = 'aiquotes';
        // Some traders sometimes hold their quote until they've seen yours (never more than half the table).
        // Random each round and personality-based: nobody always waits.
        for (const i of S.order) {
            const pw = Math.min(0.8, (seatP(i).wait || 0) * (D().wait == null ? 1 : D().wait));
            if (!L && S.late.size < Math.floor(N_AI / 2) && RNG.quote() < pw) S.late.add(i);
        }
        for (const i of S.order) {
            const seat = S.seats[i];
            if (S.late.has(i)) {
                $('seat' + i).classList.add('waiting');
                $('act' + i).textContent = 'watching you'; $('act' + i).className = 'act show';
                $('bubble' + i).innerHTML = '<span class="muted">⏳ "I\'ll quote after you."</span>';
                $('call' + i).disabled = true; $('call' + i).title = `${seat.name} hasn't quoted yet, so there's nothing to call`;
                beep(300, 0.05, 'triangle', 0.025);
                await wait(450, id);
                continue;
            }
            $('seat' + i).classList.add('active');
            $('bubble' + i).innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
            await wait(550 + Math.random() * 350, id);
            const sp = seatP(i);
            const q = L ? lessonQuote(S.round - 1, i) : makeQuote(sp, D(), dl.ai[i], S.quotes.filter(Boolean), RNG.quote, quoteOpts(i));
            q.seat = i;
            const tellTrue = RNG.quote() < D().tell;
            const lines = (q.bluff === tellTrue) ? linesFor(i, 'bluffLines') : linesFor(i, 'honestLines');
            if (!L) { [q.act, q.say] = lines[Math.floor(RNG.quote() * lines.length)]; q.tellTrue = tellTrue; }
            S.quotes[i] = q;
            showTell(i);
            $('bubble' + i).classList.add('said');
            $('seat' + i).classList.remove('active');
            beep(880, 0.05, 'square', 0.025);
            setBoard(i); setTicker();
            await wait(250, id);
            if (L) await coach(L.quotes[i].tip, '#seat' + i);
        }
        if (!L) await floorTrades(id);
        renderMath();
        startQuotePhase();
        if (L) coach(L.quote, '#desk', true);
    }

    /* ---------- the traders trade with each other too ---------- */
    // Before your turn: each trader may hit ONE other trader's posted quote if they think it's mispriced.
    // Quotes stay up for you (every quote is good for one lot per counterparty), so this never takes
    // free money away from you. It's information: a buyer thinks the total is higher than that price.
    async function floorTrades(id) {
        const m = youModel(), cap = Math.ceil(N_AI / 2);
        for (const i of S.order) {
            if (S.late.has(i) || S.floor.length >= cap) continue;
            let best = null;
            for (const j of S.order) {
                if (j === i || S.late.has(j) || !S.quotes[j]) continue;
                const dec = decideTrade(seatP(i), D(), S.deal.ai[i], S.quotes[i], S.quotes[j], readsFor(i, m), RNG.floor, false, false);
                if (!dec.side) continue;
                const gap = Math.abs(dec.est - dec.price);
                if (!best || gap > best.gap) best = { j, dec, gap };
            }
            if (!best) continue;
            // dec.side is from the quoted trader's (j's) side: 'buy' = j buys from i
            const t = best.dec.side === 'sell' ? { buyer: i, seller: best.j, price: best.dec.price, est: best.dec.est } : { buyer: best.j, seller: i, price: best.dec.price, est: best.dec.est };
            S.floor.push(t);
            if (S.floor.length === 1) { $('blotter').innerHTML = ''; banner('The traders are trading with each other…'); }
            blotFloor(t, i);
            tableSound('others');
            await wait(450, id);
        }
    }
    function blotFloor(t, who) {
        const b = esc(S.seats[t.buyer].name), sl = esc(S.seats[t.seller].name);
        const note = t.why === 'snatch' ? ' <span class="warn">(took the crossed quote)</span>' : who === t.buyer ? ` <span class="muted">(${b} thinks it's above ${t.price})</span>` : ` <span class="muted">(${sl} thinks it's below ${t.price})</span>`;
        blot(`🔁 <b>${b}</b> bought 1 from <b>${sl}</b> @${t.price}${note}`, 'ai');
    }

    function roundLabel() { return S.lesson ? `Walkthrough · Round ${S.round}` : daily() ? `Daily #${dailyNumber(S.dayKey)} · Round ${S.round} of ${ROUNDS}${S.dailyScored ? '' : ' · practice'}` : endless() ? `Round ${S.round} · Level ${level() + 1}` : `Round ${S.round} of ${ROUNDS}`; }
    function showTell(i) {
        const q = S.quotes[i];
        $('act' + i).textContent = q.act;
        $('act' + i).className = 'act show';
        $('bubble' + i).innerHTML = esc(q.say).replace(/\{q\}/g, `<b class="q">${qTxt(q)}</b>`);
    }
    const tellText = (q) => `*${q.act}* ${q.say.replace(/\{q\}/g, qTxt(q))}`;

    /* ---------- Endless: what the table has learned ---------- */
    // How much the table believes seat j's quotes, from the bluffs it has seen at showdowns.
    function trustOf(j) {
        if (!endless() || j == null) return 1;
        const h = S.seats[j].hist, b = h.filter((x) => x.bluff).length;
        return 1 - 0.85 * (b + 0.5) / (h.length + 2);
    }
    // What they've learned about YOU: your average shading vs your fair value, and how unpredictable it is.
    function youModel() {
        const o = S.brain.offs, n = o.length;
        if (S.rotate) return { bias: 0, trust: repTrust(S.rep, 0, 0), n: 0 }; // strangers only know your reputation
        const seen = Math.max(0, S.round - 1);
        if (!endless()) return { bias: 0, trust: Math.max(0.05, repTrust(S.rep, seen - D().learn * S.yourBluffs, seen)), n };
        if (n < 2) return { bias: 0, trust: repTrust(S.rep, 0, 0), n };
        const mean = o.reduce((a, b) => a + b, 0) / n;
        const sd = Math.sqrt(o.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
        return { bias: mean, sd, trust: Math.max(0.1, repTrust(S.rep, n / (1 + sd * sd / 9), n)), n };
    }
    const crossRate = () => S.brain.crossTakes / Math.max(1, S.round - 1);
    function quoteOpts(i) {
        if (!endless()) return {};
        const damp = S.rotate ? 1 : 1 - Math.min(0.5, crossRate() * 0.35); // strangers haven't seen you hunt crosses // you keep picking off crossed quotes → they bluff smaller
        return { bluffMult: S.seats[i].bluffMult * damp, magMult: damp, trustOf };
    }
    function learnAfterRound(st) {
        if (S.you) S.brain.offs.push(S.you.mid - S.fair);
        S.brain.crossTakes += S.fills.filter((f) => f.why === 'firm').length;
        S.seats.forEach((s, i) => {
            const theirPnl = -st.rows.filter((r) => r.seat === i).reduce((a, r) => a + r.pnl, 0);
            s.pnl += theirPnl;
            const q = S.quotes[i];
            if (endless() && q.bluff && st.rows.some((r) => r.seat === i)) s.bluffMult = Math.max(0.3, Math.min(2, s.bluffMult * (theirPnl > 0 ? 1.15 : 0.8)));
        });
    }
    function renderIntel() {
        const m = youModel();
        let html = '';
        if (S.rotate) {
            html = `<div class="intel-row"><span>Your reputation</span><b>${REPS[S.rep].emoji} ${esc(REPS[S.rep].label)}</b></div><div class="intel-row"><span>Trust in your quotes</span><b>${Math.round(m.trust * 100)}%</b></div><div class="muted small">New table every round: these strangers only know your reputation, so your bluffs never catch up with you, and your honesty never pays off either.</div>`;
        } else if (!endless()) {
            html = `<div class="intel-row"><span>Your reputation</span><b>${REPS[S.rep].emoji} ${esc(REPS[S.rep].label)}</b></div><div class="intel-row"><span>Trust in your quotes</span><b>${Math.round(m.trust * 100)}%</b></div><div class="muted small">Honest rounds build trust, bluffs burn it (faster on Hard). Endless mode has a full learning table.</div>`;
        } else {
            const cr = crossRate();
            html += `<div class="intel-row"><span>Your reputation</span><b>${REPS[S.rep].emoji} ${esc(REPS[S.rep].label)}</b></div><div class="intel-row"><span>Trust in your quotes</span><b>${Math.round(m.trust * 100)}%</b></div>`;
            html += m.n >= 2 ? `<div class="intel-row"><span>Your shading they correct for</span><b>${signed(m.bias, 1)}</b></div><div class="intel-row"><span>Your unpredictability</span><b>±${num(m.sd, 1)}</b></div>` : '<div class="muted small">Still studying you: they need two showdowns.</div>';
            html += `<div class="intel-row"><span>Crossed quotes you picked off</span><b>${S.brain.crossTakes}</b></div>`;
            if (cr > 0.4) html += `<div class="muted small">⚠ They've noticed you hunting crosses, so their bluffs are ${Math.round(Math.min(0.5, cr * 0.35) * 100)}% smaller.</div>`;
            html += '<div class="intel-seats">' + S.seats.map((s, i) => `<div><span>${emo(i)} ${esc(s.name)}</span><span class="small">table trust ${Math.round(trustOf(i) * 100)}% · bluff appetite ×${num(s.bluffMult, 2)}</span></div>`).join('') + '</div>';
            html += '<div class="muted small">Tip: if you always shade the same way, they just subtract it. Mix it up.</div>';
        }
        $('intelBody').innerHTML = html;
    }

    function hudHTML() {
        const from = Math.max(0, endless() ? S.round - 5 : 0), len = endless() ? Math.min(5, S.round) : S.lesson ? LESSON.rounds.length : ROUNDS;
        const dots = Array.from({ length: len }, (_, j) => {
            const k = from + j, r = S.rounds[k];
            return `<i class="rdot ${r ? pnlCls(r.pnl) : k === S.round - 1 ? 'cur' : ''}" title="Round ${k + 1}${r ? ': ' + signed(r.pnl) : ''}"></i>`;
        }).join('');
        return `<span class="hud-round">${endless() ? `Round <b>${S.round}</b> · L${level() + 1}` : `Round <b>${S.round}</b>/${len}`} ${dots}</span>` +
            (endless() ? `<span>Bankroll <b class="${bank() > 30 ? '' : 'neg'}">${bank()}</b></span>` : '') +
            (bkMode() ? `<span>Size <b>${S.size}</b>/${maxSize()}</span>` : '') +
            `<span>P&amp;L <b class="${pnlCls(S.gamePnl)}">${signed(S.gamePnl)}</b></span>` +
            `<span>XP <b>+${S.gameXp}</b></span>` +
            (S.streak >= 2 ? `<span class="streak">🔥 ${S.streak}</span>` : '');
    }

    // Chip stacks: exact amounts in casino denominations (100 black, 25 green, 5 red, 1 white).
    // Bankroll and Endless: your stack is your real bankroll. Other modes: everyone sits down with 100 and the stack is 100 + P&L.
    // Traders always show 100 + their P&L against you this game.
    const CHIP_START = 100;
    const DENOMS = [[100, 'k100'], [25, 'k25'], [5, 'k5'], [1, 'k1']];
    function chipsHTML(amount, label) {
        let left = Math.max(0, Math.round(amount));
        const stacks = DENOMS.map(([v, cls]) => { const n = Math.floor(left / v); left -= n * v; return n ? `<span class="stack" title="${n} × ${v}">${Array.from({ length: Math.min(n, 12) }, () => `<i class="${cls}"></i>`).join('')}${n > 12 ? `<em>×${n}</em>` : ''}</span>` : ''; }).join('');
        return `<span class="stacks">${stacks || '<span class="stack empty"></span>'}</span><span class="camt">${Math.max(0, Math.round(amount))}</span>`;
    }
    function myStack() { return endless() ? bank() : CHIP_START + (S.gamePnl || 0); }
    function renderChips() {
        if (!S.seats) return;
        S.seats.forEach((s, i) => {
            const el = $('chips' + i); if (!el) return;
            el.innerHTML = chipsHTML(CHIP_START + s.pnl);
            el.title = `${s.name}'s chips: started with ${CHIP_START}, ${s.pnl >= 0 ? 'won' : 'lost'} ${Math.abs(s.pnl)} against you this game = ${CHIP_START + s.pnl}`;
        });
        const me = $('meChips');
        me.innerHTML = chipsHTML(myStack());
        me.title = bkMode() ? `Your bankroll: ${bank()} (saved between visits)` : endless() ? `Your bankroll this run: ${bank()}` : `Your chips: ${CHIP_START} to start ${signed(S.gamePnl || 0)} P&L = ${myStack()}`;
    }
    function renderHist(i) {
        const all = S.seats[i].hist, h = all.slice(-8);
        const bl = all.filter((x) => x.bluff).length, early = all.filter((x) => !x.late).length;
        $('hist' + i).innerHTML = h.map((x) => `<i class="hd ${x.late ? 'l' : x.bluff ? 'b' : 's'}" title="R${x.round}: card ${cardTxt(x.card)}, quoted ${x.q} (fair ${num(x.fair)}) → ${x.late ? 'quoted after you' : x.bluff ? 'BLUFF' : 'straight'}"></i>`).join('') +
            (all.length ?  `<span class="hist-txt">bluffed ${bl}/${early}${early < all.length ? ` · waited ${all.length - early}` : ''} · <span class="${pnlCls(S.seats[i].pnl)}">${signed(S.seats[i].pnl)}</span></span>` : '<span class="hist-txt muted">no history</span>');
    }

    function toggleCall(i) {
        if (S.lesson) return;
        if (!['aiquotes', 'quote'].includes(S.phase) || i >= N_AI || (S.late && S.late.has(i))) return;
        if (S.calls.has(i)) S.calls.delete(i); else S.calls.add(i);
        const on = S.calls.has(i);
        $('call' + i).classList.toggle('on', on);
        $('call' + i).setAttribute('aria-pressed', String(on));
        beep(on ? 740 : 440, 0.05, 'triangle', 0.04);
    }

    /* ---------- the quote board & ticker ---------- */
    function setBoard(flash) {
        const rows = S.seats.map((s, i) => {
            const q = S.quotes[i];
            return `<tr class="${flash === i ? 'flash' : ''} ${S.pulled && S.pulled.has(i) ? 'pulled' : ''}" ${S.pulled && S.pulled.has(i) ? 'title="Taken by another trader"' : ''}><td>${emo(i)} ${esc(s.name.toUpperCase())}</td>` +
                (q ? `<td class="bid">${q.bid}</td><td class="ask">${q.ask}</td><td class="sp">${q.spread}</td>` : '<td class="bid">--</td><td class="ask">--</td><td class="sp">-</td>') + '</tr>';
        });
        const y = S.you || liveQuote();
        rows.push(`<tr class="me ${flash === 'you' ? 'flash' : ''}"><td>⭐ ${esc(S.name.toUpperCase())}</td>` +
            (y ? `<td class="bid">${y.bid}</td><td class="ask">${y.ask}</td><td class="sp">${y.ask - y.bid}</td>` : '<td class="bid">--</td><td class="ask">--</td><td class="sp">-</td>') + '</tr>');
        $('board').innerHTML = `<thead><tr><th>TRADER</th><th>BID</th><th>ASK</th><th>SPR</th></tr></thead><tbody>${rows.join('')}</tbody>`;
        const a = S.quotesIn ? bestArb(earlyQuotes()) : null;
        $('boardNote').innerHTML = a ? `⚡ Board is crossed: ${esc(S.seats[a.seller].name)} sells @${a.buyAt}, ${esc(S.seats[a.buyer].name)} buys @${a.sellAt}` : '';
    }
    let tickerItems = [];
    function setTicker(items) {
        if (!items) {
            items = [`<span class="tk">${roundLabel().toUpperCase()}</span>`].concat(S.seats.map((s, i) => {
                const q = S.quotes[i];
                if (!q) return `<span class="tk"><b>${esc(s.name.toUpperCase())}</b> --</span>`;
                const up = q.mid > NO_INFO;
                return `<span class="tk"><b>${esc(s.name.toUpperCase())}</b> ${qTxt(q)} <i class="${up ? 'up' : 'dn'}">${up ? '▲' : '▼'}${num(Math.abs(q.mid - NO_INFO))}</i></span>`;
            }));
            if (S.you) items.push(`<span class="tk me"><b>${esc(S.name.toUpperCase())}</b> ${qTxt(S.you)}</span>`);
            if (S.T != null && S.phase !== 'aiquotes' && S.phase !== 'quote') items.push(`<span class="tk">Σ SETTLE ${S.T}</span>`);
        }
        tickerItems = items;
        // Repeat the items until one copy is wider than the screen, then show two copies and slide by one
        // copy: the tape is always full edge to edge and loops seamlessly.
        const unit = items.join('<span class="sep">◆</span>') + '<span class="sep">◆</span>';
        const el = $('ticker');
        el.innerHTML = `<div class="ticker-move"><span class="half">${unit}</span></div>`;
        const w = el.querySelector('.half').getBoundingClientRect().width || 400;
        const reps = Math.max(1, Math.ceil((window.innerWidth + 40) / w));
        const block = unit.repeat(reps);
        el.innerHTML = `<div class="ticker-move" style="animation-duration:${Math.round(w * reps / 55)}s"><span class="half">${block}</span><span class="half">${block}</span></div>`;
    }
    let tickerResize = null;
    window.addEventListener('resize', () => { clearTimeout(tickerResize); tickerResize = setTimeout(() => { if (tickerItems.length) setTicker(tickerItems); }, 250); });

    /* ---------- your quote ---------- */
    function startQuotePhase() {
        S.phase = 'quote';
        S.quotesIn = true;
        S.size = Math.min(S.size || 1, maxSize());
        $('sizeBox').hidden = !bkMode();
        renderSize();
        const base = Math.round(NO_INFO);
        $('bidIn').value = base - 1; $('askIn').value = base + 1;
        lockDesk(false);
        updateSpread();
        banner(`Your turn: quote a two-way price · <span class="muted">Enter to send</span>`, 'go');
        setPhase(3, `<b>Your move.</b> Set your <b class="pos">BID</b> (what you'd pay) just under your guess for the total, and your <b class="neg">ASK</b> (what you'd sell for) just over it. Then press <b>Quote it</b>. Cheapest ask on the board below the richest bid? Quote through both for free money.`);
        const a = bestArb(earlyQuotes());
        const waiting = [...S.late].map((i) => esc(S.seats[i].name));
        $('deskMsg').innerHTML = `Pre-filled with the no-info market ${base - 1}–${base + 1}. Max spread <b>${D().maxSpread}</b>.` +
            (waiting.length ? ` <span class="warn">⏳ ${(waiting.length < 3 ? waiting.join(' and ') : waiting.slice(0, -1).join(', ') + ', and ' + waiting[waiting.length - 1])} ${waiting.length > 1 ? 'are' : 'is'} waiting to see your quote first: your price tells them about your card.</span>` : '') +
            (a ? ` <span class="pos">⚡ Crossed board: a bid of ${a.buyAt}+ buys from ${esc(S.seats[a.seller].name)}, an ask of ${a.sellAt} or less sells to ${esc(S.seats[a.buyer].name)}.</span>` : '') +
            ` <span class="muted">↑/↓ move it · ←/→ spread · 1–${N_AI} call bluffs · H math desk</span>`;
        startTimer();
    }
    // The persona a seat plays with right now (a Tilter who's down TILT_AT+ to you plays tilted).
    const tilted = (i) => S.seats[i].kind === 'tilter' && S.seats[i].pnl <= -TILT_AT;
    const seatP = (i) => (tilted(i) ? Object.assign({}, S.seats[i].p, S.seats[i].p.tilted) : S.seats[i].p);
    const emo = (i) => (S.seats[i].hidden ? '❓' : S.seats[i].p.emoji);
    const linesFor = (i, key) => (S.seats[i].hidden ? GENERIC_LINES[key] : seatP(i)[key]);
    function paintSeat(i) {
        const s = S.seats[i], hid = s.hidden, av = $('av' + i);
        av.textContent = emo(i);
        av.title = hid ? (s.guessed ? 'Type hidden. You already guessed: it\'s revealed after 2 showdowns.' : 'Type hidden: work it out from how they play. Click to guess.') : s.p.blurb;
        av.classList.toggle('guessable', hid && !s.guessed);
        $('seat' + i).style.setProperty('--pc', hid ? '#64748b' : s.p.color);
        $('seat' + i).classList.toggle('tilted', tilted(i));
        $('seat' + i).classList.toggle('hidden-type', hid);
        $('stag' + i).textContent = hid ? (tilted(i) ? 'Unknown · fuming' : 'Unknown trader') : seatP(i).label;
    }
    function revealSeat(i, how) {
        const s = S.seats[i];
        if (!s.hidden) return;
        s.hidden = false;
        paintSeat(i);
        $('seat' + i).classList.remove('revealed'); void $('seat' + i).offsetWidth; $('seat' + i).classList.add('revealed');
        if (how === 'auto') toast(`<span class="te">${s.p.emoji}</span><div><b>${esc(s.name)} was a ${esc(s.p.label)}</b><div class="small">Revealed after 2 showdowns. ${esc(TYPE_TIPS[s.kind] || '')}</div></div>`);
    }
    // Guess a hidden seat's type: right = early reveal + XP, wrong = wait for the reveal.
    let guessSeat = null;
    function openGuess(i) {
        const s = S.seats[i];
        if (!s || !s.hidden || s.guessed || ['start', 'summary'].includes(S.phase)) return;
        guessSeat = i;
        $('guessTitle').textContent = `What type is ${s.name}?`;
        $('guessText').innerHTML = `One guess per trader. Right: revealed now and <b>+${Math.round(10 * D().xp)} XP</b>. Wrong: you find out after their 2nd showdown.` +
            (s.hist.length ? ` <span class="muted">So far: bluffed ${s.hist.filter((h) => h.bluff).length}/${s.hist.filter((h) => !h.late).length}, waited ${s.hist.filter((h) => h.late).length}.</span>` : '');
        $('guessBtns').innerHTML = Object.entries(PERSONAS).map(([k, p]) => `<button data-k="${k}">${p.emoji} ${esc(p.label)}</button>`).join('');
        $('guessBtns').querySelectorAll('button').forEach((b) => { b.onclick = () => answerGuess(b.dataset.k); });
        openModal('guessModal');
    }
    function answerGuess(k) {
        const i = guessSeat, s = S.seats[i];
        closeModal('guessModal');
        guessSeat = null;
        if (!s || !s.hidden || s.guessed) return;
        s.guessed = true;
        if (k === s.kind) {
            store.typeGuesses = (store.typeGuesses || 0) + 1;
            revealSeat(i, 'guess');
            toast(`<span class="te">🧐</span><div><b>Right: ${esc(s.name)} is a ${esc(s.p.label)}</b><div class="small">${esc(TYPE_TIPS[k] || '')}</div></div>`, 'badge');
            addXp(Math.round(10 * D().xp));
            if (store.typeGuesses >= 5) award('profiler');
            $('hud').innerHTML = hudHTML();
            save();
        } else {
            paintSeat(i);
            toast(`<span class="te">❌</span><div><b>${esc(s.name)} isn't a ${esc(PERSONAS[k].label)}</b><div class="small">Keep watching. You'll see their type after 2 showdowns.</div></div>`);
        }
        beep(k === s.kind ? 880 : 220, 0.12, 'triangle', 0.05);
    }
    const earlyQuotes = () => S.quotes.map((q, i) => ((S.late && S.late.has(i)) || (S.pulled && S.pulled.has(i)) ? null : q)); // what you could see before quoting
    // What seat i believes about everyone else's card: other posted quotes, plus yours (corrected for your usual shading).
    function readsFor(i, m) {
        const w = Math.min(0.95, S.seats[i].p.trust * D().sharp);
        const reads = S.seats.map((_, j) => j).filter((j) => j !== i && S.quotes[j]).map((j) => ({ v: clampCard(impliedCard(S.quotes[j].mid)), w: w * 0.6 * trustOf(j) }));
        if (S.you) reads.push({ v: clampCard(impliedCard(S.you.mid - m.bias)), w: w * m.trust });
        return reads;
    }
    // Traders who waited now quote, reacting to your quote and the board.
    async function lateQuotes(id, m) {
        for (const i of S.order) {
            if (!S.late.has(i)) continue;
            const seat = S.seats[i];
            $('seat' + i).classList.add('active');
            $('bubble' + i).innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
            await wait(600, id);
            const sp = seatP(i);
            // a late Herder copies everything on the board, your quote included
            const crowdQs = S.quotes.filter(Boolean).concat(S.you ? [{ mid: S.you.mid }] : []);
            const q = makeQuote(sp, D(), S.deal.ai[i], crowdQs, RNG.quote, { react: readsFor(i, m), noBluff: true });
            q.seat = i; q.late = true; q.tellTrue = true;
            if (S.you) q.youCard = clampCard(impliedCard(S.you.mid - m.bias));
            const lines = S.you ? linesFor(i, 'reactLines') : linesFor(i, 'honestLines');
            [q.act, q.say] = lines[Math.floor(RNG.quote() * lines.length)];
            S.quotes[i] = q;
            $('seat' + i).classList.remove('active', 'waiting'); $('seat' + i).classList.add('reacted');
            showTell(i);
            $('bubble' + i).classList.add('said');
            beep(880, 0.05, 'square', 0.025);
            setBoard(i); setTicker();
            await wait(350, id);
        }
    }
    function renderSize() {
        if (!bkMode()) return;
        $('sizeVal').textContent = S.size;
        $('sizeMax').textContent = `max ${maxSize()} · each lot multiplies your P&L`;
        $('sizeDown').disabled = S.phase !== 'quote' || S.size <= 1;
        $('sizeUp').disabled = S.phase !== 'quote' || S.size >= maxSize();
    }
    function changeSize(d) {
        if (!bkMode() || S.phase !== 'quote') return;
        S.size = Math.max(1, Math.min(maxSize(), S.size + d));
        tableSound('size');
        renderSize(); $('hud').innerHTML = hudHTML();
    }
    function lockDesk(lock) {
        ['bidIn', 'askIn', 'quoteBtn'].forEach((id) => { $(id).disabled = lock; });
        document.querySelectorAll('.stepbtn').forEach((b) => { b.disabled = lock; });
        $('desk').classList.toggle('locked', lock);
    }
    function liveQuote() {
        const b = Number($('bidIn').value), a = Number($('askIn').value);
        if ($('bidIn').value === '' || $('askIn').value === '' || !isFinite(b) || !isFinite(a)) return null;
        return { bid: Math.round(b), ask: Math.round(a) };
    }
    function readQuote() {
        const q = liveQuote();
        if (!q) return { error: 'Enter both a bid and an ask.' };
        if (q.bid >= q.ask) return { error: 'Your bid must be below your ask (you buy low, sell high).' };
        if (q.bid < -40 || q.ask > 200) return { error: 'Keep it realistic: the total is always between 33 and 113.' };
        if (q.ask - q.bid > D().maxSpread) return { error: `Desk rule: you're the trader being tested, so your spread can be at most ${D().maxSpread}. Make a real market, don't hide behind a wide one.` };
        return { quote: Object.assign(q, { mid: (q.bid + q.ask) / 2 }) };
    }
    function updateSpread() {
        const q = liveQuote();
        if (!q) { $('spreadInfo').innerHTML = '<span class="muted">—</span>'; return; }
        const sp = q.ask - q.bid, mid = (q.bid + q.ask) / 2;
        const vsFair = mid - S.fair;
        let tag = '';
        if (sp <= 0) tag = '<span class="neg">bid ≥ ask!</span>';
        else if (sp > D().maxSpread) tag = `<span class="neg">over the max spread of ${D().maxSpread}</span>`;
        else if (sp <= 4) tag = '<span class="pos">tight</span>';
        $('spreadInfo').innerHTML = `<div>spread <b>${sp}</b> · mid <b>${num(mid)}</b></div><div class="small">${tag}${S.hintShown >= 5 ? ` <span class="muted">· ${signed(vsFair, 1)} vs fair</span>` : ''}</div>`;
        if (S.phase === 'quote') setBoard();
    }
    function nudge(which, d) {
        if (S.phase !== 'quote') return;
        const b = $('bidIn'), a = $('askIn');
        if (which === 'bid' || which === 'both') b.value = (Number(b.value) || 0) + d;
        if (which === 'ask' || which === 'both') a.value = (Number(a.value) || 0) + d;
        if (which === 'wide') { b.value = (Number(b.value) || 0) - d; a.value = (Number(a.value) || 0) + d; if (Number(a.value) <= Number(b.value)) { b.value = Number(b.value) - d; a.value = Number(a.value) + d; } }
        beep(600 + d * 40, 0.03, 'sine', 0.03);
        updateSpread();
    }

    /* ---------- timer ---------- */
    let timerH = null;
    function startTimer() {
        stopTimer();
        const bar = $('timerBar');
        if (!S.timer) { bar.hidden = true; return; }
        bar.hidden = false;
        const end = Date.now() + S.timer * 1000, id = RUN;
        let lastSec = null;
        timerH = setInterval(() => {
            if (id !== RUN || S.phase !== 'quote') return stopTimer();
            const left = Math.max(0, end - Date.now()), sec = Math.ceil(left / 1000);
            bar.firstElementChild.style.width = (left / (S.timer * 1000) * 100) + '%';
            bar.lastElementChild.textContent = sec + 's';
            bar.classList.toggle('low', sec <= 5);
            if (sec <= 5 && sec !== lastSec && sec > 0) beep(1000, 0.04, 'square', 0.03);
            if (!S.snatchChecked && left <= S.timer * 500) { S.snatchChecked = true; snatchArb(); }
            lastSec = sec;
            if (left <= 0) { stopTimer(); guard(submitQuote(true)); }
        }, 100);
    }
    // Clock on only: if the board is crossed and you're still thinking at half-time, a third trader takes it.
    // With the clock off, time never matters and the free money waits for you.
    function snatchArb() {
        const a = bestArb(earlyQuotes());
        if (!a) return;
        const others = S.order.filter((i) => i !== a.seller && i !== a.buyer && !S.late.has(i));
        if (!others.length) return;
        const pref = ['quant', 'maker', 'tilter', 'shark', 'herder', 'rookie'];
        const dealt = (x) => S.floor.some((t) => (t.buyer === x || t.seller === x) && [a.seller, a.buyer].some((y) => t.buyer === y || t.seller === y));
        others.sort((x, y) => dealt(x) - dealt(y) || pref.indexOf(S.seats[x].kind) - pref.indexOf(S.seats[y].kind)); // fresh counterparty first, then the fastest type
        const k = others[0];
        S.snatch = { by: k, seller: a.seller, buyer: a.buyer, buyAt: a.buyAt, sellAt: a.sellAt, profit: a.profit };
        [{ buyer: k, seller: a.seller, price: a.buyAt, why: 'snatch' }, { buyer: a.buyer, seller: k, price: a.sellAt, why: 'snatch' }].forEach((t) => {
            S.floor.push(t);
            if (S.floor.length === 1) $('blotter').innerHTML = '';
            blotFloor(t, k);
        });
        S.pulled.add(a.seller); S.pulled.add(a.buyer);
        setBoard();
        beep(300, 0.18, 'sawtooth', 0.04);
        toast(`<span class="te">⚡</span><div><b>${esc(S.seats[k].name)} took the free money</b><div class="small">Bought ${esc(S.seats[a.seller].name)} @${a.buyAt}, sold ${esc(S.seats[a.buyer].name)} @${a.sellAt}. Those quotes are gone. Be quicker when the board is crossed.</div></div>`);
        $('deskMsg').innerHTML = `<span class="warn">⚡ Too slow: ${esc(S.seats[k].name)} took the crossed quotes from ${esc(S.seats[a.seller].name)} and ${esc(S.seats[a.buyer].name)}. You can't cross them now.</span>`;
    }
    function stopTimer() { if (timerH) clearInterval(timerH); timerH = null; }

    /* ---------- fills ---------- */
    async function submitQuote(fromTimer) {
        if (S.phase !== 'quote') return;
        const r = readQuote();
        if (r.error && !fromTimer) {
            $('deskMsg').innerHTML = `<span class="neg">⚠ ${esc(r.error)}</span>`;
            $('desk').classList.remove('shake'); void $('desk').offsetWidth; $('desk').classList.add('shake');
            beep(180, 0.15, 'sawtooth', 0.04);
            return;
        }
        if (S.lesson) {
            const n = LESSON.rounds[S.round - 1].need;
            if (r.quote.bid !== n.bid || r.quote.ask !== n.ask) { $('coachHint').textContent = `For this round, set BID to ${n.bid} and ASK to ${n.ask}. You can try anything you like in a real game.`; beep(180, 0.15, 'sawtooth', 0.04); return; }
            coachIdle();
        }
        const id = RUN;
        stopTimer(); lockDesk(true);
        S.phase = 'fill';
        S.froze = !!r.error;
        S.you = r.error ? null : r.quote;
        setPhase(4, S.you ? `You're quoted at <b>${S.you.bid}–${S.you.ask}</b>. Traders who think the total is above ${S.you.ask} buy from you; those who think it's below ${S.you.bid} sell to you.` : 'You sat this one out, so nobody trades with you.');
        if (S.you) { play('click'); setBoard('you'); setTicker(); }
        S.fills = [];
        const m = youModel();
        if (S.late.size) { banner(S.you ? '👀 The traders who waited are reading your quote…' : 'The traders who waited are quoting…'); await lateQuotes(id, m); }
        if (S.froze) {
            banner('⏰ Time! You froze and sat this round out.', 'bad');
            $('deskMsg').innerHTML = '<span class="warn">No valid quote when the clock ran out, so nobody traded with you.</span>';
            await wait(1100, id);
        } else {
            banner('Traders are deciding whether to hit you…');
            S.yourTrust = m.trust;
            if (!S.floor.length) $('blotter').innerHTML = '';
            for (const i of S.order) {
                const seat = S.seats[i], q = S.quotes[i];
                const reads = readsFor(i, m); // they correct for your usual shading
                $('seat' + i).classList.add('active');
                $('bubble' + i).innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
                await wait(420 + Math.random() * 250, id);
                const sz = S.size || 1, dd = sz > 1 ? Object.assign({}, D(), { edge: D().edge * (1 + 0.15 * (sz - 1)) }) : D(); // bigger size: they want more edge
                const dec = decideTrade(seatP(i), dd, S.deal.ai[i], q, S.you, reads, RNG.trade, S.late.has(i), !S.late.has(i) && !S.pulled.has(i));
                dec.seat = i; S.quotes[i].decision = dec;
                $('seat' + i).classList.remove('active');
                showTell(i);
                const st = $('stamp' + i);
                if (dec.side) {
                    S.fills.push({ seat: i, side: dec.side, price: dec.price, why: dec.why, qty: sz });
                    const youBuy = dec.side === 'buy';
                    st.className = 'stamp show ' + (youBuy ? 'buy' : 'sell');
                    st.textContent = youBuy ? `SELLS YOU @${dec.price}` : `BUYS FROM YOU @${dec.price}`;
                    $('seat' + i).classList.add(youBuy ? 'filled-buy' : 'filled-sell');
                    flyChip($('seat' + i), $('meSeat'), youBuy ? `+${sz} @${dec.price}` : `−${sz} @${dec.price}`, youBuy ? 'buy' : 'sell', !youBuy);
                    tableSound(youBuy ? 'buy' : 'sell');
                    blot(`<b>${esc(seat.name)}</b> ${youBuy ? `sold you ${sz} @` : `bought ${sz} from you @`}<b>${dec.price}</b>${dec.why === 'firm' ? ' <span class="muted">(your quote crossed theirs: their price)</span>' : S.late.has(i) ? ' <span class="muted">(quoted after you)</span>' : ''}`, youBuy ? 'buy' : 'sell');
                } else {
                    st.className = 'stamp show pass'; st.textContent = 'PASS';
                    blot(`<b>${esc(seat.name)}</b> passed`, 'pass');
                }
                await wait(380, id);
            }
            const pos = S.fills.filter((f) => f.side === 'buy').length - S.fills.filter((f) => f.side === 'sell').length;
            $('deskMsg').innerHTML = `Fills: <b>${S.fills.length}</b> · net position <b>${pos > 0 ? '+' : ''}${pos}</b> ${pos > 0 ? '(long: you win if the total is high)' : pos < 0 ? '(short: you win if the total is low)' : S.fills.length ? '(flat: hedged!)' : ''}`;
            if (Math.abs(S.you.mid - S.fair) >= 4) S.yourBluffs++;
        }
        if (S.lesson) await coachAll(LESSON.rounds[S.round - 1].fills, '#blotter');
        await reveal(id);
    }
    function blot(html, cls) { $('blotter').insertAdjacentHTML('beforeend', `<li class="${cls}">${html}</li>`); }

    function flyChip(fromEl, toEl, text, cls, reverse) {
        if (reduced || rewinding()) return;
        const a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
        let from = [a.left + a.width / 2, a.top + a.height / 2], to = [b.left + b.width / 2, b.top + b.height / 3];
        if (reverse) [from, to] = [to, from];
        const chip = document.createElement('div');
        chip.className = 'chip-fly ' + cls; chip.textContent = text;
        document.body.appendChild(chip);
        const anim = chip.animate([
            { transform: `translate(${from[0]}px,${from[1]}px) translate(-50%,-50%) scale(.5)`, opacity: 0 },
            { opacity: 1, offset: 0.15 },
            { transform: `translate(${to[0]}px,${to[1]}px) translate(-50%,-50%) scale(1.1)`, opacity: 1, offset: 0.85 },
            { transform: `translate(${to[0]}px,${to[1]}px) translate(-50%,-50%) scale(.8)`, opacity: 0 },
        ], { duration: 800 * speed(), easing: 'cubic-bezier(.5,0,.3,1)' });
        anim.onfinish = () => chip.remove();
    }

    /* ---------- showdown ---------- */
    function tween(el, from, to, ms) {
        if (rewinding()) { el.textContent = cardTxt(to); return Promise.resolve(); }
        return new Promise((res) => {
            const t0 = performance.now(), dur = ms * speed();
            const step = (t) => {
                const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
                el.textContent = cardTxt(Math.round(from + (to - from) * e));
                if (k < 1) requestAnimationFrame(step); else res();
            };
            requestAnimationFrame(step);
        });
    }
    async function reveal(id) {
        S.phase = 'reveal';
        setPhase(5, 'Every card flips. Bought below the total? You win the gap. Sold above it? You win the gap. The other way round, you pay it.');
        banner('🃏 Showdown: flipping every card…');
        let running = S.deal.you;
        const parts = [cardTxt(S.deal.you)];
        $('sumVal').textContent = cardTxt(running);
        $('sumSteps').textContent = parts.join(' + ');
        await wait(400, id);
        for (const i of S.order) {
            flip($('aicard' + i));
            const q = S.quotes[i];
            $('seat' + i).classList.add(q.late ? 'is-late' : q.bluff ? 'is-bluff' : 'is-straight');
            const called = S.calls.has(i);
            if (called || q.bluff) $('call' + i).classList.add(called === q.bluff ? 'right' : 'wrong');
            const prev = running; running += S.deal.ai[i];
            parts.push(cardTxt(S.deal.ai[i]));
            $('sumSteps').textContent = parts.join(' + ');
            tween($('sumVal'), prev, running, 300);
            await wait(420, id);
        }
        banner('…and the three centre cards');
        const cc = $('centreCards').children;
        for (let k = 0; k < N_CENTRE; k++) {
            if (k === N_CENTRE - 1) await wait(350, id); // a beat before the last card
            cc[k].classList.add('up'); tableSound('reveal', k);
            const prev = running; running += S.deal.centre[k];
            parts.push(cardTxt(S.deal.centre[k]));
            $('sumSteps').textContent = parts.join(' + ');
            await tween($('sumVal'), prev, running, 420);
            await wait(260, id);
        }
        S.T = running;
        $('sumBox').classList.add('final');
        banner(`True total: <b>${S.T}</b> · you guessed ${S.you ? 'mid ' + num(S.you.mid) : 'nothing'} · fair was ${num(S.fair)}`);
        setTicker();
        await wait(650, id);
        scoreRound();
    }

    /* ---------- scoring ---------- */
    function award(id) {
        if (store.badges[id]) return;
        store.badges[id] = Date.now();
        S.newBadges.push(id);
        const b = BADGES.find((x) => x.id === id);
        toast(`<span class="te">${b.emoji}</span><div><b>Badge unlocked: ${esc(b.name)}</b><div class="small">${esc(b.desc)}</div></div>`, 'badge');
        play('success', 0.4);
    }
    function addXp(n) {
        const before = rankIndex(store.xp);
        store.xp += n; S.gameXp += n;
        const after = rankIndex(store.xp);
        if (after > before) {
            const r = RANKS[after];
            toast(`<span class="te">${r.emoji}</span><div><b>Promoted to ${esc(r.name)}!</b><div class="small">${store.xp} XP on the desk</div></div>`, 'rank');
            if (r.name === 'Trader') award('trader');
            if (r.name === 'Legend') award('legend');
        }
        renderRankChip();
    }

    function scoreRound() {
        const T = S.T, d = D();
        const st = settle(S.fills, T);
        if (S.lesson) return lessonResult(st);
        const board = bestArb(earlyQuotes());
        const bluffers = S.quotes.map((q, i) => (q.bluff ? i : -1)).filter((i) => i >= 0);
        const correctCalls = [...S.calls].filter((i) => S.quotes[i].bluff).length;
        const wrongCalls = S.calls.size - correctCalls;
        const perfect = !!S.you && Math.abs(S.you.mid - T) <= 2;
        const youBluffed = !!S.you && Math.abs(S.you.mid - S.fair) >= 4;
        const arb = st.pairs > 0 && st.locked > 0;

        const xpParts = [];
        if (S.you) xpParts.push(['Quoted a market', 5]);
        if (S.you && S.you.ask - S.you.bid <= 4) xpParts.push(['Tight spread (≤4)', 5]);
        if (st.total > 0) xpParts.push(['Profit', Math.min(40, Math.round(st.total * 2))]);
        if (arb) xpParts.push(['Arbitrage', 15]);
        if (perfect) xpParts.push(['Perfect read', 15]);
        if (correctCalls) xpParts.push([`Bluff calls ×${correctCalls}`, correctCalls * 5]);
        const xpRaw = xpParts.reduce((a, p) => a + p[1], 0);
        const xp = Math.round(xpRaw * d.xp);

        S.gamePnl += st.total;
        S.cum.push(S.gamePnl);
        S.minPnl = Math.min(S.minPnl, S.gamePnl);
        S.streak = st.total > 0 ? S.streak + 1 : 0;
        S.bestStreakGame = Math.max(S.bestStreakGame, S.streak);
        const rec = { round: S.round, card: S.deal.you, fair: S.fair, you: S.you, T, st, board, perfect, youBluffed, arb, correctCalls, wrongCalls, bluffers, xp, xpParts, pnl: st.total, froze: S.froze };
        rec.floor = S.floor.map((t) => Object.assign({}, t, { pnl: T - t.price })); // buyer's P&L; seller gets the opposite
        rec.snatch = S.snatch;
        rec.floor.forEach((t) => { S.seats[t.buyer].tablePnl = (S.seats[t.buyer].tablePnl || 0) + t.pnl; S.seats[t.seller].tablePnl = (S.seats[t.seller].tablePnl || 0) - t.pnl; });
        S.rounds.push(rec);
        S.seats.forEach((s, i) => { const q = S.quotes[i]; s.hist.push({ round: S.round, card: S.deal.ai[i], q: qTxt(q), fair: q.fair, bluff: q.bluff, offset: q.offset, late: !!q.late, tilt: tilted(i) }); renderHist(i); });

        store.rounds++;
        if (arb) store.arbs++;
        store.bluffsCaught += correctCalls;
        store.bestStreak = Math.max(store.bestStreak, S.streak);
        const before = S.newBadges.length;
        if (S.fills.length) award('first_fill');
        if (arb) award('arb');
        if (youBluffed && st.total > 0) award('poker');
        if (perfect) award('read');
        if (S.fills.length >= 2 && st.position === 0) award('flat');
        if (bluffers.length && correctCalls === bluffers.length && !wrongCalls) award('lie');
        if (S.streak >= 3) award('streak3');
        if (arb) S.arbCount++;
        if (S.arbCount >= 3) award('arb3');
        if (S.you && S.you.mid === T) award('bullseye');
        if (S.you && S.you.ask - S.you.bid === 1 && st.total > 0) award('penny');
        if (N_AI >= 4 && S.fills.length === N_AI) award('fullhouse');
        const sharkSeat = S.seats.findIndex((x) => x.kind === 'shark');
        if (sharkSeat >= 0 && S.quotes[sharkSeat].bluff && st.rows.filter((r) => r.seat === sharkSeat).reduce((a, r) => a + r.pnl, 0) > 0) award('tamer');
        if (S.seats.some((x, i) => x.kind === 'tilter' && tilted(i) && st.rows.filter((r) => r.seat === i).reduce((a, r) => a + r.pnl, 0) > 0)) award('tilt');
        if (store.bluffsCaught >= 25) award('sherlock');
        if (store.totalPnl + S.gamePnl >= 500) award('whale');
        if (endless()) {
            if (S.round >= 10) award('marathon');
            if (S.round >= 25) award('institution');
            if (level() - (bkMode() ? 3 : 0) >= 2 && st.total > 0) award('adapt');
        }
        if (bkMode()) {
            const b = bkState();
            b.bank = bank(); b.peak = Math.max(b.peak, b.bank); b.rounds++;
            if (b.bank >= 300) award('bk300');
            if (S.size > 1 && S.size === maxSizeAt(bank() - st.total) && st.total > 0) award('bigsize');
        }
        learnAfterRound(st);
        renderIntel();
        renderChips();
        addXp(xp);
        save();
        rec.badges = S.newBadges.slice(before);

        $('hud').innerHTML = hudHTML();
        renderChart($('pnlChart'), S.cum);
        if (st.total > 0) tableSound('win', st.total); else if (st.total < 0) tableSound('lose');
        if (S.rotate) S.seats.forEach((x, i) => { if (x.hidden) revealSeat(i, 'leave'); }); // they're leaving: see who they were
        buildDebrief(rec);
        showPnl(rec);
        S.phase = 'pnl';
    }

    /* ---------- the walkthrough ---------- */
    // Nothing here touches your saved stats, XP, badges, or settings.
    const solved = new Set(); // quizzes already answered, so going back never locks Continue again
    function startLesson(to = 0) {
        RUN++; stopTimer(); setTraders(4);
        S = {
            lesson: true, at: 0, target: to, scroll: window.scrollY, phase: 'deal', mode: 'classic', diff: 'easy', dayKey: dayKey(), dailyScored: false, timer: 0, name: 'You', round: 0,
            seats: LESSON.seats.map(([name, kind]) => ({ name, kind, p: PERSONAS[kind], hist: [], pnl: 0, bluffMult: 1 })),
            rounds: [], cum: [0], gamePnl: 0, gameXp: 0, newBadges: [], streak: 0, bestStreakGame: 0, minPnl: 0, yourBluffs: 0,
            hintUsed: false, arbCount: 0, brain: { offs: [], crossTakes: 0 }, rep: 'unknown', ids: 'shown', rotate: false, tables: 1, size: 1, startBank: BANKROLL,
        };
        document.body.classList.add('lesson'); $('bidIn').value = $('askIn').value = ''; updateSpread();
        if (to) { buildTable(); guard(nextRound()); return; }
        solved.clear(); play('click'); buildTable(); show('gameScreen'); $('briefPill').hidden = true;
        window.scrollTo({ top: document.querySelector('.layout').getBoundingClientRect().top + window.scrollY - 10, behavior: 'instant' });
        coach('Dealing the cards…', null, true); coachIdle(); S.at = 0;
        guard(nextRound());
    }
    function endLesson() { RUN++; closeCoach(); document.body.classList.remove('lesson'); }
    function unspot() { document.querySelectorAll('.spot').forEach((e) => e.classList.remove('spot')); }
    function closeCoach() { $('coach').hidden = true; unspot(); }
    // Between notes the box stays put and dims, so the page never shifts
    function coachIdle() { unspot(); $('coach').classList.add('idle'); ['coachGo', 'coachBack'].forEach((k) => { if ($(k)) $(k).disabled = true; }); }
    // Scrolls only when the thing being explained is off screen, and then brings in as much of the table around it as fits.
    function bringIn(spot, groups) {
        const dock = $('coach'), top = 10, bottom = (getComputedStyle(dock).position === 'fixed' ? dock.getBoundingClientRect().top : window.innerHeight) - 10;
        const box = (list) => { const r = list.map((q) => document.querySelector(q)).filter((e) => e && e.offsetHeight).map((e) => e.getBoundingClientRect()); return { top: Math.min(...r.map((x) => x.top)), bottom: Math.max(...r.map((x) => x.bottom)) }; };
        const s = box([spot]); if (!Number.isFinite(s.top) || (s.top >= top - 2 && s.bottom <= bottom + 2)) return;
        const fits = (g) => g.bottom - g.top <= bottom - top, b = groups.map(box).find((g) => fits(g) && g.top <= s.top && g.bottom >= s.bottom) || s;
        const by = b.top < top || !fits(b) ? b.top - top : b.bottom - bottom;
        window.scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    const NEAR = [['#table', '#desk'], ['.centre', '#meSeat', '#desk'], ['#meSeat', '#desk'], ['#table'], ['#seats', '.centre'], ['.centre', '#meSeat']];
    // Shows a note and waits for Continue. With waitForYou, your own move is what carries on.
    function coach(html, spot, waitForYou) {
        S.at++;
        if (rewinding()) {
            if (!waitForYou) return Promise.resolve();
            const n = LESSON.rounds[S.round - 1].need;
            $('bidIn').value = n.bid; $('askIn').value = n.ask; guard(submitQuote()); return null;
        }
        const back = S.at === S.target;
        if (back) { // just arrived from Previous: settle the cards at once instead of dealing them again
            document.querySelector('.layout').getAnimations({ subtree: true }).forEach((a) => { try { a.finish(); } catch (e) { /* endless ones keep going */ } });
            window.scrollTo({ top: S.scroll, behavior: 'instant' });
        }
        unspot();
        const el = $('coach'), target = spot && document.querySelector(spot);
        if (target) target.classList.add('spot');
        el.innerHTML = `<div class="coach-step">Round ${Math.max(1, S.round)} of ${LESSON.rounds.length}</div><p>${html}</p><p class="warn" id="coachHint" aria-live="polite"></p><div class="coach-actions">${waitForYou ? '' : '<button class="primary" id="coachGo">Continue</button>'}<button class="small" id="coachBack" ${S.at === 1 ? 'disabled' : ''}>Previous</button><button class="small" id="coachQuit">Leave walkthrough</button></div>`;
        el.hidden = false; el.classList.remove('idle');
        $('coachQuit').onclick = () => { endLesson(); renderStart(); };
        $('coachBack').onclick = () => { play('click', 0.2); startLesson(S.at - 1); };
        if (spot && spot !== '#blotter') bringIn(spot, NEAR); // the blotter repeats what the seats already show
        const focus = back && !$('coachBack').disabled ? $('coachBack') : $('coachGo');
        if (focus) focus.focus({ preventScroll: true });
        if (waitForYou) return null;
        return new Promise((res) => { $('coachGo').onclick = () => { coachIdle(); play('click', 0.2); res(); }; });
    }
    async function coachAll(list, spot) { for (const x of list) await (x.quiz ? coachQuiz(x) : coach(x, spot)); }
    // A quick check: Continue unlocks on the right answer, and wrong ones explain why.
    function coachQuiz(x) {
        const done = coach(x.quiz), go = $('coachGo');
        if (rewinding()) return done;
        go.disabled = !solved.has(x);
        $('coachHint').insertAdjacentHTML('beforebegin', `<div class="quiz">${x.options.map((o, k) => `<button data-k="${k}">${o[0]}</button>`).join('')}</div>`);
        const all = [...$('coach').querySelectorAll('.quiz button')];
        all.forEach((b) => { b.onclick = () => {
            const [, right, reply] = x.options[+b.dataset.k];
            $('coachHint').className = right ? 'pos' : 'warn'; $('coachHint').textContent = reply; b.classList.add(right ? 'right' : 'wrong'); play('click', 0.2);
            if (right) { solved.add(x); all.forEach((z) => { z.disabled = true; }); go.disabled = false; go.focus({ preventScroll: true }); }
        }; });
        return done;
    }
    async function lessonResult(st) {
        const T = S.T, L = LESSON.rounds[S.round - 1], last = S.round === LESSON.rounds.length;
        S.gamePnl += st.total; S.cum.push(S.gamePnl);
        const rec = { round: S.round, card: S.deal.you, fair: S.fair, you: S.you, T, st, board: bestArb(earlyQuotes()), youBluffed: false, pnl: st.total, floor: [], snatch: null };
        S.rounds.push(rec);
        S.seats.forEach((s, i) => { const q = S.quotes[i]; s.hist.push({ round: S.round, card: S.deal.ai[i], q: qTxt(q), fair: q.fair, bluff: q.bluff, offset: q.offset, late: false, tilt: false }); renderHist(i); });
        $('hud').innerHTML = hudHTML(); renderChart($('pnlChart'), S.cum); play('success');
        buildDebrief(rec); $('debrief').hidden = false; S.phase = 'lesson';
        await coachAll(L.end.slice(0, -1), '#sumBox');
        const go = coach(L.end[L.end.length - 1], '#debrief');
        if (!rewinding()) $('coachGo').textContent = last ? 'Play a real game' : 'Next round';
        if (last) {
            $('coachQuit').textContent = 'Back to the menu';
            $('coachQuit').insertAdjacentHTML('beforebegin', '<button class="small" id="coachAgain">Replay the walkthrough</button>');
            $('coachAgain').onclick = () => startLesson();
        }
        await go;
        if (last) { endLesson(); startGame(); } else guard(nextRound());
    }

    function showPnl(rec) {
        const st = rec.st, name = (i) => esc(S.seats[i].name);
        const rows = st.rows.map((r) => { const q = r.qty || 1, m = q > 1 ? `${q} × ` : '', l = q > 1 ? ` ${q} lots` : ''; return `<tr><td>${r.side === 'buy' ? `Bought${l} from ${name(r.seat)} @${r.price}` : `Sold${l} to ${name(r.seat)} @${r.price}`}</td>` +
            `<td class="muted">${m}${r.side === 'buy' ? `(${rec.T} − ${r.price})` : `(${r.price} − ${rec.T})`}</td><td class="${pnlCls(r.pnl)}">${signed(r.pnl)}</td></tr>`; }).join('');
        const arbLine = st.pairs ? `<div class="arbline">${st.locked > 0 ? '⚡' : '•'} ${st.pairs} matched buy/sell pair${st.pairs > 1 ? 's' : ''}: <b class="${pnlCls(st.locked)}">${signed(st.locked)}</b> locked in no matter the total${st.pairs < st.rows.length ? ` · open position ${st.position > 0 ? '+' : ''}${st.position} made <b class="${pnlCls(st.open)}">${signed(st.open)}</b>` : ''}</div>` : '';
        const title = rec.froze ? '⏰ Sat out' : st.rows.length === 0 ? '😶 No fills' : st.total > 0 ? '💚 Profit' : st.total < 0 ? '🔻 Loss' : '➖ Flat';
        $('pnlBody').innerHTML = `
            <div class="pnl-title">${title} · ${endless() ? `Round ${rec.round} · Bankroll ${bank()}` : `Round ${rec.round}/${ROUNDS}`}</div>
            <div class="pnl-big ${pnlCls(st.total)}" id="pnlBig">${signed(0)}</div>
            <div class="muted">True total <b>${rec.T}</b> · P&amp;L per lot = position × (true total − price)</div>
            ${rows ? `<table class="breakdown"><tbody>${rows}</tbody><tfoot><tr><td>Round P&amp;L</td><td></td><td class="${pnlCls(st.total)}">${signed(st.total)}</td></tr></tfoot></table>` : `<p class="muted">${rec.froze ? 'The clock ran out before you had a valid quote.' : 'Nobody thought your price was worth hitting, and no quote crossed yours.'}</p>`}
            ${arbLine}
            <div class="xp-lines">${rec.xpParts.map(([l, v]) => `<span>${esc(l)} <b>+${v}</b></span>`).join('')}${D().xp !== 1 ? `<span>${D().label} ×${D().xp}</span>` : ''}<span class="xp-total">= <b>+${rec.xp} XP</b></span></div>
            ${rec.badges.length ? `<div class="pnl-badges">${rec.badges.map((id) => { const b = BADGES.find((x) => x.id === id); return `<span class="badge-pill">${b.emoji} ${esc(b.name)}</span>`; }).join('')}</div>` : ''}
            <button class="primary" id="pnlGo">🔎 Debrief <kbd>Enter</kbd></button>`;
        openModal('pnlModal');
        $('pnlGo').onclick = closePnl;
        const big = $('pnlBig'), target = st.total;
        const t0 = performance.now();
        const step = (t) => { const k = Math.min(1, (t - t0) / (700 * speed())); big.textContent = signed(Math.round(target * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
        requestAnimationFrame(step);
        if (st.total !== 0) burst(st.total > 0);
    }
    function closePnl() {
        closeModal('pnlModal');
        S.phase = 'debrief';
        setPhase(6, 'Round over. The debrief below shows every card and who was bluffing. Press <b>Next round</b> when ready.');
        $('debrief').hidden = false;
        $('nextBtn').hidden = false;
        const more = endless() ? bank() > 0 : S.round < ROUNDS;
        $('nextBtn').innerHTML = more ? `Next round ▶ <kbd>Enter</kbd>` : `🏁 ${bkMode() ? '📞 Margin call' : endless() ? 'Busted! See your run' : 'Game summary'} <kbd>Enter</kbd>`;
        banner(more ? 'Read the debrief, then deal the next round.' : bkMode() ? '📞 Margin call: your bankroll is gone. Risk management wins this mode.' : endless() ? '💥 Bankroll gone. The desk is closing your account.' : 'Last round done. See your summary.', more ? '' : 'bad');
        $('debrief').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    function continueGame() {
        if (S.phase !== 'debrief') return;
        play('click');
        const more = endless() ? bank() > 0 : S.round < ROUNDS;
        if (more) guard(nextRound()); else showSummary();
    }

    function buildDebrief(rec) {
        const name = (i) => esc(S.seats[i].name);
        const c = rec.card;
        let you;
        if (!rec.you) you = `You didn't quote. Your card ${cardTxt(c)} gave a fair value of ${num(rec.fair)}.`;
        else {
            const off = rec.you.mid - rec.fair, imp = impliedCard(rec.you.mid);
            you = `Your card <b>${cardTxt(c)}</b> → fair <b>${num(rec.fair)}</b>. You quoted <b>${qTxt(rec.you)}</b> (mid ${num(rec.you.mid)}, ${signed(off, 1)} vs fair). `;
            if (Math.abs(off) <= 1.5) you += `<span class="warn">Too honest:</span> a sharp trader flips your mid: (${num(rec.you.mid)} − ${num(FV_BASE, 3)}) ÷ ${num(FV_SLOPE, 4)} ≈ <b>${num(imp)}</b>, close to your real ${cardTxt(c)}.`;
            else if (rec.youBluffed) you += `That's a <b>bluff</b>: your quote told the table your card was about ${num(clampCard(imp))}. ${rec.pnl > 0 ? 'It paid off.' : 'It didn\'t pay this time.'}`;
            else you += 'Shaded a little off fair: mild disguise.';
            if (S.yourTrust < 0.9) you += ` <span class="muted">The table trusts your quotes ${Math.round(S.yourTrust * 100)}% now${endless() ? ' (they track how unpredictable your shading is)' : ' because you\'ve bluffed before'}.</span>`;
        }
        const rows = S.order.map((i) => {
            const q = S.quotes[i], card = S.deal.ai[i], imp = impliedCard(q.mid), called = S.calls.has(i);
            const verdict = q.late ? `<span class="tagl">AFTER YOU ${signed(q.offset, 1)}</span>` : q.bluff ? `<span class="tagb">BLUFF ${signed(q.offset, 1)}</span>` : `<span class="tags">straight ${signed(q.offset, 1)}</span>`;
            const call = q.late ? '<span class="muted">quoted after you</span>' : called ? (q.bluff ? '✅ caught' : '❌ false call') : q.bluff ? '— missed' : '';
            return `<tr><td>${emo(i)} ${name(i)}</td><td><b>${cardTxt(card)}</b></td><td>${qTxt(q)}</td><td>${num(q.fair)}</td><td>${verdict}</td><td>${call}</td></tr>`;
        }).join('');
        const reads = S.order.map((i) => {
            const s = S.seats[i], q = S.quotes[i], card = S.deal.ai[i], imp = impliedCard(q.mid);
            const prior = s.hist.slice(0, -1), pb = prior.filter((h) => h.bluff).length;
            let t = `<b>${name(i)}</b>: quote implied a card ≈ ${num(imp)}; held <b>${cardTxt(card)}</b>. `;
            if (q.late) t = `<b>${name(i)}</b> waited for you. ` + (rec.you ? `They read your mid ${num(rec.you.mid)} as a card ≈ <b>${num(q.youCard)}</b> (you held ${cardTxt(c)}), mixed that with the board and their own <b>${cardTxt(card)}</b>, then quoted ${qTxt(q)}. ` : `You froze, so they quoted off the board and their own <b>${cardTxt(card)}</b>. `);
            else if (q.bluff) t += q.tellTrue ? `The tell (${esc(tellText(q))}) gave it away. ` : 'The tell was a decoy: it sounded honest. ';
            else t += q.tellTrue ? 'Tell matched: a straight quote. ' : 'The tell sounded shifty, but the quote was straight. ';
            if (s.kind === 'herder' && q.crowd != null) t += s.hidden ? `Their quote sat right on the board average (${num(q.crowd)}): a clue to their type. ` : `🐑 Herder: they copied the board (average ${num(q.crowd)}), so their quote said little about their card. `;
            if (s.hist.length && s.hist[s.hist.length - 1].tilt) t += '😤 They were on tilt this round. ';
            if (prior.length) t += `History: bluffed ${pb}/${prior.length} before. `;
            if (q.decision) t += q.decision.side ? (q.decision.why === 'firm' ? 'Your quote crossed theirs, so you traded at their posted price.' : `They ${q.decision.side === 'buy' ? 'sold to' : 'bought from'} you because they guessed the total ≈ ${num(q.decision.est)}.`) : `Passed (guessed ≈ ${num(q.decision.est)}).`;
            return `<li>${t}</li>`;
        }).join('');
        const b = rec.board;
        const floorTxt = rec.floor.length ? `<h4>Trades between the traders</h4><ul class="db-reads">${rec.floor.map((t) => `<li>🔁 <b>${name(t.buyer)}</b> (card ${cardTxt(S.deal.ai[t.buyer])}) bought from <b>${name(t.seller)}</b> (card ${cardTxt(S.deal.ai[t.seller])}) @${t.price}${t.why === 'snatch' ? ' to grab the crossed quotes' : ''}: ${name(t.buyer)} <span class="${pnlCls(t.pnl)}">${signed(t.pnl)}</span>, ${name(t.seller)} <span class="${pnlCls(-t.pnl)}">${signed(-t.pnl)}</span>.</li>`).join('')}</ul><p class="muted small">Not your money, but a clue: a trader buys when they think the total is above the price, and sells when they think it's below.</p>` : '';
        const arbTxt = rec.snatch ? `⚡ The board was crossed (${name(rec.snatch.seller)} @${rec.snatch.buyAt}, ${name(rec.snatch.buyer)} @${rec.snatch.sellAt}), but at half-time ${name(rec.snatch.by)} took it for <b>+${rec.snatch.profit}</b>. With the clock on, grab crossed quotes early.` : b ? `⚡ The board was crossed: buy ${name(b.seller)} @${b.buyAt}, sell to ${name(b.buyer)} @${b.sellAt} = <b>+${b.profit}</b> risk-free. ${rec.arb ? 'You caught it!' : `To catch it, quote a bid of <b>${b.buyAt}+</b> and an ask of <b>${b.sellAt} or less</b>, e.g. ${b.buyAt}–${b.sellAt}.`}` : 'No crossed quotes on the board this round, so no free arbitrage.';
        const allKnown = fairGivenKnown([rec.card].concat(S.deal.ai));
        const straight = S.order.filter((i) => !S.quotes[i].bluff && !S.quotes[i].late);
        const honestRead = softRead(rec.card, straight.map((i) => ({ v: clampCard(impliedCard(S.quotes[i].mid)), w: 1 })));
        $('debrief').innerHTML = `
            <h3>🔎 Debrief · Round ${rec.round}</h3>
            <p>${you}</p>
            <div class="tablewrap"><table class="db-table"><thead><tr><th>Trader</th><th>Card</th><th>Quote</th><th>Fair</th><th>Verdict</th><th>Your call</th></tr></thead><tbody>${rows}</tbody></table></div>
            <h4>How you could have read them</h4>
            <ul class="db-reads">${reads}</ul>
            ${floorTxt}
            <h4>Hindsight</h4>
            <ul class="db-reads">
              <li>${arbTxt}</li>
              <li>Reading only the <b>straight</b> quotes you could see (${straight.length}) gave a total ≈ <b>${num(honestRead)}</b>, vs your card alone ${num(rec.fair)}. True total: <b>${rec.T}</b>.</li>
              ${S.late.size && rec.you ? `<li>⏳ Waiting traders read your quote before deciding. ${rec.youBluffed ? 'Your bluff fed them a wrong card.' : Math.abs(rec.you.mid - rec.fair) <= 1.5 ? 'Quoting right on your fair value handed them your card.' : 'Shading hid part of your card.'}</li>` : ''}
              <li>If you had seen all ${N_AI + 1} player cards, the best guess was ${num(allKnown)}; the 3 centre cards (${S.deal.centre.map(cardTxt).join(', ')}) did the rest.</li>
            </ul>`;
    }

    /* ---------- summary ---------- */
    function showSummary() {
        S.phase = 'summary';
        const pnl = S.gamePnl, d = D();
        if (pnl > 0) addXp(Math.round(20 * d.xp));
        store.games++;
        if (pnl > 0) store.wins++;
        store.totalPnl += pnl;
        if (store.bestGame == null || pnl > store.bestGame) store.bestGame = pnl;
        if (store.worstGame == null || pnl < store.worstGame) store.worstGame = pnl;
        let dailyBox = '';
        if (daily()) {
            const ds = dailyState(), key = S.dayKey;
            if (S.dailyScored && !ds.results[key]) {
                ds.results[key] = { pnl, rounds: S.rounds.map((x) => x.pnl) };
                ds.streak = ds.lastScored === yesterdayKey(key) ? ds.streak + 1 : 1;
                ds.lastScored = key;
                if (ds.best == null || pnl > ds.best) ds.best = pnl;
                const keys = Object.keys(ds.results).sort();
                if (keys.length > 60) keys.slice(0, keys.length - 60).forEach((k) => delete ds.results[k]);
                award('daily');
                if (pnl > 0) award('dailyGreen');
                if (ds.streak >= 7) award('daily7');
            }
            const res = ds.results[key];
            const recent = Object.keys(ds.results).sort().slice(-14).map((k) => { const v = ds.results[k].pnl; return `<span class="dday ${pnlCls(v)}" title="Daily #${dailyNumber(k)} · ${signed(v)}">${v > 0 ? '🟩' : v < 0 ? '🟥' : '⬜'}</span>`; }).join('');
            dailyBox = `<div class="daily-box">
                <div><b>📅 Daily #${dailyNumber(key)}</b> ${S.dailyScored ? '· scored' : `· practice replay (your scored run: ${signed(res.pnl)})`}</div>
                <pre class="share" id="shareTxt">${esc(shareText(key, res))}</pre>
                <div class="daily-row"><button class="small" id="copyBtn">📋 Copy result</button><span class="muted small">Streak 🔥${liveStreak()} · best ${signed(ds.best)} · new deal at midnight · not live, saved only in this browser</span></div>
                <div class="dhist">${recent}</div></div>`;
        }
        store.history.push({ t: Date.now(), pnl, diff: bkMode() ? 'bankroll' : endless() ? 'endless' : daily() ? 'daily' : S.diff, xp: S.gameXp, rounds: S.rounds.length });
        let bkLine = '';
        if (bkMode()) {
            const b = bkState();
            if (bank() <= 0) { b.calls++; b.bank = BK_START; award('margin'); bkLine = `📞 Margin call. Your bankroll was wiped out and reset to ${BK_START}.`; }
            else bkLine = `Bankroll saved: <b>${b.bank}</b> (started this session at ${S.startBank}). Peak ${b.peak}.`;
        } else if (endless()) {
            const b = store.endlessBest;
            if (!b || S.rounds.length > b.rounds || (S.rounds.length === b.rounds && pnl > b.pnl)) store.endlessBest = { rounds: S.rounds.length, pnl };
        }
        if (pnl > 0 && !S.hintUsed) award('mental');
        if (pnl > 0 && S.timer === 20) award('ice');
        if (pnl >= 30 && S.rounds.every((x) => x.pnl >= 0)) award('flawless');
        if (store.history.length > 40) store.history = store.history.slice(-40);
        if (!endless() && S.rounds.length === ROUNDS && S.rounds.every((r) => r.pnl > 0)) award('sweep');
        if (pnl >= 60) award('big');
        if (S.diff === 'hard' && pnl > 0) award('hard');
        if (S.minPnl <= -15 && pnl > 0) award('comeback');
        if (store.games >= 10) award('vet');
        save();
        const r = RANKS[rankIndex(store.xp)];
        const grade = bkMode() ? (bank() <= 0 ? ['📞', `Margin call after ${S.rounds.length} rounds`] : ['💰', `Stepped away after ${S.rounds.length} rounds`]) : endless() ? (bank() <= 0 ? ['💥', `Busted after ${S.rounds.length} rounds`] : ['💼', `Cashed out after ${S.rounds.length} rounds`]) : pnl >= 60 ? ['S', 'Legendary desk'] : pnl >= 30 ? ['A', 'Strong trading'] : pnl > 0 ? ['B', 'In the green'] : pnl === 0 ? ['C', 'Flat'] : pnl > -20 ? ['D', 'Small loss'] : ['F', 'Blown up'];
        const rows = S.rounds.map((x) => `<tr><td>${x.round}</td><td>${cardTxt(x.card)}</td><td>${x.you ? qTxt(x.you) : '—'}</td><td>${x.T}</td><td>${x.st.rows.length}</td><td class="${pnlCls(x.pnl)}">${signed(x.pnl)}</td><td>+${x.xp}</td></tr>`).join('');
        const dossier = S.seats.map((s) => { const bl = s.hist.filter((h) => h.bluff).length; return `<div class="dos"><span class="avatar sm">${s.p.emoji}</span><div><b>${esc(s.name)}</b> <span class="muted">${esc(s.p.label)}</span><div class="small">bluffed ${bl}/${s.hist.length} · avg miss vs fair ${s.hist.length ? num(s.hist.reduce((a, h) => a + Math.abs(h.offset), 0) / s.hist.length) : '—'} · their P&amp;L vs you <span class="${pnlCls(s.pnl)}">${signed(s.pnl)}</span>${s.tablePnl ? ` · vs the other traders <span class="${pnlCls(s.tablePnl)}">${signed(s.tablePnl)}</span>` : ''}</div></div></div>`; }).join('');
        const badges = S.newBadges.map((id) => { const b = BADGES.find((x) => x.id === id); return `<span class="badge-pill">${b.emoji} ${esc(b.name)}</span>`; }).join('') || '<span class="muted">No new badges this game.</span>';
        $('summaryScreen').innerHTML = `
          <div class="panel summary">
            <div class="sum-head">
              <div class="grade g${grade[0].length === 1 ? grade[0] : 'E'}">${grade[0]}</div>
              <div><div class="muted">${daily() ? `Daily #${dailyNumber(S.dayKey)}${S.dailyScored ? '' : ' · practice'}` : bkMode() ? `Bankroll session · Margin Call difficulty L${level() + 1}` : endless() ? `Endless run · reached level ${level() + 1}` : `Game over · ${d.emoji} ${d.label}`}</div><div class="sum-pnl ${pnlCls(pnl)}">${signed(pnl)}</div><div>${grade[1]}${S.bestStreakGame >= 2 ? ` · best streak 🔥${S.bestStreakGame}` : ''}</div>${bkLine ? `<div class="small">${bkLine}</div>` : ''}</div>
              <div class="sum-rank"><div class="rank-emoji">${r.emoji}</div><div><div class="rank-name">${esc(r.name)}</div><div class="muted small">+${S.gameXp} XP this game</div>${xpBar()}</div></div>
            </div>
            <div class="sum-grid">
              <div><h4>P&amp;L by round</h4><svg id="sumChart" class="chart big" viewBox="0 0 360 150"></svg></div>
              <div><h4>New badges</h4><div class="pnl-badges">${badges}</div><h4>${S.rotate ? `Your last table <span class="muted small">(${S.tables} tables this game)</span>` : 'Read the traders'}</h4>${dossier}</div>
            </div>
            ${dailyBox}
            <div class="tablewrap"><table class="db-table"><thead><tr><th>Rd</th><th>Card</th><th>Your quote</th><th>Total</th><th>Fills</th><th>P&amp;L</th><th>XP</th></tr></thead><tbody>${rows}</tbody></table></div>
            <div class="sum-actions">
              <button class="primary" id="againBtn">🔁 Play again <kbd>Enter</kbd></button>
              <button id="setupBtn">⚙️ Change settings</button>
              <button id="sumStatsBtn">🏆 Career stats</button>
            </div>
            <div class="support-dev">
              <span class="sd-text">💚 Hey, if this helped you, consider supporting the dev!</span>
              <span class="sd-links">
                <a class="sd-btn venmo" href="https://venmo.com/u/Raptor8600" target="_blank" rel="noopener noreferrer">💸 Venmo @Raptor8600</a>
                <a class="sd-btn" href="https://raptor8600.github.io/Portfolio-Site/" target="_blank" rel="noopener noreferrer">🌐 My portfolio</a>
              </span>
            </div>
          </div>`;
        renderChart($('sumChart'), S.cum, { w: 360, h: 150 });
        $('againBtn').onclick = startGame;
        $('setupBtn').onclick = renderStart;
        $('sumStatsBtn').onclick = openStats;
        if ($('copyBtn')) $('copyBtn').onclick = async () => {
            const txt = $('shareTxt').textContent;
            try { await navigator.clipboard.writeText(txt); $('copyBtn').textContent = '✅ Copied'; }
            catch (e) { const r = document.createRange(); r.selectNodeContents($('shareTxt')); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); $('copyBtn').textContent = 'Selected: press Ctrl+C'; }
        };
        show('summaryScreen');
        setTicker([`<span class="tk">GAME OVER</span>`, `<span class="tk"><b>${esc(S.name.toUpperCase())}</b> ${signed(pnl)}</span>`, `<span class="tk">RANK ${esc(r.name.toUpperCase())}</span>`]);
        if (pnl > 0) { play('success'); burst(true); }
    }

    /* ---------- math desk ---------- */
    function mathSteps() {
        const c = S.deal.you, U = DECK_SUM - c, mu = U / 16, H = HIDDEN * mu, ev = c + H, cc = cardTxt(c);
        const steps = [
            { h: 'Your fair value' },
            '«deck» −10 + (1 + … + 15) + 20 = −10 + 120 + 20 = [[130]]',
            `«unseen» 130 − ⦅${cc}⦆ = [[${U}]] over 16 cards`,
            `«avg unseen» ${U} ÷ 16 = [[${num(mu, 3)}]]`,
            `«${HIDDEN} hidden» ${N_AI} traders + 3 centre → ${HIDDEN} × ${num(mu, 3)} = [[${num(H, 2)}]]`,
            `«fair total» ⦅${cc}⦆ + ${num(H, 2)} = {{${num(ev, 2)}}}`,
            { opt: `«neutral» ${num(ev)} − 1 | ${num(ev)} + 1 → ${Math.round(ev) - 1}–${Math.round(ev) + 1}` },
        ];
        if (S.quotesIn) {
            const B = num(FV_BASE, 4), K = num(FV_SLOPE, 4);
            steps.push({ h: 'Read the table' });
            steps.push(`«any fair» ${B} + ${K} × card → card = (mid − ${B}) ÷ ${K}`);
            const reads = [];
            S.seats.forEach((s, i) => {
                if (S.late.has(i)) { steps.push(`«${s.name}» ⏳ waiting for you → card still unknown`); return; }
                const q = S.quotes[i], v = impliedCard(q.mid), cv = clampCard(v);
                reads.push(cv);
                steps.push(`«${s.name}» mid ${num(q.mid)} → (${num(q.mid)} − ${B}) ÷ ${K} = ⦃${num(v)}⦄${cv !== v ? ` → clamp ⦃${num(cv)}⦄` : ''}`);
            });
            const k = reads.length, left = HIDDEN - k, Ssum = c + reads.reduce((a, b) => a + b, 0), all = Ssum + left * (DECK_SUM - Ssum) / (DECK_N - 1 - k);
            steps.push(`«still hidden» 3 centre${S.late.size ? ` + ${S.late.size} waiting` : ''} = [[${left}]] cards, from 16 − ${k} reads = ${DECK_N - 1 - k} unseen`);
            steps.push(`«if all straight» ⦅${cc}⦆ + reads = [[${num(Ssum)}]] → ${num(Ssum)} + ${left} × (130 − ${num(Ssum)}) ÷ ${DECK_N - 1 - k} = {{${num(all)}}}`);
        }
        return steps;
    }
    function renderMath(prev) {
        const panel = $('mathBody');
        if (!S.deal) { panel.innerHTML = ''; return; }
        const steps = mathSteps();
        const shown = Math.min(S.hintShown, steps.length);
        let html = '';
        if (!shown) html = '<div class="hint-hidden">Press <kbd>H</kbd> (or the button) to reveal the math one step at a time.</div>';
        else {
            html = '<ol class="steps">';
            for (let k = 0; k < shown; k++) {
                const s = steps[k], fresh = prev !== undefined && k >= prev ? ' new' : '';
                if (s.h) html += `<li class="stage${fresh}">${esc(s.h)}</li>`;
                else if (s.opt) html += `<li class="opt${fresh}">${md(s.opt)}</li>`;
                else html += `<li class="${fresh}">${md(s)}</li>`;
            }
            html += '</ol>';
            if (shown >= steps.length && S.quotesIn) html += `<div class="tip">💡 Leave out anyone you think is bluffing: their quote lies about their card.${S.seats.some((x) => x.kind === 'herder' && !x.hidden) ? ' Trust a 🐑 Herder\'s quote less too: they copy the board.' : ''}</div>`;
        }
        panel.innerHTML = html;
        const more = shown < steps.length;
        $('stepBtn').disabled = !more;
        $('stepBtn').innerHTML = more ? `💡 Next step <kbd>H</kbd>` : '✔ All steps shown';
        $('allBtn').disabled = !more;
        updateSpread();
    }
    function revealStep(all) {
        if (!S.deal || S.phase === 'start' || S.phase === 'summary') return;
        const steps = mathSteps(), prev = Math.min(S.hintShown, steps.length);
        if (prev >= steps.length) return;
        S.hintShown = all ? steps.length : prev + 1;
        S.hintUsed = true;
        while (S.hintShown < steps.length && steps[S.hintShown - 1].h) S.hintShown++; // headers come with their first step
        $('mathPanel').open = true;
        beep(760, 0.04, 'sine', 0.03);
        renderMath(prev);
    }

    /* ---------- charts ---------- */
    function renderChart(svg, values, o = {}) {
        const w = o.w || 320, h = o.h || 130, pad = 18;
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        const n = Math.max(values.length, 2);
        const min = Math.min(0, ...values), max = Math.max(0, ...values), range = (max - min) || 10;
        const span = Math.max(ROUNDS, n - 1), every = Math.ceil(span / 10);
        const x = (i) => pad + i * (w - 2 * pad) / span;
        const y = (v) => pad + (max - v) * (h - 2 * pad) / range;
        const pts = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
        const last = values[values.length - 1];
        const col = last > 0 ? 'var(--green)' : last < 0 ? 'var(--red)' : 'var(--muted)';
        let g = `<line x1="${pad}" x2="${w - pad}" y1="${y(0)}" y2="${y(0)}" class="zero"/>`;
        for (let i = every; i <= span; i += every) g += `<text x="${x(i)}" y="${h - 3}" class="ax">R${i}</text>`;
        if (values.length > 1) {
            g += `<polygon points="${x(0)},${y(0)} ${pts} ${x(values.length - 1)},${y(0)}" fill="${col}" opacity=".13"/>`;
            g += `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round"/>`;
        }
        values.forEach((v, i) => { if (i) g += `<circle cx="${x(i)}" cy="${y(v)}" r="4" class="${v - values[i - 1] > 0 ? 'cpos' : v - values[i - 1] < 0 ? 'cneg' : 'cflat'}"><title>After R${i}: ${signed(v)}</title></circle>`; });
        g += `<text x="${w - pad}" y="${Math.max(12, y(last) - 8)}" class="lastv" text-anchor="end" fill="${col}">${signed(last)}</text>`;
        svg.innerHTML = g;
    }
    function historyChart(svg) {
        const hs = store.history.slice(-20), w = 360, h = 140, pad = 18;
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        if (!hs.length) { svg.innerHTML = `<text x="${w / 2}" y="${h / 2}" class="ax" text-anchor="middle">Finish a game to see your history</text>`; return; }
        const m = Math.max(10, ...hs.map((x) => Math.abs(x.pnl)));
        const bw = Math.min(30, (w - 2 * pad) / hs.length), mid = h / 2;
        let g = `<line x1="${pad}" x2="${w - pad}" y1="${mid}" y2="${mid}" class="zero"/>`;
        hs.forEach((x, i) => {
            const bh = Math.abs(x.pnl) / m * (h / 2 - pad);
            g += `<rect x="${pad + i * bw + 2}" y="${x.pnl >= 0 ? mid - bh : mid}" width="${Math.max(2, bw - 4)}" height="${Math.max(1, bh)}" rx="2" class="${x.pnl >= 0 ? 'cpos' : 'cneg'}"><title>${new Date(x.t).toLocaleDateString()} · ${DIFFS[x.diff] ? DIFFS[x.diff].label : x.diff === 'endless' ? `Endless (${x.rounds} rds)` : x.diff === 'daily' ? 'Daily' : ''} · ${signed(x.pnl)}</title></rect>`;
        });
        svg.innerHTML = g;
    }

    /* ---------- stats & reset ---------- */
    function openStats() {
        const ri = rankIndex(store.xp), r = RANKS[ri];
        const avg = store.games ? store.totalPnl / store.games : 0;
        const tiles = [
            ['Games', store.games], ['Win rate', store.games ? Math.round(store.wins / store.games * 100) + '%' : '—'],
            ['Lifetime P&L', `<span class="${pnlCls(store.totalPnl)}">${signed(store.totalPnl)}</span>`], ['Avg / game', store.games ? signed(avg, 1) : '—'],
            ['Best game', store.bestGame == null ? '—' : signed(store.bestGame)], ['Worst game', store.worstGame == null ? '—' : signed(store.worstGame)],
            ['Rounds', store.rounds], ['Best streak', '🔥 ' + store.bestStreak], ['Arbitrages', store.arbs], ['Bluffs caught', store.bluffsCaught],
            ['Daily streak', '🔥 ' + liveStreak()], ['Dailies played', Object.keys(dailyState().results).length],
            ['Best Endless run', store.endlessBest ? `${store.endlessBest.rounds} rds` : '—'],
        ].map(([l, v]) => `<div class="tile"><div class="tv">${v}</div><div class="tl">${l}</div></div>`).join('');
        const ladder = RANKS.map((x, i) => `<span class="rung ${i <= ri ? 'got' : ''} ${i === ri ? 'cur' : ''}" title="${x.xp} XP">${x.emoji} ${esc(x.name)}</span>`).join('<span class="rarr">›</span>');
        const badges = BADGES.map((b) => `<div class="bd ${store.badges[b.id] ? 'got' : ''}" title="${esc(b.desc)}"><span class="be">${b.emoji}</span><b>${esc(b.name)}</b><span class="small muted">${esc(b.desc)}</span></div>`).join('');
        $('statsBody').innerHTML = `
            <div class="stats-rank"><div class="rank-emoji">${r.emoji}</div><div style="flex:1"><div class="rank-name">${esc(r.name)}</div>${xpBar()}</div></div>
            <div class="ladder">${ladder}</div>
            <div class="tiles">${tiles}</div>
            <h4>Last games</h4><svg id="histChart" class="chart big"></svg>
            <h4>Badges <span class="muted">${Object.keys(store.badges).length}/${BADGES.length}</span></h4>
            <div class="badges">${badges}</div>
            <div class="danger"><button id="resetBtn" class="ghost-danger">🗑 Reset all stats…</button></div>`;
        historyChart($('histChart'));
        $('resetBtn').onclick = async () => {
            const ok = await confirmBox('Reset all stats?', 'This wipes your games, P&amp;L history, XP, rank, and badges on this browser. It can\'t be undone.', 'Yes, reset everything');
            if (!ok) return;
            const settings = store.settings;
            store = DEFAULT(); store.settings = settings; save();
            renderRankChip(); openStats();
            toast('<span class="te">🧹</span><div><b>Stats reset.</b><div class="small">Fresh desk, Intern again.</div></div>');
            if (S.phase === 'start') renderStart();
        };
        openModal('statsModal');
    }

    /* ---------- modals, toasts, confetti ---------- */
    function openModal(id) { $(id).hidden = false; requestAnimationFrame(() => $(id).classList.add('open')); }
    function closeModal(id) { $(id).classList.remove('open'); $(id).hidden = true; }
    const openModalId = () => ['briefModal', 'guessModal', 'confirmModal', 'pnlModal', 'statsModal', 'helpModal'].find((id) => !$(id).hidden);
    let confirmResolve = null;
    function confirmBox(title, text, okLabel) {
        $('confirmTitle').innerHTML = title; $('confirmText').innerHTML = text; $('confirmOk').textContent = okLabel || 'OK';
        openModal('confirmModal');
        $('confirmOk').focus();
        return new Promise((res) => { confirmResolve = res; });
    }
    function answerConfirm(v) { closeModal('confirmModal'); if (confirmResolve) { const r = confirmResolve; confirmResolve = null; r(v); } }
    function toast(html, cls = '') {
        const t = document.createElement('div');
        t.className = 'toast ' + cls; t.innerHTML = html;
        $('toasts').appendChild(t);
        setTimeout(() => t.classList.add('out'), 3600);
        setTimeout(() => t.remove(), 4200);
    }
    function burst(good) {
        if (reduced) return;
        const box = $('burst'); box.innerHTML = '';
        const glyphs = good ? ['💵', '💰', '📈', '✨', '🟢'] : ['📉', '💸', '🔻'];
        for (let k = 0; k < (good ? 26 : 12); k++) {
            const s = document.createElement('span');
            s.textContent = glyphs[k % glyphs.length];
            s.style.left = (Math.random() * 100) + '%';
            s.style.animationDelay = (Math.random() * 0.4) + 's';
            s.style.fontSize = (16 + Math.random() * 18) + 'px';
            s.className = good ? 'up' : 'down';
            box.appendChild(s);
        }
        setTimeout(() => { box.innerHTML = ''; }, 2600);
    }

    async function quitGame() {
        if (S.lesson) { endLesson(); renderStart(); return; }
        if (endless() && S.rounds.length) {
            const ok = await confirmBox(bkMode() ? 'Step away from the desk?' : 'Cash out?', bkMode() ? `Your bankroll of <b>${bank()}</b> is saved for next time. ${S.phase === 'debrief' || S.phase === 'pnl' ? '' : 'The round in progress won\'t count.'}` : `End this Endless run at <b>${signed(S.gamePnl)}</b> after ${S.rounds.length} rounds. ${S.phase === 'debrief' || S.phase === 'pnl' ? '' : 'The round in progress won\'t count.'}`, 'Cash out');
            if (!ok) return;
            RUN++; stopTimer(); closeModal('pnlModal');
            showSummary();
            return;
        }
        const ok = await confirmBox('Leave this game?', 'Rounds you finished keep their XP, but the game won\'t count in your stats.', 'Leave game');
        if (!ok) return;
        RUN++; stopTimer();
        renderStart();
    }

    /* ---------- wiring ---------- */
    function init() {
        document.querySelectorAll('#diffPick button').forEach((b) => { b.onclick = () => { store.settings.diff = b.dataset.diff; save(); play('click', 0.2); renderStart(); }; });
        document.querySelectorAll('#modePick button').forEach((b) => { b.onclick = () => { store.settings.mode = b.dataset.mode; save(); play('click', 0.2); renderStart(); }; });
        document.querySelectorAll('#matesPick button').forEach((b) => { b.onclick = () => { store.settings.mates = b.dataset.m; save(); play('click', 0.2); renderStart(); }; });
        document.querySelectorAll('#repPick button').forEach((b) => { b.onclick = () => { store.settings.rep = b.dataset.rep; save(); play('click', 0.2); renderStart(); }; });
        document.querySelectorAll('#idsPick button').forEach((b) => { b.onclick = () => { store.settings.ids = b.dataset.ids; save(); play('click', 0.2); renderStart(); }; });
        document.querySelectorAll('#tablePick button').forEach((b) => { b.onclick = () => { store.settings.traders = +b.dataset.n; save(); play('click', 0.2); renderStart(); }; });
        document.querySelectorAll('#timerPick button').forEach((b) => { b.onclick = () => { store.settings.timer = +b.dataset.t; save(); play('click', 0.2); renderStart(); }; });
        $('fastChk').onchange = () => { store.settings.fast = $('fastChk').checked; save(); };
        $('startBtn').onclick = startGame;
        $('learnBtn').onclick = () => startLesson();
        $('briefGo').onclick = closeBrief;
        $('briefMin').onclick = closeBrief;
        $('briefPill').onclick = () => openBrief(false);
        $('heroBrief').onclick = () => openBrief(false);
        $('volRange').oninput = () => { store.settings.volume = +$('volRange').value / 100; if (store.settings.volume > 0) store.settings.sound = true; save(); renderRankChip(); };
        $('volRange').onchange = () => play('click');
        $('soundBtn').onclick = () => { store.settings.sound = !store.settings.sound; save(); renderRankChip(); play('click'); };
        $('statsBtn').onclick = openStats;
        $('helpBtn').onclick = () => openModal('helpModal');
        $('quitBtn').onclick = quitGame;
        $('quoteBtn').onclick = () => guard(submitQuote(false));
        $('sizeDown').onclick = () => changeSize(-1);
        $('sizeUp').onclick = () => changeSize(1);
        $('nextBtn').onclick = continueGame;
        $('stepBtn').onclick = () => revealStep(false);
        $('allBtn').onclick = () => revealStep(true);
        ['bidIn', 'askIn'].forEach((id) => { $(id).addEventListener('input', updateSpread); });
        document.querySelectorAll('.stepbtn').forEach((b) => { b.onclick = () => nudge(b.dataset.w, +b.dataset.d); });
        document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => closeModal(b.dataset.close); });
        $('confirmOk').onclick = () => answerConfirm(true);
        $('confirmCancel').onclick = () => answerConfirm(false);
        document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => {
            if (e.target !== m) return;
            if (m.id === 'confirmModal') answerConfirm(false); else if (m.id === 'pnlModal') closePnl(); else if (m.id === 'briefModal') closeBrief(); else closeModal(m.id);
        }));

        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const k = e.key, tag = e.target.tagName, inNum = tag === 'INPUT' && e.target.type === 'number', inText = tag === 'INPUT' && !inNum;
            const open = openModalId();
            if (open) {
                if (k === 'Escape') { e.preventDefault(); if (open === 'confirmModal') answerConfirm(false); else if (open === 'pnlModal') closePnl(); else if (open === 'briefModal') closeBrief(); else closeModal(open); }
                else if (k === 'Enter' && open === 'pnlModal') { e.preventDefault(); closePnl(); }
                else if (k === 'Enter' && open === 'briefModal' && tag !== 'BUTTON') { e.preventDefault(); closeBrief(); }
                return;
            }
            if (tag === 'BUTTON' && (k === 'Enter' || k === ' ')) return; // let the focused button click itself
            if (k === 'Enter') {
                e.preventDefault();
                if (S.phase === 'start') startGame();
                else if (S.phase === 'quote') guard(submitQuote(false));
                else if (S.phase === 'debrief') continueGame();
                else if (S.phase === 'summary') startGame();
                return;
            }
            if (inText) return;
            if (!inNum && S.phase === 'quote') {
                if (k === 'ArrowUp') { e.preventDefault(); return nudge('both', 1); }
                if (k === 'ArrowDown') { e.preventDefault(); return nudge('both', -1); }
                if (k === 'ArrowRight') { e.preventDefault(); return nudge('wide', 1); }
                if (k === 'ArrowLeft') { e.preventDefault(); if ((Number($('askIn').value) - Number($('bidIn').value)) > 2) nudge('wide', -1); return; }
            }
            if (inNum) return;
            const lk = k.toLowerCase();
            if (k === '[' || k === ']') return changeSize(k === ']' ? 1 : -1);
            if (lk === 'h') revealStep(false);
            else if (lk === 'm') $('soundBtn').click();
            else if (k === '?') openModal('helpModal');
            else if (lk === 'i') openBrief(false);
            else if (lk === 's' && S.phase !== 'quote') openStats();
            else if (/^[1-5]$/.test(k)) toggleCall(+k - 1);
        });
        renderStart();
        if (DEMO) { Object.assign(store.settings, { mode: 'classic', fast: true, timer: 0, ids: 'some', mates: 'same' }); startGame(); }
    }
    init();
})();
