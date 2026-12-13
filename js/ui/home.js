// 시작 화면 (설계 문서 10.2)

import { CPU_LEVELS, TIME_LIMITS } from '../config.js';
import { keysLabel } from '../theory.js';
import { MODES, modeOf } from '../modes.js';
import { h, replace, radioGroup, toggle } from './dom.js';

const STAGE_NOTES = {
  1: '줄 5칸을 모두 채우면 빙고예요.',
  2: '줄을 다 채우고, 그 줄 안에 ii → V → I 가 순서대로 이어져 있어야 빙고예요.',
  3: '텐션과 대리 코드가 섞여 들려요. G7과 D♭7처럼 기능이 같은 칸은 같은 호출로 봐요.',
};

const timeLabel = (sec) => (sec === 0 ? '없음' : `${sec}초`);

/** '1단계 코드 빙고 · C+F · 12초 · 컴퓨터 쉬움 · 1줄' */
export function settingsSummary(settings) {
  const mode = modeOf(settings.stage);
  return [
    mode.label,
    `${keysLabel(settings.keysByStage[settings.stage])}키`,
    settings.timeLimitSec === 0 ? '시간 제한 없음' : `제한 ${settings.timeLimitSec}초`,
    `컴퓨터 ${CPU_LEVELS[settings.cpuLevel].label}`,
    `목표 ${settings.targetLines}줄`,
  ].join(' · ');
}

