// 화면 점검: 브라우저 없이(jsdom) 앱을 띄워 처음부터 끝까지 눌러 본다.
// 실행: npm install (jsdom 설치, 처음 한 번) → npm run ui-check
// 소리와 시간은 가짜로 바꿔 끼운다. 실제 모양과 소리는 이 점검으로 확인할 수 없다.

import assert from 'node:assert/strict';

let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch {
  console.error('jsdom이 필요해요. 이 폴더에서 "npm install"을 한 번 실행한 뒤 다시 해 주세요.');
  process.exit(2);
}

const dom = new JSDOM('<!DOCTYPE html><html lang="ko"><head></head><body><div id="app"></div></body></html>', {
  url: 'https://jazz-bingo.test/',
  pretendToBeVisual: true,
});
const { window } = dom;
const define = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
define('window', window);
define('document', window.document);
define('navigator', window.navigator);
define('localStorage', window.localStorage);
for (const key of ['HTMLElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'Blob', 'URL', 'getComputedStyle']) {
  define(key, window[key]);
}
window.scrollTo = () => {}; // jsdom에는 없다
globalThis.__JAZZ_BINGO_NO_AUTOBOOT__ = true;

const { createApp } = await import('../js/main.js');
const { createStorage } = await import('../js/storage.js');
const { candidateCells } = await import('../js/cpu.js');
const { TIMING } = await import('../js/config.js');
const { KEYS } = await import('../js/theory.js');

// ----- 가짜 시계와 소리 -----
function fakeClock() {
  let now = 1_800_000_000_000;
  let nextId = 1;
  const pending = new Map();
  return {
    now: () => now,
    timers: {
      set(fn, ms) {
        const id = nextId;
        nextId += 1;
        pending.set(id, { at: now + ms, fn });
        return id;
      },
      clear(id) {
        pending.delete(id);
      },
    },
    advance(ms) {
      const until = now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of pending) {
          if (t.at <= until && (!next || t.at < next.t.at)) next = { id, t };
        }
        if (!next) break;
        pending.delete(next.id);
        now = next.t.at;
        next.t.fn();
      }
      now = until;
    },
    skipDays(days) {
      now += days * 86400000;
    },
  };
}

function fakeAudio() {
  const calls = [];
  return {
    calls,
    status: 'piano',
    unlocked: false,
    loadError: null,
    ready: true,
    prepare() {},
    async unlock() {
      this.unlocked = true;
      return true;
    },
    playCall(midi, { reference = true } = {}) {
      calls.push('call');
      return reference
        ? Math.round((TIMING.referenceSec + TIMING.gapSec + TIMING.chordSec) * 1000)
        : Math.round(TIMING.chordSec * 1000);
    },
    playChord(midi, opts = {}) {
      calls.push(`chord:${opts.mode || 'block'}`);
      return 1600;
    },
    playReference() {
      calls.push('reference');
      return 600;
    },
    playSequence(items) {
      calls.push(`sequence:${items.length}`);
      return 3000;
    },
    playProgression(list) {
      calls.push(`progression:${list.length}`);
      return 4000;
    },
    playSoundCheck() {
      calls.push('soundcheck');
      return 2400;
    },
    sfxScheduled: 0,
    playSfx(name, { enabled = true } = {}) {
      if (!enabled) {
        calls.push(`sfx-off:${name}`);
        return false;
      }
      this.sfxScheduled += 1;
      calls.push(`sfx:${name}`);
      return true;
    },
    stopAll() {
      calls.push('stop');
    },
  };
}

// ----- 점검 도구 -----
const results = [];
let failures = 0;
async function step(name, fn) {
  try {
    await fn();
    results.push(`  ✓ ${name}`);
  } catch (err) {
    failures += 1;
    results.push(`  ✗ ${name}\n      ${String(err && err.stack ? err.stack : err).split('\n').slice(0, 6).join('\n      ')}`);
  }
}

const flush = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setImmediate(resolve));
};
const root = document.getElementById('app');
const $ = (sel, base = document) => base.querySelector(sel);
const $$ = (sel, base = document) => [...base.querySelectorAll(sel)];
const textOf = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
const buttonByText = (text, base = document) => {
  const found = $$('button', base).filter((b) => textOf(b).includes(text) && !b.disabled);
  assert.ok(found.length > 0, `"${text}" 버튼이 없어요`);
  return found[0];
};
const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
const key = (target, init) => target.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
const modal = () => $('.modal');
/** 첫 화면처럼 글자가 바뀌어도 깨지지 않게 data-action으로 찾는다 (첫화면-개편-설계문서 11.2) */
const action = (name, base = document) => {
  const el = $(`[data-action="${name}"]`, base);
  assert.ok(el, `data-action="${name}" 버튼이 없어요`);
  return el;
};
const checkedValue = (name) => {
  const input = $(`input[name="${name}"]:checked`);
  return input ? JSON.parse(input.value) : null;
};
const pickRadio = (name, value) => {
  const input = $$(`input[name="${name}"]`).find((i) => i.value === JSON.stringify(value) || i.value === String(value));
  assert.ok(input, `${name} 에 ${value} 선택지가 없어요`);
  input.checked = true;
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
};

/** 화면 어디에도 깨진 글자가 없는지 본다 */
function assertCleanText(where) {
  const text = textOf(document.body);
  for (const bad of ['undefined', 'NaN', '[object', 'null']) {
    assert.ok(!text.includes(bad), `${where}: 화면 글자에 "${bad}" 가 보여요 → ${text.slice(Math.max(0, text.indexOf(bad) - 40), text.indexOf(bad) + 40)}`);
  }
  // 보이는 버튼은 모두 이름이 있어야 한다
  for (const b of $$('button')) {
    assert.ok(textOf(b) || b.getAttribute('aria-label'), `${where}: 이름 없는 버튼이 있어요`);
  }
  assert.equal($$('h1', root).length, 1, `${where}: 화면 제목(h1)은 하나여야 해요`);
}

const clock = fakeClock();
const audio = fakeAudio();
const storage = createStorage();
const app = createApp({ root, storage, audio, timers: clock.timers, now: clock.now });
const CALL_MS = Math.round((TIMING.referenceSec + TIMING.gapSec + TIMING.chordSec) * 1000);

/** 판이 끝나 축하 창이 떠 있으면 "결과 보기"를 눌러 결과 화면으로 간다 (C6) */
function finishCelebration() {
  const box = $('.modal--celebrate');
  assert.ok(box, '판이 끝나면 축하 창이 떠야 해요');
  click(buttonByText('결과 보기', box));
}

/**
 * 지금 게임 화면에서 한 호출을 처리한다. how: 'correct' | 'wrong' | 'timeout'
 * toResult: 판이 끝나면 축하 창에서 결과 화면으로 넘어간다 (끄면 축하 창이 떠 있는 채로 둔다)
 */
