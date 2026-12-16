// 게임 화면 (설계 문서 8장, 10.3)

import { CPU_LEVELS } from '../config.js';
import { CHORDS, keysLabel } from '../theory.js';
import { answerLabels } from '../modes.js';
import { countMarks } from '../judge.js';
import { Match, GameRunner } from '../game.js';
import { newBests } from '../stats.js';
import { h, replace } from './dom.js';
import { createBoardView } from './boardview.js';

/** 정답 안내 문구에 쓰는, 실제로 들린 소리 설명 */
function heardText(entry) {
  const base = CHORDS[entry.card].label;
  if (entry.sound.kind === 'sub') return `들린 소리 ${entry.soundLabel} · ${base}의 대리`;
  if (entry.sound.kind === 'tension') return `들린 소리 ${entry.soundLabel} · ${base}에 텐션 ${entry.sound.tension}`;
  return '';
}

export function gameScreen(ctx, { config, seed }) {
  const match = new Match(config, seed);
  const mode = match.mode;
  const target = match.config.targetLines;
  const needsProgression = mode.rules.needsProgression;
  let destroyed = false;
  let exitIntent = false;
  let resuming = false;
  let lastResumeMode = 'replay';
  let pauseModal = null;
  let timerInterval = null;
  let deadline = 0;
  let limitMs = 0;
  let noteTimer = null;
  const soundingTimers = [];

  // ----- 위쪽 줄 -----
  const topbar = h('div', { class: 'game__top' },
    h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onClick: requestExit }, '나가기'),
    h('div', { class: 'game__title' },
      h('strong', null, mode.label),
      h('span', null, `${keysLabel(match.config.keys)}키`)),
    h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onClick: () => requestPause() }, '일시정지'));

  // ----- 호출 영역 -----
  const countEl = h('div', { class: 'call__count' }, h('span', { class: 'call__countlabel' }, '호출'), h('b', null, '0'), ` / ${match.total}`);
  const statusEl = h('div', { class: 'call__status', role: 'status', 'aria-live': 'polite' }, '준비 중…');
  const replayButton = h('button', { type: 'button', class: 'btn btn--replay', disabled: true, onClick: () => useHint('replay') },
    h('span', { class: 'btn__icon', 'aria-hidden': 'true' }, '↻'), '다시 듣기',
    h('kbd', { class: 'kbd', 'aria-hidden': 'true' }, 'Space'));
  const timerBar = h('div', { class: 'timer__bar' });
  const timerText = h('span', { class: 'timer__text' });
  const timerEl = h('div', { class: 'timer', hidden: match.config.timeLimitSec === 0 },
    h('div', {
      class: 'timer__track',
      role: 'progressbar',
      'aria-label': '남은 시간',
      'aria-valuemin': '0',
      'aria-valuemax': String(match.config.timeLimitSec),
      'aria-valuenow': String(match.config.timeLimitSec),
    }, timerBar),
    timerText);

  const hintDefs = [
    { type: 'reference', label: '기준음', key: 'R' },
    { type: 'arp', label: '나눠 듣기' },
    { type: 'tones', label: '구성음' },
    { type: 'roman', label: '로마숫자' },
  ];
  if (match.config.stage === 3) hintDefs.push({ type: 'noTension', label: '텐션 빼고 듣기' });
  const hintButtons = hintDefs.map((def) => h('button', {
    type: 'button',
    class: 'btn btn--hint',
    disabled: true,
    dataset: { hint: def.type },
    onClick: () => useHint(def.type),
  }, def.label, def.key ? h('kbd', { class: 'kbd', 'aria-hidden': 'true' }, def.key) : null));

  const hintEl = h('p', { class: 'call__hint' });
  const feedbackEl = h('p', { class: 'call__feedback', role: 'status', 'aria-live': 'polite' });

  const callPanel = h('section', { class: 'call', 'aria-label': '호출' },
    h('div', { class: 'call__head' }, countEl, statusEl),
    replayButton,
    timerEl,
    h('div', { class: 'call__hints', role: 'group', 'aria-label': '힌트' }, hintButtons),
    h('div', { class: 'call__info' }, hintEl, feedbackEl));

  // ----- 판 -----
  const board = createBoardView({
    board: match.myBoard,
    variant: 'main',
    label: '내 판. 방향키로 움직이고 Enter로 고릅니다.',
    onPress: (cell) => runner.press(cell),
  });
  board.setEnabled(false);
  const cpuBoard = createBoardView({ board: match.cpuBoard, variant: 'mini', showNames: false, label: '컴퓨터 판' });

  const myCount = h('b', null, '0');
  const cpuCount = h('b', null, '0');
  const statusRow = h('section', { class: 'score', 'aria-label': '점수' },
    h('div', { class: 'score__side' },
      h('span', { class: 'score__label' }, '내 빙고'),
      h('span', { class: 'score__value' }, myCount, ` / ${target}줄`)),
    h('div', { class: 'score__side score__side--cpu' },
      h('div', null,
        h('span', { class: 'score__label' }, `컴퓨터 (${CPU_LEVELS[match.config.cpuLevel].label})`),
        h('span', { class: 'score__value' }, cpuCount, ` / ${target}줄`)),
      cpuBoard.el));

  const el = h('main', { class: 'screen screen--game' },
    h('h1', { class: 'sr-only' }, `${mode.label} 게임`),
    topbar,
    h('div', { class: 'game__body' },
      callPanel,
      h('div', { class: 'game__board board-plate' }, board.el),
      statusRow));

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

  function setStatus(text) {
    statusEl.textContent = text;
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
    timerEl.classList.toggle('is-low', limitMs > 0 && remainingMs <= 3000);
  }

  function onCall({ call, replay }) {
    stopTimerUi();
    clearSounding();
    countEl.querySelector('b').textContent = String(call.number);
    setStatus(replay ? '다시 들려드려요…' : '듣는 중…');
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
    cpuBoard.setLabel(`컴퓨터 판: 25칸 중 ${marked}칸 표시, 빙고 ${cpuCount.textContent}줄`);
  }

  function onResolved(result) {
    stopTimerUi();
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
    setFeedback(parts.join(' '), kind);
    setStatus(result.outcome === 'correct' ? '정답' : result.outcome === 'wrong' ? '오답' : '시간 초과');
    hintEl.textContent = '';
  }

  function onBingo({ progression }) {
    const names = progression.chords.map((id) => CHORDS[id].label).join(' → ');
    setStatus(`ii → V → I · ${names}`);
    clearSounding();
    const steps = [0, 1000, 2000];
    progression.cells.forEach((cell, i) => {
      if (steps[i] === 0) board.setSounding(cell);
      else soundingTimers.push(ctx.timers.set(() => board.setSounding(cell), steps[i]));
    });
    soundingTimers.push(ctx.timers.set(() => board.setSounding(null), 3900));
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
    resuming = true;
    closePauseModal();
    exitIntent = false;
    try {
      // iOS Safari 등에서 앱 전환 후 중단된 AudioContext를 사용자 제스처 시점에 다시 켠다
      const unlocking = ctx.audio.unlock();
      await ctx.waitAudio(unlocking);
      if (destroyed || runner.state === 'quit' || runner.state === 'ended' || exitIntent) return;
      runner.resume();
      board.focus();
    } finally {
      resuming = false;
    }
  }

  function leave() {
    closePauseModal();
    runner.quit();
    ctx.go('home');
  }

  function onPaused({ resumeMode } = {}) {
    if (resumeMode) lastResumeMode = resumeMode;
    stopTimerUi();
    clearSounding();
    if (noteTimer !== null) {
      clearTimeout(noteTimer);
      noteTimer = null;
    }
    setStatus('일시정지');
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
    if (runner.isPaused) return;
    runner.pause();
  }

  function requestExit() {
    if (runner.state === 'ended' || runner.state === 'quit') {
      ctx.go('home');
      return;
    }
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
    ctx.go('result');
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
      if (['calling', 'answering', 'resolving'].includes(runner.state)) requestPause();
    },
    shown() {
      setStatus('듣는 중…');
      runner.start();
      board.focus();
    },
    destroy() {
      destroyed = true;
      stopTimerUi();
      clearSounding();
      if (noteTimer !== null) clearTimeout(noteTimer);
      if (runner.state !== 'ended' && runner.state !== 'quit') runner.quit();
      replace(el);
    },
  };
}
