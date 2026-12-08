import {afterLegal, coord, count, legalCrossings, legalMoves, opening} from './rules.mjs';

const expertStart = Object.entries(opening());
// Eight equally likely slots reproduce the tested opening mix in one draw.
const expertOpenings = [
  'B1-A2', 'B1-A2', 'B1-A2', 'B2-C1',
  'D2-C1', 'D1-E2', 'D1-E2', 'D1-E2'
];

function ordered(state, moves) {
  const captures = move => Number(!move.tug && Boolean(state.them & move.end));
  return moves.sort((a, b) => captures(b) - captures(a));
}

// Each move uses one crossing. Finite minimax needs no cycle or draw policy.
function canWin(state, memo) {
  if (count(state.us) <= 2) return false;
  // Both packed keys fit exactly in a Number. Rights matter even on identical webs.
  const web = state.fresh + 65536 * state.turned + 2**32 * Number(state.ourTug) + 2**33 * Number(state.theirTug);
  const pieces = state.us + 2**25 * state.them;
  let positions = memo.get(web);
  if (!positions) { positions = new Map(); memo.set(web, positions); }
  if (positions.has(pieces)) return positions.get(pieces);
  const wins = ordered(state, legalMoves(state)).some(move => !canWin(afterLegal(state, move), memo));
  positions.set(pieces, wins);
  return wins;
}

function evaluate(state, remaining) {
  if (!remaining) {
    const crossings = legalCrossings(state);
    if (!crossings.length) return -1000;
    const rival = {...state, us: state.them, them: state.us};
    return 12 * (count(state.us) - count(state.them)) + crossings.length - legalCrossings(rival).length;
  }
  const moves = legalMoves(state);
  if (!moves.length) return -1000 - remaining;
  return Math.max(...moves.map(move => -evaluate(afterLegal(state, move), remaining - 1)));
}

export function chooseMove(state, strength = 'casual', random = Math.random) {
  const moves = legalMoves(state);
  if (!moves.length) return null;
  const pick = list => list[Math.floor(random() * list.length)];
  if (strength === 'expert' && expertStart.every(([key, value]) => state[key] === value)) {
    const openingMove = pick(expertOpenings);
    return moves.find(move => coord(move.from) + '-' + coord(move.to) === openingMove);
  }
  const finishing = moves.filter(move => !legalCrossings(afterLegal(state, move)).length);
  if (finishing.length) return pick(finishing);
  if (strength === 'expert') {
    const memo = new Map();
    const wins = moves.filter(move => !canWin(afterLegal(state, move), memo));
    if (wins.length) return pick(wins);
  }
  const scores = moves.map(move => -evaluate(afterLegal(state, move), strength === 'expert' ? 3 : 2));
  const best = Math.max(...scores);
  return pick(moves.filter((_, i) => scores[i] >= best - (strength === 'casual' ? 2 : 0)));
}