function answerOnce(how, { toResult = true } = {}) {
  const screen = app.currentScreen;
  const { match, runner, board } = screen;
  if (runner.state === 'calling') clock.advance(CALL_MS + 5);
  assert.equal(runner.state, 'answering', `응답을 기다리는 상태여야 해요 (지금: ${runner.state})`);
  const card = match.current.card;
  const good = candidateCells(match.myBoard, match.myMarks, card, match.mode);
  let type = how;
  if (type === 'correct' && good.length === 0) type = 'timeout';
  if (type === 'correct') {
    click(board.cells[good[0]]);
    assert.ok(board.cells[good[0]].classList.contains('is-marked'), '맞힌 칸이 표시되어야 해요');
  } else if (type === 'wrong') {
    const wrong = match.myBoard.findIndex((id, i) => !match.myMarks[i] && !good.includes(i));
    if (wrong < 0) type = 'timeout';
    else {
      click(board.cells[wrong]);
      assert.ok(!board.cells[wrong].classList.contains('is-marked'), '틀린 칸은 표시되면 안 돼요');
    }
  }
  if (type === 'timeout') {
    const limit = match.config.timeLimitSec * 1000;
    assert.ok(limit > 0, '제한시간이 없는 판에서는 시간 초과를 만들 수 없어요');
    clock.advance(limit + 5);
  }
  // 정답 확인 → (빙고면 진행 재생) → 다음 호출 또는 끝
  if (toResult) clock.advance(6000);
  else {
    // 축하 창을 지켜볼 때는 창이 뜨는 순간 멈춘다 (색종이가 지워지기 전)
    for (let t = 0; t < 6000 && !document.querySelector('.modal--celebrate'); t += 50) clock.advance(50);
  }
  if (toResult && app.screen === 'game' && runner.state === 'ended') finishCelebration();
  return type;
}

/** 한 판을 끝까지 한다. plan(호출 번호) 이 'correct' | 'wrong' | 'timeout' 을 돌려준다. */
function playToEnd(plan) {
  let guard = 0;
  while (app.screen === 'game') {
    guard += 1;
    assert.ok(guard <= 40, '판이 끝나지 않아요');
    answerOnce(plan(guard));
  }
  return guard;
}

async function startFromHome() {
  click(action('start'));
  await flush();
}

// ===== 1. 처음 열기 =====
await step('처음 열면 시작 화면과 3장면 안내가 보인다', async () => {
  assert.equal(app.screen, 'home');
  assert.ok(modal(), '처음 안내 대화 상자가 떠야 해요');
  assert.ok(root.hasAttribute('inert'), '대화 상자가 떠 있는 동안 뒤 화면은 잠겨야 해요');
  assert.equal($$('.guide__dot').length, 3);
  click(buttonByText('소리', modal()));
  await flush();
  assert.ok(audio.calls.includes('soundcheck'), '안내의 소리 확인이 소리를 내야 해요');
  click(buttonByText('다음', modal()));
  click(buttonByText('다음', modal()));
  assert.ok($('.rulefig', modal()), '세 번째 장면에 진행 규칙 그림이 있어야 해요');
  click(buttonByText('시작하기', modal()));
  await flush();
  assert.equal(modal(), null);
  assert.ok(!root.hasAttribute('inert'));
  assert.equal(storage.loadSettings().seen.intro, true, '안내를 본 것이 저장되어야 해요');
});

await step('시작 화면: 제목, 설정 이름, 요약 칩, 단계 카드', async () => {
  assertCleanText('시작 화면');
  assert.ok(textOf($('.home__title')).includes('투파이브 빙고'));
  assert.ok(!textOf($('.home__title')).includes('가칭'), '첫 화면 제목에는 가칭 표시를 두지 않아요 (D6)');
  for (const name of ['나오는 조(키)', '답할 시간', '컴퓨터 상대', '빙고 목표', '판에 힌트 띄우기']) {
    assert.ok($$('.field__legend').some((el) => textOf(el).includes(name)), `설정에 "${name}" 이 있어야 해요`);
  }
  assert.deepEqual($$('.chip[data-goto]').map((c) => c.dataset.goto), ['stage', 'keys', 'time', 'cpu', 'target'], '요약 칩 5개');
  assert.ok($$('.chip[data-goto]').every((c) => c.getAttribute('aria-label') && c.getAttribute('aria-label').startsWith(textOf(c))), '칩의 읽는 이름은 보이는 글로 시작해야 해요');
  assert.equal(textOf($('.btn__sub', action('start'))), '1단계');
  assert.ok($('.dock', root) && $('main', root).contains($('.dock')), '아래 막대는 main 안에 있어야 해요');
  assert.ok(document.documentElement.classList.contains('has-dock'), '첫 화면에서는 has-dock 이 붙어야 해요');
  // 단계 카드 (C6)
  const cards = $$('.choice__item');
  assert.equal(cards.length, 3, '단계 카드 3장');
  assert.ok(textOf(cards[0]).includes('코드 빙고') && textOf(cards[0]).includes('Cmaj7'), '1단계 카드에 이름과 예시');
  assert.ok($('.choice__chips[aria-label]', cards[1]).getAttribute('aria-label').includes('순서'), '2단계 예시는 순서로 읽혀야 해요');
  // 기록이 없을 때 (C12)
  assert.equal($('.lastgame'), null, '기록이 없으면 지난 판 줄이 없어요');
  assert.ok(textOf($('.badge', cards[0])).includes('처음이면 여기부터'), '기록이 없으면 1단계 카드에 표가 있어요');
  // 난이도와 도움 묶음은 접혀 있다
  assert.equal($('#fold-level-btn').getAttribute('aria-expanded'), 'false');
  assert.ok($('#fold-level-body').hidden);
  assert.equal(checkedValue('level'), 'normal', '기본값은 보통으로 보여요');
  assert.equal(textOf($('#fold-level-btn .fold__value')), '보통');
  assert.equal(textOf($('#fold-help-btn .fold__value')), '기준음');
});

await step('시작 화면: 단계를 바꾸면 키 선택지와 길잡이 설정이 바뀌고 저장된다', async () => {
  pickRadio('stage', 2);
  await flush();
  assert.equal(storage.loadSettings().stage, 2);
  assert.ok(!$('#guide-on').disabled, '2단계에서는 진행 길잡이를 켤 수 있어요');
  assert.ok($$('[data-field="keys"] .seg__label').some((l) => textOf(l) === 'C + F + B♭'), '2단계 키 선택지에 C + F + B♭ 이 있어야 해요');
  assert.ok(textOf($('#keys-meaning')).includes('장조 코드가 섞여 나와요'), '키 뜻 글');
  assert.equal(textOf($('.chip[data-goto="stage"]')), '2단계', '단계 칩');
  assert.equal(textOf($('.btn__sub', action('start'))), '2단계');
  // 길잡이를 켜 둔 채로 1단계로 가도 저장 값은 그대로 (C7)
  const guide = $('#guide-on');
  guide.checked = true;
  guide.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(storage.loadSettings().guideOn, true);
  assert.ok(!$('#guide-warn').hidden, '길잡이를 켜면 경고 글이 보여요');
  pickRadio('stage', 1);
  await flush();
  assert.equal(storage.loadSettings().stage, 1);
  const guide1 = $('#guide-on');
  assert.ok(guide1 && guide1.disabled && !guide1.checked, '1단계에서는 길잡이가 꺼진 모양으로 누를 수 없어요');
  assert.ok(guide1.closest('.field').classList.contains('is-off'));
  assert.ok($('#guide-warn').hidden, '1단계에서는 길잡이 경고가 없어요');
  assert.equal(storage.loadSettings().guideOn, true, '1단계로 바꿔도 길잡이 저장 값은 그대로예요');
  assert.ok($$('[data-field="keys"] .seg__label').some((l) => textOf(l) === 'C'), '1단계 키 선택지');
  // 원래대로 끈다
  pickRadio('stage', 2);
  await flush();
  $('#guide-on').checked = false;
  $('#guide-on').dispatchEvent(new window.Event('change', { bubbles: true }));
  pickRadio('stage', 1);
  await flush();
  assert.equal(storage.loadSettings().guideOn, false);
});

