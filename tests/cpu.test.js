// 14.1 컴퓨터 상대: 적중률과 수준 차이
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../js/rng.js';
import { MODES } from '../js/modes.js';
import { createBoards } from '../js/board.js';
import { bestCell, candidateCells, cellScore, chooseCell } from '../js/cpu.js';
import { simulateDuel } from './helpers.js';

test('쉬움 수준은 호출 10,000번 가운데 약 75%를 맞힌다', () => {
  const mode = MODES[1];
  const rng = createRng(2026);
  let hits = 0;
  let calls = 0;
  while (calls < 10000) {
    const { cpu, deck } = createBoards(mode, ['C', 'F'], rng.fork());
    const marks = new Array(25).fill(false);
    for (const card of deck) {
      const cell = chooseCell({ level: 'easy', board: cpu.board, marks, card, mode, rng });
      calls += 1;
      if (cell !== null) {
        hits += 1;
        marks[cell] = true;
      }
    }
  }
  const rate = hits / calls;
  assert.ok(rate > 0.73 && rate < 0.77, `적중률 ${rate}`);
});

test('보통과 어려움 수준은 맞는 칸이 있으면 반드시 표시한다', () => {
  for (const level of ['normal', 'hard']) {
    for (const stage of [1, 2, 3]) {
      const mode = MODES[stage];
      const rng = createRng(stage * 100 + level.length);
      const { cpu, deck } = createBoards(mode, ['C', 'F'], rng.fork());
      const marks = new Array(25).fill(false);
      for (const card of deck) {
        const cell = chooseCell({ level, board: cpu.board, marks, card, mode, rng });
        assert.notEqual(cell, null);
        assert.equal(marks[cell], false);
        assert.ok(mode.matches(card, cpu.board[cell]));
        marks[cell] = true;
      }
      assert.ok(marks.every(Boolean), '25번 호출이면 25칸이 모두 찬다');
    }
  }
});

test('칸 점수: 줄에 이미 표시된 칸이 많을수록 높다', () => {
  const mode = MODES[1];
  const board = new Array(25).fill('Dm7');
  const none = new Array(25).fill(false);
  // 빈 판: 가운데 칸(4줄) > 모서리(3줄) > 변(2줄)
  assert.equal(cellScore(12, board, none, mode), 4);
  assert.equal(cellScore(0, board, none, mode), 3);
  assert.equal(cellScore(1, board, none, mode), 2);
  // 가로 1행에 3칸이 찼으면 남은 칸의 점수가 크게 오른다
  const marks = none.slice();
  marks[0] = marks[1] = marks[2] = true;
  assert.equal(cellScore(3, board, marks, mode), 4 ** 3 + 1); // 가로 1행(3칸 표시) + 세로 4열
  assert.equal(bestCell([3, 12, 23], board, marks, mode, createRng(1)), 3);
});

test('어려움 수준은 2단계에서 ii-V-I 줄만 센다', () => {
  const mode = MODES[2];
  const { cpu } = createBoards(mode, ['C', 'F', 'Bb'], createRng(5));
  const marks = new Array(25).fill(false);
  const planted = new Set(cpu.planted.map((p) => p.lineIndex));
  assert.equal(planted.size, 5);
  for (let cell = 0; cell < 25; cell += 1) {
    assert.ok(cellScore(cell, cpu.board, marks, mode) <= 4);
  }
});

test('어려움 수준이 보통 수준을 뚜렷하게 이긴다', () => {
  for (const stage of [1, 2]) {
    const mode = MODES[stage];
    const keys = stage === 1 ? ['C', 'F'] : ['C', 'F', 'Bb'];
    let hard = 0;
    let normal = 0;
    const games = 1500;
    for (let seed = 1; seed <= games; seed += 1) {
      const r = simulateDuel({
        mode, keys, seed, target: 1,
        a: { hitRate: 1, strategy: 'best' },
        b: { hitRate: 1, strategy: 'random' },
      });
      if (r.result === 'win') hard += 1;
      else if (r.result === 'lose') normal += 1;
    }
    assert.ok(hard > normal * 1.5, `${stage}단계: 어려움 ${hard}승, 보통 ${normal}승 (${games}판)`);
  }
});

test('후보 칸은 표시 안 한 칸만 돌려준다', () => {
  const mode = MODES[1];
  const board = ['Dm7', 'G7', 'Dm7', ...new Array(22).fill('Cmaj7')];
  const marks = new Array(25).fill(false);
  assert.deepEqual(candidateCells(board, marks, 'Dm7', mode), [0, 2]);
  marks[0] = true;
  assert.deepEqual(candidateCells(board, marks, 'Dm7', mode), [2]);
  marks[2] = true;
  assert.equal(chooseCell({ level: 'hard', board, marks, card: 'Dm7', mode, rng: createRng(1) }), null);
});
