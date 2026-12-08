import {coord, occupant, squaresFor} from './rules.mjs';

const offset = 66, spacing = 92;
const xy = peg => [offset + spacing * (peg % 5), offset + spacing * Math.floor(peg / 5)];
const circle = (peg, radius, cls) => {
  const [x, y] = xy(peg);
  return '<circle cx="'+x+'" cy="'+y+'" r="'+radius+'" class="'+cls+'"/>';
};

function threadLine(pair, cls) {
  const [x1, y1] = xy(pair[0]), [x2, y2] = xy(pair[1]);
  return '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" class="'+cls+'"/>';
}

function frame() {
  const marks = [];
  for (let i = 0; i < 5; i++) {
    const n = offset + i * spacing;
    marks.push('<path class="grid-line" d="M'+offset+' '+n+'H434 M'+n+' '+offset+'V434"/>');
    marks.push('<text x="'+n+'" y="31">'+'ABCDE'[i]+'</text><text x="'+n+'" y="478">'+'ABCDE'[i]+'</text>');
    marks.push('<text x="27" y="'+(n+4)+'">'+(i+1)+'</text><text x="473" y="'+(n+4)+'">'+(i+1)+'</text>');
  }
  for (const x of [17, 483]) for (const y of [17, 483]) {
    marks.push('<g transform="translate('+x+' '+y+')"><circle r="3.5" class="rivet"/><path class="slot" d="m-1.5 1.5 3-3"/></g>');
  }
  return '<rect x="8" y="8" width="484" height="484" rx="3" class="rim"/>'+ marks.join('');
}

function token(peg, side) {
  const [x, y] = xy(peg), north = side === 'north';
  const shell = north ? '<circle r="27"/><circle class="engraving" r="22.5"/>' :
    '<path d="m-11-25 22 0 14 14v22L11 25h-22l-14-14v-22Z"/><path class="engraving" d="m-9-21 18 0 12 12v18L9 21H-9l-12-12V-9Z"/>';
  return '<g class="token '+side+'" transform="translate('+x+' '+y+')"><g class="shell">'+shell+'</g><use x="-19" y="-19" width="38" height="38" href="#spider-'+(north?'round':'kite')+'"/></g>';
}

export function createBoard(host, select) {
  host.innerHTML = '<svg viewBox="0 0 500 500" class="weave" aria-hidden="true"><defs>'+
    '<radialGradient id="north-enamel" cx="33%" cy="22%" r="85%"><stop stop-color="#357578"/><stop offset="1" stop-color="#12383e"/></radialGradient>'+
    '<radialGradient id="south-enamel" cx="33%" cy="22%" r="85%"><stop stop-color="#ffe0aa"/><stop offset="1" stop-color="#d59c62"/></radialGradient>'+
    '</defs>'+frame()+'<g class="silk-layer"></g><g class="peg-layer"></g></svg>';
  const silk = host.querySelector('.silk-layer'), pegs = host.querySelector('.peg-layer');
  const buttons = Array.from({length: 25}, (_, i) => {
    const button = document.createElement('button'), [x, y] = xy(i);
    button.type = 'button';
    button.className = 'peg-hit';
    button.dataset.peg = coord(i);
    button.style.left = x / 5 + '%';
    button.style.top = y / 5 + '%';
    button.tabIndex = i === 1 ? 0 : -1;
    button.addEventListener('click', () => select(i));
    button.addEventListener('focus', () => {
      for (const other of buttons) other.tabIndex = other === button ? 0 : -1;
    });
    button.addEventListener('keydown', event => {
      const [x, y] = [i % 5, Math.floor(i / 5)];
      const target = {ArrowRight: Math.min(4, x+1) + 5*y, ArrowLeft: Math.max(0, x-1) + 5*y,
        ArrowUp: x+5*Math.max(0, y-1), ArrowDown: x+5*Math.min(4, y+1)}[event.key];
      if (target !== undefined) { event.preventDefault(); buttons[target].focus(); }
    });
    host.append(button);
    return button;
  });

  return function draw({state, moves, selected, preview, last, animate, tugging, locked}) {
    const squares = squaresFor(state);
    const destinations = moves.filter(move => move.from === selected);
    const threads = [];
    const connections = Array.from({length: 25}, () => []);
    for (const [square, ends] of squares.entries()) {
      const fresh = Boolean(state.fresh & (1 << square));
      const turned = Boolean(state.turned & (1 << square));
      if (fresh || turned) {
        const stage = fresh ? 'fresh' : 'turned';
        const [a, b] = ends[stage];
        connections[a].push(stage+' thread to '+coord(b));
        connections[b].push(stage+' thread to '+coord(a));
        let cls = 'thread '+stage;
        if (tugging && destinations.some(move => move.square === square)) cls += ' tug-thread';
        if (preview?.square === square) cls += ' before';
        if (animate && last?.square === square && turned) cls += ' rotate';
        threads.push(threadLine(ends[stage], cls));
      } else if (animate && last?.square === square) {
        threads.push(threadLine(ends.turned, 'thread turned snap'));
      }
    }
    if (preview?.stage === 'fresh') {
      threads.push(threadLine(squares[preview.square].turned, 'future'));
      for (const peg of squares[preview.square].turned) threads.push(circle(peg, 13, 'future-peg'));
    }
    silk.innerHTML = threads.join('');
    const dots = [];
    buttons.forEach((button, i) => {
      const side = occupant(state, i);
      const dest = destinations.some(move => move.to === i);
      if (!side) dots.push(circle(i, 6.4, 'socket'), circle(i, 2.5, 'pin'));
      if (i === selected) dots.push(circle(i, 35, 'chosen'));
      if (side) dots.push(token(i, side));
      if (dest) dots.push(circle(i, side ? 32 : 15, preview?.to === i ? 'target landing' : 'target'));
      if ((last?.tug ? last.from : last?.to) === i && selected === null) dots.push(circle(i, 31, 'last-peg'));
      const label = [coord(i), side ? side+' spider' : 'empty', dest ? (tugging ? 'tug this thread' : 'available landing') : '',
        !locked && moves.some(m => m.from === i) ? (tugging ? 'can tug' : 'can move') : '',
        ...connections[i]].filter(Boolean).join(', ');
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', String(selected === i));
      button.classList.toggle('usable', !locked && (dest || moves.some(m => m.from === i)));
    });
    pegs.innerHTML = dots.join('');
  };
}
