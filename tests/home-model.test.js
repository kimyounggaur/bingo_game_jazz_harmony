// 첫 화면 계산 (첫화면-개편-설계문서 11.1의 U1~U13)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGE_CARDS, examplesLabel, keysText, keysMeaning, timeText, timeOptionText, presetOf, presetPatch,
  levelHeader, levelNote, helpHeader, excludesNoHint, guideState, summaryChips, lastGameLine, showFirstBadge,
} from '../js/home-model.js';
import { DEFAULT_SETTINGS, HOME_PRESETS, TIME_LIMITS, CPU_LEVELS } from '../js/config.js';
import { CHORDS, QUALITIES, makeSound } from '../js/theory.js';
import { Match } from '../js/game.js';

const settings = (patch = {}) => ({ ...structuredClone(DEFAULT_SETTINGS), ...patch });

test('U1 keysText: 키 이름을 " + "로 잇는다', () => {
  assert.equal(keysText(['C']), 'C');
  assert.equal(keysText(['C', 'F']), 'C + F');
  assert.equal(keysText(['C', 'F', 'Bb']), 'C + F + B♭');
});

test('U2 keysMeaning: 4.5 표 6줄', () => {
  assert.equal(keysMeaning(1, ['C']), 'C장조 코드만 나와요');
  assert.equal(keysMeaning(1, ['C', 'F']), 'C·F장조 코드가 섞여 나와요');
  assert.equal(keysMeaning(2, ['C', 'F']), 'C·F장조 코드가 섞여 나와요');
  assert.equal(keysMeaning(2, ['C', 'F', 'Bb']), 'C·F·B♭장조 코드가 섞여 나와요');
  assert.equal(keysMeaning(3, ['C', 'F']), 'C·F장조 코드와 대리 코드가 섞여 나와요');
  assert.equal(keysMeaning(3, ['C', 'F', 'Bb']), 'C·F·B♭장조 코드와 대리 코드가 섞여 나와요');
});

test('U3 presetOf: 기본값은 보통, 묶음과 다르면 custom', () => {
  assert.equal(presetOf(settings()), 'normal');
  for (const p of HOME_PRESETS) {
    assert.equal(presetOf(settings({ timeLimitSec: p.timeLimitSec, cpuLevel: p.cpuLevel, targetLines: p.targetLines })), p.id);
  }
  assert.equal(presetOf(settings({ timeLimitSec: 12, cpuLevel: 'normal', targetLines: 1 })), 'custom');
  assert.equal(presetOf(settings({ timeLimitSec: 5 })), 'custom');
});

test('U4 presetPatch: 4.6 표의 값, 모르는 id는 오류', () => {
  assert.deepEqual(presetPatch('easy'), { timeLimitSec: 0, cpuLevel: 'easy', targetLines: 1 });
  assert.deepEqual(presetPatch('normal'), { timeLimitSec: 12, cpuLevel: 'easy', targetLines: 1 });
  assert.deepEqual(presetPatch('hard'), { timeLimitSec: 8, cpuLevel: 'hard', targetLines: 2 });
  assert.throws(() => presetPatch('custom'));
  assert.throws(() => presetPatch('nope'));
});

test('U5 presetPatch: 모든 값이 고를 수 있는 선택지 안에 있다', () => {
  for (const p of HOME_PRESETS) {
    const v = presetPatch(p.id);
    assert.ok(TIME_LIMITS.includes(v.timeLimitSec), `${p.id} 시간`);
    assert.ok(Object.keys(CPU_LEVELS).includes(v.cpuLevel), `${p.id} 컴퓨터`);
    assert.ok([1, 2, 3].includes(v.targetLines), `${p.id} 목표`);
  }
  assert.equal(DEFAULT_SETTINGS.timeLimitSec, presetPatch('normal').timeLimitSec, '처음 온 사람은 보통');
});

test('U6 levelHeader, levelNote: 묶음·직접·customPicked', () => {
  assert.equal(levelHeader(settings()), '보통');
  assert.equal(levelNote(settings()), '보통: 12초 · 컴퓨터 쉬움 · 목표 1줄');
  const easy = settings(presetPatch('easy'));
  assert.equal(levelHeader(easy), '편하게');
  assert.equal(levelNote(easy), '편하게: 시간 제한 없음 · 컴퓨터 쉬움 · 목표 1줄');
  const hard = settings(presetPatch('hard'));
  assert.equal(levelHeader(hard), '도전');
  assert.equal(levelNote(hard), '도전: 8초 · 컴퓨터 어려움 · 목표 2줄');
  const custom = settings({ timeLimitSec: 8, cpuLevel: 'normal', targetLines: 2 });
  assert.equal(levelHeader(custom), '직접 조정');
  assert.equal(levelNote(custom), '하나씩 고른 설정이에요: 8초 · 컴퓨터 보통 · 목표 2줄');
  // "직접"을 누른 뒤에는 값이 묶음과 같아도 직접 조정
  assert.equal(levelHeader(settings(), true), '직접 조정');
  assert.equal(levelNote(settings(), true), '하나씩 고른 설정이에요: 12초 · 컴퓨터 쉬움 · 목표 1줄');
});

test('timeText, timeOptionText', () => {
  assert.equal(timeText(0), '시간 제한 없음');
  assert.equal(timeText(12), '12초');
  assert.equal(timeOptionText(0), '없음');
  assert.equal(timeOptionText(5), '5초');
});

