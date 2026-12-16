// 게임 화면 리마스터(A 말랑 젤리) 단위 테스트 (게임-리마스터-설계문서 13.1)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHARS_FILE, collectAppChars, jsStrings } from '../tools/font-chars.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS_FILES = ['css/base.css', 'css/board.css', 'css/screens.css'];

// ---- U7 글자 목록 ----

test('U7 글자 목록 도구: 주석은 빼고 문자열·템플릿 글만 모은다', () => {
  const src = [
    "// 주석글",
    "/* 막힌주석 */",
    "const a = '가나';",
    'const b = "다라";',
    'const c = `마${x ? \'바\' : `사${y}`}아`;',
    'const re = /자/;',
    'const d = 4 / 2; // 차',
  ].join('\n');
  const text = jsStrings(src).join('|');
  for (const ch of '가나다라마바사아자') assert.ok(text.includes(ch), `${ch}를 못 모음`);
  for (const ch of '주석글막힌차') assert.equal(text.includes(ch), false, `${ch}는 주석인데 모음`);
});

test('U7 글자 목록: 앱 화면 글의 한글·기호가 fonts/jua-chars.txt에 모두 있다', async () => {
  const have = new Set(await readFile(CHARS_FILE, 'utf8'));
  const missing = [...(await collectAppChars())].filter((ch) => !have.has(ch));
  assert.deepEqual(
    missing,
    [],
    `새 글자가 생겼어요. node tools/font-chars.mjs 를 돌리고 fonts/README.md 대로 주아를 다시 잘라 주세요: ${missing.join('')}`,
  );
});

// ---- U9 색 값 위치 ----

/** CSS에서 색 값(#…)이 쓰인 선언을 찾아, 그 선언을 감싼 선택자 목록과 함께 돌려준다 */
function hexColorUses(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const uses = [];
  const stack = [];
  let seg = '';
  for (const ch of src) {
    if (ch === '{') {
      stack.push(seg.trim());
      seg = '';
    } else if (ch === ';' || ch === '}') {
      for (const m of seg.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
        uses.push({ color: m[0].toUpperCase(), within: [...stack], decl: seg.trim() });
      }
      seg = '';
      if (ch === '}') stack.pop();
    } else {
      seg += ch;
    }
  }
  return uses;
}

// 색종이 5색만 :root 밖에 적어도 된다 (설계 10.2, 4.5)
const CONFETTI = new Set(['#FF9EB1', '#FFD66B', '#C9F2E1', '#E3DCFF', '#FFDDB8']);

test('U9 색 값 위치 도구: :root 밖의 색 값을 찾는다', () => {
  const uses = hexColorUses(`
    :root { --a: #FFF; }
    @media (prefers-color-scheme: dark) { :root { --a: #000000; } .x { color: #123456; } }
    #app { color: var(--a); }
    .confetti__piece:nth-child(1) { background: #ff9eb1; }
  `);
  const outside = uses.filter((u) => !u.within.includes(':root'));
  assert.deepEqual(outside.map((u) => u.color), ['#123456', '#FF9EB1']);
});

test('U9 색 값 위치: CSS 3개에서 :root 밖의 # 색 값은 색종이 5색뿐이다', async () => {
  const bad = [];
  for (const file of CSS_FILES) {
    const css = await readFile(path.join(ROOT, file), 'utf8');
    for (const use of hexColorUses(css)) {
      if (use.within.includes(':root')) continue;
      const confetti = use.within.some((sel) => sel.includes('confetti')) && CONFETTI.has(use.color);
      if (!confetti) bad.push(`${file}: ${use.within.join(' > ')} { ${use.decl} }`);
    }
  }
  assert.deepEqual(bad, [], `색 값은 :root 변수로 옮겨 주세요:\n${bad.join('\n')}`);
});

// ---- U1 게임 부제 ----

