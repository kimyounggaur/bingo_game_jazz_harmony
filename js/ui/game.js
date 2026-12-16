// 게임 화면 (설계 문서 8장, 10.3 / 게임-리마스터-설계문서 4.1~4.4)

import { CPU_LEVELS, TIMING } from '../config.js';
import { CHORDS, KEYS } from '../theory.js';
import { answerLabels } from '../modes.js';
import { countMarks } from '../judge.js';
import { Match, GameRunner } from '../game.js';
import { newBests } from '../stats.js';
import { h, svg, replace } from './dom.js';
import { createBoardView } from './boardview.js';
import { mascotSvg, mascotFor, LINES as MASCOT_LINES, MASCOT_NAME } from './mascot.js';
import { showCelebration } from './celebrate.js';

/** 정답 안내 문구에 쓰는, 실제로 들린 소리 설명 */
function heardText(entry) {
  const base = CHORDS[entry.card].label;
  if (entry.sound.kind === 'sub') return `들린 소리 ${entry.soundLabel} · ${base}의 대리`;
  if (entry.sound.kind === 'tension') return `들린 소리 ${entry.soundLabel} · ${base}에 텐션 ${entry.sound.tension}`;
  return '';
}

/**
 * 안내 문구 조각을 문장으로 잇는다. 뒤에 조각이 더 있는데 문장 끝 부호(. ! ? …)로 끝나지 않으면 마침표를 붙인다.
 * 예: ['✕ 시간 초과! 정답은 Em7', '컴퓨터가 빙고를 만들었어요.'] → '✕ 시간 초과! 정답은 Em7. 컴퓨터가 빙고를 만들었어요.'
 * @param {string[]} parts
 */
export function joinFeedback(parts) {
  return parts
    .map((p, i) => (i < parts.length - 1 && !/[.!?…]$/.test(p) ? `${p}.` : p))
    .join(' ');
}

/** 게임 부제 (설계 8장 T1): "C·F키 · 12초 · 목표 1줄" */
export function gameSubtitle(config) {
  const keys = config.keys.map((k) => (KEYS[k] ? KEYS[k].label : k)).join('·');
  const time = config.timeLimitSec > 0 ? `${config.timeLimitSec}초` : '시간 제한 없음';
  return `${keys}키 · ${time} · 목표 ${config.targetLines}줄`;
}

/** 칸 색 범례 (설계 8장 T16) */
const LEGEND = [['maj7', 'maj7'], ['m7', 'm7'], ['7', '7'], ['m7b5', 'm7♭5']];

/** 게임 화면 아이콘: 24×24, 선 2.4, 둥근 끝, currentColor (설계 3.6) */
function gameIcon(kind) {
  const base = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.4',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
    class: `gicon gicon--${kind}`,
  };
  const p = (d) => svg('path', { d });
  const head = (cx, cy) => svg('ellipse', { cx, cy, rx: '3', ry: '2.2', transform: `rotate(-20 ${cx} ${cy})` });
  switch (kind) {
    case 'exit':
      return svg('svg', base, p('M19 12H5.5'), p('M11 6l-6 6 6 6'));
    case 'pause':
      return svg('svg', { ...base, 'stroke-width': '3' }, p('M9 6v12'), p('M15 6v12'));
    case 'replay':
      return svg('svg', base, p('M19.5 12a7.5 7.5 0 1 1-2.2-5.3'), p('M19.5 4v4.5H15'));
    case 'clock':
      return svg('svg', base, svg('circle', { cx: '12', cy: '12', r: '8.5' }), p('M12 7.5V12l3 2'));
    case 'reference': // 소리굽쇠
      return svg('svg', base, p('M8.5 3v7a3.5 3.5 0 0 0 7 0V3'), p('M12 13.5V21'));
    case 'arp': // 계단처럼 올라가는 음표 머리 3개
      return svg('svg', base, head(6, 18), head(12, 12.5), head(18, 7));
    case 'tones': // 위아래로 쌓인 동그라미 4개
      return svg('svg', base,
        svg('circle', { cx: '10.5', cy: '4.6', r: '2.1' }),
        svg('circle', { cx: '13.5', cy: '9.5', r: '2.1' }),
        svg('circle', { cx: '10.5', cy: '14.4', r: '2.1' }),
        svg('circle', { cx: '13.5', cy: '19.3', r: '2.1' }));
    case 'noTension': // 음표 머리 4개 중 맨 위 1개에 빗금
      return svg('svg', base,
        svg('circle', { cx: '12', cy: '4.6', r: '2.1' }),
        p('M7.5 7.8l9-6.4'),
        svg('circle', { cx: '12', cy: '10.2', r: '2.1' }),
        svg('circle', { cx: '12', cy: '15', r: '2.1' }),
        svg('circle', { cx: '12', cy: '19.8', r: '2.1' }));
    case 'roman': // 글자 "ii" (Fredoka)
      return h('span', { class: 'gicon gicon--roman', 'aria-hidden': 'true' }, 'ii');
    default:
      return null;
  }
}

