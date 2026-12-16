// 한 파일 버전 빌드 검증: CRLF 환경에서도 외부 참조 없는 단일 HTML을 만들어 낸다
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'tools', 'build-standalone.mjs');

test('build-standalone: 한 파일 HTML을 오류 없이 빌드한다', async () => {
  const outPath = path.join(os.tmpdir(), `jazz-bingo-test-${process.pid}-${Date.now()}.html`);
  try {
    await execFileAsync(process.execPath, [SCRIPT, outPath], { cwd: ROOT });
    const html = await readFile(outPath, 'utf8');
    assert.ok(html.includes('<style>'));
    assert.ok(html.includes('globalThis.__JAZZ_BINGO_SAMPLES__'));
    assert.ok(html.includes('dataset.booted'));
    assert.ok(html.includes('function createApp'));
    for (const external of ['href="css/', 'src="js/', "from './"]) {
      assert.equal(html.includes(external), false, `외부 참조가 남으면 안 된다: ${external}`);
    }
  } finally {
    await rm(outPath, { force: true });
  }
});

// U8 한 파일판 글꼴 (게임-리마스터-설계문서 13.1): 글꼴 3개가 data URL로 들어간다
test('U8 build-standalone: @font-face 3개의 주소가 모두 data:font/woff2 이다', async () => {
  const outPath = path.join(os.tmpdir(), `jazz-bingo-font-test-${process.pid}-${Date.now()}.html`);
  try {
    await execFileAsync(process.execPath, [SCRIPT, outPath], { cwd: ROOT });
    const html = await readFile(outPath, 'utf8');
    const faces = html.match(/@font-face\s*\{[^}]*\}/g) ?? [];
    assert.equal(faces.length, 3);
    for (const face of faces) {
      const urls = [...face.matchAll(/url\('([^']{0,40})/g)].map((m) => m[1]);
      assert.equal(urls.length, 1, face.slice(0, 80));
      assert.ok(urls[0].startsWith('data:font/woff2;base64,'), urls[0]);
    }
    for (const left of ['href="fonts/', "url('../", 'rel="preload"']) {
      assert.equal(html.includes(left), false, `남으면 안 된다: ${left}`);
    }
    assert.ok(html.includes('SIL OPEN FONT LICENSE'), '글꼴 라이선스 글이 들어가야 한다');
  } finally {
    await rm(outPath, { force: true });
  }
});
