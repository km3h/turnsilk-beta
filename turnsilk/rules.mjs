// Pegs run A1..E1, then A2..E2. A square has exactly one thread at a time.
export const coord = peg => 'ABCDE'[peg % 5] + (Math.floor(peg / 5) + 1);
export const other = side => side === 'north' ? 'south' : 'north';
// Row-major starting diagonals: 0 joins the top-right and bottom-left pegs.
export const EQUAL_WEB = '0011' + '0100' + '0010' + '1100';
export const ORIGINAL_WEB = '0101'.repeat(4);

function geometry(layout) {
  const squares = Array.from(layout, (diagonal, i) => {
    const nw = (i % 4) + 5 * Math.floor(i / 4);
    const down = [nw, nw + 6], up = [nw + 1, nw + 5];
    return diagonal === '1' ? {fresh: down, turned: up} : {fresh: up, turned: down};
  });
  const paths = [];
  for (const [square, endpoints] of squares.entries()) {
    for (const [stage, [a, b]] of Object.entries(endpoints)) {
      for (const [from, to] of [[a, b], [b, a]]) {
        paths.push({square, stage, from, to, start: 1 << from, end: 1 << to, bit: 1 << square});
      }
    }
  }
  return {squares, paths};
}
const webs = new Map([EQUAL_WEB, ORIGINAL_WEB].map(layout => [layout, geometry(layout)]));
export function squaresFor(state) {
  return webs.get(state.layout).squares;
}

export function opening(withTugs = true, layout = EQUAL_WEB) {
  if (!webs.has(layout)) throw Error('Unknown starting web');
  return {layout, turn: 'north', us: 2**1 + 2**3 + 2**6 + 2**8,
    them: 2**16 + 2**18 + 2**21 + 2**23, fresh: 0xffff, turned: 0,
    ourTug: withTugs, theirTug: withTugs};
}

export function count(mask) {
  let n = 0;
  for (; mask; mask &= mask - 1) n++;
  return n;
}

export function occupant(state, peg) {
  if (state.us & (1 << peg)) return state.turn;
  if (state.them & (1 << peg)) return other(state.turn);
  return null;
}

export function legalCrossings(state) {
  if (count(state.us) <= 2) return [];
  return webs.get(state.layout).paths.filter(m => state.us & m.start && !(state.us & m.end) && state[m.stage] & m.bit);
}

export function tugsUnlocked(state) {
  return 2 * count(state.fresh) + count(state.turned) <= 28;
}

export function legalMoves(state) {
  const crossings = legalCrossings(state);
  if (!state.ourTug || !tugsUnlocked(state)) return crossings;
  return crossings.concat(crossings.filter(move => move.stage === 'fresh').map(move => ({...move, tug: true})));
}

// Used with moves returned by legalMoves. UI and saved inputs use playMove.
export function afterLegal(state, move) {
  return {layout: state.layout, turn: other(state.turn), us: move.tug ? state.them : state.them & ~move.end,
    them: move.tug ? state.us : (state.us & ~move.start) | move.end, fresh: state.fresh & ~move.bit,
    turned: move.stage === 'fresh' ? state.turned | move.bit : state.turned & ~move.bit,
    ourTug: state.theirTug, theirTug: state.ourTug && !move.tug};
}

// A two-peg entry is always a crossing, including in pre-tug saved matches.
export function moveEntry(move) {
  return move.tug ? [move.from, move.to, 'tug'] : [move.from, move.to];
}

export function findMove(state, from, to, kind) {
  if (kind !== undefined && kind !== 'tug') return null;
  return legalMoves(state).find(m => m.from === from && m.to === to && Boolean(m.tug) === (kind === 'tug'));
}

export function playMove(state, from, to, kind) {
  const move = findMove(state, from, to, kind);
  return move ? afterLegal(state, move) : null;
}

export function outcome(state) {
  if (count(state.us) <= 2) return {winner: other(state.turn), reason: 'capture'};
  if (!legalCrossings(state).length) return {winner: other(state.turn), reason: 'stranded'};
  return null;
}

export function replay(history, layout = EQUAL_WEB) {
  if (!Array.isArray(history) || history.length > 32) throw Error('Invalid match length');
  let state = opening(true, layout);
  for (const entry of history) {
    if (!Array.isArray(entry) || !(entry.length === 2 || (entry.length === 3 && entry[2] === 'tug'))) {
      throw Error('Invalid saved move');
    }
    state = playMove(state, ...entry);
    if (!state) throw Error('Illegal saved move');
  }
  return state;
}
