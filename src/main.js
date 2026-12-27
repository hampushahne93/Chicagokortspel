import { TableScene } from './table.js'; import * as snd from './sound.js'; import { handName, TYPES } from '../server/rules.js';
const $ = s => document.querySelector(s), ui = $('#ui'), hud = $('#hud'), tags = $('#tags'), dlg = $('#dlg');
function h(tag, a, ...kids) { const [t, ...c] = tag.split('.'), e = document.createElement(t || 'div'); if (c.length) e.className = c.join(' '); for (const k in a ?? {}) k.startsWith('on') ? e.addEventListener(k.slice(2), a[k]) : k === 'html' ? e.innerHTML = a[k] : a[k] === true ? e.setAttribute(k, '') : a[k] !== false && a[k] != null && e.setAttribute(k, a[k]); e.append(...kids.flat().filter(x => x != null && x !== false)); return e; }
const get = (k, d) => { try { return localStorage.getItem('chicago.' + k) ?? d; } catch { return d; } }, put = (k, v) => { try { localStorage.setItem('chicago.' + k, v); } catch { } };
const FACES = ['m1', 'f1', 'm3', 'f6', 'm2', 'f3', 'm5', 'f2', 'm6', 'f4', 'm4', 'f5'], face = c => `/assets/face_${c}.webp`;
const me = { name: get('namn', ''), char: get('figur', FACES[Math.random() * 12 | 0]) }; let solo = { size: +get('antal', 4), level: get('niva', 'normal') }; solo.size = Math.min(4, Math.max(2, solo.size));
let ws, S = null, my = null, want = null, tries = 0, sheet = null, chat = false, deadline = 0, codeInUrl = new URLSearchParams(location.search).get('bord')?.toUpperCase().slice(0, 5), menuView = 'home', seen = -1, helpShown = false;
const toast = (m, ms = 2600) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms); };
const SUIT = ['Spader', 'Hjärter', 'Klöver', 'Ruter'], suit = c => Math.floor(c % 52 / 13);
let scene; try { scene = new TableScene($('#c'), { play: c => { scene.pre = null; send({ t: 'play', card: c }); }, mark: () => render(), illegal: () => { const l = S.trick[0]; if (l) toast(`Du måste följa färg: ${SUIT[suit(l.card)].toLowerCase()}`); }, sound: snd.play }); } catch (e) { $('#load p').textContent = 'Webbläsaren kan inte visa 3D. Prova Chrome, Edge eller Safari med grafikacceleration påslagen.'; $('.bar').hidden = true; throw e; }

