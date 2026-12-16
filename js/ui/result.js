// 결과 화면 (설계 문서 10.4)

import { CPU_LEVELS } from '../config.js';
import { keysLabel } from '../theory.js';
import { countBingos } from '../judge.js';
import { callsToTarget, percentText, secondsText } from '../stats.js';
import { h, svg, numberParts, statTile } from './dom.js';
import { createBoardView } from './boardview.js';

const HEADLINES = {
  win: '이겼어요!',
  lose: '컴퓨터가 이겼어요',
  draw: '무승부예요',
};

// 별 (새 기록 딱지, 이긴 판 제목). 시안의 경로 (게임-리마스터-설계문서 3.6)
const STAR_PATH = 'M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7z';
const starIcon = (cls) => svg('svg', { class: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
  svg('path', { d: STAR_PATH }));

function bestText(best) {
  if (best.type === 'fewestCalls') {
    return best.previous === null
      ? `가장 적은 호출로 빙고: ${best.value}번`
      : `가장 적은 호출로 빙고: ${best.value}번 (이전 ${best.previous}번)`;
  }
  if (best.type === 'bestAccuracy') return `최고 정답률: ${percentText(best.value)} (이전 ${percentText(best.previous)})`;
  if (best.type === 'winStreak') return `${best.value}연승! 가장 긴 연승이에요`;
  return '';
}

/** 끝난 판을 그대로 보여 주는 판 (이름 공개, 표시와 줄 포함) */
export function finishedBoard(match, side, label) {
  const isMine = side === 'my';
  const boardIds = isMine ? match.myBoard : match.cpuBoard;
  const marks = isMine ? match.myMarks : match.cpuMarks;
  const view = createBoardView({ board: boardIds, variant: 'compare', label });
  view.setMarks(marks);
  const counted = countBingos(boardIds, marks, match.mode.rules);
  view.setLines({ bingo: counted.bingoLines, fullOnly: counted.fullOnlyLines });
  if (match.mode.rules.needsProgression) {
    view.setOrders(match.progressions(side).filter((p) => counted.bingoLines.includes(p.lineIndex)));
  }
  return view;
}

/**
 * 카드를 다 불렀는데 빙고 줄 수가 같은 판: 표시한 칸 수로 정한 이유 (judge.decideOutcome).
 * 해당 없거나 칸 수를 모르면 null.
 */
export function tieBreakLine(outcome, record) {
  if (outcome.reason !== 'deck' || record.myBingos !== record.cpuBingos) return null;
  if (!Number.isInteger(outcome.myMarked) || !Number.isInteger(outcome.cpuMarked)) return null;
  if (outcome.result === 'draw') return `표시한 칸도 ${outcome.myMarked}칸으로 같아요.`;
  return `줄 수가 같아서 표시한 칸 수로 정했어요. 나 ${outcome.myMarked}칸 · 컴퓨터 ${outcome.cpuMarked}칸.`;
}

export function resultScreen(ctx) {
  const last = ctx.last;
  if (!last) {
    return {
      el: h('main', { class: 'screen' },
        h('h1', { tabindex: '-1', 'data-screen-title': '' }, '결과가 없어요'),
        h('button', { type: 'button', class: 'btn btn--primary', onClick: () => ctx.go('home') }, '처음으로')),
    };
  }
  const { match, record, outcome, bests, saved } = last;
  const target = record.targetLines;
  const toTarget = callsToTarget(record);
  let starting = false;

  const sub = outcome.reason === 'target'
    ? `${outcome.atCall}번째 호출에서 끝났어요.`
    : `카드 ${record.calls}장을 모두 호출했어요.`;
  const scoreLine = `내 빙고 ${record.myBingos}줄 · 컴퓨터 ${record.cpuBingos}줄 (목표 ${target}줄)`;
  const tieLine = tieBreakLine(outcome, record);

  const againButton = h('button', { type: 'button', class: 'btn btn--primary result__again', onClick: again }, '한 판 더');

  async function again() {
    if (starting) return;
    starting = true;
    againButton.disabled = true;
    try {
      await ctx.startGame({
        onWaiting: () => {
          againButton.textContent = '소리 준비 중…';
        },
      });
    } finally {
      starting = false;
      againButton.disabled = false;
      againButton.textContent = '한 판 더';
    }
  }

  const wrongCount = record.wrong + record.timeout;
  const reviewNote = [];
  if (wrongCount > 0) reviewNote.push(`틀린 호출 ${wrongCount}개`);
  if (record.missedProgressions > 0) reviewNote.push(`완성하지 못한 진행 ${record.missedProgressions}개`);

  const el = h('main', { class: `screen screen--result is-${record.result}` },
    h('header', { class: 'result__head' },
      h('p', { class: 'result__meta' }, `${match.mode.label} · ${keysLabel(record.keys)}키 · 컴퓨터 ${CPU_LEVELS[record.cpuLevel].label}`),
      h('h1', { class: 'result__title', tabindex: '-1', 'data-screen-title': '' },
        record.result === 'win' ? starIcon('result__star') : null,
        HEADLINES[record.result]),
      h('p', { class: 'result__sub' }, sub),
      h('p', { class: 'result__score' }, scoreLine),
      tieLine ? h('p', { class: 'result__sub result__tie' }, tieLine) : null),

    // 새 기록: 항목마다 노란 딱지 (게임-리마스터-설계문서 4.7)
    bests.length > 0
      ? h('section', { class: 'bests', 'aria-label': '개인 최고 기록' },
        h('h2', { class: 'bests__title' }, '개인 최고 기록을 새로 썼어요'),
        h('ul', { class: 'bests__list' }, bests.map((b) => h('li', { class: 'best' }, starIcon('best__star'), bestText(b)))))
      : null,

    h('section', { class: 'stats', 'aria-label': '이번 판 기록' },
      statTile('정답률', numberParts(percentText(record.calls ? record.correct / record.calls : null)), `${record.calls}번 중 ${record.correct}번`),
      statTile('힌트 없이 정답', numberParts(percentText(record.calls ? record.correctNoHint / record.calls : null)), `${record.correctNoHint}번`),
      statTile('평균 반응시간', numberParts(secondsText(record.avgReactionMs)), '맞힌 호출 기준'),
      statTile(target === 1 ? '빙고까지 호출 수' : `${target}줄까지 호출 수`, toTarget === null ? '-' : [String(toTarget), '번'], toTarget === null ? '목표에 닿지 못했어요' : null)),

    saved ? null : h('p', { class: 'notice' }, '이 환경에서는 기록이 기기에 저장되지 않아요. 창을 닫으면 사라져요.'),

    h('section', { class: 'card compare', 'aria-label': '두 판 비교' },
      h('h2', { class: 'section-title' }, '두 판 비교'),
      h('div', { class: 'compare__boards' },
        h('figure', { class: 'compare__item' },
          h('figcaption', null, `내 판 · 빙고 ${record.myBingos}줄`),
          finishedBoard(match, 'my', '내 판').el),
        h('figure', { class: 'compare__item' },
          h('figcaption', null, `컴퓨터 판 · 빙고 ${record.cpuBingos}줄`),
          finishedBoard(match, 'cpu', '컴퓨터 판').el)),
      h('p', { class: 'legend-note' }, match.mode.rules.needsProgression
        ? '굵은 줄은 빙고, 점선은 줄만 완성(빙고 아님)이에요. 번호는 ii → V → I 순서예요.'
        : '굵은 줄이 빙고예요.')),

    // 버튼 (D19): 맨 위 "한 판 더", 그 아래 "복습하기"(틀린 수 알약)와 "처음으로"를 반씩
    h('div', { class: 'result__actions' },
      againButton,
      h('div', { class: 'result__row' },
        h('button', { type: 'button', class: 'btn result__review', onClick: () => ctx.go('review') },
          '복습하기',
          wrongCount > 0 ? h('span', { class: 'btn__count', 'aria-hidden': 'true' }, String(wrongCount)) : null,
          reviewNote.length ? h('span', { class: 'sr-only' }, ` (${reviewNote.join(' · ')})`) : null),
        h('button', { type: 'button', class: 'btn', onClick: () => ctx.go('home') }, '처음으로'))));

  return { el };
}
