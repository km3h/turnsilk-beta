import {ORIGINAL_WEB, afterLegal, coord, count, findMove, legalMoves, moveEntry, occupant, opening, other, outcome, replay, squaresFor, tugsUnlocked} from './rules.mjs';
import {chooseMove} from './opponent.mjs';
import {createBoard} from './board.mjs';

const $ = id => document.getElementById(id);
const names = {north: 'North', south: 'South'};
const prefix = 'turnsilk:v1:';
function read(slot) {
  try { return JSON.parse(localStorage.getItem(prefix + slot)); } catch { return null; }
}
function write(slot, data) {
  try { localStorage.setItem(prefix + slot, JSON.stringify(data)); } catch { /* Storage is optional. */ }
}
const preferences = read('preferences');
let mode = preferences?.mode === 'local' ? 'local' : 'computer';
let strength = preferences?.strength === 'expert' ? 'expert' : 'casual';
let confirmMoves = preferences?.confirmMoves === true;
let northSeat, history, state;
let selected = null, preview = null, message = '', timer, worker, revision = 0;
let tugging = false;
const draw = createBoard($('board'), selectPeg);

function loadMatch() {
  const saved = read(mode);
  try {
    if (![1, 2].includes(saved?.northSeat)) throw Error('Unknown seat');
    // Before layout IDs every recorded crossing was played on the original web.
    const layout = saved.layout === undefined && saved.moves?.length ? ORIGINAL_WEB : saved.layout;
    state = replay(saved.moves, layout);
    northSeat = saved.northSeat;
    history = saved.moves;
  } catch {
    northSeat = 1;
    state = opening();
    history = [];
  }
}
function save() { write(mode, {northSeat, layout: state.layout, moves: history}); }
function savePreferences() { write('preferences', {mode, strength, confirmMoves}); }
function role(side) {
  const number = side === 'north' ? northSeat : 3 - northSeat;
  return mode === 'local' ? 'Player '+number : number === 1 ? 'You' : 'Computer';
}
function computerTurn() { return role(state.turn) === 'Computer' && !outcome(state); }
function cancelComputer() {
  revision++;
  clearTimeout(timer);
  worker?.terminate();
  worker = null;
}
function scheduleComputer() {
  cancelComputer();
  if (!computerTurn()) return;
  const ticket = revision;
  const accept = pair => {
    if (ticket === revision && computerTurn() && pair) commit(...pair);
  };
  timer = setTimeout(() => {
    if (ticket !== revision) return;
    const fallback = () => {
      if (ticket !== revision) return;
      worker?.terminate();
      worker = null;
      const move = chooseMove(state, strength);
      if (move) accept(moveEntry(move));
    };
    try {
      worker = new Worker(new URL('./worker.mjs', import.meta.url), {type: 'module'});
      worker.onmessage = event => accept(event.data);
      worker.onerror = event => { event.preventDefault(); fallback(); };
      worker.postMessage({state, strength});
    } catch { fallback(); }
  }, 370);
}
function clearChoice() { selected = null; preview = null; message = ''; tugging = false; }
function commit(from, to, kind) {
  const move = findMove(state, from, to, kind);
  if (!move) return;
  history.push(moveEntry(move));
  state = afterLegal(state, move);
  clearChoice();
  save();
  render(true);
  scheduleComputer();
}
function selectPeg(peg) {
  if (outcome(state) || computerTurn()) return;
  const moves = legalMoves(state).filter(move => Boolean(move.tug) === tugging);
  const landing = moves.find(m => m.from === selected && m.to === peg);
  if (landing && (!confirmMoves || preview?.to === peg)) {
    commit(...moveEntry(landing));
    return;
  }
  preview = landing ?? null;
  message = '';
  if (selected === peg) selected = null;
  else if (occupant(state, peg) === state.turn) {
    selected = peg;
    if (!moves.some(m => m.from === peg)) message = coord(peg)+(tugging ? ' has no fresh thread to tug.' : ' has no crossing.')+' Choose another spider.';
  } else if (!preview) {
    message = selected === null ? 'Choose a '+names[state.turn]+' spider first.' :
      (tugging ? 'Choose the highlighted end of a fresh thread.' : 'No crossing from '+coord(selected)+' to '+coord(peg)+'. Choose a highlighted peg.');
  }
  render();
}

function threadEffect(position, move) {
  if (move.stage === 'turned') return 'Thread removed.';
  const endpoints = squaresFor(position)[move.square].turned.map(coord);
  return 'Thread now connects '+endpoints.join(' and ')+'.';
}

