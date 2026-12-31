/* The table: cards, clay chips, and felt, made with Web Audio. No audio files.
   Each hit varies a little, so repeated trades don't sound stamped out. */
(function (root) {
    'use strict';
    root.TABLE_SOUNDS = function (ctx, out, rnd = Math.random) {
        const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = rnd() * 2 - 1;
        const vary = (x, by = 0.07) => x * (1 + (rnd() * 2 - 1) * by);
        function env(t, attack, dur, gain) {
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack);
            g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur); g.connect(out); return g;
        }
        function noise(t, dur, freq, q, gain, type = 'bandpass', attack = 0.001, to) {
            const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
            s.buffer = buf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(vary(freq), t);
            if (to) f.frequency.exponentialRampToValueAtTime(to, t + attack + dur);
            s.connect(f).connect(env(t, attack, dur, gain)); s.start(t, rnd() * 0.4); s.stop(t + attack + dur + 0.02);
        }
        function tone(t, freq, dur, gain, to) {
            const o = ctx.createOscillator(); o.frequency.setValueAtTime(freq, t);
            if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
            o.connect(env(t, 0.001, dur, gain)); o.start(t); o.stop(t + dur + 0.03);
        }
        const chip = (t, g = 1) => { const f = vary(2700, 0.12); tone(t, f, 0.035, 0.2 * g); tone(t, f * 1.52, 0.022, 0.13 * g); noise(t, 0.014, 5200, 0.8, 0.42 * g); noise(t + 0.002, 0.03, 1300, 1, 0.25 * g); };
        const felt = (t, g = 1) => { tone(t, vary(105), 0.14, 0.75 * g, 58); noise(t, 0.07, 260, 0.6, 0.6 * g, 'lowpass'); };
        const card = (t, g = 1) => { noise(t, 0.05, 2600, 0.6, 0.3 * g, 'bandpass', 0.03, 6200); noise(t + 0.07, 0.016, 3400, 0.9, 0.8 * g); noise(t + 0.074, 0.04, 700, 0.8, 0.4 * g); };
        return {
            card: t => card(t),                                                              // a card turns over
            reveal: (t, k) => { card(t, 1 + k * 0.12); felt(t + 0.085, 0.35 + k * 0.2); },    // centre card k: each lands heavier
            buy: t => { noise(t, 0.09, 900, 0.5, 0.22, 'bandpass', 0.13, 1700); [0.15, 0.2, 0.235].forEach((x, i) => chip(t + x, 0.7 + i * 0.15)); }, // chips slide to you
            sell: t => { [0, 0.035, 0.08].forEach((x, i) => chip(t + x, 1 - i * 0.2)); noise(t + 0.05, 0.26, 1500, 0.5, 0.24, 'bandpass', 0.02, 500); }, // and away
            others: t => [0, 0.05].forEach(x => chip(t + x, 0.24)),                          // a trade across the table
            size: t => { chip(t, 0.8); noise(t + 0.005, 0.03, 500, 0.8, 0.3); chip(t + 0.055, 0.3); },
            win: (t, pnl) => {                                                               // the bigger the win, the more chips
                const n = 4 + Math.min(12, Math.round(pnl / 3)), end = t + 0.12 + n * 0.042 + 0.09;
                noise(t, 0.3, 700, 0.5, 0.24, 'bandpass', 0.25, 1500);
                for (let i = 0; i < n; i++) chip(t + 0.12 + i * 0.042 + rnd() * 0.02, 0.4 + i * 0.035);
                chip(end, 1); chip(end + 0.04, 0.8);
            },
            lose: t => { for (let i = 0; i < 8; i++) chip(t + i * 0.045 + rnd() * 0.015, 0.8 - i * 0.08); noise(t + 0.05, 0.4, 1300, 0.5, 0.26, 'bandpass', 0.08, 350); felt(t + 0.62, 0.9); }
        };
    };
})(typeof window !== 'undefined' ? window : globalThis);
