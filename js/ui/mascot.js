// 말랑이: 컴퓨터 상대를 보여 주는 캐릭터 (게임-리마스터-설계문서 4.4, 부록 B.3)
// 규칙이나 컴퓨터 수준은 바꾸지 않는다. 몸통과 볼은 모든 표정이 같이 쓰고 눈·입만 바뀐다.
// 윤곽선은 class 'mascot__ink'(선)·'mascot__ink-fill'(채움)을 달아 밤 젤리에서 CSS로 색을 바꾼다.

import { svg } from './dom.js';

const INK = '#34283A';
const INK_LINE = { class: 'mascot__ink', stroke: INK };
const INK_FILL = { class: 'mascot__ink-fill', fill: INK };

const BODY = [
  ['path', { ...INK_LINE, d: 'M33 13.5V6.5l7-2', 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }],
  ['ellipse', { ...INK_LINE, cx: 30.5, cy: 7.5, rx: 4, ry: 3.2, fill: '#FF9EB1', 'stroke-width': 2 }],
  ['path', { ...INK_LINE, d: 'M8 41c0-16 10.8-28 24-28s24 12 24 28c0 10-8.5 16-24 16S8 51 8 41z', fill: '#C3B4FF', 'stroke-width': 2.4 }],
  ['ellipse', { cx: 21, cy: 24, rx: 5.5, ry: 3.2, fill: '#FFFFFF', opacity: 0.7, transform: 'rotate(-25 21 24)' }],
  ['ellipse', { class: 'mascot__cheek', cx: 18.5, cy: 43, rx: 3.6, ry: 2.3, fill: '#FF9EB1' }],
  ['ellipse', { class: 'mascot__cheek', cx: 45.5, cy: 43, rx: 3.6, ry: 2.3, fill: '#FF9EB1' }],
];
const line = (d, w = 2.4) => ['path', { ...INK_LINE, d, 'stroke-width': w, fill: 'none', 'stroke-linecap': 'round' }];
const dot = (cx, cy, r) => ['circle', { ...INK_FILL, cx, cy, r }];

const FACES = {
  idle: [dot(25, 36, 3.2), dot(39, 36, 3.2), line('M28.5 43.5q3.5 3 7 0')],
  think: [dot(26, 34, 3), dot(40, 34, 3), line('M29 45h6')],
  wow: [dot(25, 36, 3.2), dot(39, 36, 3.2), ['ellipse', { ...INK_FILL, cx: 32, cy: 45.5, rx: 3, ry: 3.6 }]],
  happy: [line('M21.5 37q3.5-4 7 0', 2.6), line('M35.5 37q3.5-4 7 0', 2.6), ['path', { ...INK_FILL, d: 'M27 43q5 6 10 0z' }]],
  sad: [line('M21.5 36q3.5-3 7 0'), line('M35.5 36q3.5-3 7 0'), line('M28 47q4-4 8 0'),
    ['path', { d: 'M45.5 39q2.2 3.6 0 5.2q-2.2-1.6 0-5.2z', fill: '#8DBFEE' }]],
};

export const MOODS = Object.keys(FACES);

export const MASCOT_NAME = '말랑이';

/** 말랑이의 한 줄 말 (설계 8장 T18~T27) */
export const LINES = {
  ready: '준비됐어? 나도 귀 쫑긋!',
  listening: '음… 나도 듣는 중이야',
  fast: '오, 빠르다!',
  correct: '맞혔네!',
  wrong: '괜찮아, 다음 거!',
  timeout: '시간 끝! 다음 거 가자',
  myBingo: '으앗, 한 줄 다 찼어?',
  fullOnly: '아깝다, 진행이 없네!',
  cpuBingo: '나도 한 줄!',
  paused: '잠깐 쉬는 중이야',
};

/** 표정 하나의 SVG 조각 목록 [태그, 속성]. 알 수 없는 표정은 idle. */
export function mascotParts(mood = 'idle') {
  return [...BODY, ...(FACES[mood] ?? FACES.idle)];
}

/** 말랑이 SVG (64×64). 꾸밈 그림이라 읽지 않는다. */
export function mascotSvg(mood = 'idle') {
  const known = FACES[mood] ? mood : 'idle';
  return svg('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true', focusable: 'false', class: `mascot mascot--${known}` },
    mascotParts(known).map(([tag, attrs]) => svg(tag, attrs)));
}

/**
 * 호출 결과 하나로 말랑이의 표정과 말을 고른다.
 * 한 번에 여러 일이 생기면 내 빙고 > 말랑이 빙고 > 줄만 참 > 맞힘·틀림·시간 끝 순서로 하나만 (설계 4.3).
 * @param result onResolved 가 받는 값 (outcome, reactionMs, my.newBingoLines, my.newFullOnlyLines, cpu.newBingoLines)
 */
export function mascotFor(result, { fastMs = 3000 } = {}) {
  if (result.my?.newBingoLines?.length) return { mood: 'sad', line: LINES.myBingo };
  if (result.cpu?.newBingoLines?.length) return { mood: 'happy', line: LINES.cpuBingo };
  if (result.my?.newFullOnlyLines?.length) return { mood: 'wow', line: LINES.fullOnly };
  if (result.outcome === 'correct') {
    const fast = Number.isFinite(result.reactionMs) && result.reactionMs <= fastMs;
    return { mood: 'wow', line: fast ? LINES.fast : LINES.correct };
  }
  if (result.outcome === 'timeout') return { mood: 'happy', line: LINES.timeout };
  return { mood: 'happy', line: LINES.wrong };
}