test('U1 gameSubtitle: 키, 제한시간, 목표 줄을 한 줄로', async () => {
  const { gameSubtitle } = await import('../js/ui/game.js');
  assert.equal(gameSubtitle({ keys: ['C', 'F'], timeLimitSec: 12, targetLines: 1 }), 'C·F키 · 12초 · 목표 1줄');
  assert.equal(gameSubtitle({ keys: ['C'], timeLimitSec: 0, targetLines: 2 }), 'C키 · 시간 제한 없음 · 목표 2줄');
  assert.equal(gameSubtitle({ keys: ['Bb', 'Eb'], timeLimitSec: 5, targetLines: 3 }), 'B♭·E♭키 · 5초 · 목표 3줄');
});

// ---- U2 말랑이 표정과 말 ----

const resolved = (over = {}) => ({
  outcome: 'correct',
  reactionMs: null,
  my: { newBingoLines: [], newFullOnlyLines: [] },
  cpu: { newBingoLines: [] },
  ...over,
});

test('U2 mascotFor: 한 번에 여러 일이 생기면 내 빙고 > 말랑이 빙고 > 줄만 참 > 맞힘·틀림', async () => {
  const { mascotFor, LINES } = await import('../js/ui/mascot.js');
  const both = resolved({ my: { newBingoLines: [3], newFullOnlyLines: [] }, cpu: { newBingoLines: [1] } });
  assert.deepEqual(mascotFor(both), { mood: 'sad', line: LINES.myBingo });
  const cpuAndFull = resolved({ outcome: 'wrong', my: { newBingoLines: [], newFullOnlyLines: [2] }, cpu: { newBingoLines: [1] } });
  assert.deepEqual(mascotFor(cpuAndFull), { mood: 'happy', line: '나도 한 줄!' });
  const fullOnly = resolved({ my: { newBingoLines: [], newFullOnlyLines: [2] } });
  assert.deepEqual(mascotFor(fullOnly), { mood: 'wow', line: '아깝다, 진행이 없네!' });
  assert.equal(mascotFor(both).line, '으앗, 한 줄 다 찼어?');
});

test('U2 mascotFor: 3초 안에 맞히면 "오, 빠르다!", 그 밖은 "맞혔네!", 틀림과 시간 끝', async () => {
  const { mascotFor } = await import('../js/ui/mascot.js');
  assert.equal(mascotFor(resolved({ reactionMs: 3000 })).line, '오, 빠르다!');
  assert.equal(mascotFor(resolved({ reactionMs: 3001 })).line, '맞혔네!');
  assert.equal(mascotFor(resolved({ reactionMs: null })).line, '맞혔네!');
  assert.equal(mascotFor(resolved({ reactionMs: 3000 })).mood, 'wow');
  assert.deepEqual(mascotFor(resolved({ outcome: 'wrong' })), { mood: 'happy', line: '괜찮아, 다음 거!' });
  assert.deepEqual(mascotFor(resolved({ outcome: 'timeout' })), { mood: 'happy', line: '시간 끝! 다음 거 가자' });
});

// ---- U10 말랑이 SVG ----

/** svg()가 쓰는 만큼만 흉내 낸 작은 문서 (jsdom 없이) */
function fakeDocument() {
  const make = (tag) => ({
    tag,
    attrs: {},
    children: [],
    setAttribute(k, v) { this.attrs[k] = String(v); },
    appendChild(c) { this.children.push(c); return c; },
  });
  return { createElementNS: (ns, tag) => make(tag), createElement: make, createTextNode: (t) => ({ text: t }) };
}

test('U10 mascotSvg: 5표정 모두 viewBox 64, 읽지 않음, 몸통과 볼을 같이 쓴다', async () => {
  const saved = globalThis.document;
  globalThis.document = fakeDocument();
  try {
    const { mascotSvg, mascotParts, MOODS } = await import('../js/ui/mascot.js');
    assert.deepEqual(MOODS, ['idle', 'think', 'wow', 'happy', 'sad']);
    const body = JSON.stringify(mascotParts('idle').slice(0, 6));
    for (const mood of MOODS) {
      const el = mascotSvg(mood);
      assert.equal(el.tag, 'svg');
      assert.equal(el.attrs.viewBox, '0 0 64 64');
      assert.equal(el.attrs['aria-hidden'], 'true');
      assert.ok(el.attrs.class.includes(`mascot--${mood}`));
      assert.equal(JSON.stringify(mascotParts(mood).slice(0, 6)), body, `${mood}: 몸통·볼이 같아야 해요`);
      assert.equal(el.children.filter((c) => c.attrs.class === 'mascot__cheek').length, 2, `${mood}: 볼 2개`);
      assert.ok(mascotParts(mood).length > 6, `${mood}: 눈·입이 있어야 해요`);
    }
    assert.equal(mascotSvg('없는 표정').attrs.class, 'mascot mascot--idle');
    const faces = new Set(MOODS.map((m) => JSON.stringify(mascotParts(m).slice(6))));
    assert.equal(faces.size, 5, '표정 5개는 눈·입이 서로 달라야 해요');
  } finally {
    globalThis.document = saved;
  }
});

