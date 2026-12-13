// 한 판의 상태(Match)와 흐름(GameRunner)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Match, GameRunner, localIso } from '../js/game.js';
import { TIMING } from '../js/config.js';

const baseConfig = { stage: 1, keys: ['C', 'F'], cpuLevel: 'easy', targetLines: 1, timeLimitSec: 12 };

/** 손으로 시간을 넘기는 가짜 타이머 */
function fakeClock() {
  let now = 0;
  let nextId = 1;
  const pending = new Map();
  return {
    now: () => now,
    timers: {
      set(fn, ms) {
        const id = nextId;
        nextId += 1;
        pending.set(id, { at: now + ms, fn });
        return id;
      },
      clear(id) {
        pending.delete(id);
      },
    },
    get size() {
      return pending.size;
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

function fakeAudio() {
  const calls = [];
  return {
    calls,
    playCall(midi, { reference }) {
      calls.push(['call', midi, reference]);
      return reference
        ? Math.round((TIMING.referenceSec + TIMING.gapSec + TIMING.chordSec) * 1000)
        : TIMING.chordSec * 1000;
    },
    playChord(midi, opts) {
      calls.push(['chord', midi, opts.mode]);
      return 1600;
    },
    playReference() {
      calls.push(['reference']);
      return 600;
    },
    playProgression(list) {
      calls.push(['progression', list]);
      return 4000;
    },
    stopAll() {
      calls.push(['stop']);
    },
  };
}

function makeRunner(config, seed, extra = {}) {
  const match = new Match({ ...baseConfig, ...config }, seed);
  const clock = fakeClock();
  const audio = fakeAudio();
  const events = [];
  const runner = new GameRunner({
    match, audio, timers: clock.timers, now: clock.now,
    emit: (type, data) => events.push({ type, data }),
    ...extra,
  });
  return { match, clock, audio, events, runner };
}

const CALL_MS = Math.round((TIMING.referenceSec + TIMING.gapSec + TIMING.chordSec) * 1000);

test('Match: 같은 씨앗이면 같은 판과 같은 호출 순서', () => {
  const a = new Match(baseConfig, 123);
  const b = new Match(baseConfig, 123);
  assert.deepEqual(a.myBoard, b.myBoard);
  assert.deepEqual(a.cpuBoard, b.cpuBoard);
  assert.deepEqual(a.deck, b.deck);
  assert.equal(a.total, 25);
});

test('Match: 맞는 칸을 누르면 표시되고, 틀리면 표시되지 않는다', () => {
  const m = new Match({ ...baseConfig, cpuLevel: 'normal' }, 5);
  const call = m.nextCall();
  const right = m.candidates();
  assert.ok(right.length >= 1);
  const wrongCell = m.myBoard.findIndex((id) => id !== call.card);
  const r = m.answer(wrongCell, 900);
  assert.equal(r.outcome, 'wrong');
  assert.equal(r.reactionMs, null);
  assert.equal(m.myMarks.some(Boolean), false);
  assert.deepEqual(r.correctCells, right);
  assert.equal(r.pressedChordId, m.myBoard[wrongCell]);
  // 같은 호출에 다시 누를 수 없다 (한 번만 시도)
  assert.equal(m.answer(right[0], 100), null);
  // 컴퓨터(보통)는 표시했다
  assert.equal(m.cpuMarks.filter(Boolean).length, 1);

  const call2 = m.nextCall();
  const cell = m.candidates()[0];
  const r2 = m.answer(cell, 1234.4);
  assert.equal(r2.outcome, 'correct');
  assert.equal(r2.reactionMs, 1234);
  assert.equal(m.myMarks[cell], true);
  assert.equal(call2.resolved, true);
});

test('Match: 이미 표시한 칸을 누르면 무시한다 (틀림으로 세지 않는다)', () => {
  const m = new Match(baseConfig, 8);
  m.nextCall();
  const cell = m.candidates()[0];
  m.answer(cell, 500);
  m.nextCall();
  assert.equal(m.answer(cell, 500), null);
  assert.equal(m.current.resolved, false);
  assert.equal(m.log.length, 1);
});

test('Match: 앞 호출이 끝나기 전에는 다음 호출을 꺼낼 수 없다', () => {
  const m = new Match(baseConfig, 8);
  m.nextCall();
  assert.throws(() => m.nextCall());
  m.timeout();
  assert.doesNotThrow(() => m.nextCall());
});

test('Match: 전부 맞히면 목표 줄 수에서 끝나고 기록 모양이 설계 11.1과 같다', () => {
  for (const stage of [1, 2, 3]) {
    const keys = stage === 1 ? ['C', 'F'] : ['C', 'F', 'Bb'];
    for (let seed = 1; seed <= 40; seed += 1) {
      const m = new Match({ ...baseConfig, stage, keys, cpuLevel: 'easy', targetLines: 2 }, seed);
      while (!m.ended) {
        m.nextCall();
        const cells = m.candidates();
        assert.ok(cells.length >= 1);
        m.answer(cells[0], 1500);
      }
      assert.ok(['win', 'lose', 'draw'].includes(m.ended.result));
      const rec = m.summary(new Date(2026, 11, 13, 8, 30, 0));
      assert.match(rec.id, /^20261213-083000-[0-9a-f]{4}$/);
      assert.match(rec.playedAt, /^2026-12-13T08:30:00[+-]\d\d:\d\d$/);
      assert.equal(rec.stage, stage);
      assert.deepEqual(rec.keys, keys);
      assert.equal(rec.calls, m.log.length);
      assert.equal(rec.endedAtCall, m.log.length);
      assert.equal(rec.correct, rec.calls);
      assert.equal(rec.wrong + rec.timeout, 0);
      assert.equal(rec.correctNoHint, rec.correct);
      assert.equal(rec.avgReactionMs, 1500);
      assert.equal(rec.myBingoAtCall.length, m.ended.myBingos);
      const called = Object.values(rec.perChord).reduce((a, b) => a + b.called, 0);
      assert.equal(called, rec.calls);
      if (m.ended.reason === 'target') {
        assert.ok(Math.max(m.ended.myBingos, m.ended.cpuBingos) >= 2);
      } else {
        assert.equal(rec.calls, 25);
      }
      if (stage === 1) assert.equal(rec.missedProgressions, 0);
    }
  }
});

test('Match: 아무것도 못 맞혀도 25번 호출로 끝난다', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const m = new Match({ ...baseConfig, stage: 2, keys: ['C', 'F', 'Bb'], cpuLevel: 'hard', targetLines: 3 }, seed);
    while (!m.ended) {
      m.nextCall();
      m.timeout();
    }
    assert.ok(m.log.length <= 25);
    assert.equal(m.ended.result, 'lose');
    const rec = m.summary();
    assert.equal(rec.correct, 0);
    assert.equal(rec.timeout, rec.calls);
    assert.equal(rec.avgReactionMs, null);
    assert.equal(rec.missedProgressions, m.progressions('my').length);
  }
});

test('Match: 힌트를 쓴 호출은 "힌트 없이 정답"에서 빠진다. 다시 듣기와 기준음은 세지 않는다', () => {
  const m = new Match(baseConfig, 21);
  m.nextCall();
  m.addHint('replay');
  m.addHint('reference');
  m.answer(m.candidates()[0], 800);
  m.nextCall();
  m.addHint('tones');
  m.answer(m.candidates()[0], 800);
  assert.equal(m.log[0].hinted, false);
  assert.equal(m.log[1].hinted, true);

  const always = new Match({ ...baseConfig, alwaysHint: 'tones' }, 21);
  always.nextCall();
  always.answer(always.candidates()[0], 800);
  assert.equal(always.log[0].hinted, true);

  const guided = new Match({ ...baseConfig, stage: 2, keys: ['C', 'F'], guideOn: true }, 21);
  guided.nextCall();
  guided.answer(guided.candidates()[0], 800);
  assert.equal(guided.log[0].hinted, true);
  // 1단계에는 길잡이가 없다
  assert.equal(new Match({ ...baseConfig, guideOn: true }, 1).config.guideOn, false);
});

test('GameRunner: 호출 소리가 끝나야 응답을 받고, 반응시간은 그때부터 잰다', () => {
  const { match, clock, audio, events, runner } = makeRunner({}, 3);
  runner.start();
  assert.equal(runner.state, 'calling');
  assert.deepEqual(audio.calls[0], ['call', match.current.sound.midi, true]);
  assert.equal(runner.press(match.candidates()[0]), false, '소리 재생 중에는 누를 수 없다');
  clock.advance(CALL_MS - 1);
  assert.equal(runner.state, 'calling');
  clock.advance(1);
  assert.equal(runner.state, 'answering');
  assert.equal(events.at(-1).type, 'answer');
  assert.equal(events.at(-1).data.limitMs, 12000);
  clock.advance(2000);
  assert.equal(runner.press(match.candidates()[0]), true);
  assert.equal(runner.state, 'resolving');
  assert.equal(match.log[0].reactionMs, 2000);
  clock.advance(TIMING.feedbackCorrectMs);
  assert.equal(runner.state, 'calling');
  assert.equal(match.callNumber, 2);
});

test('GameRunner: 기준음을 끄면 코드 소리 길이만 기다린다', () => {
  const { clock, audio, runner } = makeRunner({}, 3, { referenceFirst: false });
  runner.start();
  assert.equal(audio.calls[0][2], false);
  clock.advance(TIMING.chordSec * 1000);
  assert.equal(runner.state, 'answering');
});

test('GameRunner: 제한 시간이 지나면 틀림으로 처리하고, 제한 없음이면 기다린다', () => {
  const a = makeRunner({ timeLimitSec: 5 }, 4);
  a.runner.start();
  a.clock.advance(CALL_MS + 4999);
  assert.equal(a.runner.state, 'answering');
  a.clock.advance(1);
  assert.equal(a.match.log[0].outcome, 'timeout');
  assert.equal(a.events.find((e) => e.type === 'resolved').data.outcome, 'timeout');
  a.clock.advance(TIMING.feedbackWrongMs);
  assert.equal(a.match.callNumber, 2);

  const b = makeRunner({ timeLimitSec: 0 }, 4);
  b.runner.start();
  b.clock.advance(CALL_MS + 10 * 60 * 1000);
  assert.equal(b.runner.state, 'answering');
  assert.equal(b.match.log.length, 0);
});

test('GameRunner: 이미 표시한 칸은 무시하고 타이머를 건드리지 않는다', () => {
  const { match, clock, events, runner } = makeRunner({ timeLimitSec: 5 }, 9);
  runner.start();
  clock.advance(CALL_MS);
  const first = match.candidates()[0];
  runner.press(first);
  clock.advance(TIMING.feedbackCorrectMs + CALL_MS);
  assert.equal(runner.state, 'answering');
  clock.advance(3000);
  assert.equal(runner.press(first), false);
  assert.equal(events.at(-1).type, 'ignored');
  assert.equal(runner.state, 'answering');
  clock.advance(2000);
  assert.equal(match.log[1].outcome, 'timeout', '무시된 누름이 제한 시간을 늘리지 않는다');
});

test('GameRunner: 응답 중 일시정지하면 타이머가 멈추고, 재개하면 그 호출을 다시 들려준다', () => {
  const { match, clock, audio, events, runner } = makeRunner({ timeLimitSec: 5 }, 6);
  runner.start();
  clock.advance(CALL_MS + 3000);
  assert.equal(runner.pause(), true);
  assert.equal(runner.state, 'paused');
  assert.equal(clock.size, 0);
  clock.advance(60000);
  assert.equal(match.log.length, 0, '멈춘 동안 시간 초과가 나지 않는다');
  assert.equal(runner.press(match.candidates()[0]), false);
  assert.equal(runner.resume(), true);
  assert.equal(match.callNumber, 1, '새 카드를 꺼내지 않는다');
  assert.equal(events.at(-1).type, 'call');
  assert.equal(events.at(-1).data.replay, true);
  assert.equal(audio.calls.filter((c) => c[0] === 'call').length, 2);
  clock.advance(CALL_MS + 1000);
  runner.press(match.candidates()[0]);
  assert.equal(match.log[0].outcome, 'correct');
  assert.equal(match.log[0].reactionMs, null, '다시 들은 호출은 반응시간에서 뺀다');
});

test('GameRunner: 처리 중 일시정지는 처리가 끝난 뒤 멈춘다', () => {
  const { match, clock, events, runner } = makeRunner({}, 6);
  runner.start();
  clock.advance(CALL_MS);
  runner.press(match.candidates()[0]);
  assert.equal(runner.pause(), true);
  assert.equal(runner.isPaused, true);
  const pendingPause = events.findLast((e) => e.type === 'paused');
  assert.deepEqual(pendingPause.data, { pending: true, resumeMode: 'next' });
  clock.advance(5000);
  assert.equal(runner.state, 'paused');
  assert.equal(match.callNumber, 1);
  assert.deepEqual(events.findLast((e) => e.type === 'paused').data, { pending: false, resumeMode: 'next' });
  runner.resume();
  assert.equal(runner.state, 'calling');
  assert.equal(match.callNumber, 2);
});

test('GameRunner: 처리 중(빙고 진행 재생 대기) 일시정지하면 진행 소리를 취소한다', () => {
  const { match, clock, audio, events, runner } = makeRunner({ stage: 2, keys: ['C', 'F', 'Bb'], cpuLevel: 'easy', targetLines: 2, timeLimitSec: 0 }, 1);
  runner.start();
  for (;;) {
    if (runner.state === 'answering') {
      runner.press(match.candidates()[0]);
      if (match.myBingoAtCall.length > 0) break;
    } else {
      clock.advance(100);
    }
  }
  assert.equal(runner.state, 'resolving');
  assert.equal(match.ended, null);
  const stopBefore = audio.calls.filter((c) => c[0] === 'stop').length;
  assert.equal(runner.pause(), true);
  assert.equal(audio.calls.filter((c) => c[0] === 'stop').length, stopBefore + 1);
  clock.advance(10000);
  assert.equal(runner.state, 'paused');
  assert.equal(events.some((e) => e.type === 'bingo'), false, '일시정지 중에는 빙고 진행 소리가 나면 안 된다');
  assert.equal(audio.calls.some((c) => c[0] === 'progression'), false);
  runner.resume();
  assert.equal(runner.state, 'calling');
});

test('GameRunner: 처리 중 일시정지 상태에서 타이머가 끝나기 전에 재개하면 바로 다음으로 넘어간다', () => {
  const { match, clock, runner } = makeRunner({}, 6);
  runner.start();
  clock.advance(CALL_MS);
  runner.press(match.candidates()[0]);
  assert.equal(runner.pause(), true);
  assert.equal(runner.isPaused, true);
  assert.equal(runner.resume(), true);
  assert.equal(runner.isPaused, false);
  assert.equal(runner.state, 'calling');
  assert.equal(match.callNumber, 2);
});

test('GameRunner: 마지막 호출 처리 중 일시정지하면 재개 전까지 끝나지 않고, 그만두면 기록을 내지 않는다', () => {
  const runUntilFinalResolve = (seed) => {
    const ctx = makeRunner({ stage: 1, keys: ['C', 'F'], cpuLevel: 'easy', targetLines: 1, timeLimitSec: 0 }, seed);
    ctx.runner.start();
    while (!ctx.match.ended) {
      if (ctx.runner.state === 'answering') ctx.runner.press(ctx.match.candidates()[0]);
      else ctx.clock.advance(100);
    }
    assert.equal(ctx.runner.state, 'resolving');
    return ctx;
  };

  // 1) 일시정지 후 재개하면 그때 ended가 발생한다
  const a = runUntilFinalResolve(1);
  assert.equal(a.runner.pause(), true);
  assert.deepEqual(a.events.findLast((e) => e.type === 'paused').data, { pending: true, resumeMode: 'ended' });
  a.clock.advance(10000);
  assert.equal(a.runner.state, 'paused');
  assert.equal(a.events.some((e) => e.type === 'ended'), false);
  assert.equal(a.runner.resume(), true);
  assert.equal(a.runner.state, 'ended');
  assert.equal(a.events.some((e) => e.type === 'ended'), true);

  // 2) 일시정지 상태에서 그만두면 ended가 발생하지 않는다
  const b = runUntilFinalResolve(1);
  assert.equal(b.runner.pause(), true);
  b.clock.advance(10000);
  b.runner.quit();
  b.clock.advance(10000);
  assert.equal(b.runner.state, 'quit');
  assert.equal(b.events.some((e) => e.type === 'ended'), false);
});

test('GameRunner: 그만두면 타이머가 모두 사라지고 기록을 내지 않는다', () => {
  const { clock, events, runner } = makeRunner({}, 6);
  runner.start();
  clock.advance(CALL_MS + 500);
  runner.quit();
  assert.equal(clock.size, 0);
  clock.advance(100000);
  assert.equal(events.some((e) => e.type === 'ended'), false);
  assert.equal(runner.press(0), false);
});

test('GameRunner: 힌트는 응답 중에만 쓸 수 있고 종류에 맞는 소리와 문구를 낸다', () => {
  const { match, clock, audio, runner } = makeRunner({ stage: 3, keys: ['C', 'F', 'Bb'] }, 12);
  runner.start();
  assert.equal(runner.hint('tones'), null);
  clock.advance(CALL_MS);
  const sound = match.current.sound;
  assert.deepEqual(runner.hint('replay'), { type: 'replay' });
  assert.deepEqual(audio.calls.at(-1), ['chord', sound.midi, 'block']);
  runner.hint('reference');
  assert.deepEqual(audio.calls.at(-1), ['reference']);
  runner.hint('arp');
  assert.deepEqual(audio.calls.at(-1), ['chord', sound.midi, 'arp']);
  runner.hint('noTension');
  assert.deepEqual(audio.calls.at(-1), ['chord', sound.baseMidi, 'block']);
  assert.equal(runner.hint('tones').text, match.hintTexts().tones);
  assert.equal(runner.hint('roman').text, match.hintTexts().roman);
  assert.equal(runner.hint('unknown'), null);
  assert.deepEqual([...match.current.hints].sort(), ['arp', 'noTension', 'roman', 'tones']);
  // 1단계에는 "텐션 빼고 듣기"가 없다
  const one = makeRunner({}, 12);
  one.runner.start();
  one.clock.advance(CALL_MS);
  assert.equal(one.runner.hint('noTension'), null);
});

test('GameRunner: 2단계에서 빙고가 나면 그 진행을 들려주고, 판이 끝나면 기록을 낸다', () => {
  const { match, clock, audio, events, runner } = makeRunner({ stage: 2, keys: ['C', 'F', 'Bb'], cpuLevel: 'easy', targetLines: 3, timeLimitSec: 0 }, 77);
  runner.start();
  let guard = 0;
  while (runner.state !== 'ended' && guard < 5000) {
    guard += 1;
    if (runner.state === 'answering') runner.press(match.candidates()[0]);
    else clock.advance(100);
  }
  assert.equal(runner.state, 'ended');
  const ended = events.find((e) => e.type === 'ended');
  assert.ok(ended);
  assert.equal(ended.data.record.calls, match.log.length);
  assert.equal(ended.data.outcome.result, match.ended.result);
  const bingoEvents = events.filter((e) => e.type === 'bingo');
  const progressionCalls = audio.calls.filter((c) => c[0] === 'progression');
  assert.equal(bingoEvents.length, progressionCalls.length);
  if (match.myBingoAtCall.length > 0) {
    assert.ok(bingoEvents.length >= 1);
    const voicings = progressionCalls[0][1];
    assert.equal(voicings.length, 3);
    for (const v of voicings) assert.ok(Array.isArray(v) && v.every(Number.isInteger));
  }
  assert.equal(clock.size, 0, '끝난 뒤 남은 타이머가 없다');
});

test('localIso: 기기 시간대를 붙인다', () => {
  assert.match(localIso(new Date(2026, 0, 5, 7, 8, 9)), /^2026-01-05T07:08:09[+-]\d\d:\d\d$/);
});
