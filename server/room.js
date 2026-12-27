import { randomBytes } from 'crypto';
import { GOAL, HAND, SWAPS, LAST, CHICAGO, MAX_SEATS, makeDeck, shuffle, sortHand, legalCards, trickWinner, bestHand, suit } from './rules.js';
import { botSwap, botOpen, botPlay, botCall } from './bot.js';

export const CHARS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6'];
const BOTS = { m1: 'Robban', m2: 'Göran', m3: 'Malik', m4: 'Lennart', m5: 'Micke', m6: 'Sam', f1: 'Sanna', f2: 'Jessica', f3: 'Tove', f4: 'Annika', f5: 'Linnea', f6: 'Nadia' };
const FAST = +process.env.FAST || 1; const T = ms => ms / FAST;
const TURNS = ['swap', 'call', 'play'], FRESH = () => ({ score: 0, hand: [], tricks: 0, voids: 0, own: [], swaps: [], laid: [], first: 0, last: 0, best: 0, chi: 0, full: null });
const pick = a => a[Math.floor(Math.random() * a.length)];
const id = () => randomBytes(12).toString('hex');

export class Room {
  constructor(code, opts, onEmpty) {
    Object.assign(this, { code, onEmpty, solo: !!opts.solo, oneUp: opts.oneUp === true, open: null, level: ['easy', 'normal', 'hard'].includes(opts.level) ? opts.level : 'normal', size: Math.min(MAX_SEATS, Math.max(2, opts.size | 0 || 4)) });
    this.seats = []; this.waiting = []; this.phase = 'lobby'; this.host = null; this.history = []; this.timers = {}; this.seq = 0; this.touch();
  }
  touch() { this.last = Date.now(); }
  humans() { return this.seats.filter(s => !s.bot && s.ws); }
  later(name, ms, fn) { clearTimeout(this.timers[name]); this.timers[name] = setTimeout(() => { try { fn(); } catch (e) { console.error(e); } }, ms); }
  stop() { for (const k in this.timers) clearTimeout(this.timers[k]); }

  newBot() {
    const used = new Set(this.seats.map(s => s.char)), ch = pick(CHARS.filter(c => !used.has(c))) ?? pick(CHARS);
    return { token: id(), pid: id().slice(0, 8), name: BOTS[ch], char: ch, bot: true, ...FRESH() };
  }
  // En ny spelare: egen gammal plats → ledig plats → ta över en bot → ny stol nästa omgång
  join(ws, { name, char, token }) {
    this.touch(); let p = [...this.seats, ...this.waiting].find(s => s.token === token && !s.kicked);
    if (p) { if (p.ws && p.ws !== ws) { p.ws.room = null; p.ws.close(4001, 'annan flik'); } p.ws = ws; p.bot = false; p.name = name; if (this.phase === 'lobby') p.char = char; clearTimeout(p.grace); }
    else {
      p = { token: id(), pid: id().slice(0, 8), name, char, bot: false, ws, ...FRESH() };
      const bot = this.seats.findIndex(s => s.bot);
      if (this.phase === 'lobby') { if (this.seats.length >= MAX_SEATS) return null; this.seats.push(p); this.size = Math.max(this.size, this.seats.length); }
      else if (bot >= 0) { const b = this.seats[bot]; for (const k in FRESH()) p[k] = b[k]; p.took = b.name; this.seats[bot] = p; }
      else if (this.seats.length + this.waiting.length < MAX_SEATS) { p.score = Math.min(...this.seats.map(s => s.score)); this.waiting.push(p); }
      else return null;
    }
    if (!this.host || !this.humanById(this.host)) this.host = p.pid;
    ws.room = this; ws.player = p; this.send(p, { t: 'you', token: p.token, pid: p.pid, code: this.code });
    this.push({ k: 'join', name: p.name, took: p.took }); p.took = null;
    const i = this.seats.indexOf(p); if (i >= 0 && i === this.turn && TURNS.includes(this.phase)) this.askTurn();
    return p;
  }
  humanById(pid) { return [...this.seats, ...this.waiting].find(s => s.pid === pid && !s.bot && s.ws); }
  leave(p, forGood) {
    p.ws = null; this.touch();
    const w = this.waiting.indexOf(p); if (w >= 0) this.waiting.splice(w, 1);
    else if (this.phase === 'lobby') { const go = () => { const i = this.seats.indexOf(p); if (i >= 0 && !p.ws) { this.seats.splice(i, 1); this.fixHost(); this.push(); } }; if (forGood) go(); else p.grace = setTimeout(go, T(20000)); }
    else if (forGood) this.toBot(p); else p.grace = setTimeout(() => { if (!p.ws) this.toBot(p); }, T(25000));
    this.fixHost(); this.push({ k: 'leave', name: p.name });
    if (!this.humans().length && !this.waiting.some(x => x.ws)) this.later('empty', T(forGood && this.solo ? 1000 : 10 * 60000), () => { if (!this.humans().length) { this.stop(); this.onEmpty(this); } });
  }
  toBot(p) { const i = this.seats.indexOf(p); if (i < 0) return; p.bot = true; if (i === this.turn && TURNS.includes(this.phase)) this.askTurn(); else this.push(); this.fixHost(); }
  fixHost() { if (!this.humanById(this.host)) this.host = this.humans()[0]?.pid ?? null; }

