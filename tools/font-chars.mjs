// 주아 글꼴에 남길 글자 목록 만들기 (게임-리마스터-설계문서 3.5, 11.3)
// 앱 코드(js/, vendor 제외)의 문자열과 CSS의 content 글에서 글자를 모아 fonts/jua-chars.txt에 적는다.
// 주석 속 글자는 화면에 나오지 않으므로 넣지 않는다.
//
// 실행: node tools/font-chars.mjs          (목록을 다시 쓴다)
//       node tools/font-chars.mjs --check  (목록이 모자라면 실패)
// 목록을 바꾼 뒤에는 fonts/README.md의 명령으로 주아를 다시 자른다.

import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CHARS_FILE = path.join(ROOT, 'fonts', 'jua-chars.txt');

// 정규식 리터럴이 올 수 있는 자리 (바로 앞의 의미 있는 글자)
const REGEX_BEFORE = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^', '']);
const REGEX_KEYWORDS = ['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'yield', 'await'];

/**
 * JavaScript 소스에서 문자열·템플릿·정규식 리터럴 안의 글만 꺼낸다 (주석은 버린다).
 * 완전한 파서는 아니지만 이 앱의 코드 방식에는 충분하다.
 * @param {string} src
 * @returns {string[]}
 */
export function jsStrings(src) {
  const out = [];
  let i = 0;
  let last = ''; // 바로 앞의 의미 있는 글자
  let lastWord = '';
  const templateDepth = []; // ${ … } 안의 중괄호 깊이

  function readQuoted(q) {
    let s = '';
    i += 1;
    while (i < src.length && src[i] !== q) {
      if (src[i] === '\\') {
        s += src[i + 1] ?? '';
        i += 2;
      } else {
        s += src[i];
        i += 1;
      }
    }
    i += 1;
    return s;
  }

  function readTemplatePart() {
    // `…` 또는 }…` 의 글 부분. ${를 만나면 멈춘다.
    let s = '';
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') {
        s += src[i + 1] ?? '';
        i += 2;
      } else if (c === '`') {
        i += 1;
        out.push(s);
        return;
      } else if (c === '$' && src[i + 1] === '{') {
        i += 2;
        out.push(s);
        templateDepth.push(0);
        return;
      } else {
        s += c;
        i += 1;
      }
    }
    out.push(s);
  }

  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end < 0 ? src.length : end + 2;
      continue;
    }
    if (/\s/.test(c)) {
      i += 1;
      continue;
    }
    if (c === '"' || c === "'") {
      out.push(readQuoted(c));
      last = 'a';
      lastWord = '';
      continue;
    }
    if (c === '`') {
      i += 1;
      readTemplatePart();
      last = 'a';
      lastWord = '';
      continue;
    }
    if (c === '{' && templateDepth.length) {
      templateDepth[templateDepth.length - 1] += 1;
    }
    if (c === '}' && templateDepth.length) {
      if (templateDepth[templateDepth.length - 1] === 0) {
        templateDepth.pop();
        i += 1;
        readTemplatePart();
        last = 'a';
        lastWord = '';
        continue;
      }
      templateDepth[templateDepth.length - 1] -= 1;
    }
    if (c === '/' && (REGEX_BEFORE.has(last) || REGEX_KEYWORDS.includes(lastWord))) {
      // 정규식 리터럴
      let s = '';
      let inClass = false;
      i += 1;
      while (i < src.length) {
        const r = src[i];
        if (r === '\\') {
          s += r + (src[i + 1] ?? '');
          i += 2;
          continue;
        }
        if (r === '[') inClass = true;
        else if (r === ']') inClass = false;
        else if (r === '/' && !inClass) break;
        else if (r === '\n') break;
        s += r;
        i += 1;
      }
      i += 1;
      while (/[a-z]/i.test(src[i] ?? '')) i += 1;
      out.push(s);
      last = 'a';
      lastWord = '';
      continue;
    }
    if (/[\w$]/.test(c)) {
      let w = '';
      while (i < src.length && /[\w$]/.test(src[i])) {
        w += src[i];
        i += 1;
      }
      last = 'a';
      lastWord = w;
      continue;
    }
    last = c;
    lastWord = '';
    i += 1;
  }
  return out;
}

/** CSS에서 content: "…" 글만 꺼낸다 */
export function cssContentStrings(src) {
  const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...noComments.matchAll(/content:\s*((?:"[^"]*"|'[^']*'|\s|[^;}])+)/g)]
    .flatMap((m) => [...m[1].matchAll(/"([^"]*)"|'([^']*)'/g)].map((s) => s[1] ?? s[2]));
}

async function listFiles(dir, ext) {
  const entries = await readdir(path.join(ROOT, dir), { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'vendor') continue;
      files.push(...(await listFiles(rel, ext)));
    } else if (e.name.endsWith(ext)) files.push(rel);
  }
  return files.sort();
}

/** 화면에 나올 수 있는 ASCII 밖 글자 (한글, 기호) */
const isShown = (ch) => ch.codePointAt(0) > 0x7e && !/\s/u.test(ch);

/** 앱 안 화면 글에 쓰인 ASCII 밖 글자를 모은다. */
export async function collectAppChars() {
  const chars = new Set();
  for (const file of await listFiles('js', '.js')) {
    const src = await readFile(path.join(ROOT, file), 'utf8');
    for (const s of jsStrings(src)) for (const ch of s) if (isShown(ch)) chars.add(ch);
  }
  for (const file of await listFiles('css', '.css')) {
    const src = await readFile(path.join(ROOT, file), 'utf8');
    for (const s of cssContentStrings(src)) for (const ch of s) if (isShown(ch)) chars.add(ch);
  }
  return chars;
}

/** 주아에 남길 글자 전체: 보이는 ASCII 전부 + 앱 글자 (코드 순서) */
export async function juaChars() {
  const set = await collectAppChars();
  for (let c = 0x20; c <= 0x7e; c += 1) set.add(String.fromCharCode(c));
  return [...set].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join('');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const wanted = await juaChars();
  if (process.argv.includes('--check')) {
    const have = new Set(await readFile(CHARS_FILE, 'utf8'));
    const missing = [...wanted].filter((ch) => !have.has(ch));
    if (missing.length) {
      console.error(`jua-chars.txt에 없는 글자 ${missing.length}개: ${missing.join('')}`);
      process.exit(1);
    }
    console.log('jua-chars.txt에 앱 글자가 모두 있어요.');
  } else {
    await writeFile(CHARS_FILE, `${wanted}\n`);
    const hangul = [...wanted].filter((ch) => /\p{Script=Hangul}/u.test(ch)).length;
    console.log(`썼어요: fonts/jua-chars.txt (글자 ${[...wanted].length}개, 한글 ${hangul}자)`);
  }
}
