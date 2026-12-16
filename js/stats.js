// 지표와 그래프용 계산 (설계 문서 11.2, 11.3)

/** 정답률 = 맞힌 호출 수 ÷ 그 판에서 호출된 수 */
export const accuracy = (rec) => (rec.calls > 0 ? rec.correct / rec.calls : 0);

/** 힌트 없이 맞힌 비율 = 힌트를 쓰지 않고 맞힌 호출 수 ÷ 호출된 수 */
export const noHintRate = (rec) => (rec.calls > 0 ? rec.correctNoHint / rec.calls : 0);

/** 빙고까지 호출 수 = 내가 목표 줄 수를 채운 호출 번호. 못 채운 판은 null */
export function callsToTarget(rec) {
  const n = rec.myBingoAtCall[rec.targetLines - 1];
  return Number.isInteger(n) ? n : null;
}

/** 기록의 날짜 (그 판을 한 기기의 날짜) */
export const dateKey = (rec) => rec.playedAt.slice(0, 10);

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

/**
 * @param {object} filter { stage, days } days가 0이면 전체 기간
 */
export function filterRecords(records, { stage = null, days = 0, now = new Date() } = {}) {
  const since = days > 0 ? now.getTime() - days * 24 * 60 * 60 * 1000 : -Infinity;
  return records.filter((r) => (stage === null || r.stage === stage) && Date.parse(r.playedAt) >= since);
}

/**
 * 날짜별 평균. 한 점 = 그날 한 판들의 평균.
 * callsToBingo는 목표 1줄인 판만 쓴다 (11.3).
 */
export function dailySeries(records) {
  const days = new Map();
  for (const rec of records) {
    const key = dateKey(rec);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(rec);
  }
  return [...days.keys()].sort().map((date) => {
    const list = days.get(date);
    const reactions = list.map((r) => r.avgReactionMs).filter((v) => v !== null);
    const bingoCalls = list.filter((r) => r.targetLines === 1).map(callsToTarget).filter((v) => v !== null);
    return {
      date,
      games: list.length,
      accuracy: mean(list.map(accuracy)),
      noHint: mean(list.map(noHintRate)),
      reactionMs: mean(reactions),
      reactionGames: reactions.length,
      callsToBingo: mean(bingoCalls),
      bingoGames: bingoCalls.length,
    };
  });
}

/** 가장 긴 연승 (시간순. 무승부와 패배는 연승을 끊는다) */
export function longestWinStreak(records) {
  let best = 0;
  let run = 0;
  for (const rec of records) {
    run = rec.result === 'win' ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}

/**
 * 최고 기록. records는 한 단계의 기록을 시간순으로 넣는다.
 * fewestCalls는 목표 1줄인 판만 본다.
 */
export function bests(records) {
  let fewestCalls = null;
  let bestAccuracy = null;
  for (const rec of records) {
    const n = rec.targetLines === 1 ? callsToTarget(rec) : null;
    if (n !== null && (fewestCalls === null || n < fewestCalls)) fewestCalls = n;
    const acc = accuracy(rec);
    if (bestAccuracy === null || acc > bestAccuracy) bestAccuracy = acc;
  }
  return {
    games: records.length,
    wins: records.filter((r) => r.result === 'win').length,
    fewestCalls,
    bestAccuracy,
    winStreak: longestWinStreak(records),
  };
}

/**
 * 이번 판이 깬 개인 최고 기록들. previous는 같은 단계의 이전 기록.
 * 이전 기록이 없으면 비교할 것이 없으므로 빈 목록.
 */
export function newBests(record, previous) {
  const same = previous.filter((r) => r.stage === record.stage);
  if (same.length === 0) return [];
  const before = bests(same);
  const out = [];
  const n = record.targetLines === 1 ? callsToTarget(record) : null;
  if (n !== null && (before.fewestCalls === null || n < before.fewestCalls)) {
    out.push({ type: 'fewestCalls', value: n, previous: before.fewestCalls });
  }
  const acc = accuracy(record);
  if (acc > before.bestAccuracy) out.push({ type: 'bestAccuracy', value: acc, previous: before.bestAccuracy });
  const streak = longestWinStreak([...same, record]);
  if (record.result === 'win' && streak > before.winStreak && streak >= 2) {
    out.push({ type: 'winStreak', value: streak, previous: before.winStreak });
  }
  return out;
}

/** 약한 코드: 정답률이 낮은 순. minCalled번 이상 호출된 코드만. */
export function weakChords(records, { minCalled = 5, top = 5 } = {}) {
  const sum = new Map();
  for (const rec of records) {
    for (const [id, v] of Object.entries(rec.perChord)) {
      const slot = sum.get(id) || { id, called: 0, correct: 0 };
      slot.called += v.called;
      slot.correct += v.correct;
      sum.set(id, slot);
    }
  }
  return [...sum.values()]
    .filter((s) => s.called >= minCalled)
    .map((s) => ({ ...s, accuracy: s.correct / s.called }))
    .sort((a, b) => a.accuracy - b.accuracy || b.called - a.called || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, top);
}

/** 0.826 → '83%' */
export const percentText = (ratio) => (ratio === null || ratio === undefined ? '-' : `${Math.round(ratio * 100)}%`);

/** 4300 → '4.3초' */
export const secondsText = (ms) => (ms === null || ms === undefined ? '-' : `${(ms / 1000).toFixed(1)}초`);