  start(pid) {
    if (pid !== this.host || !['lobby', 'end'].includes(this.phase)) return;
    this.seats = this.seats.filter(s => s.bot || s.ws); this.takeWaiting();
    while (this.seats.length < this.size) this.seats.push(this.newBot());
    while (this.seats.length > this.size) { const i = this.seats.findLastIndex(s => s.bot); if (i < 0) break; this.seats.splice(i, 1); }
    this.size = this.seats.length;
    for (const s of this.seats) s.score = 0;
    this.history = []; this.round = -1; this.dealer = Math.floor(Math.random() * this.seats.length); this.nextRound();
  }
  takeWaiting() { for (const w of this.waiting) if (this.seats.length < MAX_SEATS) this.seats.push(w); this.waiting = []; }
  config(pid, { size, level, oneUp }) {
    if (pid !== this.host || this.phase !== 'lobby') return;
    if (size) this.size = Math.min(MAX_SEATS, Math.max(2, this.seats.length, size | 0));
    if (['easy', 'normal', 'hard'].includes(level)) this.level = level; if (typeof oneUp === 'boolean') this.oneUp = oneUp; this.push();
  }
  nextRound() {
    this.stop();
    if (this.seats.some(s => s.score >= GOAL)) { this.phase = 'end'; this.turn = null; return this.push({ k: 'end' }); }
    this.round++; const before = this.seats.length; this.takeWaiting(); this.size = this.seats.length;
    if (this.seats.length !== before) for (const h of this.history) while (h.length < this.seats.length) h.push(null);
    const n = this.seats.length; if (this.round) this.dealer = (this.dealer + 1) % n;
    this.stock = shuffle(makeDeck()); this.waste = [];
    this.seats.forEach(s => Object.assign(s, FRESH(), { score: s.score, hand: sortHand(this.stock.splice(0, HAND)), ready: false }));
    this.trick = []; this.open = null; this.chicago = null; this.stage = 0; this.result = null; this.phase = 'deal'; this.turn = null; this.push({ k: 'deal' });
    this.later('go', T(1500 + HAND * 130), () => this.startSwap());
  }
  after(i) { return (i + 1) % this.seats.length; }
  hush() { this.turn = null; this.deadline = null; clearTimeout(this.timers.turn); }
  // ---- byten
  startSwap() { this.stage++; this.result = null; this.phase = 'swap'; this.turn = this.after(this.dealer); this.askTurn(); }
  doSwap(i, cards) {
    if (this.phase !== 'swap' || i !== this.turn || this.open || !Array.isArray(cards)) return; const s = this.seats[i], out = [...new Set(cards)];
    if (out.length > HAND || !out.every(c => s.hand.includes(c))) return; this.touch();
    s.hand = s.hand.filter(c => !out.includes(c)); this.mixed = false;
    if (this.oneUp && out.length === 1) { const card = this.draw(); this.open = { card, out }; return this.askTurn({ k: 'open', seat: i, card, mixed: this.mixed }); }
    for (let k = 0; k < out.length; k++) s.hand.push(this.draw());
    this.swapped(i, out);
  }
  draw() { if (!this.stock.length) { this.stock = shuffle(this.waste); this.waste = []; this.mixed = true; } return this.stock.pop(); }
  // 1 up: ta det öppna kortet, eller tacka nej och få nästa kort dolt
  doOpen(i, take) {
    if (this.phase !== 'swap' || i !== this.turn || !this.open || typeof take !== 'boolean') return; this.touch(); const { card, out } = this.open, s = this.seats[i]; this.mixed = false;
    s.hand.push(take ? card : this.draw()); this.open = null; if (!take) { this.waste.push(card); for (const q of this.seats) q.own.push(card); }
    this.swapped(i, out, { up: take, card });
  }
  swapped(i, out, up) {
    const s = this.seats[i], mixed = this.mixed; this.waste.push(...out); s.own.push(...out); sortHand(s.hand); s.swaps.push(out.length); // de egna slängda korten ligger kvar till nästa blandning
    if (mixed) for (const q of this.seats) q.own = q.own.filter(c => this.waste.includes(c));
    const ev = { k: 'swap', seat: i, n: out.length, mixed, ...up }, done = i === this.dealer; this.hush(); this.push(ev);
    this.later('go', T(out.length ? 1500 : 800), () => { if (!done) { this.turn = this.after(i); return this.askTurn(); } this.stage < SWAPS ? this.showBest() : this.startCall(); });
  }
  // bästa hand efter första bytet
  showBest() {
    const r = this.scoreBest('first'); this.phase = 'best'; this.push({ k: 'best' });
    this.later('go', T(r.type === 9 ? 5000 : 3600), () => r.type === 9 && r.seat != null ? this.endRound(true) : this.startSwap());
  }
  scoreBest(key) { const r = this.result = bestHand(this.seats.map(s => s.full ?? s.hand)); if (r.seat != null) { const s = this.seats[r.seat]; s[key] = r.pts; s.score += r.pts; } return r; }
  // ---- Chicago: de som har minst 15 poäng får frågan i tur och ordning
  startCall() { this.stage = SWAPS; for (const s of this.seats) s.full = s.hand.slice(); this.asking = this.dealer; this.nextCall(); }
  nextCall() {
    const n = this.seats.length; for (let k = 0; k < n; k++) { this.asking = this.after(this.asking); if (this.seats[this.asking].score >= CHICAGO) { this.phase = 'call'; this.turn = this.asking; return this.askTurn(); } if (this.asking === this.dealer) break; }
    this.lead(this.after(this.dealer), 700);
  }
  doCall(i, yes) {
    if (this.phase !== 'call' || i !== this.turn || typeof yes !== 'boolean') return; this.touch(); this.hush();
    if (yes) { this.chicago = i; this.phase = 'lead'; this.push({ k: 'call', seat: i }); return this.lead(i, 2600); }
    if (i === this.dealer) return this.lead(this.after(this.dealer), 300); this.nextCall();
  }
  lead(i, ms) { this.hush(); this.phase = 'lead'; if (!this.chicago && this.chicago !== 0) this.push(); this.later('go', T(ms), () => { this.phase = 'play'; this.turn = i; this.askTurn(); }); }