await step('시작 화면: 난이도 한 번 고르기와 아래 세 줄이 서로 맞춰진다', async () => {
  // C8: 도전을 고르면 세 값이 한 번에 저장되고 칩이 바뀐다
  pickRadio('level', 'hard');
  let s = storage.loadSettings();
  assert.deepEqual([s.timeLimitSec, s.cpuLevel, s.targetLines], [8, 'hard', 2]);
  assert.equal(checkedValue('time'), 8);
  assert.equal(checkedValue('cpu'), 'hard');
  assert.equal(checkedValue('target'), 2);
  assert.equal(textOf($('.chip[data-goto="time"]')), '8초');
  assert.equal(textOf($('.chip[data-goto="target"]')), '목표 2줄');
  assert.equal(textOf($('#fold-level-btn .fold__value')), '도전');
  // C9: 한 줄을 바꾸면 맞는 묶음(없으면 직접)으로 다시 계산된다
  pickRadio('time', 0);
  assert.equal(storage.loadSettings().timeLimitSec, 0);
  assert.equal(checkedValue('level'), 'custom', '시간 없음·어려움·2줄은 맞는 묶음이 없어요');
  assert.equal(textOf($('#fold-level-btn .fold__value')), '직접 조정');
  assert.ok(textOf($('[data-role="level-note"]')).startsWith('하나씩 고른 설정이에요'));
  pickRadio('cpu', 'easy');
  pickRadio('target', 1);
  assert.equal(checkedValue('level'), 'easy', '시간 없음·쉬움·1줄은 편하게');
  // "직접"은 값을 바꾸지 않고, 우연히 묶음과 같아져도 직접을 유지한다
  pickRadio('level', 'custom');
  assert.equal(checkedValue('level'), 'custom');
  assert.equal(storage.loadSettings().timeLimitSec, 0);
  pickRadio('time', 12);
  assert.equal(checkedValue('level'), 'custom', '직접을 누른 뒤에는 묶음과 같아져도 직접을 유지해요');
  pickRadio('level', 'normal');
  s = storage.loadSettings();
  assert.deepEqual([s.timeLimitSec, s.cpuLevel, s.targetLines], [12, 'easy', 1]);
  assert.equal(textOf($('.chip[data-goto="time"]')), '12초');
  // C10: 힌트 띄우기를 켜면 경고가 보이고 컨트롤 설명에 이어진다
  assert.ok($('#hint-warn').hidden);
  pickRadio('always-hint', 'tones');
  assert.ok(!$('#hint-warn').hidden, '힌트를 띄우면 경고 글이 보여요');
  assert.ok($('input[name="always-hint"]').getAttribute('aria-describedby').includes('hint-warn'));
  assert.ok(textOf($('#fold-help-btn .fold__value')).includes('구성음 띄우기'));
  pickRadio('always-hint', 'none');
  assert.ok($('#hint-warn').hidden);
  assert.ok(!$('input[name="always-hint"]').getAttribute('aria-describedby').includes('hint-warn'));
  // 묶음 머리를 누르면 aria-expanded가 바뀐다
  click($('#fold-help-btn'));
  assert.equal($('#fold-help-btn').getAttribute('aria-expanded'), 'true');
  assert.ok(!$('#fold-help-body').hidden);
  click($('#fold-help-btn'));
  assert.equal($('#fold-help-btn').getAttribute('aria-expanded'), 'false');
  assertCleanText('난이도를 바꾼 시작 화면');
});

await step('시작 화면: 칩을 누르면 그 설정으로 옮겨 가고 초점이 간다', async () => {
  // C11
  assert.equal($('#fold-level-btn').getAttribute('aria-expanded'), 'false', '난이도 묶음은 접혀 있어요');
  click($('.chip[data-goto="cpu"]'));
  assert.equal($('#fold-level-btn').getAttribute('aria-expanded'), 'true', '난이도 칩은 묶음을 펼쳐요');
  assert.equal(document.activeElement, $('input[name="cpu"]:checked'), '초점이 컴퓨터 상대의 고른 선택지로 가요');
  click($('.chip[data-goto="stage"]'));
  assert.equal(document.activeElement, $('input[name="stage"]:checked'));
  click($('.chip[data-goto="keys"]'));
  assert.equal(document.activeElement, $('input[name="keys"]:checked'));
});

await step('소리 확인 버튼이 소리를 낸다', async () => {
  const before = audio.calls.filter((c) => c === 'soundcheck').length;
  const btn = action('sound');
  assert.equal(btn.getAttribute('aria-label'), '소리 확인');
  click(btn);
  assert.equal(btn.getAttribute('aria-disabled'), 'true', '준비 중에는 다시 누를 수 없어요');
  click(btn); // 준비 중에 다시 눌러도 무시
  await flush();
  assert.equal(audio.calls.filter((c) => c === 'soundcheck').length, before + 1);
  assert.ok(!btn.hasAttribute('aria-disabled'));
  const band = $('.home__band');
  assert.ok(!band.hidden && textOf(band).includes('준비 끝'), '소리 확인 띠');
  assert.ok(btn.classList.contains('is-playing'));
  clock.advance(2500);
  assert.ok(!btn.classList.contains('is-playing'), '소리가 끝나면 원래대로');
  assert.ok(textOf(band).includes('준비 끝'), '띠 글은 남아 있어요');
});