function record() {
  let pos = opening(true, state.layout), last = null;
  const entries = [];
  for (const entry of history) {
    last = findMove(pos, ...entry);
    const {from, to, tug} = last;
    const captured = !tug && Boolean(pos.them & last.end);
    const effect = (captured ? 'Capture. ' : '') + threadEffect(pos, last);
    const action = tug ? 'Tug '+coord(from)+'–'+coord(to) : coord(from)+' → '+coord(to);
    entries.push('<li><small>'+String(entries.length+1).padStart(2,'0')+'</small><i aria-label="'+names[pos.turn]+'" class="move-side '+pos.turn+'"></i><span>'+action+'</span><span class="effect">'+effect+'</span></li>');
    pos = afterLegal(pos, last);
  }
  const html = entries.join('');
  if ($('history').innerHTML !== html) {
    $('history').innerHTML = html;
    $('record-scroll').scrollTop = $('record-scroll').scrollHeight;
  }
  $('empty-history').hidden = Boolean(history.length);
  $('record-count').textContent = history.length ? history.length+' '+(history.length === 1 ? 'turn' : 'turns') : '';
  return last;
}

function undoLength() {
  if (!history.length) return 0;
  if (mode === 'local') return 1;
  const lastSide = history.length % 2 === 1 ? 'north' : 'south';
  if (role(lastSide) === 'You') return 1;
  return history.length > 1 ? 2 : 0;
}

function render(animate = false) {
  const result = outcome(state), active = names[state.turn], bot = computerTurn();
  const last = record();
  const moves = legalMoves(state);
  const unlocked = tugsUnlocked(state);
  const title = result ? names[result.winner]+' wins' : active+' to move';
  $('turn-title').textContent = title;
  $('turn-light').className = result?.winner ?? state.turn;
  $('turn-count').textContent = result ? 'Final · '+history.length+' turns' : 'Turn '+String(history.length+1).padStart(2,'0');
  $('solo').setAttribute('aria-pressed', String(mode === 'computer'));
  $('local').setAttribute('aria-pressed', String(mode === 'local'));
  $('strength-row').hidden = mode === 'local';
  $('strength').value = strength;
  $('confirm-moves').checked = confirmMoves;
  $('original-web').hidden = state.layout !== ORIGINAL_WEB;
  for (const side of ['north','south']) {
    $(side+'-role').textContent = role(side);
    const hasTug = side === state.turn ? state.ourTug : state.theirTug;
    $(side+'-tug').textContent = !hasTug ? 'Tug spent' : unlocked ? 'Tug ready' : 'Tug on turn 5';
    const captures = 4 - count(side === state.turn ? state.them : state.us);
    const score = $(side+'-score');
    score.setAttribute('aria-label', captures+' of 2 captures');
    score.innerHTML = '<span class="capture-dots" aria-hidden="true"><i class="'+(captures >= 1 ? 'won' : '')+'"></i><i class="'+(captures >= 2 ? 'won' : '')+'"></i></span><small>Captures</small>';
  }
  let prompt;
  if (result) prompt = title+' · '+(result.reason === 'capture' ? 'Two rival spiders captured.' : names[state.turn]+' has no legal crossing.');
  else if (bot) prompt = 'The computer is choosing a move for '+active+'.';
  else if (message) prompt = message;
  else if (preview) {
    const effect = preview.tug ? 'Stay on '+coord(preview.from) :
      ((state.them & preview.end) ? 'Capture on ' : 'Land on ')+coord(preview.to);
    prompt = effect+'. '+(preview.stage === 'turned' ? 'This thread will disappear.' :
      'The thread will join '+squaresFor(state)[preview.square].turned.map(coord).join(' and ')+'.');
  } else if (tugging) prompt = selected === null ? 'Choose a spider to tug a fresh thread.' :
    'Choose a highlighted thread end. Your spider stays on '+coord(selected)+'.';
  else if (selected !== null) prompt = coord(selected)+' selected. Choose a highlighted landing.';
  else {
    const whose = role(state.turn) === 'You' ? 'Your turn' : role(state.turn)+'’s turn';
    prompt = whose+' · Select a '+active+' spider.';
    if (last?.tug) {
      prompt = names[other(state.turn)]+' tugged '+coord(last.from)+'–'+coord(last.to)+'. '+prompt;
    } else if (last && mode === 'computer' && role(other(state.turn)) === 'Computer') {
      prompt = 'Computer crossed '+coord(last.from)+' → '+coord(last.to)+'. '+prompt;
    }
  }
  const openingExchange = history.length === 1 || (history.length === 2 && mode === 'computer');
  if (openingExchange && selected === null && !message && !result) {
    // Keep the human's first crossing visible through the quick computer reply.
    const crossedByNorth = history.length === 1 || northSeat === 1;
    const crossing = crossedByNorth ? findMove(opening(true, state.layout), ...history[0]) : last;
    const mover = role(crossedByNorth ? 'north' : 'south');
    const spider = mover === 'You' ? 'Your spider' : mover === 'Computer' ? 'The computer’s spider' : 'North’s spider';
    const next = bot ? prompt : (role(state.turn) === 'You' ? 'Your turn.' : active+' to move.');
    prompt = spider+' landed on '+coord(crossing.to)+'. '+threadEffect(state, crossing)+' '+next;
  }
  if ($('feedback').textContent !== prompt) $('feedback').textContent = prompt;
  $('tug').hidden = Boolean(result) || bot || !moves.some(move => move.tug);
  $('tug').setAttribute('aria-pressed', String(tugging));
  $('tug').textContent = tugging ? 'Cancel tug' : 'Use tug';
  $('commit').hidden = !preview;
  $('commit').textContent = preview?.tug ? 'Tug thread' : 'Cross thread';
  $('rematch').hidden = !result;
  $('share-feedback').hidden = !result;
  $('undo').disabled = undoLength() === 0;
  $('restart').disabled = !history.length && state.layout !== ORIGINAL_WEB;
  draw({state, moves: moves.filter(move => Boolean(move.tug) === tugging),
    selected, preview, last, animate, tugging, locked: Boolean(result) || bot});
}
function switchMode(next) {
  if (mode === next) return;
  cancelComputer(); mode = next; clearChoice(); savePreferences(); loadMatch(); render(); scheduleComputer();
}
$('solo').onclick = () => switchMode('computer');
$('local').onclick = () => switchMode('local');
$('tug').onclick = () => {
  tugging = !tugging;
  preview = null;
  message = '';
  if (tugging && !legalMoves(state).some(move => move.tug && move.from === selected)) selected = null;
  render();
};
$('confirm-moves').onchange = event => {
  confirmMoves = event.target.checked;
  clearChoice();
  savePreferences();
  render();
};
$('strength').onchange = event => {
  strength = event.target.value; savePreferences(); render(); scheduleComputer();
};
$('undo').onclick = () => {
  const remove = undoLength();
  if (!remove) return;
  cancelComputer();
  history = history.slice(0, -remove);
  state = replay(history, state.layout);
  clearChoice(); save(); render(); scheduleComputer();
};
function fresh(exchange) {
  cancelComputer();
  if (exchange) northSeat = 3 - northSeat;
  history = []; state = opening(); clearChoice(); save(); render(); scheduleComputer();
}
$('rematch').onclick = () => fresh(true);
$('share-feedback').onclick = () => {
  if (!outcome(state)) return;
  $('surprise').value = '';
  $('share-status').textContent = '';
  $('share-text').hidden = true;
  $('send-feedback').hidden = typeof navigator.share !== 'function';
  $('match-feedback').showModal();
};