// ---- U3 축하 창 글 (4.5 표, 8장 T28~T33) ----

test('U3 celebrationFor: 이김·짐·비김·카드 다 부름 네 경우의 제목, 설명, 표정, 색종이', async () => {
  const { celebrationFor, CONFETTI_PIECES } = await import('../js/ui/celebrate.js');
  const record = { myBingos: 1, cpuBingos: 0 };

  const win1 = celebrationFor({ outcome: { result: 'win', reason: 'target', atCall: 9 }, record, lastLine: 10, target: 1 });
  assert.equal(win1.title, '빙고!');
  assert.equal(win1.tone, 'celebrate');
  assert.equal(win1.text, '대각선 ↘을 완성했어요. 호출 9번 만이에요.');
  assert.equal(win1.mood, 'sad');
  assert.equal(win1.line, '졌다… 한 판 더 할래?');
  assert.equal(win1.confetti, CONFETTI_PIECES.full);

  const win1row = celebrationFor({ outcome: { result: 'win', reason: 'target', atCall: 7 }, record, lastLine: 2, target: 1 });
  assert.equal(win1row.text, '가로 3행을 완성했어요. 호출 7번 만이에요.');
  const win2 = celebrationFor({ outcome: { result: 'win', reason: 'target', atCall: 14 }, record, lastLine: 5, target: 2 });
  assert.equal(win2.text, '목표 2줄을 채웠어요. 호출 14번 만이에요.');
  const winNoLine = celebrationFor({ outcome: { result: 'win', reason: 'target', atCall: 6 }, record, lastLine: null, target: 1 });
  assert.equal(winNoLine.text, '목표 1줄을 채웠어요. 호출 6번 만이에요.');

  const lose = celebrationFor({ outcome: { result: 'lose', reason: 'target', atCall: 8 }, record, target: 1 });
  assert.deepEqual(
    { title: lose.title, tone: lose.tone, text: lose.text, mood: lose.mood, line: lose.line, confetti: lose.confetti },
    { title: '아쉬워요', tone: 'plain', text: '말랑이가 먼저 목표를 채웠어요.', mood: 'happy', line: '내가 먼저! 한 판 더?', confetti: 0 },
  );

  const draw = celebrationFor({ outcome: { result: 'draw', reason: 'target', atCall: 8 }, record, target: 1 });
  assert.equal(draw.title, '둘 다 빙고!');
  assert.equal(draw.text, '같은 호출에서 둘 다 목표를 채웠어요.');
  assert.equal(draw.mood, 'wow');
  assert.equal(draw.line, '우리 똑같네!');
  assert.ok(draw.confetti > 0 && draw.confetti < CONFETTI_PIECES.full, '비기면 색종이를 적게');

  const deck = (result, my, cpu) => celebrationFor({ outcome: { result, reason: 'deck', atCall: 25 }, record: { myBingos: my, cpuBingos: cpu }, target: 2 });
  const dw = deck('win', 1, 0);
  assert.equal(dw.title, '카드를 다 불렀어요');
  assert.equal(dw.tone, 'plain');
  assert.equal(dw.text, '내 빙고 1줄 · 말랑이 0줄. 내가 이겼어요!');
  assert.equal(dw.mood, 'sad');
  assert.ok(dw.confetti > 0);
  const dl = deck('lose', 0, 2);
  assert.equal(dl.text, '내 빙고 0줄 · 말랑이 2줄. 말랑이가 이겼어요.');
  assert.equal(dl.mood, 'happy');
  assert.equal(dl.confetti, 0);
  const dd = deck('draw', 1, 1);
  assert.equal(dd.text, '내 빙고 1줄 · 말랑이 1줄. 비겼어요.');
  assert.equal(dd.mood, 'wow');
  assert.equal(dd.confetti, 0);
});

