// 14.1 판정: 줄, ii-V-I, 줄만 완성, 승패
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHORDS } from '../js/theory.js';
import {
  LINES, LINE_NAMES, allProgressions, countBingos, decideOutcome, eligibleLines, findProgression, isTwoFiveOne,
} from '../js/judge.js';
import { MODES } from '../js/modes.js';
import { EXAMPLE_BOARD } from './helpers.js';

const marksOf = (cells) => {
  const m = new Array(25).fill(false);
  for (const c of cells) m[c] = true;
  return m;
};

test('줄은 12개이고 모든 칸이 0~24다', () => {
  assert.equal(LINES.length, 12);
  assert.equal(LINE_NAMES.length, 12);
  for (const line of LINES) {
    assert.equal(line.length, 5);
    assert.equal(new Set(line).size, 5);
    for (const i of line) assert.ok(i >= 0 && i < 25);
  }
});

test('ii-V-I 확인: Dm7 → G7 → Cmaj7, 대리형 Dm7 → D♭7 → Cmaj7', () => {
  const { Dm7, G7, Cmaj7, Db7, Em7, C7, Fmaj7 } = CHORDS;
  assert.equal(isTwoFiveOne(Dm7, G7, Cmaj7), true);
  assert.equal(isTwoFiveOne(Dm7, Db7, Cmaj7), false);
  assert.equal(isTwoFiveOne(Dm7, Db7, Cmaj7, true), true);
  assert.equal(isTwoFiveOne(Em7, G7, Cmaj7, true), false);
  assert.equal(isTwoFiveOne(Dm7, G7, Fmaj7, true), false);
  assert.equal(isTwoFiveOne(Dm7, C7, Cmaj7, true), false);
});

test('3.4 예시 판의 빙고 가능 줄은 가로 1행, 가로 2행, 세로 1열, 세로 5열, 대각선 ↘ 이다', () => {
  const lines = eligibleLines(EXAMPLE_BOARD, MODES[2].rules);
  assert.deepEqual(lines.map((i) => LINE_NAMES[i]), ['가로 1행', '가로 2행', '세로 1열', '세로 5열', '대각선 ↘']);
  const keys = allProgressions(EXAMPLE_BOARD).map((p) => p.key);
  assert.deepEqual(keys, [0, 5, 10, 0, 5]); // C, F, B♭, C, F
});

test('I → V → ii 순서로 놓인 줄은 인정하지 않는다', () => {
  const board = new Array(25).fill('Am7');
  [board[0], board[1], board[2]] = ['Cmaj7', 'G7', 'Dm7'];
  assert.equal(findProgression(board, LINES[0]), null);
  // 세로줄과 대각선도 위에서 아래로만 읽는다
  const col = new Array(25).fill('Am7');
  [col[0], col[5], col[10]] = ['Cmaj7', 'G7', 'Dm7'];
  assert.equal(findProgression(col, LINES[5]), null);
  [col[0], col[5], col[10]] = ['Dm7', 'G7', 'Cmaj7'];
  assert.deepEqual(findProgression(col, LINES[5]).cells, [0, 5, 10]);
  // ↙ 대각선: 오른쪽 위에서 왼쪽 아래로
  const diag = new Array(25).fill('Am7');
  [diag[12], diag[16], diag[20]] = ['Gm7', 'C7', 'Fmaj7'];
  assert.deepEqual(findProgression(diag, LINES[11]).cells, [12, 16, 20]);
  [diag[12], diag[16], diag[20]] = ['Fmaj7', 'C7', 'Gm7'];
  assert.equal(findProgression(diag, LINES[11]), null);
});

test('이어지지 않은 ii, V, I는 인정하지 않는다', () => {
  const board = new Array(25).fill('Am7');
  [board[0], board[2], board[4]] = ['Dm7', 'G7', 'Cmaj7'];
  assert.equal(findProgression(board, LINES[0]), null);
});

test('5칸이 찼지만 ii-V-I가 없는 줄은 "줄만 완성"이다', () => {
  // 예시 판 가로 3행: Cm7 G7 Gm7 E♭maj7 Cmaj7 → 진행 없음
  const marks = marksOf([10, 11, 12, 13, 14]);
  const stage2 = countBingos(EXAMPLE_BOARD, marks, MODES[2].rules);
  assert.deepEqual(stage2.bingoLines, []);
  assert.deepEqual(stage2.fullOnlyLines, [2]);
  assert.equal(stage2.count, 0);
  // 같은 표시를 1단계 규칙으로 보면 빙고다
  assert.equal(countBingos(EXAMPLE_BOARD, marks, MODES[1].rules).count, 1);
  // 가로 1행은 진행이 있으므로 빙고
  const row1 = countBingos(EXAMPLE_BOARD, marksOf([0, 1, 2, 3, 4]), MODES[2].rules);
  assert.deepEqual(row1.bingoLines, [0]);
  // 4칸만 찬 줄은 아무것도 아니다
  assert.equal(countBingos(EXAMPLE_BOARD, marksOf([0, 1, 2, 3]), MODES[2].rules).count, 0);
});

test('승패: 한쪽만 닿으면 그쪽 승, 동시 달성은 무승부', () => {
  const base = { myMarked: 10, cpuMarked: 10, target: 1, deckExhausted: false };
  assert.equal(decideOutcome({ ...base, myBingos: 0, cpuBingos: 0 }), null);
  assert.deepEqual(decideOutcome({ ...base, myBingos: 1, cpuBingos: 0 }), { result: 'win', reason: 'target' });
  assert.deepEqual(decideOutcome({ ...base, myBingos: 0, cpuBingos: 1 }), { result: 'lose', reason: 'target' });
  assert.deepEqual(decideOutcome({ ...base, myBingos: 1, cpuBingos: 2 }), { result: 'draw', reason: 'target' });
  // 목표 2줄: 1줄로는 끝나지 않는다
  assert.equal(decideOutcome({ ...base, target: 2, myBingos: 1, cpuBingos: 0 }), null);
});

test('승패: 덱 소진 때는 빙고 수 → 표시 칸 수 순으로 가린다', () => {
  const base = { target: 3, deckExhausted: true };
  assert.deepEqual(decideOutcome({ ...base, myBingos: 2, cpuBingos: 1, myMarked: 10, cpuMarked: 20 }), { result: 'win', reason: 'deck' });
  assert.deepEqual(decideOutcome({ ...base, myBingos: 1, cpuBingos: 2, myMarked: 20, cpuMarked: 10 }), { result: 'lose', reason: 'deck' });
  assert.deepEqual(decideOutcome({ ...base, myBingos: 1, cpuBingos: 1, myMarked: 18, cpuMarked: 20 }), { result: 'lose', reason: 'deck' });
  assert.deepEqual(decideOutcome({ ...base, myBingos: 1, cpuBingos: 1, myMarked: 21, cpuMarked: 20 }), { result: 'win', reason: 'deck' });
  assert.deepEqual(decideOutcome({ ...base, myBingos: 1, cpuBingos: 1, myMarked: 20, cpuMarked: 20 }), { result: 'draw', reason: 'deck' });
});
