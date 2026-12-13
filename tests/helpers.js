// 테스트 공용 도구
import { createRng } from '../js/rng.js';
import { createBoards } from '../js/board.js';
import { countBingos, countMarks, decideOutcome } from '../js/judge.js';
import { candidateCells, chooseCell, bestCell } from '../js/cpu.js';

/** 설계 문서 3.4의 예시 판 (C, F, B♭ 키) */
export const EXAMPLE_BOARD = [
  'Dm7', 'G7', 'Cmaj7', 'Am7', 'Dm7',
  'Em7', 'Gm7', 'C7', 'Fmaj7', 'G7',
  'Cm7', 'G7', 'Gm7', 'Ebmaj7', 'Cmaj7',
  'F7', 'Am7b5', 'Dm7', 'C7', 'Bm7b5',
  'Bbmaj7', 'C7', 'Cm7', 'Bbmaj7', 'Fmaj7',
];

export const sortedCopy = (list) => list.slice().sort();

/**
 * 두 참가자가 같은 덱으로 겨루는 한 판을 화면 없이 돌린다.
 * 참가자: { hitRate, strategy: 'random' | 'best' }  (설계 부록 A의 가상 플레이어와 같은 방식)
 */
export function simulateDuel({ mode, keys, a, b, target = 1, seed }) {
  const rng = createRng(seed);
  const built = createBoards(mode, keys, rng.fork());
  const sides = [
    { def: a, board: built.my.board, marks: new Array(25).fill(false), rng: rng.fork() },
    { def: b, board: built.cpu.board, marks: new Array(25).fill(false), rng: rng.fork() },
  ];
  const callRng = rng.fork();
  for (let n = 0; n < built.deck.length; n += 1) {
    const card = built.deck[n];
    mode.renderCall(card, callRng, keys);
    for (const s of sides) {
      const cells = candidateCells(s.board, s.marks, card, mode);
      if (cells.length === 0) continue;
      if (s.def.hitRate < 1 && !s.rng.chance(s.def.hitRate)) continue;
      const cell = s.def.strategy === 'best' ? bestCell(cells, s.board, s.marks, mode, s.rng) : s.rng.pick(cells);
      s.marks[cell] = true;
    }
    const [x, y] = sides.map((s) => countBingos(s.board, s.marks, mode.rules).count);
    const ended = decideOutcome({
      myBingos: x,
      cpuBingos: y,
      myMarked: countMarks(sides[0].marks),
      cpuMarked: countMarks(sides[1].marks),
      target,
      deckExhausted: n === built.deck.length - 1,
    });
    if (ended) return { ...ended, atCall: n + 1, aBingos: x, bBingos: y };
  }
  throw new Error('판이 끝나지 않았다');
}

export { chooseCell };