// ---- uppkoppling
function connect() { return new Promise((ok, no) => { if (ws?.readyState === 1) return ok(); ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); const w = ws; w.onopen = () => { tries = 0; ok(); }; w.onmessage = e => { try { onMsg(JSON.parse(e.data)); } catch (x) { console.error(x); } }; w.onerror = () => no(new Error('nät')); w.onclose = e => { if (w !== ws) return; if (e.code === 4001) { S = null; my = null; menu(); return toast('Du spelar redan i en annan flik.', 5000); } if (my) again(); }; }); }
const send = o => ws?.readyState === 1 && ws.send(JSON.stringify(o));
function again() { if (++tries > 40) { my = null; S = null; menu(); return toast('Tappade kontakten med servern.'); } toast('Ansluter igen …', 4000); setTimeout(() => { if (my) enter({ t: 'join', code: my.code, token: my.token }, true).catch(() => { }); }, Math.min(6000, 600 * tries)); }
async function enter(o, silent) { want = o; try { if (!silent) toast('Ansluter till bordet …', 60000); await connect(); send({ ...o, name: me.name, char: me.char }); } catch (e) { if (!silent) toast('Får ingen kontakt med servern. Försök igen om en liten stund.', 5000); throw e; } }
const tokens = () => { try { return JSON.parse(get('platser', '{}')); } catch { return {}; } };
function onMsg(m) {
  if (m.t === 'you') { my = m; const t = tokens(); t[m.code] = m.token; put('platser', JSON.stringify(Object.fromEntries(Object.entries(t).slice(-12)))); sessionStorage.setItem('chicago.bord', m.code); $('#toast').classList.remove('on'); }
  else if (m.t === 'error') { if (m.code === 'noroom') { forget(); } S = null; menu(); toast(m.msg, 5500); }
  else if (m.t === 'say') heard(m);
  else if (m.t === 'state') { const first = !S; S = m; deadline = m.left != null ? performance.now() + m.left : 0; if (first && m.phase !== 'lobby') scene.snap = true; doPre(m); if (m.seq !== seen) { seen = m.seq; events(m); } render(first); }
}
function forget() { sessionStorage.removeItem('chicago.bord'); my = null; codeInUrl = null; history.replaceState(null, '', '/'); }
// ---- förval: sparas bara här hos mig och skickas först när det är min tur
const pre = { swap: 0, call: null };
function lockSwap(v) { pre.swap = v ? S.seats[S.me].swaps.length + 1 : 0; scene.locked = !!v; scene.swapping = !v; render(); }
function doPre(m) {
  const s = m.seats[m.me], e = m.ev?.k; if (!s || e === 'deal' || ['lobby', 'end', 'score'].includes(m.phase)) { pre.swap = 0; pre.call = null; scene.locked = false; return; }
  if (pre.swap && s.swaps.length >= pre.swap) { pre.swap = 0; scene.locked = false; } if (m.chicago != null || m.stage < 2) pre.call = null;
  if (m.turn !== m.me) return;
  if (m.phase === 'swap' && pre.swap === s.swaps.length + 1) { send({ t: 'swap', cards: [...scene.marked] }); pre.swap = 0; scene.locked = false; pre.sent = m.seq; }
  else if (m.phase === 'call' && pre.call != null) { send({ t: 'call', yes: pre.call }); pre.call = null; pre.sent = m.seq; }
  else if (m.phase === 'play' && scene.pre != null) { const c = scene.pre; if (m.legal.includes(c)) setTimeout(() => { if (scene.pre === c && S?.phase === 'play' && S.turn === S.me && S.legal.includes(c)) { scene.legal = new Set(); scene.pre = null; send({ t: 'play', card: c }); } }, 450); else { scene.pre = null; toast(`Förvalet gick inte, du måste följa ${SUIT[suit(m.trick[0].card)].toLowerCase()}`, 3200); } }
}
function events(m) {
  const e = m.ev; if (!e) return; const n = i => i === m.me ? 'Du' : m.seats[i].name;
  if (e.k === 'join' && e.name !== me.name) toast(e.took ? `${e.name} hoppade in och tog över efter ${e.took}` : `${e.name} satte sig vid bordet`);
  if (e.k === 'leave') toast(`${e.name} lämnade bordet`);
  if (e.k === 'swap') { if (e.seat !== m.me) bubble(m.seats[e.seat].pid, e.n ? `Byter ${e.n}` : 'Jag är nöjd'); if (e.mixed) toast('Leken tog slut. De slängda korten blandas om.', 3200); }
  if (e.k === 'call') { toast(`${n(e.seat)} ropar Chicago!`, 3400); if (e.seat !== m.me) bubble(m.seats[e.seat].pid, 'Chicago!'); snd.play('win'); }
  if (e.k === 'best' && m.result) { const r = m.result; if (r.seat != null && r.seat !== m.me) bubble(m.seats[r.seat].pid, TYPES[r.type] + '!'); if (r.seat === m.me || e.last === m.me) snd.play('win'); }
  if (e.k === 'trick' && e.burst && m.chicago === m.me) snd.play('fail');
  if (e.k === 'deal') { sheet = null; if (m.me < 0) toast('Du får en stol från nästa giv', 5000); } if (e.k === 'score') { sheet = null; setTimeout(() => { if (S?.phase === 'score') { sheet = 'round'; render(); } }, 500); } if (e.k === 'end') { sheet = 'end'; snd.play('win'); }
}
// ---- pratbubblor
const bubbles = new Map(); function bubble(pid, text) { bubbles.set(pid, { text, till: performance.now() + 2600 + text.length * 55 }); }
// ---- chatt: ligger utanför det som ritas om, så att det man skriver aldrig försvinner
const PHR = ['Snyggt!', 'Haha!', 'Oj oj oj', 'Bra hand!'], cbox = $('#chat'), clog = h('div.log', { role: 'log' }), cin = h('input', { type: 'text', maxlength: 140, placeholder: 'Skriv något …', autocomplete: 'off', enterkeyhint: 'send', 'aria-label': 'Skriv ett meddelande' });
const say = t => { t = t.trim(); if (!t) return; send({ t: 'say', text: t }); if (innerWidth < 900) openChat(false); }; // på mobil: visa korten igen direkt
const cform = h('form', { onsubmit: e => { e.preventDefault(); say(cin.value); cin.value = ''; } }, cin, h('button.btn.pri', { type: 'submit' }, 'Skicka'));
const cpanel = h('div.cpanel', { hidden: true }, h('div.chead', null, 'Chatt', h('button', { 'aria-label': 'Stäng chatten', onclick: () => openChat(false) }, '×')), clog, h('div.quick', null, PHR.map(p => h('button', { onclick: () => say(p) }, p))), cform), cbtn = h('button.copen', { onclick: () => openChat(true) }, 'Säg något');
cbox.append(cpanel, cbtn); cpanel.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') openChat(false); });
function openChat(v) { chat = v; cpanel.hidden = !v; cbtn.hidden = v; cbtn.classList.remove('new'); cbtn.textContent = 'Säg något'; if (v) { clog.scrollTop = clog.scrollHeight; cin.focus(); } else cin.blur(); }
function heard(m) { const mine = m.pid === my?.pid; bubble(m.pid, m.text); clog.append(h('p' + (mine ? '.mine' : ''), null, h('b', null, mine ? 'Du' : m.name), ' ' + m.text)); while (clog.children.length > 60) clog.firstChild.remove(); clog.scrollTop = clog.scrollHeight; if (!chat && !mine) { cbtn.classList.add('new'); cbtn.textContent = 'Nytt i chatten'; } if (!mine) snd.play('msg'); }
visualViewport?.addEventListener('resize', () => { cbox.style.setProperty('--kb', Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px'); });

// ---- meny
const back = (v = 'home') => h('button.link', { onclick: () => { menuView = v; menu(); } }, '← Tillbaka');
function named(fn) { return () => { const i = ui.querySelector('input[name=namn]'); if (i) me.name = i.value.trim().slice(0, 16); if (!me.name) { toast('Skriv ditt namn först'); i?.focus(); return; } put('namn', me.name); put('figur', me.char); fn(); }; }
const who = () => h('div.who', null, h('button.face', { 'aria-label': 'Byt figur', onclick: () => { const i = ui.querySelector('input[name=namn]'); if (i) me.name = i.value; menuView = 'faces'; menu(); } }, h('img', { src: face(me.char), alt: '' }), h('span', null, 'Byt')), h('label', null, 'Ditt namn', h('input', { type: 'text', name: 'namn', maxlength: 16, value: me.name, placeholder: 'Skriv ditt namn', autocomplete: 'nickname', oninput: e => me.name = e.target.value })));
const seg = (o, v, fn) => h('div.seg', null, Object.entries(o).map(([k, t]) => h('button', { 'aria-pressed': String(k === v), onclick: () => fn(k) }, t))), LV = { easy: 'Lätt', normal: 'Normal', hard: 'Svår' };
const step = (v, lo, hi, fn) => h('div.step', null, h('button', { 'aria-label': 'Färre', onclick: () => v > lo && fn(v - 1) }, '−'), h('b', null, v + ' spelare'), h('button', { 'aria-label': 'Fler', onclick: () => v < hi && fn(v + 1) }, '+'));
const joinCode = c => enter({ t: 'join', code: c, token: tokens()[c] }).catch(() => { });
function menu() {
  const lob = S?.phase === 'lobby', inGame = S && !lob; scene.mode = inGame ? 'play' : 'menu'; hud.hidden = !inGame; cbox.hidden = !S || !!S.solo; if (!S) { clog.replaceChildren(); openChat(false); } ui.hidden = !!inGame; if (inGame) return; if (!S) demo(); let m;
  if (lob) {
    const host = S.host === my?.pid, url = location.origin + '/?bord=' + S.code, share = async () => { try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: 'Chicago', text: 'Kom och spela Chicago!', url }); else { await navigator.clipboard.writeText(url); toast('Länken är kopierad. Skicka den till polarna!'); } } catch { } };
    m = h('div.menu', null, h('h2', null, 'Ditt bord'), h('div.inv', null, h('b', null, S.code), url), h('button.btn' + (host && S.seats.length > 1 ? '' : '.pri'), { onclick: share }, 'Dela inbjudningslänk'),
      h('div.list', null, S.seats.map(s => h('div', null, h('img', { src: face(s.char), alt: '' }), s.name, h('em', null, s.pid === S.host ? 'Värd' : s.on ? '' : 'Tappat kontakten'))), S.size > S.seats.length && h('div.empty', null, `${S.size - S.seats.length} ${S.size - S.seats.length === 1 ? 'plats fylls' : 'platser fylls'} av bottar`)),
      host ? [step(S.size, Math.max(2, S.seats.length), 4, v => send({ t: 'config', size: v })), S.size > S.seats.length && seg(LV, S.level, k => send({ t: 'config', level: k })), h('button.btn.pri', { onclick: () => send({ t: 'start' }) }, 'Starta partiet'), h('p', null, 'Polare kan hoppa in även när partiet är igång.')] : h('p', null, 'Väntar på att värden startar partiet …'), h('button.link', { onclick: leave }, 'Lämna bordet'));
  } else if (menuView === 'faces') m = h('div.menu', null, h('h2', null, 'Vem är du vid bordet?'), h('div.faces', null, FACES.map(c => h('button', { 'aria-pressed': String(c === me.char), 'aria-label': 'Figur', onclick: () => { me.char = c; put('figur', c); menuView = 'home'; menu(); } }, h('img', { src: face(c), alt: '' })))), back());
  else if (menuView === 'solo') m = h('div.menu', null, h('h2', null, 'Spela mot bottar'), step(solo.size, 2, 4, v => { solo.size = v; put('antal', v); menu(); }), seg(LV, solo.level, k => { solo.level = k; put('niva', k); menu(); }), h('button.btn.pri', { onclick: () => enter({ t: 'create', solo: true, ...solo }).catch(() => { }) }, 'Sätt dig vid bordet'), back());
  else if (codeInUrl) m = h('div.menu', null, h('h1', null, 'Chicago'), h('p', null, `Du är bjuden till bord ${codeInUrl}. Är partiet redan igång hoppar du rakt in.`), who(), h('button.btn.pri', { onclick: named(() => joinCode(codeInUrl)) }, 'Sätt dig vid bordet'), h('button.link', { onclick: () => { forget(); menu(); } }, 'Till startmenyn'));
  else if (menuView === 'code') m = h('div.menu', null, h('h2', null, 'Gå med vid ett bord'), h('label', null, 'Bordskod', h('input', { type: 'text', name: 'kod', maxlength: 5, autocapitalize: 'characters', autocomplete: 'off', placeholder: 'T.ex. K7M2P', style: 'text-transform:uppercase;letter-spacing:.15em' })), h('button.btn.pri', { onclick: () => { const c = ui.querySelector('input[name=kod]').value.trim().toUpperCase(); c.length === 5 ? joinCode(c) : toast('Koden är fem tecken'); } }, 'Gå med'), back());
  else m = h('div.menu', null, h('h1', null, 'Chicago'), who(), h('button.btn.pri.big', { onclick: named(() => enter({ t: 'create', size: 4, level: solo.level}).catch(() => { })) }, h('span', null, 'Spela med polare', h('small', null, 'Skapa ett bord och skicka länken'))), h('button.btn.big', { onclick: named(() => { menuView = 'solo'; menu(); }) }, h('span', null, 'Spela mot bottar', h('small', null, 'Starta direkt, 2–4 vid bordet'))), h('div.row', null, h('button.btn', { onclick: named(() => { menuView = 'code'; menu(); }) }, 'Ange kod'), h('button.btn', { onclick: rules }, 'Spelregler')));
  ui.replaceChildren(m);
}
function leave() { send({ t: 'leave' }); forget(); S = null; sheet = null; menuView = 'home'; scene.S && (scene.S = null); menu(); }
let demoOn = false; function demo() { if (scene.S?.demo) return; const n = ['m2', 'f1', 'm3', 'f4']; scene.sync({ demo: true, seq: -1, code: 'demo', phase: 'play', me: -1, seats: n.map((c, i) => ({ pid: 'd' + i, name: '', char: c, count: 5, laid: [], tricks: 0, score: 0, on: true })), hand: [], legal: [], trick: [{ seat: 0, card: 23 }, { seat: 1, card: 24 }, { seat: 2, card: 14 }], turn: 3, dealer: 0, cards: 5, stage: 2 }); }
function rules() {
  const P = [['Par', 1], ['Två par', 2], ['Triss', 3], ['Stege', 4], ['Färg', 5], ['Kåk', 6], ['Fyrtal', 7], ['Färgstege', 8], ['Royal straight flush', '52, du vinner'], ['Sista sticket', 5], ['Klarad Chicago', '+15'], ['Misslyckad Chicago', '−15']];
  dlg.replaceChildren(h('div.paper', null, h('h2', null, 'Så spelar du Chicago'), h('div.rules', { html: `<p><b>Målet:</b> först till 52 poäng. Når flera dit i samma giv vinner den som har mest.</p><p><b>1. Första bytet:</b> alla får fem kort. Byt så många du vill, eller behåll alla. Den som har bäst pokerhand får poäng.</p><p><b>2. Andra bytet:</b> byt en gång till. Nu delas inga poäng ut.</p><p><b>3. Utläggning:</b> den som sitter efter given börjar. Du måste följa färg om du kan, annars får du lägga vad du vill. Högsta kortet i den utspelade färgen tar sticket, och vinnaren börjar nästa. Ess är högst. Bara det sista av de fem sticken ger poäng.</p><p><b>4. Bästa hand:</b> när alla kort är lagda får den som har bäst hand poäng igen.</p><p><b>Chicago:</b> har du minst 15 poäng kan du ropa Chicago före utläggningen. Då börjar du, och du måste ta alla fem sticken. Tar någon annan ett stick är given slut direkt, och ingen får poäng för sista sticket eller bästa hand.</p><p><b>Förval:</b> medan du väntar kan du välja vilka kort du ska byta, om du ska ropa Chicago och vilket kort du ska lägga. Det händer så fort det är din tur, och du kan ångra dig fram till dess. Går kortet inte att lägga får du välja ett nytt.</p><p><b>Lika händer:</b> högsta valör och sedan högsta sidokort avgör. Är händerna exakt lika får ingen poäng.</p><table>${P.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>` }), h('button.btn', { onclick: () => dlg.close() }, 'Stäng'))); dlg.showModal();
}
// ---- spelvyn
const I = { list: '<svg viewBox="0 0 24 24"><path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3"/></svg>', inv: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 2.500-6 6-6s6 2 6 6M18 8v6M15 11h6"/></svg>', on: '<svg viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6L8 10zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/></svg>', off: '<svg viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6L8 10zM17 10l4 4M21 10l-4 4"/></svg>', q: '<svg viewBox="0 0 24 24"><path d="M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 17.500v.1"/><circle cx="12" cy="12" r="9"/></svg>', out: '<svg viewBox="0 0 24 24"><path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/></svg>' };
const tool = (i, t, fn, lab) => h('button', { 'aria-label': t, title: t, onclick: fn, html: I[i] + (lab ? `<span>${lab}</span>` : '') });
async function invite() { const url = location.origin + '/?bord=' + S.code; try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: 'Chicago', text: 'Hoppa in och spela Chicago!', url }); else { await navigator.clipboard.writeText(url); toast('Länken är kopierad. Polaren hoppar rakt in i partiet.', 3500); } } catch { toast(url, 8000); } }
const pm = v => v > 0 ? '+' + v : v < 0 ? '−' + -v : '0', low = t => t[0].toLowerCase() + t.slice(1);
function protocol() {
  return h('div.tw', null, h('table', null, h('tr', null, h('th', null, 'Giv'), S.seats.map((s, i) => h('th', null, i === S.me ? 'Du' : s.name))),
    S.history.map((row, r) => h('tr', null, h('td', null, r + 1), S.seats.map((_, i) => { const x = row[i]; return h('td' + (r === S.history.length - 1 && S.phase === 'score' ? '.new' : ''), null, x ? [h('i', null, x.total), x.pts ? h('small' + (x.pts < 0 ? '.neg' : ''), null, ' ' + pm(x.pts)) : ''] : '–'); }))),
    h('tr.sum', null, h('td', null, 'Σ'), S.seats.map(s => h('td', null, s.score)))));
}
const mini = c => h('span.mini' + (suit(c) % 2 ? '.red' : ''), null, RANK[c % 13], SYM[suit(c)]);
function summary() { // given i klartext: händer och vad som gav poäng
  const row = S.history.at(-1); return h('div.tw.sums', null, S.seats.map((s, i) => ({ s, i, x: row[i] })).sort((a, b) => b.s.score - a.s.score).map(({ s, i, x }) => {
    const why = x ? [x.first && `bästa hand efter bytet ${pm(x.first)}`, x.chi && `Chicago ${pm(x.chi)}`, x.last && `sista sticket ${pm(x.last)}`, x.best && `bästa hand ${pm(x.best)}`].filter(Boolean).join(', ') : '';
    return h('div' + (i === S.me ? '.me' : ''), null, h('img', { src: face(s.char), alt: '' }), h('div', null, h('b', null, i === S.me ? 'Du' : s.name), s.cards && h('span.minis', null, s.cards.map(mini), h('span', null, handName(s.cards))), h('small', null, why ? why[0].toUpperCase() + why.slice(1) : 'Inga poäng')), h('em', null, s.score)); }));
}
function render(first) {
  if (scene.ready) scene.sync(S); if (S.phase === 'lobby') { history.replaceState(null, '', S.solo ? '/' : '/?bord=' + S.code); return menu(); }
  if (scene.mode !== 'play' || first) { menu(); history.replaceState(null, '', S.solo ? '/' : '/?bord=' + S.code); }
  const mine = S.turn === S.me && S.me >= 0 && pre.sent !== S.seq, m = S.seats[S.me], nm = i => S.seats[i]?.name;
  if (mine && render.t !== S.phase + S.seq && !(render.was)) snd.play('turn'); render.was = mine;
  let mid = null;
  const no = Math.min(5, S.seats[0].laid.length + 1), r = S.result, who = i => i === S.me ? 'Du' : nm(i);
  const mySwap = m && S.phase === 'swap' && m.swaps.length < 2 ? m.swaps.length + 1 : 0, dist = i => (i - S.dealer - 1 + S.seats.length) % S.seats.length;
  const askLater = m && !mine && S.chicago == null && m.score >= 15 && (S.phase === 'swap' && S.stage === 2 && !mySwap || S.phase === 'call' && S.turn != null && dist(S.me) > dist(S.turn));
  const chosen = (t, undo) => h('div.bid.swap.set', null, h('div', null, h('h3', null, t), h('p', null, 'Sker så fort det är din tur')), h('button.btn', { onclick: undo }, 'Ändra')), wait = S.turn != null && !mine && S.turn !== S.me ? `${nm(S.turn)} funderar. ` : '';
  if (mySwap && !mine && pre.sent !== S.seq) { const q = scene.marked.size; mid = scene.locked ? chosen(q ? `Förvalt: byt ${q} kort` : 'Förvalt: behåll alla', () => lockSwap(false)) : h('div.bid.swap', null, h('div', null, h('h3', null, `Förvälj byte ${mySwap} av 2`), h('p', null, wait + 'Välj kort så länge')), q < 5 && h('button.btn', { onclick: () => { S.hand.forEach(c => scene.marked.add(c)); lockSwap(true); } }, 'Byt alla 5'), h('button.btn.pri', { onclick: () => lockSwap(true) }, q === 5 ? 'Byt alla 5' : q ? `Byt ${q} kort` : 'Behåll alla')); }
  else if (askLater) mid = pre.call != null ? chosen(pre.call ? 'Förvalt: ropa Chicago' : 'Förvalt: ingen Chicago', () => { pre.call = null; render(); }) : h('div.bid', null, h('h3', null, 'Vill du ropa Chicago?'), h('p', null, wait + 'Du kan svara redan nu.'), h('div.btns', null, h('button.btn', { onclick: () => { pre.call = false; render(); } }, 'Nej, spela vanligt'), h('button.btn.pri', { onclick: () => { pre.call = true; render(); } }, 'Ropa Chicago')));
  else if (S.phase === 'swap' && mine) { const q = scene.marked.size; mid = h('div.bid.swap', null, h('div', null, h('h3', null, `Byte ${S.stage} av 2`), h('p', null, 'Tryck på korten du vill byta')), q < 5 && h('button.btn', { onclick: () => { scene.swapping = false; send({ t: 'swap', cards: S.hand }); } }, 'Byt alla 5'), h('button.btn.pri', { onclick: () => { const cards = [...scene.marked]; scene.swapping = false; send({ t: 'swap', cards }); } }, q ? `Byt ${q} kort` : 'Behåll alla')); }
  else if (S.phase === 'call' && mine) mid = h('div.bid', null, h('h3', null, 'Vill du ropa Chicago?'), h('p', null, 'Du börjar. Tar du alla fem sticken får du +15, annars −15.'), h('div.btns', null, h('button.btn', { onclick: () => send({ t: 'call', yes: false }) }, 'Nej, spela vanligt'), h('button.btn.pri', { onclick: () => send({ t: 'call', yes: true }) }, 'Ropa Chicago')));
  else if (S.phase === 'best' && r) { const fin = S.stage === 2, w = S.ev?.last, l = r.seat != null ? `${who(r.seat)} har bästa handen: ${low(fin ? handName(S.seats[r.seat].laid) : TYPES[r.type])}, +${r.pts}` : r.tie ? 'Två har exakt lika bra hand. Ingen får poäng.' : 'Ingen har ens ett par. Inga poäng.'; mid = h('div.bid.res', null, fin && w != null && h('p', null, S.chicago != null ? `${who(w)} klarade Chicago, +15` : `${who(w)} tog sista sticket, +5`), h('h3', null, l), r.close && h('p', null, `Flera hade ${low(TYPES[r.type])}, högst kort avgjorde`)); }
  else if (S.phase === 'play' && mine) mid = h('div.say.me', null, S.trick.length ? (S.hand.some(c => suit(c) === suit(S.trick[0].card)) ? `Din tur, följ ${SUIT[suit(S.trick[0].card)].toLowerCase()}` : 'Din tur, lägg vad du vill') : 'Din tur, börja sticket');
  else if (S.turn != null) mid = h('div.say', null, S.phase === 'swap' ? `${nm(S.turn)} funderar på sitt byte` : S.phase === 'call' ? `${nm(S.turn)} funderar på Chicago` : `${nm(S.turn)} ska lägga`); else if (S.phase === 'deal') mid = h('div.say', null, `Giv ${S.round + 1}`); else if (S.ev?.k === 'trick') mid = h('div.say', null, (S.ev.seat === S.me ? 'Du tar sticket' : `${nm(S.ev.seat)} tar sticket`) + (S.ev.burst ? ', Chicagon sprack!' : ''));
  if (m && scene.pre != null && ['lead', 'play', 'trick'].includes(S.phase)) { const c = scene.pre; put('forval', 'ja'); mid = h('div.say', null, 'Förvalt: ', h('b' + (suit(c) % 2 ? '.rd' : ''), null, RANK[c % 13] + SYM[suit(c)])); }
  else if (S.phase === 'play' && !mine && S.turn != null && scene.canPre && get('forval', '') !== 'ja') mid = h('div.say', null, `${nm(S.turn)} ska lägga. Tryck på ett kort för att förvälja`);
  const own = m ? [...(m.laid ?? []), ...S.hand] : [], state = S.phase === 'swap' ? `Byte ${S.stage} av 2` : S.phase === 'best' ? 'Bästa hand' : ['play', 'trick'].includes(S.phase) ? `Stick ${no} av 5` : ['call', 'lead'].includes(S.phase) ? 'Dags att lägga ut' : 'Först till 52';
  const k = [h('div.top', null, h('div.info', null, h('b', null, `Giv ${S.round + 1}`), h('span', null, state)), h('div.tools', null, tool('list', 'Protokoll', () => { sheet = sheet === 'prot' ? null : 'prot'; render(); }, 'Protokoll'), !S.solo && tool('inv', 'Bjud in', invite, 'Bjud in'), tool('q', 'Spelregler', rules), tool(snd.soundOn() ? 'on' : 'off', 'Ljud', () => { snd.setSound(!snd.soundOn()); render(); }), tool('out', 'Lämna', () => { if (S.phase === 'end' || confirm(S.solo ? 'Avsluta partiet?' : 'Lämna bordet? En bot tar över din plats.')) leave(); }))),
    S.chicago != null && !['score', 'end'].includes(S.phase) && h('div.trump', null, `Chicago: ${who(S.chicago)}`, h('i', null, `${S.seats[S.chicago].tricks}/5`)),
    h('div.mid', null, mid, deadline && S.turn != null ? h('div.time', null, h('i', { id: 'tick' })) : null)];
  if (m) k.push(h('div.own', null, h('b', null, `${m.score} p`), h('span', null, own.length === 5 ? handName(own) : 'av 52')));
  const old = hud.querySelector('.tw')?.scrollTop ?? 0;
  if (sheet === 'prot') k.push(h('div.sheet', { onclick: e => { if (e.target.className === 'sheet') { sheet = null; render(); } } }, h('div.paper', null, h('h2', null, 'Protokoll'), protocol(), h('button.btn', { onclick: () => { sheet = null; render(); } }, 'Stäng'))));
  if (sheet === 'round' && S.phase === 'score') { const x = m && S.history.at(-1)[S.me], over = S.seats.some(s => s.score >= S.goal); k.push(h('div.sheet', null, h('div.paper', null, h('h2', null, !x ? 'Given är slut' : x.chi > 0 ? 'Du klarade Chicago!' : x.chi < 0 ? 'Chicagon sprack' : x.pts ? `Du fick ${x.pts} poäng` : 'Inga poäng den här gången'), summary(), h('button.btn', { disabled: m?.ready, onclick: () => send({ t: 'ready' }) }, m?.ready ? 'Väntar på de andra …' : over ? 'Se resultatet' : 'Nästa giv')))); }
  if (S.phase === 'end' && sheet !== 'prot') { const r = S.seats.map((s, i) => ({ ...s, i })).sort((a, b) => b.score - a.score), host = S.host === my?.pid; k.push(h('div.sheet', null, h('div.paper', null, h('h2', null, r[0].score === r[1]?.score ? 'Delad seger!' : r[0].i === S.me ? 'Du vann!' : `${r[0].name} vann!`), h('div.pod.tw', null, r.map(s => h('div', null, h('img', { src: face(s.char), alt: '' }), s.i === S.me ? 'Du' : s.name, h('em', null, s.score)))), h('div.btns', null, h('button.btn.sec', { onclick: () => { sheet = 'prot'; render(); } }, 'Protokoll'), host ? [!S.solo && h('button.btn.sec', { onclick: () => send({ t: 'lobby' }) }, 'Ändra bordet'), h('button.btn', { onclick: () => send({ t: 'start' }) }, 'Spela igen')] : h('p', null, 'Värden kan starta ett nytt parti'))))); }
  hud.replaceChildren(...k.filter(Boolean)); const tw = hud.querySelector('.tw'); if (tw) tw.scrollTop = old || (sheet === 'prot' ? 1e5 : 0);
}
// ---- skyltar för korten på bordet: valör och färg i stort, guld på det som leder
const RANK = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'], SYM = ['\u2660\uFE0E', '\u2665\uFE0E', '\u2663\uFE0E', '\u2666\uFE0E'], markEls = new Map();
function drawMarks() {
  const on = S && scene.mode === 'play' && scene.S && !scene.S.demo && !sheet, list = on ? scene.marks() : [], keep = new Set(), tr = on ? scene.S.trick : [];
  let best = tr[0]; for (const t of tr) { const w = c => suit(c) === suit(tr[0].card) ? c % 13 : -1; if (w(t.card) > w(best.card)) best = t; }
  for (const k of list) { const id = k.seat + ':' + k.card; keep.add(id); let e = markEls.get(id); if (!e) { const s = suit(k.card); e = h('div.mark' + (s % 2 ? '.red' : ''), null, RANK[k.card % 13], h('i', null, SYM[s])); markEls.set(id, e); tags.append(e); } e.classList.toggle('best', best?.seat === k.seat); e.style.left = (k.x + 1) / 2 * innerWidth + 'px'; e.style.top = (1 - k.y) / 2 * innerHeight + 'px'; }
  for (const [k, e] of markEls) if (!keep.has(k)) { e.remove(); markEls.delete(k); }
}
// ---- namnskyltar
const tagEls = new Map(); function drawTags() {
  drawMarks();
  if (!S || scene.mode !== 'play' || !scene.S || scene.S.demo) { if (tagEls.size) { for (const e of tagEls.values()) e.remove(); tagEls.clear(); } return; } const now = performance.now(), keep = new Set();
  for (const t of scene.tags()) { const s = scene.S.seats[t.i]; if (!s) continue; keep.add(s.pid); let e = tagEls.get(s.pid); if (!e) { e = h('div.tag'); tagEls.set(s.pid, e); tags.append(e); } const b = bubbles.get(s.pid), bt = b && b.till > now ? b.text : ''; const line = !s.on ? 'Tappat kontakten' : `${s.score} p` + (S.phase === 'swap' && s.swaps.length >= S.stage ? ` · bytte ${s.swaps[S.stage - 1]}` : S.chicago === t.i && S.phase !== 'score' ? ' · Chicago' : ''), key = [s.name, line, bt, scene.S.turn === t.i].join('|');
    if (e.key !== key) { e.key = key; e.className = 'tag' + (scene.S.turn === t.i ? ' turn' : '') + (s.on ? '' : ' off'); e.replaceChildren(s.name, h('span', null, line), ...(bt ? [h('div.bub', null, bt)] : [])); e.w = e.offsetWidth / 2 + 6; e.bub = e.querySelector('.bub'); e.bw = e.bub ? e.bub.offsetWidth / 2 + 6 : 0; }
    let x = Math.min(innerWidth - e.w, Math.max(e.w, (t.x + 1) / 2 * innerWidth)); if (innerHeight < 520) x = x < 200 ? e.w + 8 : x > innerWidth - 260 ? innerWidth - e.w - 8 : x; const y = Math.min(innerHeight * .5, Math.max((innerHeight < 520 ? x > 190 && x < innerWidth - 280 : x > 290 && x < innerWidth - 400) ? 56 : innerHeight < 520 ? 104 : 118, (1 - t.y) / 2 * innerHeight)); e.style.left = x + 'px'; e.style.top = y + 'px'; if (e.bub) e.bub.style.marginLeft = Math.max(0, e.bw - x) - Math.max(0, x + e.bw - innerWidth) + 'px'; }
  for (const [k, e] of tagEls) if (!keep.has(k)) { e.remove(); tagEls.delete(k); }
  // skyltar som hamnar på varandra flyttas isär
  const a = [...tagEls.values()].map(e => ({ e, x: parseFloat(e.style.left), y: parseFloat(e.style.top) })).sort((p, q) => p.x - q.x); for (let i = 1; i < a.length; i++) for (let j = 0; j < i; j++) if (Math.abs(a[i].x - a[j].x) < a[i].e.w + a[j].e.w - 6 && Math.abs(a[i].y - a[j].y) < 44) { a[i].y = a[j].y + 46; a[i].e.style.top = a[i].y + 'px'; }
  const tk = $('#tick'); if (tk && deadline) tk.style.transform = `scaleX(${Math.max(0, (deadline - now) / 60000)})`;
}
const fit = () => hud.style.setProperty('--hand', (innerHeight < 520 ? 32 : 23) + 'vh'); fit(); addEventListener('resize', fit);
let last = 0; function loop(t) { requestAnimationFrame(loop); const dt = Math.min(.1, (t - last) / 1000 || .016); last = t; scene.frame(dt); if (!document.hidden && t > 4000 && !window.__still) scene.quality(dt); drawTags(); }
(async () => {
  addEventListener('contextmenu', e => e.target.tagName !== 'INPUT' && e.preventDefault());
  try { await scene.load(p => $('.bar i').style.width = Math.round(p * 85) + '%'); } catch (e) { console.error(e); $('#load p').textContent = 'Något gick fel när spelet laddades. Ladda om sidan.'; return; }
  scene.ready = true; menu(); if (S) render(); window.__chicago = { scene, drawTags, get S() { return S; } }; $('.bar i').style.width = '100%'; if (!window.__still) requestAnimationFrame(loop); $('#load').classList.add('off');
  const c = sessionStorage.getItem('chicago.bord'), t = c && tokens()[c]; if (t && me.name && (!codeInUrl || codeInUrl === c)) joinCode(c);
})();