// ===== 2. 1단계 한 판 =====
await step('1단계: 시작하기를 누르면 게임 화면이 열리고 첫 호출이 나온다', async () => {
  // C15: 두 번 빨리 눌러도 게임은 한 번만 열린다
  const callsBefore = audio.calls.filter((c) => c === 'call').length;
  const startBtn = action('start');
  click(startBtn);
  click(startBtn);
  await flush();
  assert.equal(app.screen, 'game');
  assert.equal(audio.calls.filter((c) => c === 'call').length, callsBefore + 1, '게임이 한 번만 열려야 해요');
  assert.ok(!document.documentElement.classList.contains('has-dock'), '첫 화면을 떠나면 has-dock 을 떼요');
  assertCleanText('게임 화면');
  const { board } = app.currentScreen;
  assert.equal(board.cells.length, 25);
  assert.ok(board.cells.every((c) => c.getAttribute('aria-label')), '모든 칸에 읽어 줄 이름이 있어야 해요');
  const longCells = board.cells.filter((c) => textOf($('.cell__name', c)).length >= 5);
  assert.ok(longCells.length > 0 && longCells.every((c) => $('.cell__name', c).classList.contains('cell__name--long')), '5글자 이상 코드 칸에는 cell__name--long 이 붙어야 해요');
  // C1: 칸마다 코드 성질(data-quality)이 붙어 색이 정해진다
  const QUALITIES = ['maj7', 'm7', '7', 'm7b5'];
  assert.ok($$('.board--main .cell').every((c) => QUALITIES.includes(c.dataset.quality)), '게임 판 25칸 모두 data-quality 가 있어야 해요');
  assert.ok($('.game__board').classList.contains('board-plate'), '판 받침(board-plate)이 있어야 해요');
  // C4: 위 줄 아이콘 버튼은 버튼 안의 숨은 글로 이름을 가진다
  assert.ok(buttonByText('나가기').classList.contains('game__exit'), '나가기 아이콘 버튼');
  assert.ok(buttonByText('일시정지').classList.contains('game__pause'), '일시정지 아이콘 버튼');
  // C5: 부제가 설정과 맞는다
  const cfg = app.currentScreen.match.config;
  const time = cfg.timeLimitSec > 0 ? `${cfg.timeLimitSec}초` : '시간 제한 없음';
  assert.equal(textOf($('.game__sub')), `${cfg.keys.map((k) => KEYS[k].label).join('·')}키 · ${time} · 목표 ${cfg.targetLines}줄`);
  assert.equal(textOf($('.game__title h1')), '1단계 코드 빙고');
  // 상대 카드: 말랑이 얼굴, 이름, 수준 칩, 작은 판 (말은 저절로 읽히지 않는다)
  assert.ok($('.rival .rival__face svg.mascot'), '말랑이 얼굴');
  assert.equal(textOf($('.rival__name')), '말랑이');
  assert.ok(textOf($('.rival__level')).startsWith('컴퓨터 · '));
  assert.ok($('.board--mini').getAttribute('aria-label').startsWith('말랑이 판'));
  assert.equal($('.rival [aria-live]'), null, '말랑이 말에는 aria-live 를 걸지 않아요');
  assert.equal(textOf($('.rival__talk')), '음… 나도 듣는 중이야');
  assert.ok($('.game__foot .score__mine') && $$('.legend li').length === 4, '아래 줄: 내 빙고와 범례 4개');
  assert.ok(audio.calls.includes('call'), '첫 호출 소리가 나야 해요');
  assert.ok(textOf($('.call__count')).includes('1'), '호출 번호가 1이어야 해요');
  assert.equal($$('.btn--hint').length, 4, '1단계 힌트 버튼은 4개');
  assert.ok($$('.btn--hint').every((b) => b.disabled), '듣는 동안에는 힌트를 못 눌러요');
});

await step('1단계: 듣는 동안 누른 칸은 무시되고, 소리가 끝나면 누를 수 있다', async () => {
  const { match, runner, board } = app.currentScreen;
  click(board.cells[0]);
  assert.equal(match.log.length, 0, '듣는 동안 누른 것은 기록되면 안 돼요');
  clock.advance(CALL_MS + 5);
  assert.equal(runner.state, 'answering');
  assert.ok($$('.btn--hint').every((b) => !b.disabled));
  assert.ok(!$('.timer').hidden, '제한시간이 있으면 시간 막대가 보여야 해요');
});

await step('1단계: 힌트(다시 듣기, 기준음, 나눠 듣기, 구성음, 로마숫자)와 단축키', async () => {
  const { match } = app.currentScreen;
  click(buttonByText('구성음'));
  assert.ok(textOf($('.call__hint')).startsWith('구성음:'), '구성음 힌트 글이 보여야 해요');
  click(buttonByText('로마숫자'));
  assert.ok(textOf($('.call__hint')).startsWith('로마숫자:'));
  click(buttonByText('나눠 듣기'));
  assert.ok(audio.calls.includes('chord:arp'));
  assert.equal($$('.btn--hint.is-used').length, 3, '쓴 힌트 3개가 표시되어야 해요');
  const before = audio.calls.length;
  key(document.body, { key: 'r', code: 'KeyR' });
  assert.equal(audio.calls[audio.calls.length - 1], 'reference', 'R 키로 기준음');
  key(document.body, { key: ' ', code: 'Space' });
  assert.ok(audio.calls.length > before + 2, 'Space 키로 다시 듣기');
  assert.ok(match.current, '힌트를 써도 호출은 그대로');
});

await step('1단계: 방향키로 칸을 옮기고 Enter로 고른다 (정답)', async () => {
  const { match, runner, board } = app.currentScreen;
  if (runner.state === 'calling') clock.advance(CALL_MS + 5);
  const good = candidateCells(match.myBoard, match.myMarks, match.current.card, match.mode);
  assert.ok(good.length > 0);
  board.cells[0].focus();
  key(board.cells[0], { key: 'ArrowRight' });
  assert.equal(document.activeElement, board.cells[1], '오른쪽 방향키로 옆 칸으로');
  key(board.cells[1], { key: 'ArrowDown' });
  assert.equal(document.activeElement, board.cells[6], '아래 방향키로 아래 칸으로');
  // 버튼의 Enter는 브라우저가 클릭으로 바꿔 준다
  click(board.cells[good[0]]);
  assert.ok(board.cells[good[0]].classList.contains('is-marked'));
  assert.ok(['정답!', '빙고!'].includes(textOf($('.call__status'))), `질문 글: ${textOf($('.call__status'))}`);
  assert.ok($('.call__status').classList.contains('is-good'));
  assert.ok(['오, 빠르다!', '맞혔네!', '으앗, 한 줄 다 찼어?', '나도 한 줄!'].includes(textOf($('.rival__talk'))), `말랑이: ${textOf($('.rival__talk'))}`);
  // C2: 맞힌 칸에는 SVG 체크 배지
  assert.ok($('.cell__check svg path', board.cells[good[0]]), '맞힌 칸에 체크 배지(svg)가 있어야 해요');
  assert.ok(board.cells[good[0]].classList.contains('is-correct'));
  assert.ok(textOf($('.call__feedback')).includes('정답'), '정답 안내가 보여야 해요');
  assert.ok(['sfx:ding', 'sfx:tada'].includes(audio.calls[audio.calls.length - 1]), `맞히면 효과음 (마지막 소리: ${audio.calls[audio.calls.length - 1]})`);
  assert.equal(match.log[0].outcome, 'correct');
  assert.equal(match.log[0].hinted, true, '힌트를 쓴 호출로 기록되어야 해요');
  clock.advance(6000);
});

await step('1단계: 이미 표시한 칸은 무시, 오답과 시간 초과는 정답을 알려 준다', async () => {
  const { match, runner, board } = app.currentScreen;
  clock.advance(CALL_MS + 5);
  assert.equal(runner.state, 'answering');
  const marked = match.myMarks.findIndex(Boolean);
  click(board.cells[marked]);
  assert.equal(runner.state, 'answering', '표시한 칸을 눌러도 호출은 계속');
  assert.ok(textOf($('.call__feedback')).includes('이미 표시한 칸'));
  // C2: 틀린 칸은 0.9초 동안 is-wrong 이고 ✕ 배지가 보인다
  {
    const good = candidateCells(match.myBoard, match.myMarks, match.current.card, match.mode);
    const wrongIndex = match.myBoard.findIndex((id, i) => !match.myMarks[i] && !good.includes(i));
    assert.ok(wrongIndex >= 0);
    const cell = board.cells[wrongIndex];
    click(cell);
    assert.ok(cell.classList.contains('is-wrong'), '틀린 칸에 is-wrong 이 붙어야 해요');
    assert.ok($('.cell__x svg path', cell), '틀린 칸에 ✕ 배지(svg)가 있어야 해요');
    assert.ok(!cell.classList.contains('is-marked'));
    assert.ok(['아쉬워요', '빙고!'].includes(textOf($('.call__status'))));
    assert.ok(['괜찮아, 다음 거!', '나도 한 줄!'].includes(textOf($('.rival__talk'))), `말랑이: ${textOf($('.rival__talk'))}`);
    await new Promise((r) => setTimeout(r, 950));
    assert.ok(!cell.classList.contains('is-wrong'), '0.9초 뒤 is-wrong 이 떨어져야 해요');
    clock.advance(6000);
  }
  const afterWrong = match.log[match.log.length - 1];
  assert.equal(afterWrong.outcome, 'wrong');
  assert.equal(answerOnce('timeout'), 'timeout');
  assert.equal(match.log[match.log.length - 1].outcome, 'timeout');
});

