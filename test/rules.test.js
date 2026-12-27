import assert from 'assert'; import * as R from '../server/rules.js'; import { botSwap, botPlay, botCall } from '../server/bot.js';
// "Sp14 Hj2 …" → kort
const H = t => t.split(' ').map(x => 'shkr'.indexOf(x[0]) * 13 + +x.slice(1) - 2), ty = t => R.evalHand(H(t)).type;
[['s2 h4 k6 r8 s10', 0], ['s2 h2 k6 r8 s10', 1], ['s2 h2 k6 r6 s10', 2], ['s2 h2 k2 r8 s10', 3], ['s2 h3 k4 r5 s6', 4], ['s14 h2 k3 r4 s5', 4], ['s12 h13 k14 r2 s3', 0], ['s2 s4 s6 s8 s10', 5], ['s2 h2 k2 r8 s8', 6], ['s2 h2 k2 r2 s8', 7], ['h5 h6 h7 h8 h9', 8], ['h14 h2 h3 h4 h5', 8], ['h10 h11 h12 h13 h14', 9]].forEach(([h, t]) => assert.equal(ty(h), t, h));
assert.deepEqual(R.POINTS, [0, 1, 2, 3, 4, 5, 6, 7, 8, 52]);
const B = (...h) => R.bestHand(h.map(H));
assert.equal(B('s8 h8 k13 r3 s2', 'k8 r8 s12 h11 k10').seat, 0, 'sidokort'); assert.equal(B('s8 h8 k13 r3 s2', 'k8 r8 s13 h3 k2').tie, true); assert.equal(B('s2 h4 k6 r8 s10', 's3 h5 k7 r9 s14').seat, null);
assert.equal(B('s14 h2 k3 r4 s5', 'h2 k3 r4 s5 h6').seat, 1, 'låg stege'); assert.equal(B('s7 h7 k6 r6 s14', 's8 h8 k2 r2 s3').seat, 1); assert.equal(B('s7 h7 k7 r2 s3', 's14 h14 k13 r13 s12').pts, 3);
assert.equal(R.handName(H('s8 h8 k8 r3 s3')), 'Kåk, åttor och treor');
assert.equal(R.trickWinner([{ seat: 0, card: H('h5')[0] }, { seat: 1, card: H('k14')[0] }, { seat: 2, card: H('h6')[0] }]), 2); assert.deepEqual(R.legalCards(H('s2 h3'), 1), H('h3')); assert.equal(R.legalCards(H('s2 h3'), 3).length, 2);
// bottarna gör vettiga byten
for (const lv of ['normal', 'hard']) { assert.deepEqual(botSwap(H('s2 h2 k2 r8 s8'), 1, 4, [], lv), [], 'behåller kåk'); assert(!botSwap(H('s9 h9 k9 r4 s2'), 1, 4, [], lv).some(c => R.rank(c) === 9), 'behåller triss'); }
const v = h => ({ n: 4, me: 0, hand: H(h), counts: [5, 5, 5, 5], voids: [0, 0, 0, 0], trick: [], seen: [], chicago: null, turn: 0 });
assert.equal(botCall(v('s14 s13 s12 s11 h14'), 'hard'), true); assert.equal(botCall(v('s2 h4 k6 r8 s10'), 'hard'), false);
let t0 = performance.now(), mx = 0; for (let i = 0; i < 30; i++) { const d = R.shuffle(R.makeDeck()), t = performance.now(); botSwap(d.slice(0, 5), 1 + i % 2, 4, [], 'hard'); botPlay({ ...v('s2 h4 k6 r8 s10'), hand: d.slice(0, 5) }, 'hard'); mx = Math.max(mx, performance.now() - t); }
console.log('regler ok, längsta bottanke', mx.toFixed(0), 'ms');
