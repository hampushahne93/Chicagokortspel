// Bottarna ser bara sin egen hand, det de själva har kastat och de kort som redan ligger på bordet.
import { suit, rank, legalCards, trickWinner, makeDeck, shuffle, evalHand, POINTS, LAST } from './rules.js';
const SIMS = { easy: 12, normal: 60, hard: 160 };

// ---- byta kort
// Enkel tumregel: behåll det som bildar något, annars fyra i färg, annars de två högsta
function simpleKeep(h) {
  const { type } = evalHand(h); if (type >= 4) return h.slice();
  const n = {}; for (const c of h) n[rank(c)] = (n[rank(c)] || 0) + 1;
  if (type) return h.filter(c => n[rank(c)] > 1);
  for (let s = 0; s < 4; s++) { const f = h.filter(c => suit(c) === s); if (f.length === 4) return f; }
  return h.filter(c => rank(c) >= 11).sort((a, b) => rank(b) - rank(a)).slice(0, 2);
}
// Hur bra händer brukar vara efter ett och två byten: används för att gissa chansen att ha bäst hand
const DIST = [1, 2].map(k => { const o = []; for (let i = 0; i < 2500; i++) { const d = shuffle(makeDeck()); let h = d.splice(0, 5); for (let j = 0; j < k; j++) { h = simpleKeep(h); while (h.length < 5) h.push(d.pop()); } o.push(evalHand(h).key); } return o.sort((a, b) => a - b); });
const below = (a, k) => { let l = 0, r = a.length; while (l < r) { const m = l + r >> 1; a[m] < k ? l = m + 1 : r = m; } return l / a.length; };
const pBest = (key, stage, n) => Math.pow(below(DIST[stage - 1], key), n - 1);
// Ungefärlig chans på sista sticket: höga kort och en lång färg
function trickSense(h, n) { let v = 0; const s = [0, 0, 0, 0]; for (const c of h) { s[suit(c)]++; v += Math.max(0, rank(c) - 9) * .035; } return Math.min(.9, v + (Math.max(...s) - 2) * .07 + .5 / n); }
export function botSwap(hand, stage, n, seen, level) {
  if (level === 'easy' && Math.random() < .6) { const k = simpleKeep(hand); return hand.filter(c => !k.includes(c)); }
  const no = new Set([...hand, ...seen]), U = makeDeck().filter(c => !no.has(c)), sims = Math.round((SIMS[level] ?? 60) * .8); let best = [], bs = -1;
  for (let m = 0; m < 32; m++) {
    const keep = hand.filter((_, i) => !(m >> i & 1)), k = 5 - keep.length, N = k ? sims : 1; let s = 0;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < k; j++) { const z = j + Math.floor(Math.random() * (U.length - j)); [U[j], U[z]] = [U[z], U[j]]; }
      const h = keep.concat(U.slice(0, k)), e = evalHand(h), pts = Math.min(20, POINTS[e.type]);
      s += pts * pBest(e.key, stage, n) + (stage === 1 ? pts * pBest(e.key, 2, n) * .8 : LAST * trickSense(h, n));
    }
    if ((s /= N) > bs) { bs = s; best = hand.filter((_, i) => m >> i & 1); }
  }
  return best;
}
// 1 up: ta det öppna kortet om det är bättre än ett okänt i snitt
export function botOpen(four, card, stage, n, seen, level) {
  const val = c => { const h = [...four, c], e = evalHand(h), pts = Math.min(20, POINTS[e.type]); return pts * pBest(e.key, stage, n) + (stage === 1 ? pts * pBest(e.key, 2, n) * .8 : LAST * trickSense(h, n)); };
  if (level === 'easy' && Math.random() < .3) return Math.random() < .5;
  const no = new Set([...four, card, ...seen]), U = makeDeck().filter(c => !no.has(c)); return val(card) >= U.reduce((s, c) => s + val(c), 0) / U.length;
}
// ---- spela ut korten. v: {n, me, hand, counts[], trick[], seen[], turn, voids[], chicago}
function dealOut(v, unknown) {
  shuffle(unknown); let k = 0; const hands = v.counts.map((c, i) => i === v.me ? v.hand.slice() : (k += c, unknown.slice(k - c, k)));
  for (let i = 0; i < v.n; i++) if (i !== v.me && v.voids[i]) for (let q = 0; q < hands[i].length; q++) if (v.voids[i] >> suit(hands[i][q]) & 1) for (let z = k; z < unknown.length; z++) if (!(v.voids[i] >> suit(unknown[z]) & 1)) { const t = hands[i][q]; hands[i][q] = unknown[z]; unknown[z] = t; break; }
  return hands;
}
const lo = a => a.reduce((x, y) => rank(y) < rank(x) ? y : x), hi = a => a.reduce((x, y) => rank(y) > rank(x) ? y : x), any = a => a[Math.floor(Math.random() * a.length)];
function policy(hand, trick, who, chicago) {
  const L = legalCards(hand, trick.length ? suit(trick[0].card) : null); if (L.length === 1) return L[0];
  if (!trick.length) return chicago === who || Math.random() < .5 ? hi(L) : any(L);
  const led = suit(trick[0].card); let top = 0; for (const t of trick) if (suit(t.card) === led) top = Math.max(top, rank(t.card));
  const win = suit(L[0]) === led ? L.filter(c => rank(c) > top) : [];
  if (win.length && (chicago != null || hand.length <= 2 || Math.random() < .5)) return chicago != null ? hi(win) : lo(win);
  return lo(L);
}
// Spelar klart given på låtsas. Svarar 1 om jag når mitt mål: sista sticket, eller klara/spräcka en Chicago
function playout(v, first, unknown) {
  const hands = dealOut(v, unknown); let trick = v.trick.slice(), turn = v.turn, w = -1;
  while (true) {
    const h = hands[turn]; if (!h.length) break;
    const c = first != null && turn === v.me ? first : policy(h, trick, turn, v.chicago); if (turn === v.me) first = null;
    h.splice(h.indexOf(c), 1); trick.push({ seat: turn, card: c });
    if (trick.length === v.n) { turn = w = trickWinner(trick); trick = []; if (v.chicago != null && w !== v.chicago) return v.chicago === v.me ? 0 : 1; } else turn = (turn + 1) % v.n;
  }
  return v.chicago != null ? (v.chicago === v.me ? 1 : 0) : w === v.me ? 1 : 0;
}
const rest = v => { const s = new Set([...v.hand, ...v.seen, ...v.trick.map(t => t.card)]); return makeDeck().filter(c => !s.has(c)); };
export function botPlay(v, level) {
  const L = legalCards(v.hand, v.trick.length ? suit(v.trick[0].card) : null); if (L.length === 1) return L[0];
  if (level === 'easy' && Math.random() < .5) return policy(v.hand, v.trick, v.me, v.chicago);
  const U = rest(v), sims = SIMS[level] ?? 60; let best = L[0], bs = -1;
  for (const c of L) { let s = 0; for (let i = 0; i < sims; i++) s += playout(v, c, U); s -= rank(c) * .001; if (s > bs) { bs = s; best = c; } }
  return best;
}
// Ropa Chicago bara när det nästan säkert går hem
export function botCall(v, level) {
  const t = { ...v, chicago: v.me, turn: v.me }, U = rest(t), sims = Math.max(40, SIMS[level] ?? 60); let best = 0;
  for (const c of v.hand) { let s = 0; for (let i = 0; i < sims; i++) s += playout(t, c, U); best = Math.max(best, s / sims); }
  return best > (level === 'easy' ? .7 : .78);
}