await step('1단계: Esc 로 일시정지, 계속하면 같은 호출을 다시 듣는다', async () => {
  const { match, runner } = app.currentScreen;
  clock.advance(CALL_MS + 5);
  const number = match.current.number;
  key(document.body, { key: 'Escape' });
  assert.ok(runner.isPaused, '일시정지 상태여야 해요');
  assert.equal(textOf($('.rival__talk')), '잠깐 쉬는 중이야');
  assert.ok(modal() && textOf(modal()).includes('일시정지'));
  clock.advance(60000);
  assert.equal(match.current.number, number, '멈춘 동안에는 시간이 흐르지 않아요');
  click(buttonByText('계속하기', modal()));
  await flush();
  assert.equal(modal(), null);
  assert.ok(!runner.isPaused);
  assert.equal(match.current.number, number);
  assert.equal(runner.state, 'calling', '계속하면 호출을 다시 들려줘요');
});

await step('1단계: 나가기는 확인을 묻고, 계속하기와 Esc(본문 클릭 후)로 판이 이어진다', async () => {
  click(buttonByText('나가기'));
  assert.ok(modal() && textOf(modal()).includes('그만둘까요'));
  click(buttonByText('계속하기', modal()));
  await flush();
  assert.equal(app.screen, 'game');
  click(buttonByText('나가기'));
  assert.ok(modal());
  click($('.modal__body', modal()));
  key(document.body, { key: 'Escape' });
  await flush();
  assert.equal(modal(), null, '대화 상자 본문을 누른 뒤에도 Esc 로 닫혀야 해요');
  assert.equal(app.screen, 'game');
});

await step('1단계: 재개 대기 중 처리 타이머 만료와 나가기→계속하기가 꼬이지 않는다', async () => {
  const { match, runner, board } = app.currentScreen;
  if (runner.state === 'calling') clock.advance(CALL_MS + 5);
  assert.equal(runner.state, 'answering');
  const good = candidateCells(match.myBoard, match.myMarks, match.current.card, match.mode);
  const wrong = match.myBoard.findIndex((id, i) => !match.myMarks[i] && !good.includes(i));
  click(board.cells[wrong]);
  assert.equal(runner.state, 'resolving');

  // resolving 중 일시정지 → 계속하기 대기 중 #afterResolve 만료
  key(document.body, { key: 'Escape' });
  assert.ok(modal(), '처리 중 일시정지 모달');
  const origUnlock = audio.unlock;
  try {
    let release1;
    audio.unlock = () => new Promise((resolve) => {
      release1 = () => resolve(true);
    });
    click(buttonByText('계속하기', modal()));
    assert.equal(modal(), null);
    clock.advance(5000);
    assert.equal(runner.state, 'paused');
    assert.equal(modal(), null, '재개 대기 중에는 모달이 중복으로 열리면 안 돼요');
    release1();
    await flush();
    assert.equal(runner.state, 'calling');
    assert.equal(modal(), null);

    // 재개 대기 중 나가기 → 계속하기 교착 방지
    clock.advance(CALL_MS + 5);
    assert.equal(runner.state, 'answering');
    key(document.body, { key: 'Escape' });
    let release2;
    audio.unlock = () => new Promise((resolve) => {
      release2 = () => resolve(true);
    });
    click(buttonByText('계속하기', modal()));
    click(buttonByText('나가기'));
    assert.ok(modal() && textOf(modal()).includes('그만둘까요'));
    audio.unlock = origUnlock;
    click(buttonByText('계속하기', modal()));
    release2();
    await flush();
    assert.equal(modal(), null);
    assert.ok(!runner.isPaused);
    assert.equal(runner.state, 'calling');
  } finally {
    audio.unlock = origUnlock;
  }
});

let firstRecord = null;
await step('1단계: 끝까지 하면 축하 창이 뜨고, 결과 보기(Esc)로 결과 화면이 열리고 기록이 저장된다', async () => {
  const { runner } = app.currentScreen;
  let guard = 0;
  while (runner.state !== 'ended') {
    guard += 1;
    assert.ok(guard <= 40, '판이 끝나지 않아요');
    answerOnce('correct', { toResult: false });
  }
  // 축하 창 (C6): 기록은 창이 뜨기 전에 이미 저장되어 있다
  assert.equal(app.screen, 'game');
  const box = $('.modal--celebrate');
  assert.ok(box, '판이 끝나면 축하 창이 떠야 해요');
  assert.ok(root.hasAttribute('inert'), '축하 창이 떠 있는 동안 뒤 화면은 잠겨요');
  assert.equal(storage.loadRecords().length, 1, '축하 창이 뜰 때 기록은 이미 저장돼 있어요');
  const { outcome, record } = app.last;
  const expectTitle = outcome.reason === 'deck' ? '카드를 다 불렀어요' : { win: '빙고!', lose: '아쉬워요', draw: '둘 다 빙고!' }[record.result];
  assert.equal(textOf($('.modal__title', box)), expectTitle);
  assert.equal(box.querySelector('.modal__title').tagName, 'H2', '창 제목은 h2');
  assert.ok($('.celebrate__text', box) && textOf($('.celebrate__text', box)).length > 0);
  assert.ok($('.celebrate__face svg.mascot', box), '축하 창에 말랑이 얼굴');
  assert.equal(document.activeElement, buttonByText('결과 보기', box), '처음 초점은 결과 보기');
  assert.ok(buttonByText('한 판 더', box));
  const bits = $$('.confetti .confetti__bit');
  if (record.result === 'win') {
    assert.equal(bits.length, 24, '이기면 색종이 24조각');
    assert.equal($('.confetti').getAttribute('aria-hidden'), 'true');
  }
  if (record.result === 'lose') assert.equal(bits.length, 0, '지면 색종이가 없어요');
  assertCleanText('축하 창');
  clock.advance(TIMING.confettiMs + 500);
  assert.equal($$('.confetti').length, 0, '색종이는 떨어진 뒤 지워져요');
  key(document.body, { key: 'Escape' });
  await flush();
  assert.equal(app.screen, 'result');
  assert.equal($('.modal--celebrate'), null);
  assertCleanText('결과 화면');
  const records = storage.loadRecords();
  assert.equal(records.length, 1, '기록이 1개 저장되어야 해요');
  firstRecord = records[0];
  assert.equal(firstRecord.stage, 1);
  assert.equal($$('.stat').length, 4, '통계 칸 4개');
  // 숫자 카드는 숫자와 단위를 나눠 그려도 글은 그대로 (게임-리마스터-설계문서 4.7)
  const accuracyTile = $$('.stat')[0];
  assert.equal(textOf($('.stat__value', accuracyTile)), `${Math.round((firstRecord.correct / firstRecord.calls) * 100)}%`);
  assert.ok($('.stat__num', accuracyTile) && $('.stat__unit', accuracyTile), '숫자 카드는 숫자와 단위를 나눠 그려요');
  // 버튼 순서 (D19): "한 판 더"가 맨 위, 그 아래 복습하기·처음으로
  const resultButtons = $$('.result__actions button');
  assert.equal(resultButtons.length, 3);
  assert.ok(textOf(resultButtons[0]).startsWith('한 판 더'), '맨 위는 한 판 더');
  assert.ok(textOf(resultButtons[1]).startsWith('복습하기'));
  assert.equal(textOf(resultButtons[2]), '처음으로');
  const wrongTotal = firstRecord.wrong + firstRecord.timeout;
  if (wrongTotal > 0) assert.equal(textOf($('.btn__count', resultButtons[1])), String(wrongTotal), '복습하기 옆 틀린 수');
  if (firstRecord.result === 'win') assert.ok($('.result__title .result__star'), '이긴 판 제목에는 별');
  assert.equal($$('.board--compare').length, 2, '두 판 비교');
  assert.ok(['이겼어요!', '컴퓨터가 이겼어요', '무승부예요'].includes(textOf($('.result__title'))));
  if (firstRecord.result === 'win') assert.ok($('.board--compare .board__line--bingo'), '이긴 판에는 빙고 줄이 그려져야 해요');
});

