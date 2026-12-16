// 한 파일 버전 만들기: CSS, 글꼴, Tone.js, 앱 코드, 피아노 샘플을 HTML 하나에 넣는다.
// 그 파일은 웹 서버 없이 두 번 눌러 열 수 있다 (file://).
// 실행: npm run standalone   (다른 곳에 만들려면: node tools/build-standalone.mjs 경로/이름.html)
//
// 앱 코드는 아래 약속을 지킨다. 그래서 간단한 묶음 처리로 충분하다.
//   - import 는 한 줄짜리 이름 가져오기만:  import { a, b as c } from './x.js';
//   - export 는 선언 앞에만:  export const / function / class
//   - 서로 물고 물리는 import 없음

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(ROOT, 'dist', 'jazz-bingo-standalone.html');
const read = async (file) => (await readFile(path.join(ROOT, file), 'utf8')).replace(/\r\n/g, '\n');

/** 모듈들을 의존 순서대로 모아, 모듈마다 함수로 감싼 한 덩어리 코드로 만든다 */
async function bundle(entry) {
  const state = new Map();
  const parts = [];

  async function visit(file) {
    if (state.get(file) === 'done') return;
    if (state.get(file) === 'visiting') throw new Error(`서로 물린 import: ${file}`);
    state.set(file, 'visiting');
    const source = await read(file);
    const exported = [];
    const out = [];
    for (const line of source.split(/\r?\n/)) {
      const imp = /^import\s*\{([^}]*)\}\s*from\s*'([^']+)';?\s*$/.exec(line);
      if (imp) {
        const dep = path.posix.normalize(path.posix.join(path.posix.dirname(file), imp[2]));
        await visit(dep);
        const names = imp[1].split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
          const m = /^([\w$]+)\s+as\s+([\w$]+)$/.exec(s);
          return m ? `${m[1]}: ${m[2]}` : s;
        });
        out.push(`const { ${names.join(', ')} } = __m[${JSON.stringify(dep)}];`);
        continue;
      }
      if (/^import\b/.test(line)) throw new Error(`지원하지 않는 import (${file}): ${line}`);
      const exp = /^export\s+(?:async\s+function\*?|function\*?|const|class)\s+([A-Za-z_$][\w$]*)/.exec(line);
      if (exp) {
        exported.push(exp[1]);
        out.push(line.replace(/^export\s+/, ''));
        continue;
      }
      if (/^export\b/.test(line)) throw new Error(`지원하지 않는 export (${file}): ${line}`);
      out.push(line);
    }
    parts.push(`// ---- ${file}\n__m[${JSON.stringify(file)}] = (function () {\n${out.join('\n')}\nreturn { ${exported.join(', ')} };\n})();`);
    state.set(file, 'done');
  }

  await visit(entry);
  return `(function () {\n'use strict';\nconst __m = Object.create(null);\n${parts.join('\n\n')}\n})();`;
}

/** <script> 안에 넣어도 태그가 일찍 닫히지 않게 한다 */
function safeInline(code, name) {
  if (/<!--/.test(code)) throw new Error(`${name}: 코드 안에 <!-- 가 있어 그대로 넣을 수 없다`);
  return code.replace(/<\/script/gi, '<\\/script');
}

function replaceOnce(html, pattern, replacement, what) {
  if (!pattern.test(html)) throw new Error(`index.html 에서 ${what} 를 찾지 못했다`);
  return html.replace(pattern, () => replacement);
}

const { SAMPLE_NOTES, sampleFile } = await import('../js/audio.js');

let html = await read('index.html');

