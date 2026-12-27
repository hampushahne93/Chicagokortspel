// Chicago – regler. Ett kort är ett heltal: färg*13 + (valör-2). Färger: 0 spader, 1 hjärter, 2 klöver, 3 ruter
export const GOAL = 52, HAND = 5, SWAPS = 2, LAST = 5, CHICAGO = 15, MAX_SEATS = 4;
export const suit = c => Math.floor(c / 13);
export const rank = c => (c % 13) + 2;
export const makeDeck = () => Array.from({ length: 52 }, (_, i) => i);
export function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const ORDER = [0, 1, 3, 2]; // varannan svart/röd i handen
export const sortHand = h => h.sort((a, b) => rank(a) - rank(b) || ORDER[suit(a)] - ORDER[suit(b)]);

// Följ färg om du kan, annars valfritt kort
export function legalCards(hand, led) {
  if (led == null) return hand.slice();
  const same = hand.filter(c => suit(c) === led);
  return same.length ? same : hand.slice();
}
export function trickWinner(trick) {
  const led = suit(trick[0].card); let best = trick[0];
  for (const t of trick) if (suit(t.card) === led && rank(t.card) > rank(best.card)) best = t;
  return best.seat;
}
// ---- pokerhänder: typ 0–9, key går att jämföra rakt av (typ först, sedan valörer och sidokort)
export const POINTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 52];
const PL = { 2: 'tvåor', 3: 'treor', 4: 'fyror', 5: 'femmor', 6: 'sexor', 7: 'sjuor', 8: 'åttor', 9: 'nior', 10: 'tior', 11: 'knektar', 12: 'damer', 13: 'kungar', 14: 'äss' };
export const TYPES = ['Ingenting', 'Par', 'Två par', 'Triss', 'Stege', 'Färg', 'Kåk', 'Fyrtal', 'Färgstege', 'Royal straight flush'];
export function evalHand(h) {
  const n = new Array(15).fill(0); for (const c of h) n[rank(c)]++;
  const g = []; for (let r = 14; r > 1; r--) if (n[r]) g.push(r); g.sort((a, b) => n[b] - n[a] || b - a);
  let flush = true; for (const c of h) if (suit(c) !== suit(h[0])) flush = false;
  let top = 0; if (g.length === 5) { if (g[0] - g[4] === 4) top = g[0]; else if (g[0] === 14 && g[1] === 5) top = 5; }
  const a = n[g[0]], b = n[g[1]] || 0;
  const type = top && flush ? (top === 14 ? 9 : 8) : a === 4 ? 7 : a === 3 && b === 2 ? 6 : flush ? 5 : top ? 4 : a === 3 ? 3 : a === 2 && b === 2 ? 2 : a === 2 ? 1 : 0;
  let key = type; const k = top ? [top] : g; for (let i = 0; i < 5; i++) key = key * 15 + (k[i] || 0);
  return { type, key, g };
}
export function handName(h) {
  const { type, g } = evalHand(h);
  return type === 1 ? `Par i ${PL[g[0]]}` : type === 2 ? `Två par, ${PL[g[0]]} och ${PL[g[1]]}` : type === 3 ? `Triss i ${PL[g[0]]}` : type === 6 ? `Kåk, ${PL[g[0]]} och ${PL[g[1]]}` : type === 7 ? `Fyrtal i ${PL[g[0]]}` : TYPES[type];
}
// Vem har bäst hand? Samma sorts hand avgörs av valör och sidokort. Exakt lika ger ingen poäng.
export function bestHand(hands) {
  const e = hands.map(evalHand), top = Math.max(...e.map(x => x.key)), w = e.findIndex(x => x.key === top), type = e[w].type;
  if (!type) return { seat: null, type: 0, pts: 0 };
  if (e.filter(x => x.key === top).length > 1) return { seat: null, type, pts: 0, tie: true };
  return { seat: w, type, pts: POINTS[type], close: e.some((x, i) => i !== w && x.type === type) };
}
