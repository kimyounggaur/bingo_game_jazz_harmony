// 컴퓨터 상대 (설계 문서 7장)

import { CPU_LEVELS } from './config.js';
import { LINES, eligibleLines } from './judge.js';

/** 호출에 맞고 아직 표시 안 한 칸들 */
export function candidateCells(board, marks, card, mode) {
  const out = [];
  for (let i = 0; i < board.length; i += 1) {
    if (!marks[i] && mode.matches(card, board[i])) out.push(i);
  }
  return out;
}

/**
 * 어려움 수준의 칸 점수: 그 칸을 지나는 "세는 줄"마다 4^(그 줄에 이미 표시된 칸 수)를 더한다.
 * 세는 줄 = 1단계: 12줄 전부 / 2·3단계: ii-V-I가 들어 있는 줄만
 */
export function cellScore(cell, board, marks, mode, countedLines = eligibleLines(board, mode.rules)) {
  let score = 0;
  for (const lineIndex of countedLines) {
    const line = LINES[lineIndex];
    if (!line.includes(cell)) continue;
    let marked = 0;
    for (const i of line) {
      if (marks[i]) marked += 1;
    }
    score += 4 ** marked;
  }
  return score;
}

/** 가장 유리한 칸. 점수가 같으면 무작위. */
export function bestCell(cells, board, marks, mode, rng) {
  const counted = eligibleLines(board, mode.rules);
  let best = [];
  let bestScore = -1;
  for (const cell of cells) {
    const s = cellScore(cell, board, marks, mode, counted);
    if (s > bestScore) {
      bestScore = s;
      best = [cell];
    } else if (s === bestScore) {
      best.push(cell);
    }
  }
  return rng.pick(best);
}

/**
 * 컴퓨터가 이번 호출에 표시할 칸을 고른다.
 * @returns {number|null} 칸 번호. 놓치면 null (쉬움 수준은 25%쯤 놓친다)
 */
export function chooseCell({ level, board, marks, card, mode, rng }) {
  const def = CPU_LEVELS[level];
  if (!def) throw new Error(`모르는 컴퓨터 수준: ${level}`);
  const cells = candidateCells(board, marks, card, mode);
  if (cells.length === 0) return null;
  if (def.hitRate < 1 && !rng.chance(def.hitRate)) return null;
  if (def.strategy === 'best') return bestCell(cells, board, marks, mode, rng);
  return rng.pick(cells);
}