  view(me) {
    return { n: this.seats.length, me, hand: this.seats[me].hand, counts: this.seats.map(s => s.hand.length), voids: this.seats.map(s => s.voids), trick: this.trick, seen: [...this.seats[me].own, ...this.seats.flatMap(s => s.laid)], chicago: this.chicago, turn: me };
  }
  auto(me) {
    const s = this.seats[me], v = this.view(me);
    if (this.phase === 'swap' && this.open) this.doOpen(me, botOpen(s.hand, this.open.card, this.stage, v.n, s.own, this.level)); else if (this.phase === 'swap') this.doSwap(me, botSwap(s.hand, this.stage, v.n, s.own, this.level)); else if (this.phase === 'call') this.doCall(me, s.bot && botCall(v, this.level)); else this.doPlay(me, botPlay(v, this.level));
  }
  askTurn(ev) {
    const s = this.seats[this.turn], me = this.turn; this.deadline = null; clearTimeout(this.timers.turn); const auto = () => this.auto(me);
    if (s.bot) this.later('turn', T((this.open ? 900 : 0) + (this.phase === 'play' ? 800 + Math.random() * 900 : 900 + Math.random() * 900)), auto);
    else if (!this.solo) { const ms = s.ws ? 60000 : 9000; this.deadline = Date.now() + ms; this.later('turn', T(ms), auto); }
    this.push(ev);
  }
  legal(i) { return legalCards(this.seats[i].hand, this.trick.length ? suit(this.trick[0].card) : null); }
  doPlay(i, c) {
    if (this.phase !== 'play' || i !== this.turn || !this.legal(i).includes(c)) return;
    this.touch(); const s = this.seats[i], n = this.seats.length;
    if (this.trick.length && suit(c) !== suit(this.trick[0].card)) s.voids |= 1 << suit(this.trick[0].card);
    s.hand.splice(s.hand.indexOf(c), 1); this.trick.push({ seat: i, card: c }); const ev = { k: 'play', seat: i, card: c };
    if (this.trick.length < n) { this.turn = this.after(i); this.push(ev, true); return this.askTurn(); }
    const w = trickWinner(this.trick), burst = this.chicago != null && w !== this.chicago; this.hush(); this.phase = 'trick'; this.push(ev);
    this.later('go', T(1500), () => {
      this.seats[w].tricks++; for (const t of this.trick) this.seats[t.seat].laid.push(t.card); this.trick = []; this.push({ k: 'trick', seat: w, burst });
      this.later('go', T(burst ? 2200 : 1100), () => { if (this.seats[0].hand.length && !burst) { this.phase = 'play'; this.turn = w; this.askTurn(); } else this.finish(w, burst); });
    });
  }
  // sista sticket eller Chicago, sedan bästa hand
  finish(w, burst) {
    this.result = null;
    if (burst) { const s = this.seats[this.chicago]; s.chi = -CHICAGO; s.score = Math.max(0, s.score - CHICAGO); return this.endRound(); }
    const s = this.seats[w]; if (this.chicago != null) { s.chi = CHICAGO; s.score += CHICAGO; } else { s.last = LAST; s.score += LAST; }
    this.scoreBest('best'); this.phase = 'best'; this.push({ k: 'best', last: w }); this.later('go', T(4200), () => this.endRound());
  }
  endRound(royal) {
    this.hush(); this.shown = !!royal || this.chicago == null || this.seats[0].laid.length === HAND;
    this.history.push(this.seats.map(s => ({ first: s.first, last: s.last, best: s.best, chi: s.chi, pts: s.first + s.last + s.best + s.chi, total: s.score })));
    this.phase = 'score'; this.push({ k: 'score' });
    this.later('go', T(this.solo ? 10 * 60000 : 20000), () => this.nextRound());
  }
  ready(p) { if (this.phase !== 'score' || this.seats.indexOf(p) < 0) return; p.ready = true; if (this.seats.every(s => s.bot || !s.ws || s.ready)) this.nextRound(); else this.push(); }
  toLobby(pid) { if (pid !== this.host || this.phase !== 'end') return; this.stop(); this.seats = this.seats.filter(s => !s.bot && s.ws); this.phase = 'lobby'; this.push(); }