test('U3b 카드 다 부름·줄 수 같음: 축하 창과 결과 화면이 표시 칸 수로 정한 이유를 쓴다', async () => {
  const { celebrationFor } = await import('../js/ui/celebrate.js');
  const { tieBreakLine } = await import('../js/ui/result.js');
  const out = (result, myMarked, cpuMarked) => ({ result, reason: 'deck', atCall: 25, myMarked, cpuMarked });
  const rec = { myBingos: 0, cpuBingos: 0 };

  const lose = celebrationFor({ outcome: out('lose', 3, 18), record: rec, target: 1 });
  assert.equal(lose.text, '빙고 줄 수가 0줄로 같아서 표시한 칸 수로 정했어요. 나 3칸 · 말랑이 18칸으로 말랑이가 이겼어요.');
  const win = celebrationFor({ outcome: out('win', 15, 12), record: rec, target: 1 });
  assert.equal(win.text, '빙고 줄 수가 0줄로 같아서 표시한 칸 수로 정했어요. 나 15칸 · 말랑이 12칸으로 내가 이겼어요!');
  const draw = celebrationFor({ outcome: out('draw', 14, 14), record: { myBingos: 1, cpuBingos: 1 }, target: 2 });
  assert.equal(draw.text, '내 빙고 1줄 · 말랑이 1줄. 표시한 칸도 14칸으로 같아서 비겼어요.');
  const differ = celebrationFor({ outcome: out('win', 10, 20), record: { myBingos: 1, cpuBingos: 0 }, target: 2 });
  assert.equal(differ.text, '내 빙고 1줄 · 말랑이 0줄. 내가 이겼어요!');

  assert.equal(tieBreakLine(out('lose', 3, 18), rec), '줄 수가 같아서 표시한 칸 수로 정했어요. 나 3칸 · 컴퓨터 18칸.');
  assert.equal(tieBreakLine(out('draw', 14, 14), rec), '표시한 칸도 14칸으로 같아요.');
  assert.equal(tieBreakLine(out('win', 10, 20), { myBingos: 1, cpuBingos: 0 }), null);
  assert.equal(tieBreakLine({ result: 'lose', reason: 'target', atCall: 9 }, rec), null);
});

test('U3c 안내 문구: 조각 사이 문장 끝 부호가 없으면 마침표를 넣는다', async () => {
  const { joinFeedback } = await import('../js/ui/game.js');
  assert.equal(joinFeedback(['✕ 시간 초과! 정답은 Em7', '컴퓨터가 빙고를 만들었어요.']), '✕ 시간 초과! 정답은 Em7. 컴퓨터가 빙고를 만들었어요.');
  assert.equal(joinFeedback(['✓ 정답! Dm7', '빙고!']), '✓ 정답! Dm7. 빙고!');
  assert.equal(joinFeedback(['✕ 아쉬워요. 정답은 G7 (V7)', '컴퓨터가 빙고를 만들었어요.']), '✕ 아쉬워요. 정답은 G7 (V7). 컴퓨터가 빙고를 만들었어요.');
  assert.equal(joinFeedback(['✕ 시간 초과! 정답은 Em7']), '✕ 시간 초과! 정답은 Em7');
  assert.equal(joinFeedback(['빙고!', '컴퓨터가 빙고를 만들었어요.']), '빙고! 컴퓨터가 빙고를 만들었어요.');
});

// ---- U4 설정 검사 (7.1, 부록 B.6) ----

