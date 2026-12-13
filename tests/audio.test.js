// 소리 모듈: 가짜 Tone.js로 예약 순서와 길이를 확인한다 (실제 소리는 브라우저에서만 난다)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudio, sampleFile, SAMPLE_NOTES } from '../js/audio.js';
import { TIMING } from '../js/config.js';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function fakeClock() {
  let now = 0;
  let nextId = 1;
  const pending = new Map();
  return {
    timers: {
      set(fn, ms) {
        const id = nextId;
        nextId += 1;
        pending.set(id, { at: now + ms, fn });
        return id;
      },
      clear: (id) => pending.delete(id),
    },
    get size() {
      return pending.size;
    },
    get now() {
      return now;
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

/** load: 'ok' | 'error' | 'never' */
function fakeTone(clock, load = 'ok') {
  const log = [];
  class Node {
    constructor() {
      this.volume = { value: 0 };
    }
    connect() { return this; }
    toDestination() { return this; }
  }
  class Sampler extends Node {
    constructor(options) {
      super();
      this.options = options;
      this.loaded = Object.values(options.urls).every((v) => typeof v !== 'string');
      log.push(['sampler', Object.keys(options.urls), options.baseUrl]);
      if (!this.loaded) {
        if (load === 'ok') queueMicrotask(() => { this.loaded = true; options.onload?.(); });
        if (load === 'error') queueMicrotask(() => options.onerror?.(new Error('404')));
      }
    }
    triggerAttack(notes, time, velocity) { log.push(['attack', 'piano', notes, clock.now, velocity]); }
    triggerRelease(notes) { log.push(['release', 'piano', notes, clock.now]); }
    releaseAll() { log.push(['releaseAll', 'piano', clock.now]); }
  }
  class PolySynth extends Node {
    triggerAttack(notes, time, velocity) { log.push(['attack', 'synth', notes, clock.now, velocity]); }
    triggerRelease(notes) { log.push(['release', 'synth', notes, clock.now]); }
    releaseAll() { log.push(['releaseAll', 'synth', clock.now]); }
  }
  let state = 'suspended';
  return {
    log,
    Sampler,
    PolySynth,
    Synth: class {},
    Limiter: Node,
    now: () => clock.now / 1000,
    start: async () => { state = 'running'; },
    getContext: () => ({ state, decodeAudioData: async (buf) => ({ decoded: buf.byteLength }) }),
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
const attacks = (tone) => tone.log.filter((e) => e[0] === 'attack');
const releases = (tone) => tone.log.filter((e) => e[0] === 'release');

test('샘플 파일 12개가 audio 폴더에 있고 이름이 맞다', () => {
  assert.equal(SAMPLE_NOTES.length, 12);
  assert.equal(sampleFile('D#3'), 'Ds3.mp3');
  for (const note of SAMPLE_NOTES) {
    const path = fileURLToPath(new URL(`../audio/${sampleFile(note)}`, import.meta.url));
    assert.ok(existsSync(path), path);
  }
});

test('Tone.js가 없으면 소리 없이 길이만 돌려준다', async () => {
  const audio = createAudio({ tone: null, embedded: null });
  assert.equal(audio.status, 'unavailable');
  assert.equal(audio.ready, true);
  assert.equal(await audio.unlock(), false);
  assert.equal(audio.playCall([50, 53, 57, 60], { reference: true }), 2400);
  assert.equal(audio.playChord([50, 53, 57, 60], { mode: 'arp' }), 1750);
  audio.stopAll();
});

test('준비: 샘플을 불러오면 피아노, 실패하면 합성음으로 바뀐다', async () => {
  const states = [];
  const clock = fakeClock();
  const ok = createAudio({ tone: fakeTone(clock, 'ok'), embedded: null, timers: clock.timers, onChange: (s) => states.push(s) });
  assert.equal(ok.status, 'idle');
  ok.prepare();
  ok.prepare();
  assert.equal(ok.status, 'loading');
  assert.equal(ok.ready, false);
  await tick();
  assert.equal(ok.status, 'piano');
  assert.deepEqual(states, ['loading', 'piano']);

  const bad = createAudio({ tone: fakeTone(clock, 'error'), embedded: null, timers: clock.timers });
  bad.prepare();
  await tick();
  assert.equal(bad.status, 'synth');
  assert.ok(bad.loadError);
  assert.equal(bad.ready, true);
});

test('준비: 샘플이 너무 늦으면 합성음으로 먼저 시작한다', async () => {
  const clock = fakeClock();
  const tone = fakeTone(clock, 'never');
  let samplerRef = null;
  const OrigSampler = tone.Sampler;
  tone.Sampler = class extends OrigSampler {
    constructor(options) {
      super(options);
      samplerRef = this;
    }
  };
  const audio = createAudio({ tone, embedded: null, timers: clock.timers, loadTimeoutMs: 5000 });
  audio.prepare();
  clock.advance(4999);
  assert.equal(audio.status, 'loading');
  assert.equal(audio.loadError, null);
  clock.advance(1);
  assert.equal(audio.status, 'synth');
  assert.ok(audio.loadError, '시간 초과 시 loadError를 기록해야 한다');
  audio.playReference();
  assert.equal(attacks(tone)[0][1], 'synth');
  samplerRef.loaded = true;
  samplerRef.options.onload();
  assert.equal(audio.status, 'piano');
  assert.equal(audio.loadError, null);
});

test('한 파일 버전: 파일 안에 담긴 샘플을 풀어서 쓴다', async () => {
  const clock = fakeClock();
  const tone = fakeTone(clock, 'never');
  const embedded = Object.fromEntries(SAMPLE_NOTES.map((n) => [n, Buffer.from(`fake-${n}`).toString('base64')]));
  const audio = createAudio({ tone, embedded, timers: clock.timers });
  audio.prepare();
  await tick();
  await tick();
  assert.equal(tone.log[0][0], 'sampler');
  assert.deepEqual(tone.log[0][1], SAMPLE_NOTES);
  assert.equal(audio.status, 'piano');
  assert.equal(audio.ready, true);
  assert.equal(audio.loadError, null);
  audio.playReference();
  assert.equal(attacks(tone)[0][1], 'piano');
});

test('소리 켜기는 Tone.start()를 부른다', async () => {
  const clock = fakeClock();
  const audio = createAudio({ tone: fakeTone(clock), embedded: null, timers: clock.timers });
  assert.equal(audio.unlocked, false);
  assert.equal(await audio.unlock(), true);
  assert.equal(audio.unlocked, true);
  assert.equal(audio.status, 'piano');
});

test('호출: 기준음 0.6초 → 0.2초 쉼 → 코드 1.6초', async () => {
  const clock = fakeClock();
  const tone = fakeTone(clock);
  const audio = createAudio({ tone, embedded: null, timers: clock.timers });
  await audio.unlock();
  const ms = audio.playCall([50, 53, 57, 60], { reference: true });
  assert.equal(ms, Math.round((TIMING.referenceSec + TIMING.gapSec + TIMING.chordSec) * 1000));
  assert.equal(ms, 2400);
  clock.advance(ms + 10);
  const a = attacks(tone);
  assert.deepEqual(a.map((e) => [e[2], e[3]]), [[['C4'], 0], [['D3', 'F3', 'A3', 'C4'], 800]]);
  const r = releases(tone);
  assert.deepEqual(r.map((e) => [e[2], e[3]]), [[['C4'], 600], [['D3', 'F3', 'A3', 'C4'], 2400]]);
  // 기준음 없이
  const noRef = audio.playCall([50, 53, 57, 60], { reference: false });
  assert.equal(noRef, 1600);
});

test('나눠 듣기: 아래 음부터 0.25초 간격으로 쌓고 1초 유지', async () => {
  const clock = fakeClock();
  const tone = fakeTone(clock);
  const audio = createAudio({ tone, embedded: null, timers: clock.timers });
  await audio.unlock();
  const ms = audio.playChord([50, 53, 57, 60], { mode: 'arp' });
  assert.equal(ms, 1750);
  clock.advance(ms + 10);
  assert.deepEqual(attacks(tone).map((e) => [e[2][0], e[3]]), [['D3', 0], ['F3', 250], ['A3', 500], ['C4', 750]]);
  assert.ok(releases(tone).every((e) => e[3] === 1750));
});

test('진행 듣기: ii 1초 → V 1초 → I 2초', async () => {
  const clock = fakeClock();
  const tone = fakeTone(clock);
  const audio = createAudio({ tone, embedded: null, timers: clock.timers });
  await audio.unlock();
  const ms = audio.playProgression([[50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59]]);
  assert.equal(ms, 4000);
  clock.advance(ms + 10);
  assert.deepEqual(attacks(tone).map((e) => e[3]), [0, 1000, 2000]);
  assert.equal(clock.size, 0);
});

test('5음 코드는 4음 코드보다 작게 친다', async () => {
  const clock = fakeClock();
  const tone = fakeTone(clock);
  const audio = createAudio({ tone, embedded: null, timers: clock.timers });
  await audio.unlock();
  audio.playChord([55, 59, 62, 65]);
  audio.playChord([55, 59, 62, 65, 69]);
  const a = attacks(tone);
  assert.ok(a[1][4] < a[0][4]);
});

test('멈추기: 예약한 소리가 사라지고 울리던 소리를 뗀다', async () => {
  const clock = fakeClock();
  const tone = fakeTone(clock);
  const audio = createAudio({ tone, embedded: null, timers: clock.timers });
  await audio.unlock();
  audio.playCall([50, 53, 57, 60], { reference: true });
  clock.advance(300);
  audio.stopAll();
  assert.equal(clock.size, 0);
  clock.advance(5000);
  assert.equal(attacks(tone).length, 1, '코드 소리는 시작되지 않는다');
  assert.ok(tone.log.some((e) => e[0] === 'releaseAll' && e[2] === 300));
});

test('소리 확인: 도-미-솔 다음에 Cmaj7', async () => {
  const clock = fakeClock();
  const tone = fakeTone(clock);
  const audio = createAudio({ tone, embedded: null, timers: clock.timers });
  await audio.unlock();
  const ms = audio.playSoundCheck();
  clock.advance(ms + 10);
  assert.deepEqual(attacks(tone).map((e) => e[2]), [['C4'], ['E4'], ['G4'], ['C3', 'E3', 'G3', 'B3']]);
});
