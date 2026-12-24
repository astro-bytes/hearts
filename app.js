// Hearts' own screens. The connections and common screens are in core.js, and the rules are in game.js.
"use strict";
const APP = {
  key: 'hearts', name: 'Hearts', least: 3, ordered: true, low: true,
  invite: 'Keep score with us on Hearts!',
  lastStep: 'Play with a real deck. After each hand, tap in the hearts you took.',
  describe: o => `Play to ${o.limit}. ${o.pass ? 'Pass 3 cards' : 'No passing'}. ${o.jack ? 'Jack of diamonds is −10. ' : ''}Shoot the moon: ${o.moon === 'add' ? 'everyone else +26' : 'shooter −26'}.`,
};
let helping = null;                       // the player the host is scoring for
const drafts = {};                        // what's been tapped in but not sent, by player
const person = (s, id) => s.players.find(p => p.id === id);
const called = (s, id) => { const p = person(s, id); return p ? nameOf(s, p) : 'Someone'; };
const them = (s, id) => id === s.me ? 'you' : called(s, id);
function button(text, onclick, cls, pressed) {
  const b = el('button', text, cls); b.type = 'button'; b.onclick = onclick;
  if (pressed != null) b.setAttribute('aria-pressed', pressed);
  return b;
}
// A fresh draft for each hand.
function draftFor(s, p) {
  const key = `${s.gameId}/${s.hand}`;
  if (drafts[p.id]?.key !== key) drafts[p.id] = { key, ...blank(s, p) };
  return drafts[p.id];
}
// Redraw a form without losing keyboard focus.
function fill(box, parts) {
  const at = [...box.querySelectorAll('button')].indexOf(document.activeElement);
  box.replaceChildren(...parts.filter(Boolean));
  if (at >= 0) box.querySelectorAll('button')[at]?.focus({ preventScroll: true });
}
const changed = () => { render(); };
const waitingFor = s => s.players.filter(p => p.playing && !p.entry);
function waitingLine(s) {
  const left = waitingFor(s);
  return left.length > 3 ? `Waiting for ${left.length} people.` : `Waiting for ${list(left.map(p => p.name))}.`;
}
function sentCard(s, p, text) {
  const box = el('div', null, 'sent');
  box.append(el('h2', text), el('p', waitingFor(s).length ? waitingLine(s) : 'Everyone is in.'));
  return box;
}

function drawHelper() {
  const s = state, p = person(s, helping);
  $('helperTitle').textContent = p.name;
  drawEntry($('helperForm'), s, p);
  $('helperUndo').hidden = !p.canUndo;
}
$('helperUndo').onclick = () => act('undo', { id: helping });
APP.enterFor = id => { helping = id; drawHelper(); openPanel('helper'); };

function drawPlayers(s) {
  const over = s.phase === 'over', lobby = s.phase === 'lobby', play = s.phase === 'play';
  const shown = over ? [...s.players].sort(byRank) : s.players;
  $('listTitle').textContent = editing ? 'Seating order' : lobby ? `Players (${s.players.length})` : over ? 'Final scores' : 'Scores';
  $('tally').textContent = play && !editing ? `${s.players.filter(p => p.entry).length} of ${s.players.filter(p => p.playing).length} in` : '';
  $('players').className = editing ? 'edit' : shown.length > 8 ? 'many' : '';
  $('players').replaceChildren(...shown.map((p, i) => {
    const li = el('li', null, `p${p.id === s.me ? ' me' : ''}${!editing && (p.won || (play && p.entry)) ? ' done' : ''}`), who = el('div', null, 'who');
    const notes = lobby || editing ? [p.id === s.host && 'Host', p.id === s.dealer && (lobby ? 'Deals first' : 'Deals'), p.noPhone && 'No phone'] : [noteFor(s, p), play && !p.playing && 'Next hand', play && p.id === s.dealer && 'Deals'];
    if (!p.online) notes.push('Offline');
    who.append(el('span', nameOf(s, p), 'n'));
    const note = notes.filter(Boolean).join(', '); if (note) who.append(el('small', note));
    li.append(who);
    if (editing) editButtons(li, s, p, i, shown.length);
    else if (!lobby) {
      li.append(el('b', signedScore(p.score)));
      if (play && p.playing && canActFor(s, p)) { const b = el('button', p.entry ? 'Edit' : 'Score', 'proxy'); b.dataset.enter = p.id; b.setAttribute('aria-label', `Score for ${p.name}`); li.append(b); }
    }
    return li;
  }));
  $('dealerBox').hidden = !editing;
  if (editing) { $('dealer').replaceChildren(...s.players.map(p => { const o = el('option', nameOf(s, p)); o.value = p.id; return o; })); $('dealer').value = s.dealer; }
}
const signedScore = n => n < 0 ? `−${-n}` : `${n}`;
$('dealer').onchange = () => act('dealer', { id: $('dealer').value });
$('undo').onclick = () => act('undo');

