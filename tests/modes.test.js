// 14.1 3단계: 기능 묶음, 호출 변형, 대리형 진행
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../js/rng.js';
import { MODES, answerLabels, modeOf } from '../js/modes.js';
import { countBingos } from '../js/judge.js';

const KEYS3 = ['C', 'F', 'Bb'];

test('단계 정의: 세 단계가 같은 모양이다', () => {
  for (const stage of [1, 2, 3]) {
    const mode = modeOf(stage);
    assert.equal(mode.stage, stage);
    for (const key of ['buildSet', 'placeBoard', 'cardOf', 'renderCall', 'matches', 'isBingoLine', 'hints']) {
      assert.equal(typeof mode[key], 'function', `${stage}단계 ${key}`);
    }
    assert.ok(mode.keyOptions.some((opt) => opt.join() === mode.defaultKeys.join()));
  }
  assert.throws(() => modeOf(4));
});

test('1·2단계: 같은 이름의 칸만 맞다', () => {
  for (const stage of [1, 2]) {
    const mode = MODES[stage];
    assert.equal(mode.matches('G7', 'G7'), true);
    assert.equal(mode.matches('G7', 'Db7'), false);
    assert.equal(mode.matches('G7', 'Gm7'), false);
    const sound = mode.renderCall('G7', createRng(1), KEYS3);
    assert.equal(sound.label, 'G7');
    assert.equal(sound.kind, 'base');
  }
});

test('3단계: G7 카드는 G7 칸과 D♭7 칸에 모두 맞다', () => {
  const mode = MODES[3];
  assert.equal(mode.matches('G7', 'G7'), true);
  assert.equal(mode.matches('G7', 'Db7'), true);
  assert.equal(mode.matches('G7', 'Gb7'), false);
  assert.equal(mode.matches('C7', 'Gb7'), true);
  assert.equal(mode.matches('F7', 'B7'), true);
  assert.equal(mode.matches('Dm7', 'Db7'), false);
  assert.equal(mode.cardOf('Db7'), 'G7');
  assert.equal(mode.cardOf('Dm7'), 'Dm7');
  assert.deepEqual(answerLabels(mode, 'G7'), ['G7', 'D♭7']);
  assert.deepEqual(answerLabels(mode, 'Dm7'), ['Dm7']);
  assert.deepEqual(answerLabels(MODES[2], 'G7'), ['G7']);
});

test('3단계 호출: G7 카드는 G7, 텐션, D♭7 소리로 들리고 비율이 설계와 비슷하다', () => {
  const mode = MODES[3];
  const rng = createRng(99);
  const seen = new Map();
  const kinds = { base: 0, tension: 0, sub: 0 };
  const n = 6000;
  for (let i = 0; i < n; i += 1) {
    const sound = mode.renderCall('G7', rng, KEYS3);
    assert.equal(sound.card, 'G7');
    seen.set(sound.label, (seen.get(sound.label) || 0) + 1);
    kinds[sound.kind] += 1;
  }
  assert.deepEqual([...seen.keys()].sort(), ['D♭7', 'G13', 'G7', 'G7(♭9)', 'G9'].sort());
  assert.ok(Math.abs(kinds.base / n - 0.4) < 0.03);
  assert.ok(Math.abs(kinds.tension / n - 0.3) < 0.03);
  assert.ok(Math.abs(kinds.sub / n - 0.3) < 0.03);
});

test('3단계 호출: ii는 m7·m9, I는 maj7·maj9·6/9, 역할 없는 코드는 그대로', () => {
  const mode = MODES[3];
  const rng = createRng(7);
  const labels = (card) => {
    const set = new Set();
    for (let i = 0; i < 400; i += 1) set.add(mode.renderCall(card, rng, KEYS3).label);
    return [...set].sort();
  };
  assert.deepEqual(labels('Dm7'), ['Dm7', 'Dm9']);
  assert.deepEqual(labels('Cmaj7'), ['C6/9', 'Cmaj7', 'Cmaj9'].sort());
  assert.deepEqual(labels('Em7'), ['Em7']);
  assert.deepEqual(labels('Am7b5'), ['Am7♭5']);
});

test('3단계 호출의 "텐션 빼고 듣기"는 기본 코드 소리다', () => {
  const mode = MODES[3];
  const rng = createRng(3);
  for (let i = 0; i < 300; i += 1) {
    const sound = mode.renderCall('G7', rng, KEYS3);
    assert.equal(sound.baseMidi.length, 4);
    if (sound.kind === 'tension') {
      assert.deepEqual(sound.baseMidi, [55, 59, 62, 65]);
      assert.ok(sound.midi.length >= 4);
    }
    if (sound.kind === 'sub') {
      assert.deepEqual(sound.midi, [49, 53, 56, 59]); // D♭3 F3 A♭3 C♭4
    }
  }
});

test('대리형 진행 Dm7 → D♭7 → Cmaj7 은 3단계에서만 빙고다', () => {
  const board = new Array(25).fill('Am7');
  [board[0], board[1], board[2]] = ['Dm7', 'Db7', 'Cmaj7'];
  const marks = new Array(25).fill(false);
  for (let i = 0; i < 5; i += 1) marks[i] = true;
  assert.equal(countBingos(board, marks, MODES[3].rules).count, 1);
  const stage2 = countBingos(board, marks, MODES[2].rules);
  assert.equal(stage2.count, 0);
  assert.deepEqual(stage2.fullOnlyLines, [0]);
  assert.equal(MODES[3].isBingoLine(board, [0, 1, 2, 3, 4]), true);
  assert.equal(MODES[2].isBingoLine(board, [0, 1, 2, 3, 4]), false);
});

test('힌트 문구: 3단계 텐션 호출은 텐션을 덧붙인다', () => {
  const mode = MODES[3];
  const rng = createRng(11);
  let checked = 0;
  for (let i = 0; i < 300 && checked < 2; i += 1) {
    const sound = mode.renderCall('G7', rng, KEYS3);
    const hints = mode.hints(sound, KEYS3);
    assert.ok(hints.tones.length > 0);
    if (sound.kind === 'tension') {
      assert.match(hints.roman, /C키의 V/);
      assert.match(hints.roman, /텐션/);
      checked += 1;
    }
    if (sound.kind === 'sub') assert.match(hints.roman, /대리/);
  }
  assert.equal(checked, 2);
  assert.equal(MODES[1].hints(MODES[1].renderCall('Dm7'), ['C', 'F']).roman, 'C키의 ii · F키의 vi');
});
