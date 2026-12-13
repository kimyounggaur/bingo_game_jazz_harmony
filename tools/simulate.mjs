// 난이도 시뮬레이션 (설계 문서 부록 A.3 과 같은 방식)
// "나"는 정해진 확률로 맞히고, 맞힐 때는 가장 유리한 칸을 고르는 가상 플레이어다.
// 실제 사람의 승률이 아니다. 규칙을 바꿨을 때 균형이 크게 틀어지지 않았는지 보는 용도다.
// 실행: npm run simulate  (판 수를 바꾸려면: node tools/simulate.mjs 5000)

import { MODES } from '../js/modes.js';
import { CPU_LEVELS } from '../js/config.js';
import { keysLabel } from '../js/theory.js';
import { simulateDuel } from '../tests/helpers.js';

const games = Math.max(100, Number(process.argv[2]) || 2000);
const players = [0.6, 0.8, 0.95];
const pct = (n) => String(Math.round((n / games) * 100)).padStart(2, ' ');

console.log(`가상 플레이어 시뮬레이션: 조합마다 ${games}판, 목표 1줄`);
console.log('표의 숫자는 승 / 패 / 무 (%), 괄호는 한 판이 끝난 평균 호출 번호');
console.log('');

for (const stage of [1, 2, 3]) {
  const mode = MODES[stage];
  const keys = mode.defaultKeys;
  console.log(`${mode.label} (${keysLabel(keys)}키)`);
  console.log(`  ${'컴퓨터'.padEnd(6)}${players.map((p) => `나 ${Math.round(p * 100)}%`.padStart(22)).join('')}`);
  for (const level of Object.values(CPU_LEVELS)) {
    const cells = players.map((hitRate) => {
      let win = 0;
      let lose = 0;
      let draw = 0;
      let calls = 0;
      for (let seed = 1; seed <= games; seed += 1) {
        const out = simulateDuel({
          mode,
          keys,
          a: { hitRate, strategy: 'best' },
          b: { hitRate: level.hitRate, strategy: level.strategy },
          target: 1,
          seed: seed * 7919 + stage * 101,
        });
        if (out.result === 'win') win += 1;
        else if (out.result === 'lose') lose += 1;
        else draw += 1;
        calls += out.atCall;
      }
      return `${pct(win)} / ${pct(lose)} / ${pct(draw)} (${(calls / games).toFixed(1)})`.padStart(22);
    });
    console.log(`  ${level.label.padEnd(6)}${cells.join('')}`);
  }
  console.log('');
}
