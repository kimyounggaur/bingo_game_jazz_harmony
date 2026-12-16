// 판이 끝났을 때 게임 화면 위에 띄우는 축하 창 (게임-리마스터-설계문서 4.5, 부록 B.5)
// 기록 저장과 ctx.last 채우기는 게임 화면이 먼저 하고, 이 창은 보여 주기만 한다.

import { TIMING } from '../config.js';
import { LINE_NAMES } from '../judge.js';
import { h } from './dom.js';
import { mascotSvg } from './mascot.js';

/** 색종이 조각 수: 이기면 24, 비기면 적게 12 (4.5 표) */
export const CONFETTI_PIECES = { full: 24, few: 12 };

/** 말랑이의 축하 창 말 (설계 8장 T33) */
export const CELEBRATE_LINES = {
  win: '졌다… 한 판 더 할래?',
  lose: '내가 먼저! 한 판 더?',
  draw: '우리 똑같네!',
};

/**
 * 카드를 다 불러 끝난 판의 설명. 빙고 줄 수가 같으면 표시한 칸 수로 승패를 정하므로 (judge.decideOutcome)
 * 그 이유와 칸 수를 같이 쓴다. 칸 수를 모르면 줄 수만 쓴다.
 */
function deckText(outcome, record, tail) {
  const lines = `내 빙고 ${record.myBingos}줄 · 말랑이 ${record.cpuBingos}줄`;
  const known = Number.isInteger(outcome.myMarked) && Number.isInteger(outcome.cpuMarked);
  if (record.myBingos !== record.cpuBingos || !known) return `${lines}. ${tail}`;
  if (outcome.result === 'draw') return `${lines}. 표시한 칸도 ${outcome.myMarked}칸으로 같아서 비겼어요.`;
  return `빙고 줄 수가 ${record.myBingos}줄로 같아서 표시한 칸 수로 정했어요. `
    + `나 ${outcome.myMarked}칸 · 말랑이 ${outcome.cpuMarked}칸으로 ${tail}`;
}

/**
 * 끝난 판으로 축하 창의 글과 표정을 고른다 (4.5 표).
 * @param {object} options
 * @param {{result: 'win'|'lose'|'draw', reason: 'target'|'deck', atCall: number, myMarked?: number, cpuMarked?: number}} options.outcome
 *   ended 이벤트 값. 표시 칸 수가 있으면 줄 수가 같은 판에서 승패 이유로 쓴다
 * @param {{myBingos: number, cpuBingos: number}} options.record 같은 이벤트의 기록
 * @param {number|null} [options.lastLine] 이긴 판에서 마지막으로 생긴 내 빙고 줄 번호
 * @param {number} [options.target] 목표 줄 수
 * @returns {{title: string, tone: 'celebrate'|'plain', text: string, mood: string, line: string|null, confetti: number}}
 *   confetti는 색종이 조각 수 (0이면 없음)
 */
export function celebrationFor({ outcome, record, lastLine = null, target = 1 }) {
  const n = outcome.atCall;
  if (outcome.reason === 'deck') {
    const tail = { win: '내가 이겼어요!', lose: '말랑이가 이겼어요.', draw: '비겼어요.' }[outcome.result];
    return {
      title: '카드를 다 불렀어요',
      tone: 'plain',
      text: deckText(outcome, record, tail),
      mood: { win: 'sad', lose: 'happy', draw: 'wow' }[outcome.result],
      line: null,
      confetti: outcome.result === 'win' ? CONFETTI_PIECES.full : 0,
    };
  }
  if (outcome.result === 'win') {
    const text = target === 1 && lastLine !== null && LINE_NAMES[lastLine]
      ? `${LINE_NAMES[lastLine]}을 완성했어요. 호출 ${n}번 만이에요.`
      : `목표 ${target}줄을 채웠어요. 호출 ${n}번 만이에요.`;
    return { title: '빙고!', tone: 'celebrate', text, mood: 'sad', line: CELEBRATE_LINES.win, confetti: CONFETTI_PIECES.full };
  }
  if (outcome.result === 'lose') {
    return { title: '아쉬워요', tone: 'plain', text: '말랑이가 먼저 목표를 채웠어요.', mood: 'happy', line: CELEBRATE_LINES.lose, confetti: 0 };
  }
  return { title: '둘 다 빙고!', tone: 'celebrate', text: '같은 호출에서 둘 다 목표를 채웠어요.', mood: 'wow', line: CELEBRATE_LINES.draw, confetti: CONFETTI_PIECES.few };
}

/** 기기의 "동작 줄이기"가 켜져 있는지 */
function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** 색종이 조각들. 자리와 늦게 시작하는 시간은 고르게 흩어 놓는다 (무작위를 쓰지 않아 늘 같은 모양) */
function confettiLayer(count) {
  const pieces = [];
  for (let i = 0; i < count; i += 1) {
    pieces.push(h('span', {
      class: `confetti__bit confetti__bit--${(i % 5) + 1}`,
      style: {
        left: `${(i * 37 + 11) % 100}%`,
        'animation-delay': `${((i % 7) * 0.05).toFixed(2)}s`,
        'animation-duration': `${TIMING.confettiMs}ms`,
      },
    }));
  }
  return h('div', { class: 'confetti', 'aria-hidden': 'true' }, pieces);
}

/**
 * 축하 창을 띄운다.
 * @param {object} ctx 앱 공통 상태 (ui, timers)
 * @param {object} options celebrationFor의 값과 두 버튼의 동작
 * @param {function} options.onResult "결과 보기"와 Esc, 바깥 누르기
 * @param {function} options.onAgain "한 판 더"
 * @returns {{el: HTMLElement, close: function, info: object}}
 */
export function showCelebration(ctx, { outcome, record, lastLine = null, target = 1, onResult, onAgain }) {
  const info = celebrationFor({ outcome, record, lastLine, target });
  const mascot = h('div', { class: `celebrate__mascot${info.line ? '' : ' is-face-only'}` },
    h('span', { class: 'celebrate__face' }, mascotSvg(info.mood)),
    info.line ? h('span', { class: 'celebrate__line' }, info.line) : null);
  const dialog = ctx.ui.modal({
    title: info.title,
    className: `modal--celebrate${info.tone === 'plain' ? ' is-plain' : ''}`,
    body: [h('p', { class: 'celebrate__text' }, info.text), mascot],
    onDismiss: onResult,
    actions: [
      { label: '결과 보기', kind: 'primary', onClick: onResult, focus: true },
      { label: '한 판 더', onClick: onAgain },
    ],
  });

  // 색종이: 창 뒤, 어두운 바탕 위에서 떨어지고 사라진다. 동작 줄이기면 만들지 않는다 (D8)
  if (info.confetti > 0 && !prefersReducedMotion()) {
    const backdrop = dialog.el.parentNode;
    if (backdrop) {
      const layer = confettiLayer(info.confetti);
      backdrop.insertBefore(layer, backdrop.firstChild);
      // 늦게 시작하는 조각(0.3초)까지 다 떨어진 뒤 지운다
      ctx.timers.set(() => layer.remove(), TIMING.confettiMs + 400);
    }
  }
  return { ...dialog, info };
}
