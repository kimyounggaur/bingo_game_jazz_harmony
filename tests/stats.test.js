// 지표 계산과 그래프용 날짜별 평균
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accuracy, bests, callsToTarget, dailySeries, filterRecords, longestWinStreak, newBests, noHintRate, percentText, secondsText, weakChords,
} from '../js/stats.js';

let counter = 0;
function rec(over = {}) {
  counter += 1;
  return {
    id: `r${counter}`,
    playedAt: '2026-12-13T08:30:00+09:00',
    stage: 1,
    keys: ['C', 'F'],
    targetLines: 1,
    result: 'win',
    calls: 10,
    correct: 8,
    wrong: 1,
    timeout: 1,
    correctNoHint: 6,
    avgReactionMs: 4000,
    myBingoAtCall: [10],
    perChord: {},
    ...over,
  };
}

test('지표: 정답률, 힌트 없이 맞힌 비율, 빙고까지 호출 수', () => {
  const r = rec();
  assert.equal(accuracy(r), 0.8);
  assert.equal(noHintRate(r), 0.6);
  assert.equal(callsToTarget(r), 10);
  assert.equal(callsToTarget(rec({ myBingoAtCall: [] })), null);
  // 목표 2줄: 두 번째 빙고가 난 호출 번호
  assert.equal(callsToTarget(rec({ targetLines: 2, myBingoAtCall: [9, 14] })), 14);
  assert.equal(callsToTarget(rec({ targetLines: 2, myBingoAtCall: [9] })), null);
  assert.equal(percentText(0.826), '83%');
  assert.equal(percentText(null), '-');
  assert.equal(secondsText(4300), '4.3초');
});

test('날짜별 평균: 한 점은 그날 한 판들의 평균이고 판 수를 함께 준다', () => {
  const list = [
    rec({ playedAt: '2026-12-11T09:00:00+09:00', correct: 5, wrong: 5, timeout: 0, correctNoHint: 5, avgReactionMs: 6000, myBingoAtCall: [] , result: 'lose' }),
    rec({ playedAt: '2026-12-11T21:00:00+09:00', correct: 10, wrong: 0, timeout: 0, correctNoHint: 10, avgReactionMs: 2000, myBingoAtCall: [10] }),
    rec({ playedAt: '2026-12-12T09:00:00+09:00', correct: 9, wrong: 1, timeout: 0, correctNoHint: 0, avgReactionMs: null, myBingoAtCall: [8] }),
    // 목표 2줄인 판은 "빙고까지 호출 수"에서 뺀다
    rec({ playedAt: '2026-12-12T10:00:00+09:00', targetLines: 2, myBingoAtCall: [7, 20], calls: 20, correct: 20, wrong: 0, timeout: 0, correctNoHint: 20 }),
  ];
  const series = dailySeries(list);
  assert.deepEqual(series.map((d) => d.date), ['2026-12-11', '2026-12-12']);
  assert.equal(series[0].games, 2);
  assert.equal(series[0].accuracy, 0.75);
  assert.equal(series[0].noHint, 0.75);
  assert.equal(series[0].reactionMs, 4000);
  assert.equal(series[0].callsToBingo, 10);
  assert.equal(series[0].bingoGames, 1);
  assert.equal(series[1].games, 2);
  assert.equal(series[1].reactionMs, 4000);
  assert.equal(series[1].reactionGames, 1);
  assert.equal(series[1].callsToBingo, 8);
  assert.deepEqual(dailySeries([]), []);
});

