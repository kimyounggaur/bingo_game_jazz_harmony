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

/** 지금 게임 화면에서 한 호출을 처리한다. how: 'correct' | 'wrong' | 'timeout' */
function answerOnce(how) {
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
  clock.advance(6000);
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
  click(buttonByText('바로 시작'));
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

await step('시작 화면: 제목, 가칭 표시, 설정 카드', async () => {
  assertCleanText('시작 화면');
  assert.ok(textOf($('.home__title')).includes('투파이브 빙고'));
  assert.ok(textOf($('.home__title')).includes('가칭'), '이름이 임시라는 표시가 있어야 해요');
  for (const name of ['단계', '키', '제한시간', '컴퓨터', '목표 줄 수']) {
    assert.ok($$('.field__legend, .field__label').some((el) => textOf(el).includes(name)), `설정에 "${name}" 이 있어야 해요`);
  }
  assert.ok(textOf($('.home__summary')).length > 5);
});

await step('시작 화면: 단계를 바꾸면 키 선택지와 길잡이 설정이 바뀌고 저장된다', async () => {
  pickRadio('stage', 2);
  await flush();
  assert.equal(storage.loadSettings().stage, 2);
  assert.ok(textOf(root).includes('진행 길잡이'), '2단계에서는 진행 길잡이 설정이 보여야 해요');
  assert.ok(textOf(root).includes('C+F+B♭'), '2단계 키 선택지에 C+F+B♭ 이 있어야 해요');
  pickRadio('stage', 1);
  await flush();
  assert.equal(storage.loadSettings().stage, 1);
  assert.ok(!textOf(root).includes('진행 길잡이'), '1단계에서는 진행 길잡이 설정이 없어야 해요');
});

await step('소리 확인 버튼이 소리를 낸다', async () => {
  const before = audio.calls.filter((c) => c === 'soundcheck').length;
  click(buttonByText('소리 확인'));
  await flush();
  assert.equal(audio.calls.filter((c) => c === 'soundcheck').length, before + 1);
});

// ===== 2. 1단계 한 판 =====
await step('1단계: 바로 시작하면 게임 화면이 열리고 첫 호출이 나온다', async () => {
  await startFromHome();
  assert.equal(app.screen, 'game');
  assertCleanText('게임 화면');
  const { board } = app.currentScreen;
  assert.equal(board.cells.length, 25);
  assert.ok(board.cells.every((c) => c.getAttribute('aria-label')), '모든 칸에 읽어 줄 이름이 있어야 해요');
  const longCells = board.cells.filter((c) => textOf($('.cell__name', c)).length >= 5);
  assert.ok(longCells.length > 0 && longCells.every((c) => $('.cell__name', c).classList.contains('cell__name--long')), '5글자 이상 코드 칸에는 cell__name--long 이 붙어야 해요');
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
  assert.ok(textOf($('.call__feedback')).includes('정답'), '정답 안내가 보여야 해요');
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
  assert.equal(answerOnce('wrong'), 'wrong');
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

let firstRecord = null;
await step('1단계: 끝까지 하면 결과 화면이 열리고 기록이 저장된다', async () => {
  playToEnd(() => 'correct');
  assert.equal(app.screen, 'result');
  assertCleanText('결과 화면');
  const records = storage.loadRecords();
  assert.equal(records.length, 1, '기록이 1개 저장되어야 해요');
  firstRecord = records[0];
  assert.equal(firstRecord.stage, 1);
  assert.equal($$('.stat').length, 4, '통계 칸 4개');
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
  click(buttonByText('결과로 돌아가기'));
  assert.equal(app.screen, 'result');
});

// ===== 3. 2단계 =====
await step('2단계: 처음 시작할 때 진행 규칙 그림을 먼저 보여 준다', async () => {
  click(buttonByText('처음으로'));
  assert.equal(app.screen, 'home');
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
  click(buttonByText('바로 시작'));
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
    }
  }
  assert.equal(app.screen, 'result');
  assertCleanText('2단계 결과 화면');
  const records = storage.loadRecords();
  stage2Record = records[records.length - 1];
  assert.equal(stage2Record.stage, 2);
  if (stage2Record.myBingos > 0) assert.ok(sawBingoPlay, '내가 빙고를 만들면 진행을 소리로 들려줘야 해요');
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
  click(buttonByText('바로 시작'));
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

// ===== 5. 기록 =====
await step('기록: 여러 날의 기록으로 요약과 그래프 3개, 약한 코드가 그려진다', async () => {
  // 날짜를 바꿔 가며 1단계를 몇 판 더 한다
  pickRadio('stage', 1);
  await flush();
  pickRadio('time', 12);
  await flush();
  for (let i = 0; i < 6; i += 1) {
    clock.skipDays(1);
    click(buttonByText('바로 시작'));
    await flush();
    assert.equal(app.screen, 'game');
    playToEnd((n) => ((n + i) % 4 === 0 ? 'wrong' : 'correct'));
    assert.equal(app.screen, 'result');
    click(buttonByText('처음으로'));
  }
  click(buttonByText('기록 보기'));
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

// ===== 6. 규칙 안내 =====
await step('규칙 안내: 내용과 출처, 처음 안내 다시 보기', async () => {
  click(buttonByText('처음'));
  assert.equal(app.screen, 'home');
  click(buttonByText('규칙 안내'));
  assert.equal(app.screen, 'info');
  assertCleanText('규칙 안내 화면');
  const text = textOf(root);
  for (const word of ['Salamander', 'Tone.js', 'CC BY 3.0', 'Space', '가칭']) {
    assert.ok(text.includes(word), `규칙 안내에 "${word}" 가 있어야 해요`);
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
  root2.remove();
});

console.log('화면 점검 (jsdom, 가짜 소리와 시계)');
console.log(results.join('\n'));
console.log(failures === 0 ? `\n모두 통과: ${results.length}개` : `\n실패 ${failures}개 / 전체 ${results.length}개`);
process.exit(failures === 0 ? 0 : 1);
