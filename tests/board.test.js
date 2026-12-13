// 14.1 판 만들기: 1·2·3단계 묶음, 심기, 검증, 보장
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../js/rng.js';
import { MODES } from '../js/modes.js';
import { buildProgressionSet, countById, createBoards, plantBoard, validateBoards } from '../js/board.js';
import { allProgressions } from '../js/judge.js';
import { candidateCells } from '../js/cpu.js';
import { sortedCopy } from './helpers.js';

const SEEDS = 1000;

test('같은 씨앗이면 같은 판이 나온다', () => {
  const a = createBoards(MODES[2], ['C', 'F', 'Bb'], createRng(42));
  const b = createBoards(MODES[2], ['C', 'F', 'Bb'], createRng(42));
  const c = createBoards(MODES[2], ['C', 'F', 'Bb'], createRng(43));
  assert.deepEqual(a.my.board, b.my.board);
  assert.deepEqual(a.deck, b.deck);
  assert.notDeepEqual(a.my.board, c.my.board);
});

for (const keys of [['C'], ['C', 'F']]) {
  test(`1단계 (${keys.join('+')}): 씨앗 ${SEEDS}개로 만든 판이 모두 25칸이고 두 판과 덱의 구성이 같다`, () => {
    const poolSize = keys.length === 1 ? 7 : 11;
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const { my, cpu, deck } = createBoards(MODES[1], keys, createRng(seed));
      assert.equal(my.board.length, 25);
      assert.equal(cpu.board.length, 25);
      assert.deepEqual(sortedCopy(my.board), sortedCopy(deck), `seed ${seed}`);
      assert.deepEqual(sortedCopy(cpu.board), sortedCopy(deck), `seed ${seed}`);
      assert.notDeepEqual(my.board, cpu.board, `seed ${seed}: 배치가 달라야 한다`);
      const counts = countById(my.board);
      assert.equal(counts.size, poolSize, `seed ${seed}: 모든 코드가 한 번 이상`);
      const base = Math.floor(25 / poolSize);
      for (const n of counts.values()) assert.ok(n === base || n === base + 1, `seed ${seed}`);
    }
  });
}

for (const keys of [['C', 'F'], ['C', 'F', 'Bb']]) {
  test(`2단계 (${keys.join('+')}): 씨앗 ${SEEDS}개로 만든 두 판 모두 빙고 가능 줄이 5개 이상이다`, () => {
    let fallbacks = 0;
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const { set, my, cpu, deck } = createBoards(MODES[2], keys, createRng(seed));
      for (const placed of [my, cpu]) {
        assert.ok(allProgressions(placed.board).length >= 5, `seed ${seed}`);
        assert.ok(Math.max(...countById(placed.board).values()) <= 5, `seed ${seed}: 중복 한도`);
        assert.deepEqual(sortedCopy(placed.board), sortedCopy(deck), `seed ${seed}`);
        assert.equal(placed.planted.length, 5);
        if (placed.fallback) fallbacks += 1;
      }
      assert.notDeepEqual(my.board, cpu.board);
      assert.equal(set.triples.length, 5);
      assert.equal(set.decoys.length, 5);
      assert.equal(set.others.length, 5);
    }
    assert.ok(fallbacks <= SEEDS * 0.02, `안전 배치는 드물어야 한다 (${fallbacks}번)`);
  });
}

test('2단계 묶음: 키를 돌아가며 배정한다 (3키 2·2·1, 2키 3·2)', () => {
  for (let seed = 1; seed <= 200; seed += 1) {
    const three = countById(buildProgressionSet(['C', 'F', 'Bb'], createRng(seed)).triples.map((t) => t.key));
    assert.deepEqual(sortedCopy([...three.values()]), [1, 2, 2]);
    const two = countById(buildProgressionSet(['C', 'F'], createRng(seed)).triples.map((t) => t.key));
    assert.deepEqual(sortedCopy([...two.values()]), [2, 3]);
  }
});

