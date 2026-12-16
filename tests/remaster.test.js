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