// 1) CSS와 글꼴: CSS 속 글꼴 주소 url('../fonts/x.woff2')만 data URL로 바꿔 넣는다 (게임-리마스터-설계문서 B.8)
const cssFiles = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">\r?\n?/g)].map((m) => m[1]);
if (cssFiles.length === 0) throw new Error('index.html 에 스타일시트가 없다');
const FONT_URL = /url\('\.\.\/fonts\/([\w.-]+\.woff2)'\)/g;
let css = (await Promise.all(cssFiles.map(read))).join('\n');
const fontData = new Map();
for (const [, file] of css.matchAll(FONT_URL)) {
  if (!fontData.has(file)) fontData.set(file, (await readFile(path.join(ROOT, 'fonts', file))).toString('base64'));
}
css = css.replace(FONT_URL, (_, file) => `url('data:font/woff2;base64,${fontData.get(file)}')`);
if (/url\((?!'data:font\/woff2;base64,)/.test(css)) {
  throw new Error('CSS 가 글꼴 말고 다른 파일을 가리킨다 (url). 한 파일에 넣을 수 없다');
}
// 글꼴은 CSS 안에 들어갔으니 미리 불러오기 줄은 뺀다
html = html.replace(/<link rel="preload" href="fonts\/[^"]+"[^>]*>\r?\n?/g, '');
let first = true;
html = html.replace(/<link rel="stylesheet" href="([^"]+)">\r?\n?/g, () => {
  if (!first) return '';
  first = false;
  return `<style>\n${css}\n</style>\n`;
});

// 2) Tone.js
const tone = safeInline(await read('js/vendor/Tone.js'), 'Tone.js');
html = replaceOnce(html, /<script src="js\/vendor\/Tone\.js"><\/script>/, `<script>\n${tone}\n</script>`, 'Tone.js 스크립트');

// 3) 피아노 샘플
const samples = {};
for (const note of SAMPLE_NOTES) {
  samples[note] = (await readFile(path.join(ROOT, 'audio', sampleFile(note)))).toString('base64');
}
const samplesScript = `<script>\nglobalThis.__JAZZ_BINGO_SAMPLES__ = ${JSON.stringify(samples)};\n</script>`;

// 4) 앱 코드
const app = safeInline(await bundle('js/main.js'), '앱 코드');
html = replaceOnce(html, /<script type="module" src="js\/main\.js"><\/script>/, `${samplesScript}\n<script>\n${app}\n</script>`, '앱 스크립트');

// 5) 열지 못했을 때 안내 (한 파일 버전용으로 바꾼다)
html = replaceOnce(html, /<!-- fallback:start -->[\s\S]*?<!-- fallback:end -->/, `<script>
  setTimeout(function () {
    if (document.documentElement.dataset.booted === '1') return;
    var note = document.getElementById('boot-note');
    if (!note) return;
    note.className = 'boot-error';
    note.textContent = '앱을 불러오지 못했어요. 새로 고침해 주세요.';
  }, 3000);
</script>`, '안내 스크립트');

// 6) 출처와 라이선스 (파일 맨 위 주석)
const toneLicense = (await read('js/vendor/Tone.LICENSE.md')).trim();
const audioLicense = (await read('audio/LICENSE.txt')).trim();
const fontLicenses = [];
for (const [name, file] of [['주아 (Jua)', 'OFL-Jua.txt'], ['Fredoka', 'OFL-Fredoka.txt'], ['Noto Music', 'OFL-NotoMusic.txt']]) {
  fontLicenses.push(`[글꼴: ${name}. 앱에서 쓰는 글자만 잘라 넣었다]\n${(await read(`fonts/${file}`)).trim()}`);
}
// 주석 안에 -- 가 생기지 않게 이어진 - 사이에 빈칸을 넣는다
const noticeText = `이 파일은 tools/build-standalone.mjs 가 만든 한 파일 버전이다. 직접 고치지 말고 원본을 고친 뒤 다시 만든다.

[Tone.js]
${toneLicense}

[피아노 샘플]
${audioLicense}

${fontLicenses.join('\n\n')}`.replace(/-(?=-)/g, '- ');
const notice = `<!--\n${noticeText}\n-->`;
// 글자 인코딩 선언(meta charset)이 파일 앞쪽 1024바이트 안에 있어야 하므로, 긴 주석은 그 뒤에 둔다
html = replaceOnce(html, /<meta name="viewport"[^>]*>\r?\n/, `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${notice}\n`, 'viewport');

for (const left of ['href="css/', 'href="fonts/', 'src="js/', "from './", "url('../"]) {
  if (html.includes(left)) throw new Error(`한 파일 버전에 바깥 파일 참조가 남았다: ${left}`);
}

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, html);
console.log(`만들었어요: ${OUT} (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB)`);