test('U4 sanitizeSettings: tileColors·sfxOn은 없으면 켬, 불리언이 아니면 기본값, false는 그대로', async () => {
  const { sanitizeSettings } = await import('../js/storage.js');
  const { DEFAULT_SETTINGS } = await import('../js/config.js');
  assert.equal(DEFAULT_SETTINGS.tileColors, true);
  assert.equal(DEFAULT_SETTINGS.sfxOn, true);

  // 리마스터 전에 저장된 설정: 두 키가 없다
  const old = {
    stage: 2, keysByStage: { 1: ['C'], 2: ['C', 'F'], 3: ['C', 'F', 'Bb'] }, timeLimitSec: 8, cpuLevel: 'hard',
    targetLines: 2, referenceFirst: false, alwaysHint: 'roman', guideOn: true, seen: { intro: true, progressionRule: true },
  };
  const cleanOld = sanitizeSettings(old);
  assert.equal(cleanOld.tileColors, true);
  assert.equal(cleanOld.sfxOn, true);
  // 다른 키는 예전과 같은 결과
  const { tileColors, sfxOn, ...rest } = cleanOld;
  assert.deepEqual(rest, old);

  for (const bad of ['false', 0, 1, null, 'yes', {}]) {
    const s = sanitizeSettings({ ...old, tileColors: bad, sfxOn: bad });
    assert.equal(s.tileColors, true, `tileColors ${JSON.stringify(bad)}`);
    assert.equal(s.sfxOn, true, `sfxOn ${JSON.stringify(bad)}`);
  }
  const off = sanitizeSettings({ ...old, tileColors: false, sfxOn: false });
  assert.equal(off.tileColors, false);
  assert.equal(off.sfxOn, false);
});

// ---- U6 효과음이 나지 않는 때 (6장, 부록 B.4) ----

