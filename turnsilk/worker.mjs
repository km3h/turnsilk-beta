import {chooseMove} from './opponent.mjs';
import {moveEntry} from './rules.mjs';

self.onmessage = ({data}) => {
  const move = chooseMove(data.state, data.strength);
  self.postMessage(move ? moveEntry(move) : null);
};