test('필터: 단계와 기간', () => {
  const now = new Date('2026-12-13T12:00:00+09:00');
  const list = [
    rec({ stage: 1, playedAt: '2026-10-01T09:00:00+09:00' }),
    rec({ stage: 1, playedAt: '2026-12-01T09:00:00+09:00' }),
    rec({ stage: 2, playedAt: '2026-12-10T09:00:00+09:00' }),
  ];
  assert.equal(filterRecords(list, { stage: 1, days: 0, now }).length, 2);
  assert.equal(filterRecords(list, { stage: 1, days: 30, now }).length, 1);
  assert.equal(filterRecords(list, { stage: 2, days: 30, now }).length, 1);
  assert.equal(filterRecords(list, { stage: 3, days: 0, now }).length, 0);
  assert.equal(filterRecords(list, { days: 30, now }).length, 2);
});

test('최고 기록: 가장 적은 호출 수, 가장 높은 정답률, 가장 긴 연승', () => {
  const list = [
    rec({ result: 'win', myBingoAtCall: [14], correct: 7, wrong: 3, timeout: 0 }),
    rec({ result: 'win', myBingoAtCall: [9], correct: 9, wrong: 1, timeout: 0 }),
    rec({ result: 'draw', myBingoAtCall: [12] }),
    rec({ result: 'win', myBingoAtCall: [11] }),
    rec({ result: 'win', targetLines: 2, myBingoAtCall: [5, 6] }),
    rec({ result: 'win', myBingoAtCall: [13] }),
    rec({ result: 'lose', myBingoAtCall: [] }),
  ];
  const b = bests(list);
  assert.equal(b.games, 7);
  assert.equal(b.wins, 5);
  assert.equal(b.fewestCalls, 9, '목표 2줄인 판의 6은 세지 않는다');
  assert.equal(b.bestAccuracy, 0.9);
  assert.equal(b.winStreak, 3);
  assert.equal(longestWinStreak([]), 0);
  assert.deepEqual(bests([]), { games: 0, wins: 0, fewestCalls: null, bestAccuracy: null, winStreak: 0 });
});

test('개인 최고: 이전 기록을 깼을 때만 알린다', () => {
  const prev = [
    rec({ result: 'lose', myBingoAtCall: [], correct: 6, wrong: 4, timeout: 0 }),
    rec({ result: 'win', myBingoAtCall: [15], correct: 7, wrong: 3, timeout: 0 }),
  ];
  assert.deepEqual(newBests(rec(), []), [], '첫 판은 비교할 기록이 없다');
  const better = rec({ result: 'win', myBingoAtCall: [12], correct: 9, wrong: 1, timeout: 0 });
  assert.deepEqual(newBests(better, prev).map((b) => b.type), ['fewestCalls', 'bestAccuracy', 'winStreak']);
  const same = rec({ result: 'lose', myBingoAtCall: [], correct: 7, wrong: 3, timeout: 0 });
  assert.deepEqual(newBests(same, prev), []);
  // 다른 단계의 기록과는 비교하지 않는다
  assert.deepEqual(newBests(rec({ stage: 2 }), prev), []);
});

test('약한 코드: 5번 이상 호출된 코드 가운데 정답률이 낮은 5개', () => {
  const list = [
    rec({ perChord: { Dm7: { called: 3, correct: 1 }, G7: { called: 3, correct: 3 }, Em7: { called: 2, correct: 0 } } }),
    rec({ perChord: { Dm7: { called: 3, correct: 1 }, G7: { called: 3, correct: 2 }, Cmaj7: { called: 6, correct: 3 }, Am7: { called: 5, correct: 5 } } }),
    rec({ perChord: { Fmaj7: { called: 5, correct: 4 }, Bm7b5: { called: 5, correct: 0 }, C7: { called: 9, correct: 8 } } }),
  ];
  const weak = weakChords(list);
  assert.deepEqual(weak.map((w) => w.id), ['Bm7b5', 'Dm7', 'Cmaj7', 'Fmaj7', 'G7']);
  assert.equal(weak[1].called, 6);
  assert.equal(weak[1].correct, 2);
  assert.ok(!weak.some((w) => w.id === 'Em7'), '2번만 호출된 코드는 뺀다');
  assert.deepEqual(weakChords([]), []);
});
