// 첫 화면에 보이는 글과 계산 (첫화면-개편-설계문서 5.3)
// 화면(DOM)을 모른다. 그래서 node --test로 바로 시험할 수 있다.

import { CPU_LEVELS, HOME_PRESETS } from './config.js';
import { KEYS } from './theory.js';
import { accuracy, callsToTarget, percentText } from './stats.js';

/** 단계 카드 3장의 글 (설계 4.4) */
export const STAGE_CARDS = {
  1: {
    name: '코드 빙고',
    desc: '들리는 코드를 찾아 줄 5칸을 채우면 빙고',
    examples: ['Cmaj7', 'Dm7', 'G7'],
    arrows: false,
  },
  2: {
    name: '진행 빙고',
    desc: '줄 5칸을 채우고, 그 안에 ii → V → I 가 이어져야 빙고',
    examples: ['Dm7', 'G7', 'Cmaj7'],
    arrows: true,
  },
  3: {
    name: '응용 빙고',
    desc: '2단계 규칙에 텐션·대리 코드 소리가 더해져요',
    examples: ['G7(♭9)', 'D♭7', 'Cmaj9'],
    arrows: false,
  },
};

/** 예시 칩 묶음을 화면 낭독기가 읽을 이름. 화살표 대신 "순서"를 붙인다. */
export function examplesLabel(card) {
  return `예: ${card.examples.join(', ')}${card.arrows ? ' 순서' : ''}`;
}

/** ['C','F','Bb'] → 'C + F + B♭' (게임·결과 화면은 theory.js의 keysLabel을 그대로 쓴다) */
export const keysText = (keys) => keys.map((k) => KEYS[k].label).join(' + ');

/** 나오는 조의 뜻 글 (설계 4.5) */
export function keysMeaning(stage, keys) {
  const names = keys.map((k) => KEYS[k].label);
  if (names.length === 1) return `${names[0]}장조 코드만 나와요`;
  const what = stage === 3 ? '코드와 대리 코드가' : '코드가';
  return `${names.join('·')}장조 ${what} 섞여 나와요`;
}

/** 칩과 설명에 쓰는 답할 시간 글 */
export const timeText = (sec) => (sec === 0 ? '시간 제한 없음' : `${sec}초`);

/** 답할 시간 라디오의 선택지 글 */
export const timeOptionText = (sec) => (sec === 0 ? '없음' : `${sec}초`);

const cpuName = (id) => (CPU_LEVELS[id] ? CPU_LEVELS[id].label : String(id));

/** 지금 세 값이 맞는 난이도 묶음 id. 맞는 것이 없으면 'custom' */
export function presetOf(s) {
  const found = HOME_PRESETS.find((p) => p.timeLimitSec === s.timeLimitSec
    && p.cpuLevel === s.cpuLevel && p.targetLines === s.targetLines);
  return found ? found.id : 'custom';
}

/** 묶음을 고를 때 저장할 세 값 */
export function presetPatch(id) {
  const p = HOME_PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`모르는 난이도 묶음: ${id}`);
  return { timeLimitSec: p.timeLimitSec, cpuLevel: p.cpuLevel, targetLines: p.targetLines };
}

/** 지금 고른 난이도 묶음 id. "직접"을 누른 뒤면 값과 상관없이 'custom' */
export function levelId(s, customPicked = false) {
  return customPicked ? 'custom' : presetOf(s);
}

/** 접힌 난이도 머리 오른쪽 글: 편하게 / 보통 / 도전 / 직접 조정 */
export function levelHeader(s, customPicked = false) {
  const id = levelId(s, customPicked);
  const p = HOME_PRESETS.find((x) => x.id === id);
  return p ? p.label : '직접 조정';
}

/** 한 번에 고르기 아래 설명 한 줄 */
export function levelNote(s, customPicked = false) {
  const values = `${timeText(s.timeLimitSec)} · 컴퓨터 ${cpuName(s.cpuLevel)} · 목표 ${s.targetLines}줄`;
  const id = levelId(s, customPicked);
  const p = HOME_PRESETS.find((x) => x.id === id);
  return p ? `${p.label}: ${values}` : `하나씩 고른 설정이에요: ${values}`;
}

/** 접힌 도움 머리 오른쪽 글 (설계 4.7) */
export function helpHeader(s) {
  const parts = [];
  if (s.referenceFirst) parts.push('기준음');
  if (s.alwaysHint === 'tones') parts.push('구성음 띄우기');
  if (s.alwaysHint === 'roman') parts.push('로마숫자 띄우기');
  if (s.guideOn && s.stage >= 2) parts.push('길잡이');
  return parts.length ? parts.join(' · ') : '모두 끔';
}

/** 이 설정으로 한 판을 하면 정답이 "힌트 없이 정답"에서 빠지는지. game.js 150~152행과 같은 판단 */
export const excludesNoHint = (s) => s.alwaysHint !== 'none' || (Boolean(s.guideOn) && s.stage >= 2);

/** 진행 길잡이 스위치 모양. 1단계는 저장 값과 상관없이 꺼진 채 누를 수 없다 (저장 값은 그대로 둔다) */
export function guideState(s) {
  const enabled = s.stage >= 2;
  return { enabled, checked: enabled && Boolean(s.guideOn) };
}

/** 아래 막대의 요약 칩 5개 (설계 4.9) */
export function summaryChips(s) {
  const keys = keysText(s.keysByStage[s.stage]);
  const time = timeText(s.timeLimitSec);
  const cpu = `컴퓨터 ${cpuName(s.cpuLevel)}`;
  const target = `목표 ${s.targetLines}줄`;
  const stage = `${s.stage}단계`;
  return [
    { field: 'stage', text: stage, label: `${stage}, 단계 바꾸기` },
    { field: 'keys', text: keys, label: `${keys}, 나오는 조 바꾸기` },
    { field: 'time', text: time, label: `${time}, 답할 시간 바꾸기` },
    { field: 'cpu', text: cpu, label: `${cpu}, 컴퓨터 상대 바꾸기` },
    { field: 'target', text: target, label: `${target}, 빙고 목표 바꾸기` },
  ];
}

const RESULT_BADGE = { win: '지난 판 승', lose: '지난 판 패', draw: '지난 판 무승부' };

/** 지난 판 한 줄 (설계 4.3). 기록이 없으면 null */
export function lastGameLine(rec) {
  if (!rec) return null;
  const badge = RESULT_BADGE[rec.result] || '지난 판';
  const head = `${rec.stage}단계 · 정답률 ${percentText(accuracy(rec))}`;
  const n = rec.result === 'win' && Array.isArray(rec.myBingoAtCall) ? callsToTarget(rec) : null;
  const tail = n === null
    ? `호출 ${rec.calls}번`
    : `호출 ${n}번 만에 ${rec.targetLines === 1 ? '빙고' : `${rec.targetLines}줄 빙고`}`;
  return { result: rec.result, badge, text: `${head} · ${tail}` };
}

/** "처음이면 여기부터" 표는 기록이 하나도 없을 때만 (D9) */
export const showFirstBadge = (records) => records.length === 0;