await step('복습: 틀린 호출 목록과 듣기 버튼', async () => {
  click(buttonByText('복습하기'));
  assert.equal(app.screen, 'review');
  assertCleanText('복습 화면');
  const items = $$('.review__item');
  assert.equal(items.length, firstRecord.wrong + firstRecord.timeout, '틀리거나 놓친 호출 수만큼 보여야 해요');
  assert.ok(items.length >= 2);
  const before = audio.calls.length;
  click(buttonByText('정답 듣기', items[0]));
  await flush();
  assert.ok(audio.calls.length > before, '정답 듣기가 소리를 내야 해요');
  click(buttonByText('번갈아 듣기', items[0]));
  await flush();
  assert.ok(audio.calls.some((c) => c.startsWith('sequence')), '번갈아 듣기');
  assert.equal($$('[role="tab"]').length, 1, '1단계 복습에는 진행 탭이 없어요');
  // C9: 비교 카드 (정답 · 내가 누른 코드 두 칸과 같은 음 줄)
  const misses = app.last.match.log.filter((e) => e.outcome !== 'correct');
  misses.forEach((entry, i) => {
    const item = items[i];
    assert.deepEqual($$('.review__cap', item).map(textOf), ['정답', '내가 누른 코드'], '비교 카드의 두 칸 이름');
    const tiles = $$('.rtile', item);
    assert.equal(tiles.length, 2);
    assert.ok(tiles[0].dataset.quality, '정답 칸은 성질 색');
    assert.ok($('.rtile__badge--good', tiles[0]), '정답 칸에 ✓ 동그라미');
    assert.ok(textOf($('.review__answer', item)).startsWith('정답 '), '읽기용 정답 글');
    if (entry.outcome === 'timeout') {
      assert.ok(tiles[1].classList.contains('rtile--empty'));
      assert.equal(textOf(tiles[1]), '누르지 못했어요');
      assert.equal($('.review__diff', item), null, '누른 코드가 없으면 같은 음 줄도 없어요');
      assert.equal(textOf($('.tag', item)), '시간 초과');
    } else {
      assert.ok($('.rtile__badge--bad', tiles[1]), '누른 코드 칸에 ✕ 동그라미');
      assert.equal(textOf($('.tag', item)), '다른 코드를 골랐어요');
      const diff = textOf($('.review__diff', item));
      assert.ok(/^(같은 음|정답에만): /.test(diff), `같은 음 줄: ${diff}`);
      assert.ok(buttonByText('내가 누른 코드 듣기', item));
    }
  });
  click(buttonByText('결과로 돌아가기'));
  assert.equal(app.screen, 'result');
});

// ===== 3. 2단계 =====
await step('2단계: 처음 시작할 때 진행 규칙 그림을 먼저 보여 준다', async () => {
  click(buttonByText('처음으로'));
  assert.equal(app.screen, 'home');
  // C13: 한 판을 끝내고 오면 지난 판 한 줄이 보이고 첫 표는 없다
  const last = $('.lastgame');
  assert.ok(last, '지난 판 한 줄');
  assert.ok(textOf(last).includes('1단계') && textOf(last).includes('정답률'), textOf(last));
  assert.ok(!textOf(last).includes('null'));
  assert.equal($('.badge'), null, '기록이 생기면 첫 표가 사라져요');
  assertCleanText('지난 판이 있는 시작 화면');
  pickRadio('stage', 2);
  await flush();
  // 길잡이를 켠다
  const guideToggle = $$('input[type="checkbox"]').find((i) => textOf(i.closest('.field')).includes('진행 길잡이'));
  assert.ok(guideToggle, '진행 길잡이 스위치');
  if (!guideToggle.checked) {
    guideToggle.checked = true;
    guideToggle.dispatchEvent(new window.Event('change', { bubbles: true }));
  }
  assert.equal(storage.loadSettings().guideOn, true);
  click(action('start'));
  await flush();
  assert.ok(modal() && $('.rulefig', modal()), '진행 규칙 그림 안내가 떠야 해요');
  click(buttonByText('알겠어요', modal()));
  await flush();
  await flush();
  assert.equal(app.screen, 'game');
  assert.equal(storage.loadSettings().seen.progressionRule, true);
});

let stage2Record = null;
await step('2단계: 길잡이 테두리가 보이고, 빙고 줄에는 ii-V-I 순서 번호가 붙는다', async () => {
  const { match, board } = app.currentScreen;
  assert.equal(match.config.stage, 2);
  assert.ok($$('.board--main .board__guide').length >= 1, '길잡이 테두리가 그려져야 해요');
  assert.ok(match.progressions('my').length >= 1, '판에 ii-V-I 묶음이 있어야 해요');
  let sawBingoPlay = false;
  let guard = 0;
  while (app.screen === 'game') {
    guard += 1;
    assert.ok(guard <= 40);
    const before = audio.calls.filter((c) => c.startsWith('progression')).length;
    answerOnce('correct');
    if (audio.calls.filter((c) => c.startsWith('progression')).length > before) sawBingoPlay = true;
    if (app.screen === 'game' && $('.board--main .board__line--bingo')) {
      assert.ok($$('.board--main .cell.has-order').length >= 3, '빙고 줄의 ii-V-I 칸에 순서 번호가 있어야 해요');
      // C3: 빙고 줄의 칸 5개에 is-bingo
      assert.ok($$('.board--main .cell.is-bingo').length >= 5, '빙고 줄의 칸에 is-bingo 가 붙어야 해요');
    }
  }
  assert.equal(app.screen, 'result');
  assertCleanText('2단계 결과 화면');
  const records = storage.loadRecords();
  stage2Record = records[records.length - 1];
  assert.equal(stage2Record.stage, 2);
  if (stage2Record.myBingos > 0) assert.ok(sawBingoPlay, '내가 빙고를 만들면 진행을 소리로 들려줘야 해요');
  // C3: 결과의 내 판에서도 빙고 줄 칸 5개에 is-bingo
  if (stage2Record.myBingos > 0) assert.ok($$('.board--compare')[0].querySelectorAll('.cell.is-bingo').length >= 5, '빙고 줄의 칸에 is-bingo 가 붙어야 해요');
  assert.ok(textOf($('.legend-note')).includes('점선'), '2단계 결과에는 줄만 완성 설명이 있어야 해요');
});

