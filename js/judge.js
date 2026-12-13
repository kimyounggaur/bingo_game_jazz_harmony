// 줄, ii-V-I, 빙고, 승패 판정 (설계 문서 3.6, 6장)
// 판(board)은 코드 id 25개의 배열, 표시(marks)는 true/false 25개의 배열이다.

import { CHORDS } from './theory.js';

// 칸 번호는 0~24, 왼쪽 위에서 오른쪽으로, 위에서 아래로 센다.
// 배열에 적힌 순서가 곧 읽는 방향이다.
export const LINES = [
  [0, 1, 2, 3, 4], [5, 6, 7, 8, 9], [10, 11, 12, 13, 14], [15, 16, 17, 18, 19], [20, 21, 22, 23, 24], // 가로 (왼→오)
  [0, 5, 10, 15, 20], [1, 6, 11, 16, 21], [2, 7, 12, 17, 22], [3, 8, 13, 18, 23], [4, 9, 14, 19, 24], // 세로 (위→아래)
  [0, 6, 12, 18, 24], // 대각선 ↘
  [4, 8, 12, 16, 20], // 대각선 ↙ (위→아래)
];

export const LINE_NAMES = [
  '가로 1행', '가로 2행', '가로 3행', '가로 4행', '가로 5행',
  '세로 1열', '세로 2열', '세로 3열', '세로 4열', '세로 5열',
  '대각선 ↘', '대각선 ↙',
];

const mod12 = (n) => ((n % 12) + 12) % 12;

/**
 * a → b → c 가 ii-V-I 인가. a, b, c는 { root, quality }.
 * 기본형: 뿌리음이 4도씩 올라간다. 대리형(3단계): 뿌리음이 반음씩 내려간다.
 */
export function isTwoFiveOne(a, b, c, allowSub = false) {
  if (!a || !b || !c) return false;
  if (a.quality !== 'm7' || b.quality !== '7' || c.quality !== 'maj7') return false;
  const basic = mod12(b.root - a.root) === 5 && mod12(c.root - b.root) === 5;
  const sub = allowSub && mod12(a.root - b.root) === 1 && mod12(b.root - c.root) === 1;
  return basic || sub;
}

/** 대리형으로만 성립하는가 (기본형이 아닌 경우) */
function isSubForm(a, b) {
  return mod12(a.root - b.root) === 1;
}

/**
 * 줄 안에서 나란히 이어진 ii → V → I 세 칸을 찾는다.
 * @returns {{start: number, cells: number[], chords: string[], key: number, sub: boolean} | null}
 */
export function findProgression(board, line, allowSub = false) {
  for (let start = 0; start <= 2; start += 1) {
    const cells = [line[start], line[start + 1], line[start + 2]];
    const [a, b, c] = cells.map((i) => CHORDS[board[i]]);
    if (isTwoFiveOne(a, b, c, allowSub)) {
      return { start, cells, chords: cells.map((i) => board[i]), key: c.root, sub: isSubForm(a, b) };
    }
  }
  return null;
}

/** 판에 있는 모든 ii-V-I. 심은 것과 우연히 생긴 것을 구분하지 않는다. */
export function allProgressions(board, allowSub = false) {
  const out = [];
  LINES.forEach((line, lineIndex) => {
    const found = findProgression(board, line, allowSub);
    if (found) out.push({ lineIndex, ...found });
  });
  return out;
}

/**
 * 빙고가 될 수 있는 줄 번호들.
 * 1단계: 12줄 전부. 2·3단계: ii-V-I가 들어 있는 줄만.
 */
export function eligibleLines(board, rules) {
  if (!rules.needsProgression) return LINES.map((_, i) => i);
  return allProgressions(board, rules.allowSub).map((p) => p.lineIndex);
}

export function isLineFull(marks, line) {
  return line.every((i) => marks[i]);
}

/**
 * 한쪽의 빙고를 센다 (설계 6.4).
 * @returns {{bingoLines: number[], fullOnlyLines: number[], count: number}}
 *   bingoLines = 빙고로 세는 줄, fullOnlyLines = 5칸은 찼지만 ii-V-I가 없는 "줄만 완성"
 */
export function countBingos(board, marks, rules) {
  const bingoLines = [];
  const fullOnlyLines = [];
  LINES.forEach((line, i) => {
    if (!isLineFull(marks, line)) return;
    if (!rules.needsProgression || findProgression(board, line, rules.allowSub)) bingoLines.push(i);
    else fullOnlyLines.push(i);
  });
  return { bingoLines, fullOnlyLines, count: bingoLines.length };
}

export function countMarks(marks) {
  return marks.reduce((n, m) => n + (m ? 1 : 0), 0);
}

/**
 * 호출 하나가 끝난 뒤 승패를 정한다 (설계 3.6).
 * @returns {{result: 'win'|'lose'|'draw', reason: 'target'|'deck'} | null} 아직 안 끝났으면 null
 */
export function decideOutcome({ myBingos, cpuBingos, myMarked, cpuMarked, target, deckExhausted }) {
  const meDone = myBingos >= target;
  const cpuDone = cpuBingos >= target;
  if (meDone && cpuDone) return { result: 'draw', reason: 'target' };
  if (meDone) return { result: 'win', reason: 'target' };
  if (cpuDone) return { result: 'lose', reason: 'target' };
  if (!deckExhausted) return null;
  if (myBingos !== cpuBingos) return { result: myBingos > cpuBingos ? 'win' : 'lose', reason: 'deck' };
  if (myMarked !== cpuMarked) return { result: myMarked > cpuMarked ? 'win' : 'lose', reason: 'deck' };
  return { result: 'draw', reason: 'deck' };
}
