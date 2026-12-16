// 시작 화면 (첫화면-개편-설계문서 3~5장)
// 한 칸 배치: 머리 줄(아이콘 3개) → 알림·소리 확인 띠 → 지난 판 → 무엇을 연습할까요?
// → 난이도(접힘) → 도움(접힘) → 바닥글, 그리고 늘 보이는 아래 막대(요약 칩 + 시작하기).

import { CPU_LEVELS, HOME_PRESETS, TIME_LIMITS } from '../config.js';
import { MODES } from '../modes.js';
import { h, svg, replace, radioGroup, toggle, warnLine, fold, setRadioValue, iconButton, choiceCards } from './dom.js';
import { STAGE_CARDS, examplesLabel, keysText, keysMeaning, timeOptionText, presetPatch, levelId, levelHeader, levelNote, helpHeader, guideState, summaryChips, lastGameLine, showFirstBadge } from '../home-model.js';

const DEFAULT_DOCK_H = 136;

const SOUND_TEXT = {
  preparing: '소리 준비 중…',
  played: '도-미-솔과 Cmaj7이 들리면 준비 끝이에요. 안 들리면 기기 음량과 무음 스위치를 확인해 주세요.',
  unavailable: '이 브라우저에서는 소리를 낼 수 없어요.',
};

const ALWAYS_HINT_OPTIONS = [
  { value: 'none', label: '끔' },
  { value: 'tones', label: '구성음' },
  { value: 'roman', label: '로마숫자' },
];

const WARN = {
  hint: '힌트를 띄운 판의 정답은 "힌트 없이 정답"에 세지 않아요.',
  guide: '길잡이를 켠 판의 정답은 "힌트 없이 정답"에 세지 않아요.',
};

