// Spelar hela partier över nätet: tre personer, inhopp mitt i och tappad kontakt.
import assert from 'assert'; import { spawn } from 'child_process'; import WebSocket from 'ws'; import * as R from '../server/rules.js';
const srv = spawn('node', ['server/index.js'], { env: { ...process.env, PORT: 3998, FAST: 1500 }, stdio: 'inherit' }); await new Promise(r => setTimeout(r, 900));
process.on('exit', () => srv.kill());
const seen = { swap: 0, chiOk: 0, chiFail: 0, tie: 0, mixed: 0, call: 0, upJa: 0, upNej: 0 }, UP = process.argv.includes('1up'); let brave = .1;
const mk = name => new Promise(res => { const ws = new WebSocket('ws://localhost:3998/ws'), c = { name, ws, S: null }; c.send = o => ws.send(JSON.stringify(o)); ws.on('open', () => res(c));
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'you') Object.assign(c, { token: m.token, code: m.code }); if (m.t === 'error') c.err = m; if (m.t !== 'state') return; const p = c.S; c.S = m;
    if (m.ev?.mixed && c.watch) seen.mixed++; if (m.result?.tie) seen.tie++;
    if (m.me < 0) return; assert.equal(m.hand.length, m.seats[m.me].count);
    if (c.watch && m.phase === 'swap' && p?.phase !== 'swap') assert(m.stage <= 2);
    if (m.phase !== 'score') assert(m.seats.every(s => s.cards === null), 'händer läcker inte');
    if (c.want && m.ev?.k === 'swap' && m.ev.seat === m.me) { assert.equal(m.ev.up, c.want.take); assert.equal(m.hand.includes(c.want.card), c.want.take, '1 up'); assert.equal(m.hand.length, 5); c.want = null; }
    if (m.turn === m.me) {
      if (m.phase === 'swap' && m.open != null) { assert(UP); assert.equal(m.hand.length, 4); assert(!m.hand.includes(m.open)); const take = Math.random() < .5; c.want = { card: m.open, take }; c.send({ t: 'swap', cards: [m.hand[0]] }); c.send({ t: 'open', take }); seen[take ? 'upJa' : 'upNej']++; }
      else if (m.phase === 'swap') { c.send({ t: 'swap', cards: [999] }); const o = m.hand.slice(0, Math.random() < .4 ? 5 : Math.random() * 6 | 0); c.send({ t: 'swap', cards: o }); seen.swap++; }
      else if (m.phase === 'call') { assert(m.seats[m.me].score >= 15); seen.call++; c.send({ t: 'call', yes: Math.random() < brave }); }
      else if (m.phase === 'play') { assert(m.legal.length); c.send({ t: 'play', card: m.legal.at(-1) }); } }
    if (m.phase === 'score') { if (c.watch) check(m); c.send({ t: 'ready' }); } }); });
let lastR = null; function check(m) {
  const id = m.code + m.history.length; if (lastR === id) return; lastR = id; const r = m.history.at(-1), pr = m.history.at(-2);
  r.forEach((x, i) => { if (!x) return; if (pr?.[i]) assert.equal(x.total, Math.max(0, pr[i].total + x.pts), JSON.stringify([m.chicago, i, pr[i], x, m.seats[i].laid, m.dealer])); }); const S = k => r.reduce((a, x) => a + x[k], 0);
  if (m.chicago != null) { const c = r[m.chicago].chi; assert(Math.abs(c) === 15); c > 0 ? seen.chiOk++ : seen.chiFail++; assert.equal(S('last'), 0); if (c < 0) assert.equal(S('best'), 0); else assert.equal(m.seats[m.chicago].tricks, 5); }
  else if (S('first') !== 52) { assert.equal(S('last'), 5); const b = R.bestHand(m.seats.map(s => s.cards)); assert.equal(S('best'), b.pts); if (b.seat != null) assert.equal(r[b.seat].best, b.pts); m.seats.forEach(s => assert.deepEqual([...s.laid].sort(), [...s.cards].sort())); }
}
const until = async (f, ms = 60000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw Error('timeout ' + f); await new Promise(r => setTimeout(r, 3)); } };
try {
  const a = await mk('Hampus'); a.watch = true; a.send({ t: 'create', name: 'Hampus', char: 'm1', size: 4, level: 'normal', oneUp: UP }); await until(() => a.S);
  const b = await mk('Kalle'); b.send({ t: 'join', name: 'Kalle', char: 'm3', code: a.code.toLowerCase() }); await until(() => a.S.seats.length === 2);
  const x = await mk('Fel'); x.send({ t: 'join', name: 'x', code: 'NOPE1' }); await until(() => x.err); x.ws.close();
  b.send({ t: 'start' }); await new Promise(r => setTimeout(r, 50)); assert.equal(a.S.phase, 'lobby', 'bara värden startar');
  a.send({ t: 'start' }); await until(() => a.S.round === 1 && a.S.phase === 'play');
  const e = await mk('Lisa'); e.send({ t: 'join', name: 'Lisa', char: 'f1', code: a.code }); await until(() => e.S?.me >= 0); assert.equal(e.S.seats.length, 4); console.log('Lisa hoppade in i giv', e.S.round + 1);
  const f = await mk('Olle'); f.send({ t: 'join', name: 'Olle', char: 'm4', code: a.code }); await until(() => f.S?.me >= 0); const g = await mk('Pia'); g.send({ t: 'join', name: 'Pia', code: a.code }); await until(() => g.err);
  const seat = a.S.seats.findIndex(s => s.name === 'Kalle'); b.ws.close(); await until(() => a.S.seats[seat].bot); const b2 = await mk('Kalle'); b2.send({ t: 'join', name: 'Kalle', char: 'm3', code: a.code, token: b.token }); await until(() => b2.S); assert.equal(b2.S.me, seat, 'fick tillbaka sin plats');
  let len = []; for (let k = 0; k < 5; k++) { brave = k < 3 ? .25 : 0; await until(() => a.S.phase === 'end'); assert(Math.max(...a.S.seats.map(s => s.score)) >= 52); len.push(a.S.history.length); a.send({ t: 'start' }); await until(() => a.S.phase !== 'end'); assert(a.S.seats.every(s => s.score < 52)); }
  console.log('5 partier klara, givar per parti:', len.join(' '), seen); assert(seen.chiFail && seen.mixed && seen.call);
  // bara bottar mot en: två spelare, och en Chicago som håller
  const s = await mk('Solo'); s.watch = true; s.send({ t: 'create', solo: true, size: 2, level: 'hard', oneUp: UP, name: 'Solo' }); await until(() => s.S?.phase === 'end'); console.log('solo klart', s.S.seats.map(z => z.name + ' ' + z.score).join(', '), seen);
  if (UP) assert(seen.upJa && seen.upNej); else assert(!seen.upJa && !seen.upNej);
} finally { srv.kill(); } process.exit(0);
