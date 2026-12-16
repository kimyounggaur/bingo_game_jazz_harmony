// 기록 화면 (설계 문서 10.6, 11장)

import { CHORDS, chordVoicing } from '../theory.js';
import { MODES } from '../modes.js';
import { bests, dailySeries, filterRecords, percentText, weakChords } from '../stats.js';
import { h, svg, replace, radioGroup, numberParts, statTile } from './dom.js';
import { lineChart, niceMax } from './chart.js';

function downloadText(filename, text) {
  try {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = h('a', { href: url, download: filename, style: { display: 'none' } });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch {
    return false;
  }
}

async function copyText(text, fallbackField) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 아래 방법으로 다시 시도 */ }
  try {
    fallbackField.focus();
    fallbackField.select();
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

export function recordsScreen(ctx, params = {}) {
  let stage = params.stage || (ctx.last ? ctx.last.record.stage : ctx.settings.stage);
  let days = params.days === 0 ? 0 : (params.days || 30);
  const all = ctx.storage.loadRecords();
  const body = h('div', { class: 'records__body' });
  let destroyed = false;
  let activeCharts = [];
  let chartTimer = null;

  function cleanupCharts() {
    if (chartTimer !== null) {
      clearTimeout(chartTimer);
      chartTimer = null;
    }
    for (const c of activeCharts) c.destroy();
    activeCharts = [];
  }

  function render() {
    cleanupCharts();
    const stageAll = filterRecords(all, { stage });
    const shown = filterRecords(all, { stage, days, now: new Date(ctx.now()) });
    if (all.length === 0) {
      replace(body, h('p', { class: 'empty' }, '아직 기록이 없어요. 한 판을 끝내면 여기에 쌓여요.'));
      return;
    }
    if (stageAll.length === 0) {
      replace(body, h('p', { class: 'empty' }, `${MODES[stage].label} 기록이 아직 없어요.`));
      return;
    }
    const series = dailySeries(shown);
    const best = bests(stageAll);
    const periodGames = shown.length;
    const periodWins = shown.filter((r) => r.result === 'win').length;
    const weak = weakChords(shown).filter((w) => Object.hasOwn(CHORDS, w.id));
    const maxReaction = Math.max(0, ...series.map((d) => (d.reactionMs === null ? 0 : d.reactionMs / 1000)));
    const reactionMax = niceMax(maxReaction, 4);
    const emptyPeriod = '이 기간에는 기록이 없어요. 기간을 "전체"로 바꿔 보세요.';

    const charts = [
      lineChart({
        title: '정답률',
        note: '하루에 한 점, 그날 한 판들의 평균이에요.',
        series: [
          { name: '정답률', points: series.map((d) => ({ date: d.date, value: d.accuracy * 100, games: d.games })) },
          { name: '힌트 없이 정답', points: series.map((d) => ({ date: d.date, value: d.noHint * 100, games: d.games })) },
        ],
        yMin: 0,
        yMax: 100,
        yTicks: [0, 25, 50, 75, 100],
        format: (v) => `${Math.round(v)}%`,
        emptyText: emptyPeriod,
      }),
      lineChart({
        title: '평균 반응시간',
        note: '맞힌 호출만 세요. 짧을수록 좋아요.',
        series: [
          { name: '평균 반응시간', points: series.map((d) => ({ date: d.date, value: d.reactionMs === null ? null : d.reactionMs / 1000, games: d.reactionGames })) },
        ],
        yMin: 0,
        yMax: reactionMax,
        yTicks: [0, reactionMax / 4, reactionMax / 2, (reactionMax * 3) / 4, reactionMax],
        format: (v) => `${Number.isInteger(v) ? v : v.toFixed(1)}초`,
        emptyText: shown.length === 0 ? emptyPeriod : '반응시간이 기록된 판이 아직 없어요.',
      }),
      lineChart({
        title: '빙고까지 호출 수',
        note: '목표 1줄인 판만 세요. 적을수록 좋아요.',
        series: [
          { name: '빙고까지 호출 수', points: series.map((d) => ({ date: d.date, value: d.callsToBingo, games: d.bingoGames })) },
        ],
        yMin: 5,
        yMax: 25,
        yTicks: [5, 10, 15, 20, 25],
        format: (v) => `${Number.isInteger(v) ? v : v.toFixed(1)}번`,
        emptyText: shown.length === 0 ? emptyPeriod : '목표 1줄로 빙고를 만든 판이 아직 없어요.',
      }),
    ];

    replace(body,
      h('section', { class: 'stats', 'aria-label': '요약' },
        statTile(days ? '최근 30일 판 수' : '전체 판 수', [String(periodGames), '판'], periodGames ? `${periodWins}승 · 승률 ${percentText(periodWins / periodGames)}` : null),
        statTile('가장 적은 호출 빙고', best.fewestCalls === null ? '-' : [String(best.fewestCalls), '번'], '목표 1줄 기준 · 전체 기간'),
        statTile('최고 정답률', numberParts(percentText(best.bestAccuracy)), '전체 기간'),
        statTile('가장 긴 연승', [String(best.winStreak), '연승'], '전체 기간')),
      h('section', { class: 'card', 'aria-labelledby': 'growth-title' },
        h('h2', { class: 'card__title', id: 'growth-title' }, '성장 그래프'),
        charts.map((c) => c.el)),
      h('section', { class: 'card', 'aria-labelledby': 'weak-title' },
        h('h2', { class: 'card__title', id: 'weak-title' }, '약한 코드'),
        weak.length === 0
          ? h('p', { class: 'empty' }, '5번 이상 호출된 코드가 쌓이면 정답률이 낮은 순으로 보여 드려요.')
          : [
            h('p', { class: 'field__hint' }, '5번 이상 호출된 코드 가운데 정답률이 낮은 순서예요. 누르면 소리를 들려드려요.'),
            h('ol', { class: 'weak' }, weak.map((w) => {
              const chord = CHORDS[w.id];
              // 왼쪽 작은 칸은 코드 성질 색 (게임-리마스터-설계문서 4.9). 듣기는 노란 아이콘 버튼
              return h('li', { class: 'weak__item' },
                h('span', { class: 'weak__dot', dataset: { quality: chord.quality }, 'aria-hidden': 'true' }),
                h('div', { class: 'weak__body' },
                  h('strong', { class: 'weak__name' }, chord.label),
                  h('div', { class: 'weak__meter', 'aria-hidden': 'true' },
                    h('div', { class: 'weak__fill', style: { width: `${Math.round(w.accuracy * 100)}%` } }))),
                h('span', { class: 'weak__value' }, `${percentText(w.accuracy)}`, h('small', null, ` ${w.called}번 중 ${w.correct}번`)),
                h('button', {
                  type: 'button',
                  class: 'weak__play',
                  'aria-label': `${chord.spoken} 듣기`,
                  title: `${chord.label} 듣기`,
                  onClick: async () => {
                    const unlocking = ctx.audio.unlock();
                    await ctx.waitAudio(unlocking);
                    if (destroyed) return;
                    ctx.audio.playChord(chordVoicing(w.id));
                  },
                }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, svg('path', { d: 'M8 5.5v13l10.5-6.5z' }))));
            })),
          ]));
    // 화면에 붙은 뒤 너비에 맞춰 다시 그린다
    activeCharts = charts;
    chartTimer = setTimeout(() => {
      chartTimer = null;
      if (!destroyed) activeCharts.forEach((c) => c.redraw());
    }, 0);
  }

  function openExport() {
    const text = ctx.storage.exportText(new Date(ctx.now()));
    const stamp = new Date(ctx.now());
    const pad = (n) => String(n).padStart(2, '0');
    const filename = `jazz-bingo-records-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}.json`;
    const field = h('textarea', { class: 'textarea', readonly: true, rows: '8', 'aria-label': '내보낼 기록 내용' }, text);
    const note = h('p', { class: 'field__hint', role: 'status' });
    ctx.ui.modal({
      title: '기록 내보내기',
      wide: true,
      body: [
        h('p', null, `기록 ${all.length}판과 설정을 파일 하나로 저장해요. 다른 기기에서 "가져오기"로 기록을 합칠 수 있어요.`),
        field,
        note,
      ],
      actions: [
        {
          label: '파일로 저장',
          kind: 'primary',
          keepOpen: true,
          focus: true,
          onClick: () => {
            const ok = downloadText(filename, text);
            note.textContent = ok
              ? `${filename} 으로 저장을 시작했어요. 저장이 안 되면 "내용 복사"를 써 주세요.`
              : '이 환경에서는 파일 저장이 막혀 있어요. "내용 복사"를 써 주세요.';
          },
        },
        {
          label: '내용 복사',
          keepOpen: true,
          onClick: async () => {
            const ok = await copyText(text, field);
            note.textContent = ok
              ? '복사했어요. 메모장 같은 곳에 붙여 넣어 .json 파일로 보관해 주세요.'
              : '복사하지 못했어요. 위 칸의 내용을 직접 선택해 복사해 주세요.';
          },
        },
        { label: '닫기', kind: 'ghost' },
      ],
    });
  }

  function openImport() {
    const fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'file', id: 'import-file' });
    const field = h('textarea', { class: 'textarea', rows: '6', id: 'import-text', placeholder: '내보낸 내용을 여기에 붙여 넣어도 돼요' });
    const note = h('p', { class: 'field__hint', role: 'status' });
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        field.value = await file.text();
        note.textContent = `${file.name} 을 읽었어요. "가져오기"를 누르면 기록에 합쳐요.`;
      } catch {
        note.textContent = '파일을 읽지 못했어요.';
      }
    });
    const dialog = ctx.ui.modal({
      title: '기록 가져오기',
      wide: true,
      body: [
        h('p', null, '이 앱에서 내보낸 파일을 고르거나 내용을 붙여 넣어 주세요. 현재 설정은 그대로 두고, 이미 있는 판은 건너뛰며 새 기록만 합쳐요.'),
        h('label', { class: 'field__label', for: 'import-file' }, '파일 고르기'),
        fileInput,
        h('label', { class: 'field__label', for: 'import-text' }, '또는 내용 붙여넣기'),
        field,
        note,
      ],
      actions: [
        {
          label: '가져오기',
          kind: 'primary',
          keepOpen: true,
          onClick: () => {
            const text = field.value.trim();
            if (!text) {
              note.textContent = '파일을 고르거나 내용을 붙여 넣어 주세요.';
              return;
            }
            const result = ctx.storage.importText(text);
            if (!result.ok) {
              note.textContent = result.message;
              return;
            }
            dialog.close();
            ctx.ui.toast(`기록 ${result.added}판을 가져왔어요${result.skipped ? ` (겹치거나 읽을 수 없는 ${result.skipped}판은 건너뜀)` : ''}.`);
            ctx.go('records', { stage, days });
          },
        },
        { label: '취소', kind: 'ghost', focus: true },
      ],
    });
  }

  function confirmClear() {
    ctx.ui.confirm({
      title: '모든 기록을 지울까요?',
      text: `저장된 ${all.length}판의 기록이 모두 사라져요. 되돌릴 수 없으니, 필요하면 먼저 내보내기를 해 주세요.`,
      yes: '모두 지우기',
      no: '취소',
      danger: true,
      onYes: () => {
        ctx.storage.clearRecords();
        ctx.ui.toast('기록을 모두 지웠어요.');
        ctx.go('records', { stage, days });
      },
    });
  }

  const el = h('main', { class: 'screen screen--records' },
    h('header', { class: 'page-head' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onClick: () => ctx.go('home') }, '← 처음'),
      h('h1', { class: 'page-head__title', tabindex: '-1', 'data-screen-title': '' }, '기록')),
    ctx.storage.persistent ? null : h('p', { class: 'notice' }, '이 환경에서는 기록이 기기에 저장되지 않아요. 창을 닫으면 사라져요.'),
    h('div', { class: 'filters' },
      radioGroup({
        name: 'rec-stage',
        legend: '단계',
        options: [1, 2, 3].map((s) => ({ value: s, label: `${s} ${MODES[s].shortLabel}` })),
        value: stage,
        onChange: (value) => {
          stage = value;
          render();
        },
      }),
      radioGroup({
        name: 'rec-days',
        legend: '기간',
        options: [{ value: 30, label: '최근 30일' }, { value: 0, label: '전체' }],
        value: days,
        onChange: (value) => {
          days = value;
          render();
        },
      })),
    body,
    h('section', { class: 'card', 'aria-labelledby': 'data-title' },
      h('h2', { class: 'card__title', id: 'data-title' }, '기록 관리'),
      h('p', { class: 'field__hint' }, '기록은 이 기기의 브라우저에만 저장돼요. 브라우저 데이터를 지우면 함께 사라지니 가끔 내보내 두세요.'),
      h('div', { class: 'actions actions--left' },
        h('button', { type: 'button', class: 'btn', onClick: openExport, disabled: all.length === 0 }, '내보내기'),
        h('button', { type: 'button', class: 'btn', onClick: openImport }, '가져오기'),
        h('button', { type: 'button', class: 'btn btn--danger-ghost', onClick: confirmClear, disabled: all.length === 0 }, '모두 지우기'))));

  render();

  return {
    el,
    destroy() {
      destroyed = true;
      cleanupCharts();
      ctx.audio.stopAll();
    },
  };
}