function sfxClock() {
  let now = 0;
  let nextId = 1;
  const pending = new Map();
  return {
    timers: {
      set(fn, ms) {
        const id = nextId;
        nextId += 1;
        pending.set(id, { at: now + ms, fn });
        return id;
      },
      clear: (id) => pending.delete(id),
    },
    get now() {
      return now;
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
  };
}

function sfxTone(clock, { withSynth = true, withPolySynth = true } = {}) {
  const log = [];
  class Node {
    constructor() {
      this.volume = { value: 0 };
    }
    connect() { return this; }
    toDestination() { return this; }
  }
  class Sampler extends Node {
    constructor() {
      super();
      this.loaded = false;
    }
    triggerAttack(notes) { log.push(['piano', notes]); }
    triggerRelease() {}
    releaseAll() {}
  }
  class PolySynth extends Node {
    constructor(voice, options = {}) {
      super();
      this.voice = voice;
      this.options = options;
      this.oscType = options.oscillator?.type ?? 'triangle';
      this.envelope = options.envelope ?? {};
      this.maxPolyphony = 32;
      log.push(['new-sfx-polysynth', this.oscType, this.envelope]);
    }
    set(patch = {}) {
      if (patch.oscillator?.type) this.oscType = patch.oscillator.type;
    }
    triggerAttack(notes) { log.push(['poly', notes]); }
    triggerRelease() {}
    triggerAttackRelease(note, dur, time) {
      log.push(['sfx', note, dur, time, this.oscType, this.volume.value, this.envelope.sustain]);
    }
    releaseAll(time) { log.push(['sfx-releaseAll', time]); }
  }
  class Synth extends Node {
    constructor(options) {
      super();
      this.oscillator = { type: options.oscillator.type };
      log.push(['new-synth', options.oscillator.type]);
    }
    triggerAttackRelease(note, dur, time) { log.push(['sfx', note, dur, time, this.oscillator.type, this.volume.value]); }
    releaseAll(time) { log.push(['sfx-releaseAll', time]); }
  }
  let state = 'suspended';
  const tone = {
    log,
    Sampler,
    Limiter: Node,
    now: () => clock.now / 1000,
    start: async () => { state = 'running'; },
    getContext: () => ({ state }),
  };
  if (withSynth) tone.Synth = Synth;
  if (withPolySynth) tone.PolySynth = PolySynth;
  return tone;
}

test('U6 playSfx: 설정 끔, 소리 켜기 전, Tone.js·신스 없음, 예약된 소리가 있으면 아무것도 예약하지 않는다', async () => {
  const { createAudio } = await import('../js/audio.js');
  const sfxCount = (tone) => tone.log.filter((e) => e[0] === 'sfx').length;

  // Tone.js가 없음
  const none = createAudio({ tone: null, embedded: null });
  assert.equal(none.playSfx('ding'), false);

  // 신스 없음
  const clockA = sfxClock();
  const noSynth = sfxTone(clockA, { withSynth: false });
  const a = createAudio({ tone: noSynth, embedded: null, timers: clockA.timers });
  await a.unlock();
  assert.equal(a.playSfx('ding'), false);
  assert.equal(sfxCount(noSynth), 0);

  // PolySynth 없음
  const noPoly = sfxTone(clockA, { withPolySynth: false });
  const b = createAudio({ tone: noPoly, embedded: null, timers: clockA.timers });
  await b.unlock();
  assert.equal(b.playSfx('ding'), false);
  assert.equal(sfxCount(noPoly), 0);

  const clock = sfxClock();
  const tone = sfxTone(clock);
  const audio = createAudio({ tone, embedded: null, timers: clock.timers });
  // 소리 켜기 전
  assert.equal(audio.playSfx('ding'), false);
  await audio.unlock();
  // 설정 끔
  assert.equal(audio.playSfx('ding', { enabled: false }), false);
  assert.equal(audio.playSfx('tada', { enabled: false }), false);
  // 모르는 이름
  assert.equal(audio.playSfx('boing'), false);
  // 코드 소리가 예약돼 있음 (기준음 → 코드)
  audio.playCall([50, 53, 57, 60], { reference: true });
  assert.equal(audio.playSfx('ding'), false);
  assert.equal(sfxCount(tone), 0, '여기까지는 효과음을 하나도 예약하지 않아야 해요');
  // 진행 소리가 다 끝나면 다시 낼 수 있다
  clock.advance(5000);
  assert.equal(audio.playSfx('ding'), true);
  audio.playProgression([[50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59]]);
  assert.equal(audio.playSfx('tada'), false, '진행 소리가 예약돼 있으면 따라란을 버린다');
  // stopAll 뒤(정답 처리 순간)에는 낸다
  audio.stopAll();
  assert.equal(audio.playSfx('tada'), true);
  clock.advance(500);
});

test('U6 playSfx: 켜져 있으면 띵은 사인파 2음, 따라란은 삼각파 4음, -14dB, stopAll로 중단 가능', async () => {
  const { createAudio } = await import('../js/audio.js');
  const clock = sfxClock();
  const tone = sfxTone(clock);
  const audio = createAudio({ tone, embedded: null, timers: clock.timers });
  await audio.unlock();
  assert.equal(audio.playSfx('ding'), true);
  clock.advance(200);
  const ding = tone.log.filter((e) => e[0] === 'sfx');
  assert.deepEqual(ding.map((e) => e[1]), ['A5', 'E6']);
  assert.ok(ding.every((e) => e[4] === 'sine' && e[5] === -14 && e[2] === 0.12 && e[6] > 0));
  assert.ok(Math.abs(ding[1][3] - ding[0][3] - 0.07) < 1e-9, '두 음 사이 0.07초');

  assert.equal(tone.log.filter((e) => e[0] === 'new-sfx-polysynth').length, 1);
  tone.log.length = 0;
  assert.equal(audio.playSfx('tada'), true);
  clock.advance(400);
  const tada = tone.log.filter((e) => e[0] === 'sfx');
  assert.deepEqual(tada.map((e) => e[1]), ['C5', 'E5', 'G5', 'C6']);
  assert.ok(tada.every((e) => e[4] === 'triangle'));
  assert.deepEqual(tada.map((e) => e[2]), [0.12, 0.12, 0.12, 0.2], '마지막 음만 0.2초');
  assert.equal(tone.log.filter((e) => e[0] === 'new-sfx-polysynth').length, 0, '신스는 한 번만 만든다');
  // 피아노 소리를 건드리지 않는다
  assert.equal(tone.log.filter((e) => e[0] === 'piano' || e[0] === 'poly').length, 0);

  // stopAll 시 남은 예약 음이 취소되고 releaseAll이 호출된다
  tone.log.length = 0;
  assert.equal(audio.playSfx('tada'), true);
  clock.advance(100);
  audio.stopAll();
  clock.advance(500);
  assert.deepEqual(tone.log.filter((e) => e[0] === 'sfx').map((e) => e[1]), ['C5', 'E5']);
  assert.ok(tone.log.some((e) => e[0] === 'sfx-releaseAll'));
});

// ---- U5 toneDiff (G6) ----

test('U5 toneDiff: Dm7 대 Fmaj7은 같은 음 F·A·C, 앞에만 D, 뒤에만 E (근음부터 순서)', async () => {
  const { toneDiff, CHORDS } = await import('../js/theory.js');
  assert.deepEqual(toneDiff(CHORDS.Dm7.notes, CHORDS.Fmaj7.notes), { same: ['F', 'A', 'C'], onlyA: ['D'], onlyB: ['E'] });
  // 같은 코드면 모두 같은 음
  assert.deepEqual(toneDiff(['G', 'B', 'D', 'F'], ['G', 'B', 'D', 'F']), { same: ['G', 'B', 'D', 'F'], onlyA: [], onlyB: [] });
});

test('U5 toneDiff: 다른 이름의 같은 음(E♭와 D♯, C♭와 B)은 같은 음, 철자는 각자 것으로 보여 준다', async () => {
  const { toneDiff, CHORDS } = await import('../js/theory.js');
  assert.deepEqual(toneDiff(['C', 'Eb', 'G'], ['B', 'D#', 'F#']), { same: ['E♭'], onlyA: ['C', 'G'], onlyB: ['B', 'F♯'] });
  // D♭7(D♭ F A♭ C♭) 대 B7(B D♯ F♯ A): C♭과 B가 같은 음
  const d = toneDiff(CHORDS.Db7.notes, CHORDS.B7.notes);
  assert.deepEqual(d.same, ['C♭']);
  assert.deepEqual(d.onlyA, ['D♭', 'F', 'A♭']);
  assert.deepEqual(d.onlyB, ['D♯', 'F♯', 'A']);
});

test('U5 diffText: "같은 음 · 정답에만 · 누른 코드에만", 빈 쪽은 뺀다 (T39)', async () => {
  const { diffText } = await import('../js/ui/review.js');
  const { CHORDS } = await import('../js/theory.js');
  assert.equal(diffText(['D', 'F', 'A', 'C'], ['F', 'A', 'C', 'E']), '같은 음: F, A, C · 정답에만: D · 누른 코드에만: E');
  assert.equal(diffText(['C', 'E', 'G', 'B'], ['C', 'E', 'G', 'Bb']), '같은 음: C, E, G · 정답에만: B · 누른 코드에만: B♭');
  assert.equal(diffText(['C', 'E'], ['D', 'F']), '정답에만: C, E · 누른 코드에만: D, F');
  assert.equal(
    diffText(CHORDS.Db7.notes, CHORDS.Dm7.notes, { onlyALabel: '들린 소리에만' }),
    '같은 음: F · 들린 소리에만: D♭, A♭, C♭ · 누른 코드에만: D, A, C',
  );
});

test('visibleFocusables: hidden 자신과 hidden 조상 안의 요소를 제외한다', async () => {
  const { visibleFocusables } = await import('../js/ui/dom.js');
  const makeEl = (id, { hidden = false, hiddenAncestor = false } = {}) => ({
    id,
    hidden,
    closest(sel) {
      return sel === '[hidden]' && hiddenAncestor ? { hidden: true } : null;
    },
  });
  const a = makeEl('a');
  const b = makeEl('b', { hidden: true });
  const c = makeEl('c', { hiddenAncestor: true });
  const d = makeEl('d');
  const container = {
    querySelectorAll() {
      return [a, b, c, d];
    },
  };
  assert.deepEqual(visibleFocusables(container).map((el) => el.id), ['a', 'd']);
});

test('numberParts: "89%" → ["89", "%"], "3.2초" → ["3.2", "초"], 숫자가 아니면 그대로', async () => {
  const { numberParts } = await import('../js/ui/dom.js');
  assert.deepEqual(numberParts('89%'), ['89', '%']);
  assert.deepEqual(numberParts('3.2초'), ['3.2', '초']);
  assert.deepEqual(numberParts('12번'), ['12', '번']);
  assert.equal(numberParts('-'), '-');
  assert.equal(numberParts('100'), '100');
});