export function homeScreen(ctx) {
  let starting = false;
  let destroyed = false;
  const summary = h('p', { class: 'home__summary' });
  const startButton = h('button', { type: 'button', class: 'btn btn--primary btn--xl', onClick: start }, '바로 시작');
  const audioNote = h('p', { class: 'notice', hidden: true });
  const soundNote = h('p', { class: 'home__soundnote', role: 'status' });
  const stageNote = h('p', { class: 'field__hint' });
  const keysSlot = h('div');
  const guideSlot = h('div');

  function refreshSummary() {
    summary.textContent = settingsSummary(ctx.settings);
    stageNote.textContent = STAGE_NOTES[ctx.settings.stage];
  }

  function refreshAudioNote() {
    const status = ctx.audio.status;
    let text = '';
    if (status === 'unavailable') text = '이 브라우저에서는 소리를 낼 수 없어요. 최신 크롬이나 사파리로 열어 주세요.';
    else if (status === 'synth' && ctx.audio.loadError) text = '피아노 소리를 불러오지 못해 간단한 전자음으로 대신하고 있어요.';
    audioNote.textContent = text;
    audioNote.hidden = text === '';
  }

  function renderKeys() {
    const stage = ctx.settings.stage;
    replace(keysSlot, radioGroup({
      name: 'keys',
      legend: '키',
      options: MODES[stage].keyOptions.map((keys) => ({ value: keys, label: keysLabel(keys) })),
      value: ctx.settings.keysByStage[stage],
      onChange: (keys) => {
        ctx.updateSettings({ keysByStage: { ...ctx.settings.keysByStage, [stage]: keys } });
        refreshSummary();
      },
    }));
  }

  function renderGuideToggle() {
    if (ctx.settings.stage < 2) {
      replace(guideSlot);
      return;
    }
    replace(guideSlot, toggle({
      id: 'guide-on',
      label: '진행 길잡이',
      checked: ctx.settings.guideOn,
      hint: '판에서 ii-V-I 묶음에 옅은 테두리를 보여 줘요. 켜면 그 판의 정답은 "힌트 없이 정답"으로 세지 않아요.',
      onChange: (on) => ctx.updateSettings({ guideOn: on }),
    }));
  }

  async function start() {
    if (starting) return;
    starting = true;
    startButton.disabled = true;
    try {
      await ctx.startGame({
        onWaiting: () => {
          startButton.textContent = '소리 준비 중…';
        },
      });
    } finally {
      starting = false;
      startButton.disabled = false;
      startButton.textContent = '바로 시작';
    }
  }

  async function soundCheck() {
    const unlocking = ctx.audio.unlock();
    soundNote.textContent = '소리 준비 중…';
    await ctx.waitAudio(unlocking);
    if (destroyed) return;
    if (ctx.audio.status === 'unavailable') {
      soundNote.textContent = '이 브라우저에서는 소리를 낼 수 없어요.';
      return;
    }
    ctx.audio.playSoundCheck();
    soundNote.textContent = '도-미-솔과 Cmaj7이 들리면 준비 끝이에요. 안 들리면 기기 음량과 무음 스위치를 확인해 주세요.';
  }

  const settingsCard = h('section', { class: 'card', 'aria-labelledby': 'settings-title' },
    h('h2', { class: 'card__title', id: 'settings-title' }, '설정'),
    radioGroup({
      name: 'stage',
      legend: '단계',
      options: [1, 2, 3].map((stage) => ({ value: stage, label: `${stage} ${MODES[stage].shortLabel}` })),
      value: ctx.settings.stage,
      onChange: (stage) => {
        ctx.updateSettings({ stage });
        renderKeys();
        renderGuideToggle();
        refreshSummary();
      },
    }),
    stageNote,
    keysSlot,
    radioGroup({
      name: 'time',
      legend: '제한시간',
      options: TIME_LIMITS.map((sec) => ({ value: sec, label: timeLabel(sec) })),
      value: ctx.settings.timeLimitSec,
      onChange: (sec) => {
        ctx.updateSettings({ timeLimitSec: sec });
        refreshSummary();
      },
    }),
    radioGroup({
      name: 'cpu',
      legend: '컴퓨터',
      options: Object.values(CPU_LEVELS).map((level) => ({ value: level.id, label: level.label })),
      value: ctx.settings.cpuLevel,
      onChange: (level) => {
        ctx.updateSettings({ cpuLevel: level });
        refreshSummary();
      },
    }),
    radioGroup({
      name: 'target',
      legend: '목표 줄 수',
      options: [1, 2, 3].map((n) => ({ value: n, label: `${n}줄` })),
      value: ctx.settings.targetLines,
      onChange: (n) => {
        ctx.updateSettings({ targetLines: n });
        refreshSummary();
      },
    }),
    toggle({
      id: 'reference-first',
      label: '기준음 먼저 듣기',
      checked: ctx.settings.referenceFirst,
      hint: '호출마다 도(C) 소리를 먼저 들려줘요.',
      onChange: (on) => ctx.updateSettings({ referenceFirst: on }),
    }),
    radioGroup({
      name: 'always-hint',
      legend: '힌트 항상 보이기',
      options: [
        { value: 'none', label: '없음' },
        { value: 'tones', label: '구성음' },
        { value: 'roman', label: '로마숫자' },
      ],
      value: ctx.settings.alwaysHint,
      hint: '켜면 그 판의 정답은 "힌트 없이 정답"으로 세지 않아요.',
      onChange: (value) => ctx.updateSettings({ alwaysHint: value }),
    }),
    guideSlot);

  const el = h('main', { class: 'screen screen--home' },
    h('header', { class: 'home__head' },
      h('p', { class: 'home__eyebrow' }, '소리로 익히는 재즈 화성'),
      h('h1', { class: 'home__title', tabindex: '-1', 'data-screen-title': '' },
        ctx.app.name,
        ctx.app.nameIsProvisional ? h('span', { class: 'tag', title: '이름은 아직 정해지지 않았어요' }, '가칭') : null),
      h('p', { class: 'home__lead' }, '코드 소리를 듣고 내 판에서 그 코드를 찾아 줄을 완성하세요.')),
    ctx.storage.persistent ? null : h('p', { class: 'notice' }, '이 환경에서는 기록이 기기에 저장되지 않아요. 창을 닫으면 기록이 사라져요.'),
    audioNote,
    h('section', { class: 'home__start' }, startButton, summary),
    h('nav', { class: 'home__links', 'aria-label': '다른 화면' },
      h('button', { type: 'button', class: 'btn', onClick: soundCheck }, '소리 확인'),
      h('button', { type: 'button', class: 'btn', onClick: () => ctx.go('records') }, '기록 보기'),
      h('button', { type: 'button', class: 'btn', onClick: () => ctx.go('info') }, '규칙 안내')),
    soundNote,
    settingsCard,
    h('footer', { class: 'home__foot' }, `버전 ${ctx.app.version} · 기록은 이 기기에만 저장돼요`));

  renderKeys();
  renderGuideToggle();
  refreshSummary();
  refreshAudioNote();
  const stopAudio = ctx.onAudio(refreshAudioNote);

  return {
    el,
    destroy() {
      destroyed = true;
      stopAudio();
      ctx.audio.stopAll();
    },
  };
}