/** 위 줄 아이콘 버튼: 이름은 버튼 안의 숨은 글과 title (설계 4.1) */
function gameIconButton({ cls, name, icon, onClick }) {
  return h('button', { type: 'button', class: `iconbtn ${cls}`, title: name, onClick },
    gameIcon(icon),
    h('span', { class: 'sr-only' }, name));
}

export function gameScreen(ctx, { config, seed }) {
  const match = new Match(config, seed);
  const mode = match.mode;
  const target = match.config.targetLines;
  const needsProgression = mode.rules.needsProgression;
  let destroyed = false;
  let exitIntent = false;
  let resuming = false;
  let resumeToken = 0;
  let lastResumeMode = 'replay';
  let pauseModal = null;
  let celebrateModal = null;
  let lastBingoLine = null; // 축하 창 글에 쓰는, 마지막으로 생긴 내 빙고 줄 (4.5)
  let starting = false;
  let timerInterval = null;
  let deadline = 0;
  let limitMs = 0;
  let noteTimer = null;
  const soundingTimers = [];

  // ----- 위쪽 줄: 아이콘 버튼 2개, 제목과 부제 (게임-리마스터-설계문서 4.1) -----
  const topbar = h('header', { class: 'game__top' },
    gameIconButton({ cls: 'game__exit', name: '나가기', icon: 'exit', onClick: requestExit }),
    h('div', { class: 'game__title' },
      h('h1', null, mode.label),
      h('p', { class: 'game__sub' }, gameSubtitle(match.config))),
    gameIconButton({ cls: 'game__pause', name: '일시정지', icon: 'pause', onClick: () => requestPause() }));

  // ----- 상대 카드: 말랑이, 작은 판, 줄 수 -----
  const rivalFace = h('div', { class: 'rival__face' }, mascotSvg('idle'));
  const rivalTalk = h('p', { class: 'rival__talk' }, MASCOT_LINES.ready);
  let mascotMood = 'idle';
  const cpuBoard = createBoardView({ board: match.cpuBoard, variant: 'mini', showNames: false, label: `${MASCOT_NAME} 판` });
  const cpuCount = h('b', null, '0');
  const rivalCard = h('section', { class: 'rival', 'aria-label': '상대' },
    rivalFace,
    h('div', { class: 'rival__text' },
      h('p', { class: 'rival__who' },
        h('span', { class: 'rival__name' }, MASCOT_NAME),
        h('span', { class: 'rival__level' }, `컴퓨터 · ${CPU_LEVELS[match.config.cpuLevel].label}`)),
      rivalTalk),
    h('div', { class: 'rival__score' },
      cpuBoard.el,
      h('span', { class: 'rival__lines' }, cpuCount, ` / ${target}줄`)));

  // ----- 호출 카드 -----
  const countEl = h('span', { class: 'call__count' }, '호출 ', h('b', null, '0'), ` / ${match.total}`);
  const timerText = h('span', { class: 'call__secs' });
  const timeEl = h('span', { class: 'call__time', hidden: match.config.timeLimitSec === 0 }, gameIcon('clock'), timerText);
  const statusEl = h('p', { class: 'call__status', role: 'status', 'aria-live': 'polite' }, '준비 중…');
  const replayButton = h('button', {
    type: 'button',
    class: 'btn btn--replay',
    title: '다시 듣기',
    disabled: true,
    onClick: () => useHint('replay'),
  }, gameIcon('replay'), h('span', { class: 'sr-only' }, '다시 듣기'), h('kbd', { class: 'kbd', 'aria-hidden': 'true' }, 'Space'));
  const timerBar = h('div', { class: 'timer__bar' });
  const timerEl = h('div', { class: 'timer', hidden: match.config.timeLimitSec === 0 },
    h('div', {
      class: 'timer__track',
      role: 'progressbar',
      'aria-label': '남은 시간',
      'aria-valuemin': '0',
      'aria-valuemax': String(match.config.timeLimitSec),
      'aria-valuenow': String(match.config.timeLimitSec),
    }, timerBar));

  const hintDefs = [
    { type: 'reference', label: '기준음', icon: 'reference', key: 'R' },
    { type: 'arp', label: '나눠 듣기', icon: 'arp' },
    { type: 'tones', label: '구성음', icon: 'tones' },
    { type: 'roman', label: '로마숫자', icon: 'roman' },
  ];
  // 3단계: 보이는 글은 짧게, 읽어 줄 이름은 원래대로 (설계 4.1, T14)
  if (match.config.stage === 3) hintDefs.push({ type: 'noTension', label: '텐션 빼기', name: '텐션 빼고 듣기', icon: 'noTension' });
  const hintButtons = hintDefs.map((def) => h('button', {
    type: 'button',
    class: 'btn btn--hint',
    disabled: true,
    dataset: { hint: def.type },
    onClick: () => useHint(def.type),
  },
  gameIcon(def.icon),
  def.name
    ? [h('span', { class: 'btn--hint__label', 'aria-hidden': 'true' }, def.label), h('span', { class: 'sr-only' }, def.name)]
    : h('span', { class: 'btn--hint__label' }, def.label),
  def.key ? h('kbd', { class: 'kbd', 'aria-hidden': 'true' }, def.key) : null));

  const hintEl = h('p', { class: 'call__hint' });
  const feedbackEl = h('p', { class: 'call__feedback', role: 'status', 'aria-live': 'polite' });

  const callPanel = h('section', { class: 'call', 'aria-label': '호출' },
    h('div', { class: 'call__head' }, countEl, timeEl),
    h('div', { class: 'call__main' },
      replayButton,
      h('div', { class: 'call__text' }, statusEl, feedbackEl, hintEl)),
    timerEl);
  const hintRow = h('div', { class: `call__hints call__hints--${hintButtons.length}`, role: 'group', 'aria-label': '힌트' }, hintButtons);

  // ----- 판 -----
  const board = createBoardView({
    board: match.myBoard,
    variant: 'main',
    label: '내 판. 방향키로 움직이고 Enter로 고릅니다.',
    onPress: (cell) => runner.press(cell),
  });
  board.setEnabled(false);

  // ----- 아래 줄: 내 빙고, 칸 색 범례 -----
  const myCount = h('b', null, '0');
  const foot = h('footer', { class: 'game__foot' },
    h('span', { class: 'score__mine' }, '내 빙고 ', myCount, ` / ${target}줄`),
    h('ul', { class: 'legend', 'aria-label': '칸 색: 코드 성질' },
      LEGEND.map(([quality, text]) => h('li', { class: 'legend__item' },
        h('span', { class: 'legend__swatch', dataset: { quality }, 'aria-hidden': 'true' }), text))));

  const keyGuide = h('p', { class: 'game__keys' },
    h('kbd', { class: 'kbd' }, 'Space'), ' 다시 듣기 · ',
    h('kbd', { class: 'kbd' }, 'R'), ' 기준음 · ',
    h('kbd', { class: 'kbd' }, 'Esc'), ' 일시정지');

  const el = h('main', { class: 'screen screen--game' },
    topbar,
    rivalCard,
    callPanel,
    hintRow,
    h('div', { class: 'game__board board-plate' }, board.el),
    foot,
    keyGuide);

  if (match.config.guideOn) board.setGuide(match.progressions('my'));
  updateCpuLabel();

  // ----- 진행 -----
  const runner = new GameRunner({
    match,
    audio: ctx.audio,
    emit: onEvent,
    referenceFirst: config.referenceFirst !== false,
    timers: ctx.timers,
    now: ctx.now,
  });

  function onEvent(type, payload) {
    if (destroyed) return;
    if (type === 'call') onCall(payload);
    else if (type === 'answer') onAnswer(payload);
    else if (type === 'ignored') onIgnored(payload);
    else if (type === 'hint') onHint(payload);
    else if (type === 'resolved') onResolved(payload);
    else if (type === 'bingo') onBingo(payload);
    else if (type === 'paused') onPaused(payload);
    else if (type === 'ended') onEnded(payload);
  }

  function setHintsEnabled(enabled) {
    replayButton.disabled = !enabled;
    for (const button of hintButtons) button.disabled = !enabled;
  }

  /** 질문 글. kind: '' | 'good' | 'bad' (설계 4.3) */
  function setStatus(text, kind = '') {
    statusEl.textContent = text;
    statusEl.className = `call__status${kind ? ` is-${kind}` : ''}`;
  }

  /** 말랑이 표정과 말. 움직임은 사용자가 누른 뒤에만 (소리가 나는 동안에는 움직이지 않는다) */
  function setMascot(mood, line = null, { animate = false } = {}) {
    if (mood !== mascotMood) {
      mascotMood = mood;
      const face = mascotSvg(mood);
      if (animate) face.classList.add('is-new');
      replace(rivalFace, face);
    }
    if (line !== null) rivalTalk.textContent = line;
  }

  function setAnswering(on) {
    callPanel.classList.toggle('is-answering', on);
  }

  function setFeedback(text, kind = '') {
    feedbackEl.textContent = text;
    feedbackEl.className = `call__feedback${kind ? ` is-${kind}` : ''}`;
  }

  function clearSounding() {
    while (soundingTimers.length) ctx.timers.clear(soundingTimers.pop());
    board.setSounding(null);
  }

  function stopTimerUi() {
    if (timerInterval !== null) clearInterval(timerInterval);
    timerInterval = null;
  }

  function paintTimer(remainingMs) {
    const ratio = limitMs > 0 ? Math.max(0, Math.min(1, remainingMs / limitMs)) : 1;
    timerBar.style.transform = `scaleX(${ratio})`;
    const sec = Math.ceil(remainingMs / 1000);
    timerText.textContent = `${Math.max(0, sec)}초`;
    timerBar.parentNode.setAttribute('aria-valuenow', String(Math.max(0, sec)));
    const low = limitMs > 0 && remainingMs <= 3000;
    timerEl.classList.toggle('is-low', low);
    timeEl.classList.toggle('is-low', low);
  }

  function onCall({ call, replay }) {
    stopTimerUi();
    clearSounding();
    countEl.querySelector('b').textContent = String(call.number);
    setStatus(replay ? '다시 들려드려요…' : '듣는 중…');
    setMascot('think', replay ? null : MASCOT_LINES.listening);
    setAnswering(false);
    setHintsEnabled(false);
    board.setEnabled(false);
    for (const button of hintButtons) button.classList.remove('is-used');
    setFeedback('');
    hintEl.textContent = '';
    if (match.config.alwaysHint === 'tones') hintEl.textContent = `구성음: ${match.hintTexts().tones}`;
    else if (match.config.alwaysHint === 'roman') hintEl.textContent = `로마숫자: ${match.hintTexts().roman}`;
    limitMs = match.config.timeLimitSec * 1000;
    paintTimer(limitMs);
  }

  function onAnswer({ limitMs: limit }) {
    setStatus('어느 코드일까요?');
    setMascot('think');
    setAnswering(true);
    setHintsEnabled(true);
    board.setEnabled(true);
    limitMs = limit;
    if (limit > 0) {
      deadline = ctx.now() + limit;
      paintTimer(limit);
      stopTimerUi();
      timerInterval = setInterval(() => paintTimer(deadline - ctx.now()), 100);
    }
  }

  function onIgnored({ cell }) {
    board.flash(cell, 'ignored');
    setFeedback('이미 표시한 칸이에요. 다른 칸을 골라 주세요.');
    if (noteTimer !== null) clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      noteTimer = null;
      if (!destroyed && runner.state === 'answering') setFeedback('');
    }, 1800);
  }

  function onHint({ type, text }) {
    const button = hintButtons.find((b) => b.dataset.hint === type);
    if (button) button.classList.add('is-used');
    if (type === 'tones') hintEl.textContent = `구성음: ${text}`;
    else if (type === 'roman') hintEl.textContent = `로마숫자: ${text}`;
  }

  function updateCpuLabel() {
    const marked = countMarks(match.cpuMarks);
    cpuBoard.setLabel(`${MASCOT_NAME} 판: ${marked}칸 표시, 빙고 ${cpuCount.textContent}줄`);
  }

  function onResolved(result) {
    stopTimerUi();
    setAnswering(false);
    setHintsEnabled(false);
    board.setEnabled(false);
    if (noteTimer !== null) {
      clearTimeout(noteTimer);
      noteTimer = null;
    }

    // 내 판
    board.setMarks(match.myMarks);
    if (result.outcome === 'correct') board.flash(result.cell, 'correct');
    else if (result.outcome === 'wrong') board.flash(result.cell, 'wrong');
    board.setLines({ bingo: result.my.bingoLines, fullOnly: result.my.fullOnlyLines });
    if (needsProgression) {
      const done = match.progressions('my');
      board.setOrders(done.filter((p) => result.my.bingoLines.includes(p.lineIndex)));
      if (match.config.guideOn) board.setGuide(done);
    }
    myCount.textContent = String(result.my.count);

    // 컴퓨터 판 (내 응답이 끝난 뒤에 갱신한다)
    cpuBoard.setMarks(match.cpuMarks);
    cpuBoard.setLines({ bingo: result.cpu.bingoLines, fullOnly: result.cpu.fullOnlyLines });
    cpuCount.textContent = String(result.cpu.count);
    updateCpuLabel();

    // 안내 문구
    const answers = answerLabels(mode, result.card).join(' 또는 ');
    const heard = heardText(result);
    const parts = [];
    let kind = 'bad';
    if (result.outcome === 'correct') {
      kind = 'good';
      const pressed = CHORDS[result.pressedChordId].label;
      if (heard) parts.push(`✓ 정답! ${pressed} · ${heard}`);
      else if (result.pressedChordId !== result.card) parts.push(`✓ 정답! ${pressed} · ${CHORDS[result.card].label}의 대리 코드 칸`);
      else parts.push(`✓ 정답! ${pressed}`);
    } else if (result.outcome === 'wrong') {
      parts.push(`✕ 아쉬워요. 정답은 ${answers}${heard ? ` (${heard})` : ''} · 누른 칸은 ${CHORDS[result.pressedChordId].label}`);
    } else {
      parts.push(`✕ 시간 초과! 정답은 ${answers}${heard ? ` (${heard})` : ''}`);
    }
    if (result.my.newBingoLines.length > 0) parts.push('빙고!');
    else if (result.my.newFullOnlyLines.length > 0) parts.push('줄은 채웠지만 ii → V → I 가 없어서 빙고는 아니에요.');
    if (result.cpu.newBingoLines.length > 0) parts.push('컴퓨터가 빙고를 만들었어요.');
    setFeedback(joinFeedback(parts), kind);
    if (result.my.newBingoLines.length > 0) setStatus('빙고!', 'good');
    else if (result.outcome === 'correct') setStatus('정답!', 'good');
    else if (result.outcome === 'wrong') setStatus('아쉬워요', 'bad');
    else setStatus('시간이 다 됐어요', 'bad');
    const face = mascotFor(result, { fastMs: TIMING.fastReactionMs });
    setMascot(face.mood, face.line, { animate: true });
    hintEl.textContent = '';

    const newLines = result.my.newBingoLines;
    if (newLines.length > 0) lastBingoLine = newLines[0];
    // 효과음: 내 빙고 줄이 새로 생기면 따라란, 아니면 맞혔을 때 띵 (6장). 일시정지 중이나 판이 끝난 뒤에는 내지 않는다
    const sfx = newLines.length > 0 ? 'tada' : result.outcome === 'correct' ? 'ding' : null;
    if (sfx && !runner.isPaused && runner.state !== 'ended' && typeof ctx.audio.playSfx === 'function') {
      ctx.audio.playSfx(sfx, { enabled: ctx.settings.sfxOn !== false });
    }
  }

  function onBingo({ progression }) {
    const names = progression.chords.map((id) => CHORDS[id].label).join(' → ');
    setStatus(`ii → V → I · ${names}`, 'good');
    clearSounding();
    let offsetMs = 0;
    progression.cells.forEach((cell, i) => {
      const startMs = offsetMs;
      if (startMs === 0) board.setSounding(cell);
      else soundingTimers.push(ctx.timers.set(() => board.setSounding(cell), startMs));
      const sec = TIMING.progressionSec[i] ?? TIMING.progressionSec[TIMING.progressionSec.length - 1];
      offsetMs += sec * 1000;
    });
    soundingTimers.push(ctx.timers.set(() => board.setSounding(null), Math.max(0, offsetMs - 100)));
  }

  function closePauseModal() {
    if (pauseModal) {
      const m = pauseModal;
      pauseModal = null;
      m.close();
    }
  }

  async function resume() {
    if (resuming) return;
    closePauseModal();
    exitIntent = false;
    const token = ++resumeToken;
    resuming = true;
    try {
      // iOS Safari 등에서 앱 전환 후 중단된 AudioContext를 사용자 제스처 시점에 다시 켠다
      const unlocking = ctx.audio.unlock();
      await ctx.waitAudio(unlocking);
      if (destroyed || token !== resumeToken || runner.state === 'quit' || runner.state === 'ended' || exitIntent) return;
      if (typeof document !== 'undefined' && document.hidden) {
        resuming = false;
        if (!runner.isPaused) runner.pause();
        else onPaused({ resumeMode: lastResumeMode });
        return;
      }
      resuming = false;
      runner.resume();
      if (!destroyed && runner.state !== 'ended' && runner.state !== 'quit') board.focus();
    } finally {
      if (token === resumeToken) resuming = false;
    }
  }

  function leave() {
    resumeToken += 1;
    resuming = false;
    closePauseModal();
    runner.quit();
    ctx.go('home');
  }

  function onPaused({ resumeMode } = {}) {
    if (resumeMode) lastResumeMode = resumeMode;
    if (resuming && !exitIntent) return;
    stopTimerUi();
    clearSounding();
    if (noteTimer !== null) {
      clearTimeout(noteTimer);
      noteTimer = null;
    }
    setStatus('일시정지');
    setMascot('idle', MASCOT_LINES.paused, { animate: true });
    setAnswering(false);
    setHintsEnabled(false);
    board.setEnabled(false);
    if (pauseModal) return;
    if (exitIntent) {
      pauseModal = ctx.ui.modal({
        title: '판을 그만둘까요?',
        body: h('p', null, '지금 나가면 이번 판은 기록에 남지 않아요.'),
        onDismiss: resume,
        actions: [
          { label: '계속하기', kind: 'primary', onClick: resume, focus: true },
          { label: '나가기', kind: 'danger', onClick: leave },
        ],
      });
    } else {
      const msg = lastResumeMode === 'replay'
        ? '계속하면 지금 호출을 처음부터 다시 들려드려요.'
        : lastResumeMode === 'ended'
          ? '계속하면 이번 판 결과를 확인해요.'
          : '계속하면 다음 호출로 이어가요.';
      pauseModal = ctx.ui.modal({
        title: '일시정지',
        body: h('p', null, msg),
        onDismiss: resume,
        actions: [
          { label: '계속하기', kind: 'primary', onClick: resume, focus: true },
          { label: '그만두기', kind: 'ghost', onClick: leave },
        ],
      });
    }
  }

  function requestPause() {
    if (resuming) {
      resumeToken += 1;
      resuming = false;
      onPaused({ resumeMode: lastResumeMode });
      return;
    }
    if (runner.isPaused) return;
    runner.pause();
  }

  function requestExit() {
    if (runner.state === 'ended' || runner.state === 'quit') {
      ctx.go('home');
      return;
    }
    resumeToken += 1;
    resuming = false;
    exitIntent = true;
    if (runner.isPaused) {
      closePauseModal();
      onPaused({ resumeMode: lastResumeMode });
    } else if (!runner.pause()) {
      exitIntent = false;
      leave();
    }
  }

  function onEnded({ outcome, record }) {
    stopTimerUi();
    closePauseModal();
    const previous = ctx.storage.loadRecords();
    const bests = newBests(record, previous);
    const saved = ctx.storage.addRecord(record);
    ctx.last = { match, record, outcome, bests, saved: Boolean(saved.ok) && ctx.storage.persistent };
    // 결과 화면으로 바로 가지 않고 게임 화면 위에 축하 창을 띄운다 (4.5, D14)
    setAnswering(false);
    setHintsEnabled(false);
    board.setEnabled(false);
    celebrateModal = showCelebration(ctx, {
      outcome,
      record,
      lastLine: lastBingoLine,
      target,
      onResult: () => {
        celebrateModal = null;
        if (!destroyed) ctx.go('result');
      },
      onAgain: playAgain,
    });
  }

  /** 축하 창의 "한 판 더": 결과 화면을 건너뛰고 같은 설정으로 새 판 (결과 화면의 "한 판 더"와 같은 ctx.startGame) */
  async function playAgain() {
    celebrateModal = null;
    if (starting || destroyed) return;
    starting = true;
    try {
      await ctx.startGame({ onWaiting: () => ctx.ui.toast('소리 준비 중…', 2000) });
    } finally {
      starting = false;
    }
  }

  function useHint(type) {
    if (runner.state === 'answering' && (type === 'replay' || type === 'reference' || type === 'arp' || type === 'noTension')) {
      ctx.audio.unlock();
    }
    const out = runner.hint(type);
    if (out && (type === 'replay' || type === 'reference' || type === 'arp' || type === 'noTension')) board.focus();
    return out;
  }

  function onKey(e) {
    if (e.repeat) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName ? e.target.tagName : '';
    const onBoard = Boolean(e.target && e.target.closest && e.target.closest('.board'));
    if (e.key === ' ' || e.key === 'Spacebar') {
      // 판 밖의 버튼에서는 스페이스가 그 버튼을 누르는 본래 동작을 한다
      if (!onBoard && (tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'A')) return;
      e.preventDefault();
      useHint('replay');
    } else if (e.code === 'KeyR' || e.key === 'r' || e.key === 'R') {
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      useHint('reference');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      requestPause();
    }
  }

  return {
    el,
    match,
    runner,
    board,
    onKey,
    onHide() {
      if (resuming) {
        resumeToken += 1;
        resuming = false;
        if (!runner.isPaused) runner.pause();
        else onPaused({ resumeMode: lastResumeMode });
        return;
      }
      if (['calling', 'answering', 'resolving'].includes(runner.state)) requestPause();
    },
    shown() {
      setStatus('듣는 중…');
      runner.start();
      board.focus();
    },
    destroy() {
      destroyed = true;
      resumeToken += 1;
      resuming = false;
      if (celebrateModal) {
        const m = celebrateModal;
        celebrateModal = null;
        m.close();
      }
      stopTimerUi();
      clearSounding();
      if (noteTimer !== null) clearTimeout(noteTimer);
      if (runner.state !== 'ended' && runner.state !== 'quit') runner.quit();
      replace(el);
    },
  };
}
