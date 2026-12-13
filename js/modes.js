// 단계별 규칙 정의 (설계 문서 3장, 12.4)
// 새 방식(예: 코드-스케일 빙고)은 같은 모양의 객체를 하나 더 만들면 된다.

import { VARIANT_WEIGHTS, V_TENSIONS } from './config.js';
import { CHORDS, KEYS, makeSound, roleMap, romanText } from './theory.js';
import { findProgression } from './judge.js';
import { applySubstitutes, buildChordSet, buildProgressionSet, placeShuffled, plantBoard } from './board.js';

// 대리 코드 → 같은 기능 묶음의 대표(V) 코드. 예: D♭7 → G7
const SUB_TO_V = Object.fromEntries(Object.values(KEYS).map((k) => [k.subV, k.diatonic[4]]));

function plainHints(sound, keys) {
  return { tones: sound.tones, roman: romanText(sound.baseChordId, keys) };
}

/** 1단계: 코드 빙고. 줄 5칸을 다 채우면 빙고. */
const chordMode = {
  stage: 1,
  id: 'chord',
  label: '1단계 코드 빙고',
  shortLabel: '코드',
  minKeys: 1,
  keyOptions: [['C'], ['C', 'F']],
  defaultKeys: ['C', 'F'],
  rules: { needsProgression: false, allowSub: false },
  buildSet: (keys, rng) => buildChordSet(keys, rng),
  placeBoard: (set, rng) => placeShuffled(set, rng),
  cardOf: (chordId) => chordId,
  renderCall: (card) => ({ ...makeSound(card), card, kind: 'base' }),
  matches: (card, cellChordId) => cellChordId === card,
  isBingoLine: () => true,
  hints: plainHints,
};

/** 2단계: 진행 빙고. 줄 안에 나란히 이어진 ii → V → I 가 있어야 빙고. */
const progressionMode = {
  stage: 2,
  id: 'progression',
  label: '2단계 진행 빙고',
  shortLabel: '진행',
  minKeys: 2,
  keyOptions: [['C', 'F'], ['C', 'F', 'Bb']],
  defaultKeys: ['C', 'F', 'Bb'],
  rules: { needsProgression: true, allowSub: false },
  buildSet: (keys, rng) => buildProgressionSet(keys, rng),
  placeBoard: (set, rng) => plantBoard(set, rng),
  cardOf: (chordId) => chordId,
  renderCall: (card) => ({ ...makeSound(card), card, kind: 'base' }),
  matches: (card, cellChordId) => cellChordId === card,
  isBingoLine: (board, line) => Boolean(findProgression(board, line, false)),
  hints: plainHints,
};

/**
 * 3단계: 응용 빙고. 덱 카드는 "기능 묶음" 단위다.
 * G7 칸과 D♭7 칸은 같은 카드(G7)로 세고, 호출은 텐션이나 대리 코드 소리로 들릴 수 있다.
 */
const appliedMode = {
  stage: 3,
  id: 'applied',
  label: '3단계 응용 빙고',
  shortLabel: '응용',
  minKeys: 2,
  keyOptions: [['C', 'F'], ['C', 'F', 'Bb']],
  defaultKeys: ['C', 'F', 'Bb'],
  rules: { needsProgression: true, allowSub: true },
  buildSet: (keys, rng) => buildProgressionSet(keys, rng),
  placeBoard: (set, rng, keys) => applySubstitutes(plantBoard(set, rng), keys, rng),
  cardOf: (chordId) => SUB_TO_V[chordId] || chordId,
  renderCall(card, rng, keys) {
    const role = roleMap(keys).get(card);
    if (role && role.role === 'ii') {
      const v = rng.weighted(VARIANT_WEIGHTS.ii);
      return v === 'base'
        ? { ...makeSound(card), card, kind: 'base' }
        : { ...makeSound(card, 'm9'), card, kind: 'tension' };
    }
    if (role && role.role === 'V') {
      const v = rng.weighted(VARIANT_WEIGHTS.V);
      if (v === 'tension') return { ...makeSound(card, rng.pick(V_TENSIONS)), card, kind: 'tension' };
      if (v === 'sub') return { ...makeSound(KEYS[role.key].subV), card, kind: 'sub' };
      return { ...makeSound(card), card, kind: 'base' };
    }
    if (role && role.role === 'I') {
      const v = rng.weighted(VARIANT_WEIGHTS.I);
      return v === 'base'
        ? { ...makeSound(card), card, kind: 'base' }
        : { ...makeSound(card, v), card, kind: 'tension' };
    }
    return { ...makeSound(card), card, kind: 'base' };
  },
  matches(card, cellChordId) {
    return (SUB_TO_V[cellChordId] || cellChordId) === card;
  },
  isBingoLine: (board, line) => Boolean(findProgression(board, line, true)),
  hints(sound, keys) {
    const roman = romanText(sound.baseChordId, keys);
    return {
      tones: sound.tones,
      roman: sound.tension ? `${roman} (텐션 ${sound.tension})` : roman,
    };
  },
};

export const MODES = { 1: chordMode, 2: progressionMode, 3: appliedMode };

export function modeOf(stage) {
  const mode = MODES[stage];
  if (!mode) throw new Error(`모르는 단계: ${stage}`);
  return mode;
}

/**
 * 한 카드에 맞는 칸의 이름들. 틀렸을 때 정답 안내에 쓴다.
 * 1·2단계: ['Dm7'], 3단계 V: ['G7', 'D♭7']
 */
export function answerLabels(mode, card) {
  const labels = [CHORDS[card].label];
  for (const [sub, v] of Object.entries(SUB_TO_V)) {
    if (mode.rules.allowSub && v === card) labels.push(CHORDS[sub].label);
  }
  return labels;
}