await step('2단계 복습: 진행 탭에서 묶음을 누르면 소리가 나고 강조된다', async () => {
  click(buttonByText('복습하기'));
  const tabs = $$('[role="tab"]');
  assert.equal(tabs.length, 2, '2단계 복습에는 탭이 2개');
  click(tabs[1]);
  assertCleanText('복습 진행 탭');
  const groups = $$('.review__group');
  assert.ok(groups.length >= 1);
  const before = audio.calls.filter((c) => c.startsWith('progression')).length;
  click(groups[0]);
  await flush();
  assert.equal(audio.calls.filter((c) => c.startsWith('progression')).length, before + 1);
  assert.ok($('.review__board .board__guide.is-active'), '누른 묶음이 판에서 강조되어야 해요');
  click(buttonByText('결과로 돌아가기'));
});

await step('한 판 더: 같은 설정으로 새 판이 시작된다', async () => {
  click(buttonByText('한 판 더'));
  await flush();
  assert.equal(app.screen, 'game');
  assert.equal(app.currentScreen.match.config.stage, 2);
  assert.equal(app.currentScreen.match.log.length, 0);
  // 나가기 → 나가기: 기록에 남지 않는다
  const count = storage.loadRecords().length;
  click(buttonByText('나가기'));
  click(buttonByText('나가기', modal()));
  await flush();
  assert.equal(app.screen, 'home');
  assert.equal(storage.loadRecords().length, count, '그만둔 판은 기록에 남지 않아요');
});

// ===== 4. 3단계 =====
await step('3단계: 텐션 빼고 듣기 힌트가 있고, 대리 코드 칸도 정답으로 인정된다', async () => {
  pickRadio('stage', 3);
  await flush();
  pickRadio('time', 0);
  await flush();
  click(action('start'));
  await flush();
  assert.equal(app.screen, 'game');
  const { match } = app.currentScreen;
  assert.equal(match.config.stage, 3);
  assert.equal($$('.btn--hint').length, 5, '3단계 힌트 버튼은 5개');
  assert.ok($('.timer').hidden, '제한시간 없음이면 시간 막대를 숨겨요');
  clock.advance(CALL_MS + 5);
  click(buttonByText('텐션 빼고 듣기'));
  assert.equal(audio.calls[audio.calls.length - 1], 'chord:block');
  playToEnd((n) => (n % 6 === 0 ? 'wrong' : 'correct'));
  assert.equal(app.screen, 'result');
  assertCleanText('3단계 결과 화면');
  const kinds = new Set(match.log.map((e) => e.sound.kind));
  assert.ok(kinds.has('tension') || kinds.has('sub'), '3단계 호출에는 텐션이나 대리 코드가 섞여야 해요');
});

await step('3단계 복습: 들린 소리와 정답이 다를 때 함께 보여 준다', async () => {
  click(buttonByText('복습하기'));
  assertCleanText('3단계 복습 화면');
  const { last } = app;
  const misses = last.match.log.filter((e) => e.outcome !== 'correct');
  assert.equal($$('.review__item').length, misses.length);
  if (misses.some((e) => e.sound.kind !== 'base')) {
    assert.ok(textOf($('.review__list')).includes('들린 소리'));
  }
  click(buttonByText('처음으로'));
});

// ===== 4-1. 축하 창의 한 판 더, 설정 스위치 2개 =====
await step('축하 창 "한 판 더": 결과 화면 없이 같은 설정으로 새 판, 기록은 1개 늘어난다 (C7)', async () => {
  assert.equal(app.screen, 'home');
  const count = storage.loadRecords().length;
  click(action('start'));
  await flush();
  assert.equal(app.screen, 'game');
  const first = app.currentScreen;
  let guard = 0;
  while (first.runner.state !== 'ended') {
    guard += 1;
    assert.ok(guard <= 40, '판이 끝나지 않아요');
    answerOnce('correct', { toResult: false });
  }
  assert.equal(storage.loadRecords().length, count + 1, '기록이 1개 늘어요');
  const box = $('.modal--celebrate');
  assert.ok(box);
  click(buttonByText('한 판 더', box));
  await flush();
  assert.equal(app.screen, 'game', '결과 화면을 건너뛰고 새 판');
  assert.notEqual(app.currentScreen, first);
  assert.equal(app.currentScreen.match.log.length, 0);
  assert.equal(app.currentScreen.match.config.stage, first.match.config.stage, '같은 설정');
  assert.equal($('.modal--celebrate'), null, '축하 창은 닫혀요');
  assert.ok(!root.hasAttribute('inert'));
  assert.equal(storage.loadRecords().length, count + 1);
  // 새 판은 기록에 남기지 않고 나간다
  click(buttonByText('나가기'));
  click(buttonByText('나가기', modal()));
  await flush();
  assert.equal(app.screen, 'home');
  assert.equal(storage.loadRecords().length, count + 1);
});