/** 아이콘 SVG (설계 4.1) */
function icon(kind) {
  const base = {
    viewBox: '0 0 24 24',
    width: '22',
    height: '22',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
    class: 'iconbtn__icon',
  };
  if (kind === 'sound') {
    return svg('svg', base,
      svg('path', { d: 'M4 9v6h4l5 4V5L8 9H4z' }),
      svg('path', { d: 'M16.5 8.5a5 5 0 0 1 0 7' }),
      svg('path', { d: 'M19 6a8.5 8.5 0 0 1 0 12' }));
  }
  if (kind === 'records') {
    return svg('svg', base,
      svg('path', { d: 'M4 20h16' }),
      svg('rect', { x: '6', y: '11', width: '3', height: '7' }),
      svg('rect', { x: '11', y: '7', width: '3', height: '11' }),
      svg('rect', { x: '16', y: '13', width: '3', height: '5' }));
  }
  return svg('svg', base,
    svg('circle', { cx: '12', cy: '12', r: '9' }),
    svg('path', { d: 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14' }),
    svg('circle', { cx: '12', cy: '17.2', r: '.6', fill: 'currentColor' }));
}

const reducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function homeScreen(ctx) {
  let starting = false;
  let destroyed = false;
  let soundState = 'idle'; // 'idle' | 'preparing' | 'played' | 'unavailable'
  let soundTimer = null;
  let customPicked = false; // "직접"을 누른 뒤인지 (설계 4.6). 저장하지 않는다.
  let resizeObserver = null;
  const records = ctx.storage.loadRecords();
  const html = document.documentElement;

  // ----- 머리 줄 -----
  const soundBtn = iconButton({ action: 'sound', label: '소리', name: '소리 확인', icon: icon('sound'), onClick: soundCheck });
  const header = h('header', { class: 'home__top' },
    h('div', { class: 'home__brand' },
      h('p', { class: 'home__eyebrow' }, '소리로 익히는 재즈 화성'),
      h('h1', { class: 'home__title', tabindex: '-1', 'data-screen-title': '' }, ctx.app.name)),
    h('nav', { class: 'home__tools', 'aria-label': '다른 화면' },
      soundBtn,
      iconButton({ action: 'records', label: '기록', name: '기록 보기', icon: icon('records'), onClick: () => ctx.go('records') }),
      iconButton({ action: 'info', label: '방법', name: '게임 방법', icon: icon('info'), onClick: () => ctx.go('info') })));

  // ----- 알림, 소리 확인 띠, 지난 판 -----
  const audioNote = h('p', { class: 'notice', 'data-role': 'audio-note', hidden: true });
  const band = h('p', { class: 'home__band', role: 'status', hidden: true });

  const last = lastGameLine(records.length ? records[records.length - 1] : null);
  const lastGame = last
    ? h('button', { type: 'button', class: 'lastgame', 'data-action': 'lastgame', onClick: () => ctx.go('records') },
      h('span', { class: 'lastgame__badge', 'data-result': last.result }, last.badge),
      h('span', { class: 'lastgame__text' }, last.text),
      h('span', { class: 'lastgame__more' }, '기록 ›'))
    : null;

  // ----- 무엇을 연습할까요? (단계 카드 + 나오는 조) -----
  const firstBadge = showFirstBadge(records);
  const stageCards = choiceCards({
    name: 'stage',
    legend: '단계',
    options: [1, 2, 3].map((stage) => ({
      value: stage,
      num: stage,
      name: STAGE_CARDS[stage].name,
      badge: stage === 1 && firstBadge ? '처음이면 여기부터' : null,
      desc: STAGE_CARDS[stage].desc,
      examples: STAGE_CARDS[stage].examples,
      examplesLabel: examplesLabel(STAGE_CARDS[stage]),
      arrows: STAGE_CARDS[stage].arrows,
    })),
    value: ctx.settings.stage,
    onChange: (stage) => {
      ctx.updateSettings({ stage });
      renderKeys();
      renderGuide();
      refreshTexts();
    },
  });
  const keysMeaningEl = h('p', { class: 'field__meaning', id: 'keys-meaning' });
  const keysSlot = h('div', { 'data-slot': 'keys' });
  const practice = h('section', { class: 'home__group', 'aria-labelledby': 'practice-title' },
    h('div', { class: 'group__head' },
      h('h2', { class: 'group__title', id: 'practice-title' }, '무엇을 연습할까요?'),
      h('p', { class: 'group__aside' }, '단계마다 규칙이 달라요')),
    stageCards,
    keysSlot);

  /** 단계마다 선택지가 달라서 단계를 바꿀 때만 다시 그린다 */
  function renderKeys() {
    const stage = ctx.settings.stage;
    replace(keysSlot, radioGroup({
      name: 'keys',
      legend: '나오는 조(키)',
      lead: keysMeaningEl,
      describedBy: 'keys-meaning',
      options: MODES[stage].keyOptions.map((keys) => ({ value: keys, label: keysText(keys) })),
      value: ctx.settings.keysByStage[stage],
      onChange: (keys) => {
        ctx.updateSettings({ keysByStage: { ...ctx.settings.keysByStage, [stage]: keys } });
        refreshTexts();
      },
    }));
  }

  // ----- 난이도 (접는 묶음, 설계 4.6) -----
  const levelNoteEl = h('p', { class: 'field__hint', 'data-role': 'level-note', id: 'level-note' });
  const levelFold = fold({
    id: 'level',
    title: '난이도',
    body: [
      radioGroup({
        name: 'level',
        legend: '한 번에 고르기',
        options: [...HOME_PRESETS.map((p) => ({ value: p.id, label: p.label })), { value: 'custom', label: '직접' }],
        value: levelId(ctx.settings, customPicked),
        describedBy: 'level-note',
        onChange: pickLevel,
      }),
      levelNoteEl,
      radioGroup({
        name: 'time',
        legend: '답할 시간',
        aside: '호출 한 번마다',
        options: TIME_LIMITS.map((sec) => ({ value: sec, label: timeOptionText(sec) })),
        value: ctx.settings.timeLimitSec,
        onChange: (sec) => changeLevelRow({ timeLimitSec: sec }),
      }),
      radioGroup({
        name: 'cpu',
        legend: '컴퓨터 상대',
        aside: '먼저 빙고하면 이겨요',
        options: Object.values(CPU_LEVELS).map((level) => ({ value: level.id, label: level.label })),
        value: ctx.settings.cpuLevel,
        onChange: (level) => changeLevelRow({ cpuLevel: level }),
      }),
      radioGroup({
        name: 'target',
        legend: '빙고 목표',
        aside: '몇 줄을 먼저 만들까요',
        options: [1, 2, 3].map((n) => ({ value: n, label: `${n}줄` })),
        value: ctx.settings.targetLines,
        onChange: (n) => changeLevelRow({ targetLines: n }),
      }),
    ],
  });

  /** 한 번에 고르기: 묶음이면 세 값을 한 번에 저장, "직접"이면 값은 두고 아래 줄로 초점을 옮긴다 */
  function pickLevel(id) {
    if (id === 'custom') {
      customPicked = true;
      refreshTexts();
      const time = el.querySelector('input[name="time"]:checked');
      if (time) time.focus();
      ctx.ui.announce('아래에서 하나씩 바꿀 수 있어요');
      return;
    }
    customPicked = false;
    const patch = presetPatch(id);
    ctx.updateSettings(patch);
    setRadioValue(el, 'time', patch.timeLimitSec);
    setRadioValue(el, 'cpu', patch.cpuLevel);
    setRadioValue(el, 'target', patch.targetLines);
    refreshTexts();
    ctx.ui.announce(`난이도 ${levelNote(ctx.settings)}`);
  }

  /** 답할 시간·컴퓨터·목표 중 하나를 바꾸면 맞는 묶음을 다시 계산한다 */
  function changeLevelRow(patch) {
    ctx.updateSettings(patch);
    setRadioValue(el, 'level', levelId(ctx.settings, customPicked));
    refreshTexts();
  }

  // ----- 도움 (접는 묶음, 설계 4.7) -----
  const hintWarn = warnLine('hint-warn', WARN.hint);
  const guideWarn = warnLine('guide-warn', WARN.guide);
  const guideSlot = h('div', { 'data-slot': 'guide' });
  const helpFold = fold({
    id: 'help',
    title: '도움',
    body: [
      toggle({
        id: 'reference-first',
        label: '기준음 먼저 듣기',
        checked: ctx.settings.referenceFirst,
        hint: '코드 앞에 도(C) 소리를 들려줘요.',
        hintId: 'reference-hint',
        onChange: (on) => {
          ctx.updateSettings({ referenceFirst: on });
          refreshTexts();
        },
      }),
      radioGroup({
        name: 'always-hint',
        legend: '판에 힌트 띄우기',
        options: ALWAYS_HINT_OPTIONS,
        value: ctx.settings.alwaysHint,
        describedBy: 'always-hint-desc',
        after: [h('p', { class: 'field__hint', id: 'always-hint-desc' }, '호출마다 구성음이나 로마숫자를 미리 보여 줘요.'), hintWarn],
        onChange: (value) => {
          ctx.updateSettings({ alwaysHint: value });
          refreshTexts();
        },
      }),
      guideSlot,
      // 겉모습과 효과음 (게임-리마스터-설계문서 7.1, D16). 바꾸면 저장하고 ctx.updateSettings가 applyLook을 부른다
      toggle({
        id: 'tile-colors',
        label: '칸을 코드 성질 색으로',
        checked: ctx.settings.tileColors !== false,
        hint: 'maj7 민트, m7 라벤더, 7 살구, m7♭5 분홍으로 칠해요.',
        hintId: 'tile-colors-hint',
        onChange: (on) => ctx.updateSettings({ tileColors: on }),
      }),
      toggle({
        id: 'sfx-on',
        label: '효과음',
        checked: ctx.settings.sfxOn !== false,
        hint: '맞히면 띵, 빙고면 따라란 소리를 내요. 코드 소리는 그대로예요.',
        hintId: 'sfx-hint',
        onChange: (on) => ctx.updateSettings({ sfxOn: on }),
      }),
    ],
  });

  /** 진행 길잡이 줄. 1단계는 꺼진 모양으로 누를 수 없게 그리고, 저장 값은 건드리지 않는다 (F6) */
  function renderGuide() {
    const state = guideState(ctx.settings);
    replace(guideSlot, toggle({
      id: 'guide-on',
      label: '진행 길잡이',
      checked: state.checked,
      disabled: !state.enabled,
      hint: state.enabled ? '판의 ii-V-I 묶음에 옅은 테두리를 보여 줘요.' : '2·3단계에서 켤 수 있어요.',
      hintId: 'guide-hint',
      after: [guideWarn],
      onChange: (on) => {
        ctx.updateSettings({ guideOn: on });
        refreshTexts();
      },
    }));
  }

  /** 경고 글을 보이고 숨기며, 보일 때만 컨트롤의 설명에 잇는다 (숨긴 글을 읽지 않게) */
  function setWarn(warnEl, show, controls, baseId) {
    warnEl.hidden = !show;
    for (const c of controls) c.setAttribute('aria-describedby', show ? `${baseId} ${warnEl.id}` : baseId);
  }

  // ----- 아래 막대 (요약 칩 + 시작하기, 설계 4.9) -----
  const chipButtons = summaryChips(ctx.settings).map((chip) => h('button', {
    type: 'button',
    class: 'chip',
    'data-goto': chip.field,
    onClick: () => goTo(chip.field),
  }));
  const startMain = h('span', { class: 'btn__main' }, '시작하기');
  const startSub = h('span', { class: 'btn__sub' });
  const startBtn = h('button', { type: 'button', class: 'btn btn--primary btn--start', 'data-action': 'start', onClick: start }, startMain, startSub);
  // 막대는 main 안에 둔다: 대화 상자가 열리면 #app에 붙는 inert가 막대에도 걸린다
  const dock = h('div', { class: 'dock' },
    h('div', { class: 'dock__inner' },
      h('div', { class: 'dock__chips', role: 'group', 'aria-label': '지금 설정' }, chipButtons),
      startBtn));

  const el = h('main', { class: 'screen screen--home' },
    header,
    h('p', { class: 'home__lead' }, '코드 소리를 듣고, 내 판에서 그 코드를 찾아 줄을 완성해요.'),
    ctx.storage.persistent ? null : h('p', { class: 'notice' }, '이 환경에서는 기록이 기기에 저장되지 않아요. 창을 닫으면 기록이 사라져요.'),
    audioNote,
    band,
    lastGame,
    practice,
    levelFold.el,
    helpFold.el,
    h('footer', { class: 'home__foot' }, `버전 ${ctx.app.version} · 기록은 이 기기에만 저장돼요`),
    dock);

  /** 글자들을 한꺼번에 새로 쓴다 (설계 5.4) */
  function refreshTexts() {
    const s = ctx.settings;
    keysMeaningEl.textContent = keysMeaning(s.stage, s.keysByStage[s.stage]);
    levelFold.setValue(levelHeader(s, customPicked));
    levelNoteEl.textContent = levelNote(s, customPicked);
    helpFold.setValue(helpHeader(s));
    setWarn(hintWarn, s.alwaysHint !== 'none', el.querySelectorAll('input[name="always-hint"]'), 'always-hint-desc');
    const guideInput = el.querySelector('#guide-on');
    setWarn(guideWarn, guideState(s).checked, guideInput ? [guideInput] : [], 'guide-hint');
    summaryChips(s).forEach((chip, i) => {
      chipButtons[i].textContent = chip.text;
      chipButtons[i].setAttribute('aria-label', chip.label);
    });
    startSub.textContent = `${s.stage}단계`;
  }

  function refreshAudioNote() {
    const status = ctx.audio.status;
    let text = '';
    if (status === 'unavailable') text = '이 브라우저에서는 소리를 낼 수 없어요. 최신 크롬이나 사파리로 열어 주세요.';
    else if (status === 'synth' && ctx.audio.loadError) text = '피아노 소리를 불러오지 못해 간단한 전자음으로 대신하고 있어요.';
    audioNote.textContent = text;
    audioNote.hidden = text === '';
  }

  /** 칩을 누르면 그 설정으로 옮겨 가고 고른 선택지에 초점을 준다 */
  function goTo(field) {
    if (['time', 'cpu', 'target'].includes(field) && !levelFold.isOpen) levelFold.setOpen(true);
    const fieldset = el.querySelector(`fieldset[data-field="${field}"]`);
    if (!fieldset) return;
    if (typeof fieldset.scrollIntoView === 'function') {
      fieldset.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
    const radio = fieldset.querySelector('input:checked') || fieldset.querySelector('input');
    if (radio) radio.focus({ preventScroll: true });
  }

  // ----- 소리 확인 (설계 4.2) -----
  function setBand(text, tone) {
    band.textContent = text;
    band.hidden = false;
    if (tone) band.dataset.tone = tone;
    else delete band.dataset.tone;
  }

  function clearSoundTimer() {
    if (soundTimer !== null) ctx.timers.clear(soundTimer);
    soundTimer = null;
  }

  async function soundCheck() {
    if (soundState === 'preparing') return;
    // 소리 켜기는 누른 순간에 시작해야 한다
    const unlocking = ctx.audio.unlock();
    soundState = 'preparing';
    clearSoundTimer();
    soundBtn.classList.remove('is-playing');
    // disabled를 쓰면 키보드 초점이 빠지므로 aria-disabled로 막는다 (설계 7.3)
    soundBtn.setAttribute('aria-disabled', 'true');
    setBand(SOUND_TEXT.preparing, null);
    try {
      await ctx.waitAudio(unlocking);
    } finally {
      if (!destroyed) soundBtn.removeAttribute('aria-disabled');
    }
    if (destroyed) return;
    if (ctx.audio.status === 'unavailable') {
      soundState = 'unavailable';
      setBand(SOUND_TEXT.unavailable, 'warn');
      return;
    }
    const ms = ctx.audio.playSoundCheck();
    soundState = 'played';
    setBand(SOUND_TEXT.played, 'good');
    soundBtn.classList.add('is-playing');
    soundTimer = ctx.timers.set(() => {
      soundTimer = null;
      soundBtn.classList.remove('is-playing');
    }, ms || 2500);
  }

  // ----- 시작하기 -----
  function setStartWaiting(waiting) {
    startMain.textContent = waiting ? '소리 준비 중…' : '시작하기';
    startSub.hidden = waiting;
    if (waiting) startBtn.setAttribute('aria-busy', 'true');
    else startBtn.removeAttribute('aria-busy');
  }

  async function start() {
    if (starting) return;
    starting = true;
    startBtn.setAttribute('aria-disabled', 'true');
    try {
      // 반드시 누른 순간에 부른다 (브라우저가 소리를 켜게 하려면)
      await ctx.startGame({
        onWaiting: () => {
          if (!destroyed) setStartWaiting(true);
        },
      });
    } finally {
      starting = false;
      if (!destroyed) {
        startBtn.removeAttribute('aria-disabled');
        setStartWaiting(false);
      }
    }
  }

  renderKeys();
  renderGuide();
  refreshTexts();
  refreshAudioNote();
  const stopAudio = ctx.onAudio(refreshAudioNote);

  // 아래 막대 높이를 재서 내용과 짧은 알림이 막대 밑에 깔리지 않게 한다 (설계 3.5)
  html.classList.add('has-dock');
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(() => {
      const height = Math.round(dock.getBoundingClientRect().height);
      if (height > 0) html.style.setProperty('--dock-h', `${height}px`);
    });
    resizeObserver.observe(dock);
  } else {
    html.style.setProperty('--dock-h', `${DEFAULT_DOCK_H}px`);
  }

  return {
    el,
    destroy() {
      destroyed = true;
      clearSoundTimer();
      if (resizeObserver) resizeObserver.disconnect();
      resizeObserver = null;
      html.classList.remove('has-dock');
      html.style.removeProperty('--dock-h');
      stopAudio();
      ctx.audio.stopAll();
    },
  };
}