function feedbackText() {
  const result = outcome(state);
  const note = $('surprise').value.trim();
  const moves = history.map(([from, to, kind]) => (kind ? 'Tug ' : '')+coord(from)+'–'+coord(to));
  const ending = result.reason === 'capture' ? 'two captures' : 'stranding';
  return [
    'Turnsilk beta feedback',
    names[result.winner]+' won by '+ending+' in '+history.length+' turns.',
    'North · '+role('north')+' | South · '+role('south'),
    'Starting web · '+state.layout,
    ...(note ? ['', 'Which move surprised you?', note] : []),
    '',
    'Move record (North first)',
    ...moves.map((move, i) => (i+1)+'. '+move)
  ].join('\n');
}

async function copyFeedback(text) {
  const field = $('share-text');
  field.hidden = true;
  try {
    await navigator.clipboard.writeText(text);
    $('share-status').textContent = 'Feedback and move record copied.';
  } catch {
    field.value = text;
    field.hidden = false;
    $('share-status').textContent = 'Copy the feedback and move record below.';
    field.focus();
    field.select();
  }
}

$('copy-feedback').onclick = () => copyFeedback(feedbackText());
$('surprise').oninput = () => {
  $('share-status').textContent = '';
  $('share-text').hidden = true;
};
$('send-feedback').onclick = async () => {
  const text = feedbackText();
  try {
    await navigator.share({title: 'Turnsilk beta feedback', text});
    $('share-status').textContent = 'Feedback shared.';
  } catch (error) {
    if (error.name !== 'AbortError') await copyFeedback(text);
  }
};
$('restart').onclick = () => {
  cancelComputer();
  const dialog = $('reset-dialog');
  dialog.returnValue = '';
  dialog.showModal();
};
$('reset-dialog').onclose = () => {
  if ($('reset-dialog').returnValue === 'restart') fresh(false);
  else scheduleComputer();
};
$('commit').onclick = () => {
  if (!preview) return;
  const focusPeg = preview.tug ? preview.from : preview.to;
  commit(...moveEntry(preview));
  if (outcome(state)) $('rematch').focus();
  else $('board').querySelector('[data-peg="'+coord(focusPeg)+'"]').focus({preventScroll:true});
};
$('help').onclick = () => $('rules').showModal();
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !document.querySelector('dialog[open]') && (selected !== null || tugging)) {
    clearChoice(); render();
  }
});
window.addEventListener('pagehide', cancelComputer);
window.addEventListener('pageshow', event => { if (event.persisted) scheduleComputer(); });
loadMatch(); render(); scheduleComputer();