test('U7 helpHeader: 4.7 표 조합', () => {
  assert.equal(helpHeader(settings({ referenceFirst: false })), '모두 끔');
  assert.equal(helpHeader(settings()), '기준음');
  assert.equal(helpHeader(settings({ alwaysHint: 'tones' })), '기준음 · 구성음 띄우기');
  assert.equal(helpHeader(settings({ alwaysHint: 'roman', referenceFirst: false })), '로마숫자 띄우기');
  assert.equal(helpHeader(settings({ stage: 1, guideOn: true })), '기준음');
  assert.equal(helpHeader(settings({ stage: 2, guideOn: true })), '기준음 · 길잡이');
});

test('U8 excludesNoHint: game.js가 판 전체에 거는 힌트 판단과 같다', () => {
  for (const stage of [1, 2, 3]) {
    for (const alwaysHint of ['none', 'tones', 'roman']) {
      for (const guideOn of [false, true]) {
        const s = settings({ stage, alwaysHint, guideOn });
        const m = new Match({
          stage, keys: s.keysByStage[stage], cpuLevel: s.cpuLevel, targetLines: s.targetLines,
          timeLimitSec: s.timeLimitSec, alwaysHint, guideOn,
        }, 7);
        const gameSays = m.config.alwaysHint !== 'none' || m.config.guideOn;
        assert.equal(excludesNoHint(s), gameSays, `${stage}단계 ${alwaysHint} 길잡이 ${guideOn}`);
      }
    }
  }
});

test('U9 guideState: 1단계는 저장 값과 상관없이 꺼진 채 누를 수 없다', () => {
  assert.deepEqual(guideState(settings({ stage: 1, guideOn: true })), { enabled: false, checked: false });
  assert.deepEqual(guideState(settings({ stage: 1, guideOn: false })), { enabled: false, checked: false });
  assert.deepEqual(guideState(settings({ stage: 2, guideOn: true })), { enabled: true, checked: true });
  assert.deepEqual(guideState(settings({ stage: 3, guideOn: false })), { enabled: true, checked: false });
});

test('U10 summaryChips: 5개, 순서와 글', () => {
  const chips = summaryChips(settings());
  assert.deepEqual(chips.map((c) => c.field), ['stage', 'keys', 'time', 'cpu', 'target']);
  assert.deepEqual(chips.map((c) => c.text), ['1단계', 'C + F', '12초', '컴퓨터 쉬움', '목표 1줄']);
  assert.deepEqual(chips.map((c) => c.label), [
    '1단계, 단계 바꾸기', 'C + F, 나오는 조 바꾸기', '12초, 답할 시간 바꾸기',
    '컴퓨터 쉬움, 컴퓨터 상대 바꾸기', '목표 1줄, 빙고 목표 바꾸기',
  ]);
  const other = summaryChips(settings({ stage: 2, timeLimitSec: 0, cpuLevel: 'hard', targetLines: 3 }));
  assert.deepEqual(other.map((c) => c.text), ['2단계', 'C + F + B♭', '시간 제한 없음', '컴퓨터 어려움', '목표 3줄']);
});

test('U11 lastGameLine: 승·패·무승부, 빈 값에도 "null" 없음', () => {
  assert.equal(lastGameLine(null), null);
  const base = { stage: 1, calls: 20, correct: 17, targetLines: 1, myBingoAtCall: [14] };
  assert.deepEqual(lastGameLine({ ...base, result: 'win' }),
    { result: 'win', badge: '지난 판 승', text: '1단계 · 정답률 85% · 호출 14번 만에 빙고' });
  assert.equal(lastGameLine({ ...base, stage: 2, result: 'win', targetLines: 2, myBingoAtCall: [11, 18] }).text,
    '2단계 · 정답률 85% · 호출 18번 만에 2줄 빙고');
  assert.deepEqual(lastGameLine({ ...base, result: 'lose', myBingoAtCall: [] }),
    { result: 'lose', badge: '지난 판 패', text: '1단계 · 정답률 85% · 호출 20번' });
  assert.equal(lastGameLine({ ...base, result: 'draw' }).badge, '지난 판 무승부');
  assert.equal(lastGameLine({ ...base, result: 'draw' }).text, '1단계 · 정답률 85% · 호출 20번');
  const empty = lastGameLine({ ...base, result: 'win', myBingoAtCall: [] });
  assert.equal(empty.text, '1단계 · 정답률 85% · 호출 20번');
  assert.ok(!empty.text.includes('null') && !empty.text.includes('undefined'));
});

test('U12 showFirstBadge: 기록이 없을 때만', () => {
  assert.equal(showFirstBadge([]), true);
  assert.equal(showFirstBadge([{}]), false);
});

test('U13 STAGE_CARDS: 1~3단계, 예시는 실제 코드 이름', () => {
  const names = new Set(Object.values(CHORDS).map((c) => c.label));
  for (const c of Object.values(CHORDS)) {
    for (const [q, def] of Object.entries(QUALITIES)) {
      if (def.base === c.quality) names.add(makeSound(c.id, q).label);
    }
  }
  for (const stage of [1, 2, 3]) {
    const card = STAGE_CARDS[stage];
    assert.ok(card && card.name && card.desc, `${stage}단계 카드`);
    assert.equal(card.examples.length, 3);
    for (const ex of card.examples) assert.ok(names.has(ex), `${stage}단계 예시 ${ex}`);
  }
  assert.equal(examplesLabel(STAGE_CARDS[2]), '예: Dm7, G7, Cmaj7 순서');
  assert.equal(examplesLabel(STAGE_CARDS[1]), '예: Cmaj7, Dm7, G7');
});