// One row per hand, one column per player.
function drawSheet() {
  const s = state, head = el('tr'), rows = [], total = el('tr');
  head.append(el('th', '#'), ...s.players.map(p => { const th = el('th'); th.append(el('span', nameOf(s, p))); return th; }));
  if (s.players.some(p => p.start)) { const tr = el('tr'); tr.append(el('th', ''), ...s.players.map(p => el('td', p.start || ''))); rows.push(tr); }
  s.hands.forEach((h, i) => {
    const tr = el('tr'); tr.append(el('th', i + 1));
    for (const p of s.players) { const td = el('td', h.entries[p.id] ? signedScore(h.points[p.id]) : '–'), more = h.entries[p.id] && markFor(h.entries[p.id]); if (more) td.append(el('small', more)); tr.append(td); }
    rows.push(tr);
  });
  total.className = 'total'; total.append(el('th', '='), ...s.players.map(p => el('td', signedScore(p.score))));
  $('sheetTable').className = 'narrow'; $('sheetTable').replaceChildren(head, ...rows, total);
}
$('openSheet').onclick = () => { drawSheet(); openPanel('sheet'); };
$('openRules').onclick = () => { drawRules(); openPanel('rules'); };

function render() {
  const s = state;
  if (!s) return;
  if (s.host !== s.me || s.phase === 'over') editing = false;
  drawPlayers(s);
  if ($('rules').open) drawRules();
  if ($('sheet').open) drawSheet();
  if ($('helper').open) { const p = person(s, helping); if (s.phase === 'play' && p?.playing && canActFor(s, p)) drawHelper(); else $('helper').close(); }
  if (!drawShell(s, { title: s.phase === 'over' ? 'Final scores' : s.phase === 'tie' ? 'Tied!' : `Hand ${s.hand}`, undo: s.canUndo, sheet: s.hands.length > 0 })) return;
  drawGame(s, person(s, s.me));
}
const blank = s => ({ hearts: null, queen: false, jack: false, moon: false, jackTo: '' });
const byRank = (a, b) => a.score - b.score;
const cardsTaken = e => [e.hearts ? `${e.hearts}♥` : '', e.queen ? 'Q♠' : '', e.jack ? 'J♦' : ''].filter(Boolean).join(' ') || 'Nothing';
const markFor = e => e.hearts === Game.HEARTS && e.queen ? 'Moon' : e.queen ? 'Q♠' : '';
// Once someone has sent their cards, everyone can see them, so a miscount is easy to find.
const noteFor = (s, p) => p.entry ? cardsTaken(p.entry) : s.phase === 'play' && p.gain != null ? `Last hand ${signed(p.gain)}` : '';

// One player's cards for this hand.
function drawEntry(box, s, p) {
  if (p.entry) return fill(box, [sentCard(s, p, cardsTaken(p.entry)), s.problem && s.stuck && el('p', `${s.problem} Whoever miscounted can tap Undo.`, 'warn')]);
  const d = draftFor(s, p), mine = p.id === s.me, you = mine ? 'you' : 'they', parts = [];
  if (d.moon) {
    const card = el('div', null, 'moonCard');
    card.append(el('h2', 'Shot the moon!'), el('p', `${mine ? 'You' : 'They'} took all 13 hearts and the queen of spades. This scores the hand for everyone.`));
    parts.push(card);
    if (s.opts.jack) {
      parts.push(el('p', 'Who took the jack of diamonds?', 'ask'));
      const grid = el('div', null, 'who2');
      for (const x of s.players.filter(x => x.playing)) grid.append(button(nameOf(s, x), () => { d.jackTo = x.id; changed(); }, '', d.jackTo === x.id));
      parts.push(grid);
    }
    const go = button('Yes, score it', () => act('moon', { id: p.id, jack: d.jackTo }), 'gold go'); go.disabled = s.opts.jack && !d.jackTo;
    parts.push(go, button('Go back', () => { d.moon = false; changed(); }, 'link'));
    return fill(box, parts);
  }
  const ask = el('p', `Hearts ${you} took`, 'ask'); if (s.counted) ask.append(el('span', `${Math.max(0, Game.HEARTS - s.counted)} left`));
  const grid = el('div', null, 'count');
  for (let n = 0; n <= Game.HEARTS; n++) { const b = button(n, () => { d.hearts = n; changed(); }, '', d.hearts === n); b.setAttribute('aria-label', plural(n, 'heart')); grid.append(b); }
  const extras = el('div', null, 'row');
  extras.append(button('Queen ♠ +13', () => { d.queen = !d.queen; changed(); }, '', d.queen));
  if (s.opts.jack) extras.append(button('Jack ♦ −10', () => { d.jack = !d.jack; changed(); }, '', d.jack));
  const total = (d.hearts || 0) + (d.queen ? Game.QUEEN : 0) + (d.jack ? Game.JACK : 0);
  const go = button(d.hearts === null ? 'Tap your hearts first' : `Send ${plural(total, 'point').replace('-', '−')}`, () => {
    if (d.hearts === Game.HEARTS && d.queen) { d.moon = true; if (d.jack) d.jackTo = p.id; return changed(); }
    act('score', { id: p.id, hearts: d.hearts, queen: d.queen, jack: d.jack });
  }, 'gold go');
  if (!mine && d.hearts === null) go.textContent = 'Tap their hearts first';
  go.disabled = d.hearts === null;
  fill(box, [ask, grid, extras, go, button(`${mine ? 'I' : 'They'} shot the moon`, () => { d.moon = true; if (d.jack) d.jackTo = p.id; changed(); }, 'link')]);
}