  handle(p, m) {
    const i = this.seats.indexOf(p);
    switch (m.t) {
      case 'config': return this.config(p.pid, m);
      case 'start': return this.start(p.pid);
      case 'lobby': return this.toLobby(p.pid);
      case 'swap': return i >= 0 && this.doSwap(i, m.cards);
      case 'open': return i >= 0 && this.doOpen(i, m.take);
      case 'call': return i >= 0 && this.doCall(i, m.yes);
      case 'play': return i >= 0 && this.doPlay(i, m.card);
      case 'ready': return this.ready(p);
      case 'say': { const now = Date.now(); if (now - (p.said || 0) < 500) return; p.said = now; const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 140); if (text) for (const q of [...this.seats, ...this.waiting]) this.send(q, { t: 'say', pid: p.pid, name: p.name, text }); return; }
      case 'leave': { const ws = p.ws; if (ws) ws.room = null; return this.leave(p, true); }
    }
  }
  send(p, o) { if (p.ws?.readyState === 1) p.ws.send(JSON.stringify(o)); }
  push(ev, partial) {
    this.seq++; const base = {
      t: 'state', seq: this.seq, ev: ev ?? null, code: this.code, solo: this.solo, phase: this.phase, host: this.host, size: this.size, level: this.level, oneUp: this.oneUp, open: this.open?.card ?? null, round: this.round ?? 0, cards: HAND, goal: GOAL, stage: this.stage ?? 0, swaps: SWAPS, chicago: this.chicago ?? null, result: this.result ?? null,
      dealer: this.dealer, turn: partial ? null : this.turn, trick: this.trick ?? [], left: this.deadline ? this.deadline - Date.now() : null, history: this.history,
      seats: this.seats.map(s => ({ pid: s.pid, name: s.name, char: s.char, bot: s.bot, on: !!s.ws || s.bot, tricks: s.tricks, swaps: s.swaps, laid: s.laid, score: s.score, count: s.hand.length, ready: !!s.ready, cards: this.phase === 'score' && this.shown ? sortHand((s.full ?? s.hand).slice()) : null })),
      waiting: this.waiting.map(s => s.name)
    };
    for (const p of [...this.seats, ...this.waiting]) if (p.ws) {
      const i = this.seats.indexOf(p), mine = i >= 0 && i === this.turn && !partial;
      this.send(p, { ...base, me: i, hand: i >= 0 ? p.hand : [], legal: mine && this.phase === 'play' ? this.legal(i) : [] });
    }
  }
}