await step('설정 스위치: 칸 색을 끄면 html.tiles-plain, 효과음을 끄면 효과음을 예약하지 않는다 (C8)', async () => {
  assert.equal(app.screen, 'home');
  const switchFor = (label) => {
    const input = $$('input[type="checkbox"]').find((i) => textOf(i.closest('.field')).includes(label));
    assert.ok(input, `"${label}" 스위치가 없어요`);
    return input;
  };
  const setSwitch = (input, on) => {
    input.checked = on;
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  const colors = switchFor('칸을 코드 성질 색으로');
  const sfx = switchFor('효과음');
  assert.ok(colors.checked && sfx.checked, '두 스위치는 기본으로 켜져 있어요');
  assert.ok(textOf(colors.closest('.field')).includes('maj7 민트, m7 라벤더, 7 살구, m7♭5 분홍으로 칠해요.'));
  assert.ok(textOf(sfx.closest('.field')).includes('맞히면 띵, 빙고면 따라란 소리를 내요. 코드 소리는 그대로예요.'));
  assert.ok(!document.documentElement.classList.contains('tiles-plain'));
  setSwitch(colors, false);
  setSwitch(sfx, false);
  assert.equal(storage.loadSettings().tileColors, false, '칸 색 끔이 저장돼요');
  assert.equal(storage.loadSettings().sfxOn, false, '효과음 끔이 저장돼요');
  assert.ok(document.documentElement.classList.contains('tiles-plain'), 'html 에 tiles-plain');

  pickRadio('stage', 1);
  await flush();
  pickRadio('time', 12);
  await flush();
  click(action('start'));
  await flush();
  assert.equal(app.screen, 'game');
  assert.ok(document.documentElement.classList.contains('tiles-plain'), '게임 화면에서도 tiles-plain');
  const scheduled = audio.sfxScheduled;
  const offBefore = audio.calls.filter((c) => c.startsWith('sfx-off:')).length;
  answerOnce('correct');
  answerOnce('correct');
  assert.ok(audio.calls.filter((c) => c.startsWith('sfx-off:')).length >= offBefore + 2, '맞히면 효과음을 부르되 끔으로 알려요');
  assert.equal(audio.sfxScheduled, scheduled, '효과음을 끄면 소리 예약 0개');
  click(buttonByText('나가기'));
  click(buttonByText('나가기', modal()));
  await flush();
  assert.equal(app.screen, 'home');

  // 다시 켜 둔다
  setSwitch(switchFor('칸을 코드 성질 색으로'), true);
  setSwitch(switchFor('효과음'), true);
  assert.equal(storage.loadSettings().tileColors, true);
  assert.equal(storage.loadSettings().sfxOn, true);
  assert.ok(!document.documentElement.classList.contains('tiles-plain'));
});

// ===== 5. 기록 =====
await step('기록: 여러 날의 기록으로 요약과 그래프 3개, 약한 코드가 그려진다', async () => {
  // 날짜를 바꿔 가며 1단계를 몇 판 더 한다
  pickRadio('stage', 1);
  await flush();
  pickRadio('time', 12);
  await flush();
  for (let i = 0; i < 6; i += 1) {
    clock.skipDays(1);
    click(action('start'));
    await flush();
    assert.equal(app.screen, 'game');
    playToEnd((n) => ((n + i) % 4 === 0 ? 'wrong' : 'correct'));
    assert.equal(app.screen, 'result');
    click(buttonByText('처음으로'));
  }
  click(action('records'));
  assert.equal(app.screen, 'records');
  await flush();
  assertCleanText('기록 화면');
  assert.ok($$('.stat').length >= 4, '요약 칸');
  assert.equal($$('.chart').length, 3, '그래프 3개');
  assert.ok($$('.weak__play').every((b) => !textOf(b).includes('▶')), '약한 코드 버튼에는 CSS ::before 외에 중복 ▶ 문자가 없어야 해요');
  const svgs = $$('.chart__svg');
  assert.ok(svgs.length >= 2, '기록이 있으면 그래프가 그려져야 해요');
  assert.ok($$('.chart__line', svgs[0]).length === 2, '정답률 그래프에는 선이 2개');
  assert.ok($$('.chart__dot', svgs[0]).length >= 14, '날짜마다 점');
  assert.ok($('.chart__legend'), '선이 2개인 그래프에는 범례가 있어야 해요');
  assert.ok($$('.chart__table tbody tr').length >= 7, '표로 보기에 날짜별 줄이 있어야 해요');
  // 그래프를 키보드로 훑는다
  key(svgs[0], { key: 'ArrowLeft' });
  assert.ok(!$('.chart__tooltip').hidden, '방향키로 값을 볼 수 있어야 해요');
  assert.ok(textOf($('.chart__tooltip')).includes('%'));
  key(svgs[0], { key: 'Escape' });
  assert.ok($('.chart__tooltip').hidden);
});

await step('기록: 단계와 기간을 바꾸면 그 기록만 보인다', async () => {
  pickRadio('rec-stage', 3);
  await flush();
  assert.ok(textOf($('.records__body')).length > 0);
  assertCleanText('기록 화면 3단계');
  pickRadio('rec-stage', 1);
  pickRadio('rec-days', 0);
  await flush();
  assertCleanText('기록 화면 전체 기간');
});

let exported = '';
await step('기록: 내보내기 내용을 다시 가져오면 겹치는 기록은 건너뛴다', async () => {
  click(buttonByText('내보내기'));
  const field = $('textarea', modal());
  assert.ok(field && field.value.includes('"records"'), '내보낼 내용이 보여야 해요');
  exported = field.value;
  const parsed = JSON.parse(exported);
  assert.equal(parsed.records.length, storage.loadRecords().length);
  click(buttonByText('닫기', modal()));
  await flush();
  click(buttonByText('가져오기'));
  const input = $('textarea', modal());
  input.value = exported;
  click(buttonByText('가져오기', modal()));
  await flush();
  assert.ok(/건너뜀|건너뛰/.test(textOf(document.body)), '겹치는 기록을 건너뛰었다고 알려 줘야 해요');
  assert.equal(storage.loadRecords().length, parsed.records.length, '겹치는 기록은 늘지 않아요');
  if (modal()) click(buttonByText('닫기', modal()));
  await flush();
});

await step('기록: 모두 지우기는 확인을 묻고, 지운 뒤 가져오기로 되살릴 수 있다', async () => {
  const count = storage.loadRecords().length;
  click(buttonByText('모두 지우기'));
  assert.ok(modal(), '확인 대화 상자');
  const yes = $$('button', modal()).find((b) => /지우기|지울/.test(textOf(b)));
  assert.ok(yes);
  click(yes);
  await flush();
  assert.equal(storage.loadRecords().length, 0);
  assert.ok(textOf(root).includes('아직 기록이 없어요'));
  click(buttonByText('가져오기'));
  $('textarea', modal()).value = exported;
  click(buttonByText('가져오기', modal()));
  await flush();
  assert.equal(storage.loadRecords().length, count, '가져온 기록 수가 같아야 해요');
  if (modal()) click(buttonByText('닫기', modal()));
  await flush();
  assert.equal($$('.chart').length, 3, '가져온 뒤 그래프가 다시 보여야 해요');
});

await step('기록: 잘못된 내용을 가져오면 알려 주고 기록은 그대로다', async () => {
  const count = storage.loadRecords().length;
  click(buttonByText('가져오기'));
  $('textarea', modal()).value = '{"이건": "기록이 아님"';
  click(buttonByText('가져오기', modal()));
  await flush();
  assert.equal(storage.loadRecords().length, count);
  assert.ok(modal(), '잘못된 내용이면 대화 상자가 닫히지 않고 이유를 알려 줘요');
  assert.ok(textOf($('.field__hint[role="status"]', modal())).length > 5, '이유가 보여야 해요');
  click(buttonByText('취소', modal()));
  await flush();
});

// ===== 6. 게임 방법 =====
await step('게임 방법: 제목, 내용과 출처, 처음 안내 다시 보기', async () => {
  click(buttonByText('처음'));
  assert.equal(app.screen, 'home');
  click(action('info'));
  assert.equal(app.screen, 'info');
  assertCleanText('게임 방법 화면');
  assert.equal(textOf($('h1', root)), '게임 방법', '제목은 게임 방법 (T28)');
  const text = textOf(root);
  for (const word of ['Salamander', 'Tone.js', 'CC BY 3.0', 'Space', '가칭']) {
    assert.ok(text.includes(word), `게임 방법에 "${word}" 가 있어야 해요`);
  }
  click(buttonByText('처음 안내 다시 보기'));
  assert.ok(modal());
  click(buttonByText('건너뛰기', modal()));
  await flush();
  assert.equal(modal(), null);
});

// ===== 7. 저장소를 못 쓰는 환경 =====
await step('저장소를 못 쓰는 환경: 알림을 보여 주고 앱은 그대로 동작한다', async () => {
  const broken = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('denied');
    },
    removeItem() {
      throw new Error('denied');
    },
  };
  const root2 = document.createElement('div');
  document.body.appendChild(root2);
  const clock2 = fakeClock();
  const app2 = createApp({ root: root2, storage: createStorage(broken), audio: fakeAudio(), timers: clock2.timers, now: clock2.now });
  assert.ok($('.notice', root2), '기록이 저장되지 않는다는 알림');
  if (modal()) click(buttonByText('건너뛰기', modal()));
  await flush();
  assert.equal(app2.screen, 'home');
  assert.ok($('.dock', root2) && $('[data-action="start"]', root2), '저장소를 못 써도 첫 화면에 아래 막대가 있어요');
  root2.remove();
});

console.log('화면 점검 (jsdom, 가짜 소리와 시계)');
console.log(results.join('\n'));
console.log(failures === 0 ? `\n모두 통과: ${results.length}개` : `\n실패 ${failures}개 / 전체 ${results.length}개`);
process.exit(failures === 0 ? 0 : 1);
