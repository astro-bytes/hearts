const VERSION = '10, Dec 25, 2026';   // set when publishing
// Rules and scoring. This runs on the host's phone, which is the only copy of the game that counts.
const Game = (() => {
const LEAST = 3, MAX_PLAYERS = 6, HEARTS = 13, QUEEN = 13, JACK = -10, MOON = 26;
const DEFAULTS = { limit: 100, moon: 'add', jack: false, pass: true };
// Cards to take out so everyone is dealt the same number.
const OUT = { 3: ['2♦'], 5: ['2♦', '2♣'], 6: ['2♦', '3♦', '2♣', '3♣'] };
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';

class GameError extends Error {}
const need = (ok, msg) => { if (!ok) throw new GameError(msg); };
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const sum = list => list.reduce((a, b) => a + b, 0);

function join(room, rawName, noPhone = false) {
  const name = String(rawName || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  need(name, 'Enter your name first.');
  const same = room.players.find(p => p.name.toLowerCase() === name.toLowerCase());
  // Someone whose phone lost its place, or who was playing without one, can get in by typing the same name.
  if (same && !noPhone && (same.noPhone || !same.online) && same.id !== room.host) { same.noPhone = false; same.token = newId(); return same; }
  need(!same || !noPhone, `${same?.name} is already in the game. They can get back in on their own phone.`);
  need(!same, `${same?.name} is already playing. If that's you, close your other tab and try again. If not, pick another name.`);
  need(room.players.length < MAX_PLAYERS, `This game is full. It takes up to ${MAX_PLAYERS} players.`);
  need(room.phase !== 'over', 'This game is over. Join the next one.');
  // Someone who joins during the game is dealt in on the next hand.
  const player = { id: newId(), token: newId(), name, online: true, noPhone, from: room.phase === 'lobby' ? 0 : room.hands.length + 1, start: room.phase === 'lobby' ? 0 : lateStart(room) };
  keepDealer(room, () => room.players.push(player));
  return player;
}

function create(name) {
  const code = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => LETTERS[n % LETTERS.length]).join('');
  const room = { code, phase: 'lobby', opts: { ...DEFAULTS }, hands: [], pending: {}, first: 0, players: [], host: null, peerToken: newId(), gameId: newId() };
  room.host = join(room, name).id;
  return room;
}

// ---- Seats, the deal and hands ----
// The deal moves one seat down the list each hand, whoever is sitting there.
const wrap = (n, size) => size ? ((n % size) + size) % size : 0;
const dealerSeat = room => wrap(room.first + room.hands.length, room.players.length);
const setDealer = (room, i) => { room.first = wrap(i - room.hands.length, room.players.length); };
// Adding or removing a player shouldn't change who deals this hand.
function keepDealer(room, change) {
  const dealer = room.players[dealerSeat(room)], seat = dealerSeat(room);
  change();
  const i = room.players.indexOf(dealer);
  setDealer(room, i >= 0 ? i : seat);
}
const inHand = room => room.players.filter(p => p.from <= room.hands.length);
const scoreOf = (room, p) => p.start + sum(room.hands.map(h => h.points[p.id] || 0));

const hostOnly = (room, me) => need(room.host === me.id, 'Only the host can do that.');
// Players act for themselves. The host also acts for people without a phone, or whose phone has dropped off.
function actingFor(room, me, id) {
  if (!id || id === me.id) return me;
  hostOnly(room, me);
  const p = room.players.find(x => x.id === id && (x.noPhone || !x.online));
  need(p, 'They can do that on their own phone.');
  return p;
}
function readyToSend(room, p) {
  need(room.phase === 'play', "This hand can't be changed now.");
  need(inHand(room).includes(p), "You're in from the next hand.");
  need(!room.pending[p.id], 'That was already sent. Undo it to change it.');
}
const everyoneSent = room => { const now = inHand(room); return now.length > 0 && now.every(p => room.pending[p.id]); };
const lastHand = room => room.hands.at(-1);
// Your own last entry can be taken back until someone sends one for the next hand.
function canUndo(room, p) {
  if (room.phase === 'play' && room.pending[p.id]) return true;
  return room.phase !== 'lobby' && !Object.keys(room.pending).length && !!lastHand(room)?.entries[p.id] && (room.phase === 'play' || p.id === room.host);
}

const sharedActions = {
  start(room, me) {
    hostOnly(room, me);
    need(room.phase === 'lobby', 'The game has already started.');
    need(room.players.length >= LEAST, LEAST === 2 ? 'You need at least two players.' : 'You need at least three players.');
    room.phase = 'play';
  },
  undo(room, me, body) {
    const p = room.phase === 'play' ? actingFor(room, me, body.id) : (hostOnly(room, me), me);
    need(canUndo(room, p), Object.keys(room.pending).length ? 'Someone has already sent a score for the next hand.' : 'There is nothing to undo.');
    if (!room.pending[p.id]) {
      const hand = room.hands.pop(), here = room.players.map(x => x.id);
      room.pending = Object.fromEntries(Object.entries(hand.entries).filter(([id]) => here.includes(id)));
      room.phase = 'play'; room.winner = null; room.tied = null;
    }
    delete room.pending[p.id];
  },
  dealer(room, me, body) {
    hostOnly(room, me);
    const i = room.players.findIndex(p => p.id === body.id);
    need(i >= 0 && room.phase !== 'over', 'Pick who deals.');
    setDealer(room, i);
  },
  add(room, me, body) { hostOnly(room, me); join(room, body.name, true); },
  move(room, me, body) {
    hostOnly(room, me);
    const from = room.players.findIndex(p => p.id === body.id), to = from + (body.up ? -1 : 1);
    need(from >= 0 && to >= 0 && to < room.players.length, "They can't move any further.");
    [room.players[from], room.players[to]] = [room.players[to], room.players[from]];
  },
  remove(room, me, body) {
    hostOnly(room, me);
    need(body.id !== me.id && room.players.some(p => p.id === body.id), "You can't remove that player.");
    keepDealer(room, () => { room.players = room.players.filter(p => p.id !== body.id); });
    delete room.pending[body.id];
    if (room.phase === 'play' && room.players.length > 1) finishHand(room);
  },
  again(room, me) {
    hostOnly(room, me);
    need(room.phase === 'over', 'The game is still going.');
    for (const p of room.players) Object.assign(p, { from: 0, start: 0 });
    // The deal carries on around the table.
    const seat = dealerSeat(room);
    Object.assign(room, { gameId: newId(), phase: 'lobby', hands: [], pending: {}, winner: null, tied: null });
    setDealer(room, seat);
  },
};

function sharedView(room, me) {
  const dealer = room.players[dealerSeat(room)]?.id, now = inHand(room);
  return {
    gameId: room.gameId, code: room.code, phase: room.phase, opts: room.opts, me: me.id, host: room.host, dealer: room.phase === 'over' ? null : dealer,
    hand: room.hands.length + 1, progress: `hand ${room.hands.length + 1}`, canUndo: canUndo(room, me),
    hands: room.hands.map(h => ({ entries: h.entries, points: h.points })),
    players: room.players.map(p => ({
      id: p.id, name: p.name, online: p.online, noPhone: !!p.noPhone, playing: now.includes(p), entry: room.pending[p.id] || null, canUndo: canUndo(room, p),
      start: p.start, score: scoreOf(room, p), gain: lastHand(room)?.points[p.id] ?? null,
    })),
  };
}

function act(room, me, name, body) {
  const all = { ...sharedActions, ...actions };
  need(Object.hasOwn(all, name), 'Unknown action.');
  all[name](room, me, body || {});
}
// Someone who joins late starts level with the highest score, so joining late is never an advantage.
const lateStart = room => Math.max(0, ...room.players.map(p => scoreOf(room, p)));

const isMoon = e => e.hearts === HEARTS && e.queen;
function pointsFor(opts, entries) {
  const shooter = Object.keys(entries).find(id => isMoon(entries[id]));
  return Object.fromEntries(Object.entries(entries).map(([id, e]) => {
    const base = !shooter ? e.hearts + (e.queen ? QUEEN : 0) : opts.moon === 'add' ? (id === shooter ? 0 : MOON) : id === shooter ? -MOON : 0;
    return [id, base + (opts.jack && e.jack ? JACK : 0)];
  }));
}

// What doesn't add up yet. A hand always has 13 hearts, one queen of spades and one jack of diamonds.
function problem(room) {
  const sent = Object.entries(room.pending), all = everyoneSent(room), hearts = sum(sent.map(([, e]) => e.hearts));
  const who = key => sent.filter(([, e]) => e[key]).map(([id]) => room.players.find(p => p.id === id)?.name);
  if (hearts > HEARTS || (all && hearts < HEARTS)) return `That's ${hearts} hearts, but there are ${HEARTS}.`;
  for (const [key, name] of [['queen', 'queen of spades'], ...(room.opts.jack ? [['jack', 'jack of diamonds']] : [])]) {
    const names = who(key);
    if (names.length > 1) return `${names.length === 2 ? names.join(' and ') : `${names.length} people`} both say they took the ${name}.`.replace(/people both/, 'people');
    if (all && !names.length) return `Nobody took the ${name}.`;
  }
  return null;
}

// The game ends once someone reaches the limit, unless the lowest score is tied. Then another hand is played.
function finishHand(room, force = false) {
  if (!everyoneSent(room) || (!force && problem(room))) return;
  room.hands.push({ entries: room.pending, points: pointsFor(room.opts, room.pending) });
  room.pending = {};
  const scores = room.players.map(p => scoreOf(room, p)), low = Math.min(...scores);
  if (Math.max(...scores) >= room.opts.limit && scores.filter(n => n === low).length === 1) { room.phase = 'over'; room.winner = room.players[scores.indexOf(low)].id; }
}

const PASSES = { 3: ['left', 'right', 'keep'], 4: ['left', 'right', 'across', 'keep'], 5: ['left', 'right', 'keep'], 6: ['left', 'right', 'across', 'keep'] };
// Left is the next person down the list.
function passing(room, me) {
  const seats = inHand(room), at = seats.indexOf(me), n = seats.length, cycle = PASSES[n];
  if (!room.opts.pass || !cycle || at < 0) return null;
  const dir = cycle[room.hands.length % cycle.length], step = { left: 1, right: n - 1, across: n / 2 }[dir];
  return step ? { dir, to: seats[(at + step) % n].id, from: seats[(at + n - step) % n].id } : { dir };
}

const actions = {
  setup(room, me, body) {
    hostOnly(room, me);
    need(room.phase === 'lobby', "The rules can't change once the game starts.");
    need(Number.isInteger(body.limit) && body.limit >= 26 && body.limit <= 500, 'Pick an end score from 26 to 500.');
    room.opts = { limit: body.limit, moon: body.moon === 'subtract' ? 'subtract' : 'add', jack: body.jack === true, pass: body.pass === true };
  },
  score(room, me, body) {
    const p = actingFor(room, me, body.id);
    readyToSend(room, p);
    need(Number.isInteger(body.hearts) && body.hearts >= 0 && body.hearts <= HEARTS, 'Tap how many hearts you took.');
    room.pending[p.id] = { hearts: body.hearts, queen: body.queen === true, jack: room.opts.jack && body.jack === true };
    finishHand(room);
  },
  // One tap fills in the hand for everyone.
  moon(room, me, body) {
    const p = actingFor(room, me, body.id), seats = inHand(room);
    readyToSend(room, p);
    need(!room.opts.jack || seats.some(x => x.id === body.jack), 'Pick who took the jack of diamonds.');
    room.pending = Object.fromEntries(seats.map(x => [x.id, { hearts: x === p ? HEARTS : 0, queen: x === p, jack: room.opts.jack && x.id === body.jack }]));
    finishHand(room);
  },
  // The host can score a hand that doesn't add up, such as when someone left partway through.
  force(room, me) {
    hostOnly(room, me);
    need(room.phase === 'play' && everyoneSent(room), 'Wait for everyone first.');
    finishHand(room, true);
  },
};

function view(room, me) {
  const v = sharedView(room, me), entries = lastHand(room)?.entries || {}, scores = v.players.map(p => p.score);
  return {
    ...v, pass: room.phase === 'play' ? passing(room, me) : null, out: OUT[room.phase === 'lobby' ? room.players.length : inHand(room).length] || [],
    counted: sum(Object.values(room.pending).map(e => e.hearts)), problem: room.phase === 'play' ? problem(room) : null, stuck: room.phase === 'play' && everyoneSent(room),
    moon: Object.keys(entries).find(id => isMoon(entries[id])) || null, tiebreak: room.phase === 'play' && room.hands.length > 0 && Math.max(...scores) >= room.opts.limit,
    players: v.players.map(p => ({ ...p, won: room.phase === 'over' && room.winner === p.id })),
  };
}

return { create, join, act, view, HEARTS, QUEEN, JACK, MOON, GameError };
})();