test('2단계 묶음: 기타 칸에는 ii·V·I 역할이 없는 코드만 들어간다', () => {
  const allowed = new Set(['Em7', 'Am7', 'Bm7b5', 'Em7b5', 'Ebmaj7', 'Am7b5']);
  for (let seed = 1; seed <= 200; seed += 1) {
    const set = buildProgressionSet(['C', 'F', 'Bb'], createRng(seed));
    for (const id of set.others) assert.ok(allowed.has(id), id);
    assert.equal(new Set(set.others).size, 5);
  }
});

test('심기: 심은 세 칸은 읽는 방향대로 ii, V, I 다', () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const rng = createRng(seed);
    const set = buildProgressionSet(['C', 'F', 'Bb'], rng);
    const placed = plantBoard(set, rng);
    const found = allProgressions(placed.board);
    for (const p of placed.planted) {
      const hit = found.find((f) => f.lineIndex === p.lineIndex);
      assert.ok(hit, `seed ${seed}: 줄 ${p.lineIndex}`);
      assert.deepEqual(hit.cells, p.cells);
    }
  }
});

test(`3단계: 씨앗 ${SEEDS}개 모두 기능 묶음 단위로 구성이 같고 빙고 가능 줄이 5개 이상이다`, () => {
  const mode = MODES[3];
  const subs = new Set(['Db7', 'Gb7', 'B7']);
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const keys = seed % 2 ? ['C', 'F', 'Bb'] : ['C', 'F'];
    const { my, cpu, deck } = createBoards(mode, keys, createRng(seed));
    for (const placed of [my, cpu]) {
      assert.deepEqual(sortedCopy(placed.board.map((id) => mode.cardOf(id))), sortedCopy(deck), `seed ${seed}`);
      assert.ok(allProgressions(placed.board, true).length >= 5, `seed ${seed}`);
      const subCount = placed.board.filter((id) => subs.has(id)).length;
      assert.ok(subCount >= 1, `seed ${seed}: 대리 코드 칸이 하나 이상`);
      assert.equal(subCount, placed.subCells.length);
    }
    // 덱에는 대리 코드가 카드로 들어가지 않는다 (기능 묶음의 대표는 V)
    for (const card of deck) assert.equal(subs.has(card), false);
  }
});

test('검증이 문제를 잡아낸다', () => {
  const mode = MODES[2];
  const good = createBoards(mode, ['C', 'F', 'Bb'], createRng(7));
  assert.deepEqual(validateBoards(good, mode), []);
  const same = { ...good, cpu: good.my };
  assert.ok(validateBoards(same, mode).some((p) => p.includes('배치가 같다')));
  const broken = { ...good, my: { ...good.my, board: good.my.board.map(() => 'Am7') } };
  const problems = validateBoards(broken, mode);
  assert.ok(problems.some((p) => p.includes('5칸을 넘는다')));
  assert.ok(problems.some((p) => p.includes('빙고 가능 줄')));
  assert.ok(problems.some((p) => p.includes('구성이 다르다')));
});

test('키가 모자라면 판을 만들지 않는다', () => {
  assert.throws(() => createBoards(MODES[2], ['C'], createRng(1)));
});

test('보장: 어떤 순서로 놓치더라도 호출된 카드에 맞는 미표시 칸이 항상 하나 이상 있다', () => {
  for (const stage of [1, 2, 3]) {
    const mode = MODES[stage];
    const keys = stage === 1 ? ['C', 'F'] : ['C', 'F', 'Bb'];
    for (let seed = 1; seed <= 300; seed += 1) {
      const rng = createRng(seed * 31 + stage);
      const { my, deck } = createBoards(mode, keys, rng);
      const marks = new Array(25).fill(false);
      const missRate = (seed % 10) / 10; // 0% ~ 90%를 놓친다
      for (const card of deck) {
        const cells = candidateCells(my.board, marks, card, mode);
        assert.ok(cells.length >= 1, `${stage}단계 seed ${seed}: ${card}`);
        if (!rng.chance(missRate)) marks[rng.pick(cells)] = true;
      }
    }
  }
});