let cheered = null;
function drawGame(s, me) {
  const play = s.phase === 'play', winner = s.players.find(p => p.won), card = $('pass');
  card.hidden = !play || !me.playing || !!me.entry;
  if (!card.hidden) {
    const p = s.pass, words = { left: 'Pass 3 left', right: 'Pass 3 right', across: 'Pass 3 across', keep: 'Keep your cards' };
    $('passTitle').textContent = p ? words[p.dir] + (p.to ? ` to ${called(s, p.to)}` : '') : `${called(s, s.dealer)} deal${s.dealer === s.me ? '' : 's'}`;
    $('passText').textContent = [p?.from && p.from !== p.to ? `You get 3 from ${called(s, p.from)}.` : p?.dir === 'keep' ? 'No passing this hand.' : '', s.tiebreak ? 'Tied for lowest, so play on.' : '', s.hands.length === 0 && s.out.length ? `Take out ${list(s.out)}.` : ''].filter(Boolean).join(' ');
    $('passText').hidden = !$('passText').textContent;
  }
  $('entry').hidden = !play || !me.playing; if (play && me.playing) drawEntry($('entry'), s, me);
  $('sitOut').hidden = !play || me.playing;
  $('force').hidden = !(s.host === s.me && s.stuck && s.problem);
  $('winner').hidden = !winner; if (winner) { $('winnerName').textContent = winner.id === s.me ? 'You win!' : `${winner.name} wins!`; $('winnerText').textContent = `The lowest score, with ${signedScore(winner.score)}.`; }
  // Tell everyone when someone shoots the moon.
  const key = s.moon ? `${s.gameId}/${s.hands.length}` : '';
  if (key && cheered !== null && key !== cheered) { showError(`${s.moon === s.me ? 'You' : called(s, s.moon)} shot the moon!`); navigator.vibrate?.([120, 80, 120]); }
  cheered = key;
}
let forceTap = 0;
$('force').onclick = () => {
  if (Date.now() - forceTap > 3500) { forceTap = Date.now(); return showError('Tap again to score this hand as it is.'); }
  forceTap = 0; $('err').hidden = true; act('force');
};

function drawRules() {
  const s = state, o = s.opts, r = ruleWriter(), n = s.players.length;
  r.title('Scoring');
  r.worth('Each heart', '1'); r.worth('Queen of spades', '13'); if (o.jack) r.worth('Jack of diamonds', '−10');
  r.worth('Shoot the moon', o.moon === 'add' ? 'everyone else +26' : 'you get −26');
  r.para('Shooting the moon means taking all 13 hearts and the queen of spades in one hand.');
  r.title('Each hand');
  r.points([
    s.out.length && ['Deck', `take out ${list(s.out)}, so everyone gets the same number of cards.`],
    ['Deal', 'all the cards.'],
    o.pass && ['Pass', `3 cards: left, then right${n % 2 ? '' : ', then across'}, then a hand with no passing.`],
    ['Lead', `the lowest club goes first${n > 4 ? ` (${n === 5 ? '3♣' : '4♣'})` : ' (2♣)'}.`],
    ['Follow suit', 'if you can. The highest card of the suit led takes the trick and leads next.'],
    ['Hearts', "can't be led until one has been played on another suit."],
    ['First trick', 'no hearts or queen of spades, unless you have nothing else.'],
  ]);
  r.title('Winning');
  r.para(`The game ends when someone reaches ${o.limit}. The lowest score wins. If the lowest is tied, play another hand.`);
  $('rulesBody').replaceChildren(...r.out);
}
$('openSetup').onclick = () => { const o = state.opts; $('limit').value = o.limit; $('moon').value = o.moon; $('jack').checked = o.jack; $('passing').checked = o.pass; openPanel('setup'); };
$('quick').onclick = e => { const b = e.target.closest('button'); if (b) $('limit').value = b.textContent; };
$('setupForm').onsubmit = e => { e.preventDefault(); if (act('setup', { limit: Number($('limit').value), moon: $('moon').value, jack: $('jack').checked, pass: $('passing').checked })) $('setup').close(); };

boot();
