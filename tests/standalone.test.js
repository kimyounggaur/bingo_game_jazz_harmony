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
