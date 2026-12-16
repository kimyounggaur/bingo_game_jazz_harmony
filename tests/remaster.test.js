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
