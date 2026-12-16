// 소리 (설계 문서 9장)
// Tone.js의 Sampler에 피아노 샘플을 올려 쓴다. 샘플을 못 불러오면 합성음으로 대신 울린다.
// 화면을 모른다. 상태가 바뀌면 onChange로 알리기만 한다.

import { TIMING } from './config.js';
import { REFERENCE_MIDI, midiName } from './theory.js';

// C3~A5, 단3도 간격 12개. 사이 음은 Sampler가 높이를 바꿔 만든다.
export const SAMPLE_NOTES = ['C3', 'D#3', 'F#3', 'A3', 'C4', 'D#4', 'F#4', 'A4', 'C5', 'D#5', 'F#5', 'A5'];

/** 샘플 파일 이름: 'D#3' → 'Ds3.mp3' */
export const sampleFile = (note) => `${note.replace('#', 's')}.mp3`;

const defaultTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (id) => clearTimeout(id),
};

function base64ToArrayBuffer(text) {
  const bin = atob(text);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/**
 * 소리 상태 (status)
 *   'unavailable'  Tone.js가 없다. 소리 없이 진행한다 (길이 계산은 그대로)
 *   'idle'         아직 준비를 시작하지 않았다
 *   'loading'      피아노 샘플을 불러오는 중
 *   'piano'        피아노 샘플로 울린다
 *   'synth'        샘플을 못 불러와 합성음으로 울린다
 *
 * @param {object} [options]
 * @param {object} [options.tone]      Tone.js (기본: 전역 Tone)
 * @param {string} [options.baseUrl]   샘플 폴더
 * @param {object} [options.embedded]  한 파일 버전용: { 'C3': 'base64...', ... }
 * @param {function} [options.onChange] 상태가 바뀔 때 부른다
 */
export function createAudio({
  tone = globalThis.Tone,
  baseUrl = 'audio/',
  embedded = globalThis.__JAZZ_BINGO_SAMPLES__ || null,
  timing = TIMING,
  timers = defaultTimers,
  loadTimeoutMs = 9000,
  onChange = () => {},
} = {}) {
  const Tone = tone || null;
  let status = Tone ? 'idle' : 'unavailable';
  let unlocked = false;
  let output = null;
  let sampler = null;
  let synth = null;
  let loadError = null;
  let loadTimer = null;
  const pending = new Set(); // 예약한 타이머
  const sfxPending = new Set(); // 효과음 예약 타이머

  function clearSfxTimers() {
    for (const id of sfxPending) timers.clear(id);
    sfxPending.clear();
  }

  function afterSfx(ms, fn) {
    const id = timers.set(() => {
      sfxPending.delete(id);
      fn();
    }, ms);
    sfxPending.add(id);
    return id;
  }

  function setStatus(next) {
    if (status === next) return;
    status = next;
    try {
      onChange(status);
    } catch { /* 화면 쪽 오류가 소리를 멈추게 하지 않는다 */ }
  }

  function getOutput() {
    if (!output) {
      // 여러 음이 겹쳐도 찌그러지지 않게 마지막에 리미터를 둔다
      output = new Tone.Limiter(-2).toDestination();
    }
    return output;
  }

  function getSynth() {
    if (!synth) {
      synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.01, decay: 0.4, sustain: 0.35, release: 0.7 },
      });
      synth.maxPolyphony = 24;
      synth.volume.value = -12;
      synth.connect(getOutput());
    }
    return synth;
  }

  function clearLoadTimer() {
    if (loadTimer !== null) timers.clear(loadTimer);
    loadTimer = null;
  }

  function onSamplerReady() {
    clearLoadTimer();
    loadError = null;
    if (status === 'loading' || status === 'synth') setStatus('piano');
  }

  function onSamplerFailed(err) {
    clearLoadTimer();
    loadError = err || new Error('sample load failed');
    if (status === 'loading') setStatus('synth');
  }

  async function loadEmbedded() {
    const ctx = Tone.getContext();
    const entries = await Promise.all(
      SAMPLE_NOTES.map(async (note) => {
        const data = embedded[note];
        if (!data) throw new Error(`embedded sample missing: ${note}`);
        return [note, await ctx.decodeAudioData(base64ToArrayBuffer(data))];
      }),
    );
    const urls = Object.fromEntries(entries);
    sampler = new Tone.Sampler({ urls, release: 0.9 });
    sampler.volume.value = -3;
    sampler.connect(getOutput());
    onSamplerReady();
  }

  function loadFromFolder() {
    const urls = {};
    for (const note of SAMPLE_NOTES) urls[note] = sampleFile(note);
    sampler = new Tone.Sampler({
      urls,
      baseUrl,
      release: 0.9,
      onload: onSamplerReady,
      onerror: onSamplerFailed,
    });
    sampler.volume.value = -3;
    sampler.connect(getOutput());
  }

  /** 샘플을 불러오기 시작한다. 여러 번 불러도 한 번만 한다. 사용자 터치 없이 불러도 된다. */
  function prepare() {
    if (!Tone || status !== 'idle') return;
    setStatus('loading');
    try {
      if (embedded) loadEmbedded().catch(onSamplerFailed);
      else loadFromFolder();
    } catch (err) {
      onSamplerFailed(err);
    }
    // 너무 오래 걸리면 합성음으로 먼저 시작한다. 샘플이 뒤늦게 오면 피아노로 바꾼다.
    loadTimer = timers.set(() => {
      loadTimer = null;
      if (status === 'loading') {
        loadError = new Error('sample load timeout');
        setStatus('synth');
      }
    }, loadTimeoutMs);
  }

  /**
   * 소리 켜기. 반드시 사용자가 누른 순간(클릭, 터치, 키)에 부른다.
   * 브라우저는 그 전에는 소리를 내지 못한다.
   * @returns {Promise<boolean>} 소리를 낼 수 있는 상태가 되었는지
   */
  async function unlock() {
    if (!Tone) return false;
    try {
      // 아이폰: 무음 스위치가 켜져 있어도 소리가 나도록 (iOS 17 이상)
      if (globalThis.navigator && navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch { /* 지원하지 않는 브라우저 */ }
    prepare();
    try {
      await Tone.start();
      unlocked = Tone.getContext().state === 'running';
    } catch {
      unlocked = false;
    }
    return unlocked;
  }

  function instrument() {
    if (!Tone) return null;
    if (sampler && sampler.loaded) return sampler;
    return getSynth();
  }

  function after(ms, fn) {
    const id = timers.set(() => {
      pending.delete(id);
      fn();
    }, ms);
    pending.add(id);
    return id;
  }

  function velocityFor(count) {
    if (count <= 1) return 0.8;
    if (count >= 5) return 0.55; // 5음 코드는 조금 낮춰 4음 코드와 크기를 맞춘다
    return 0.68;
  }

  function attack(midi, velocity) {
    const inst = instrument();
    if (!inst) return null;
    const names = midi.map(midiName);
    try {
      inst.triggerAttack(names, Tone.now(), velocity);
    } catch {
      return null;
    }
    return { inst, names };
  }

  function release(voice) {
    if (!voice) return;
    try {
      voice.inst.triggerRelease(voice.names, Tone.now());
    } catch { /* 이미 끝난 소리 */ }
  }

  /** 예약한 소리와 울리는 소리를 모두 멈춘다. */
  function stopAll() {
    for (const id of pending) timers.clear(id);
    pending.clear();
    clearSfxTimers();
    if (!Tone) return;
    for (const inst of [sampler, synth, sfxSynth]) {
      if (!inst) continue;
      try {
        inst.releaseAll(Tone.now());
      } catch { /* 준비 전 */ }
    }
  }

  /** 음들을 지금부터 offsetMs 뒤에 sec초 동안 울리도록 예약한다. */
  function scheduleNotes(midi, offsetMs, sec, velocity = velocityFor(midi.length)) {
    let voice = null;
    const start = () => {
      voice = attack(midi, velocity);
    };
    if (offsetMs <= 0) start();
    else after(offsetMs, start);
    after(offsetMs + sec * 1000, () => release(voice));
  }

  function scheduleChord(midi, offsetMs, mode, sec = timing.chordSec) {
    if (mode === 'arp') {
      // 아래 음부터 한 음씩 쌓은 뒤 유지
      const stepMs = timing.arpStepSec * 1000;
      const totalMs = (midi.length - 1) * stepMs + timing.arpHoldSec * 1000;
      const velocity = velocityFor(midi.length) + 0.06;
      midi.forEach((note, i) => {
        scheduleNotes([note], offsetMs + i * stepMs, (totalMs - i * stepMs) / 1000, velocity);
      });
      return Math.round(totalMs);
    }
    scheduleNotes(midi, offsetMs, sec);
    return Math.round(sec * 1000);
  }

  /** 기준음: 항상 도(C4) */
  function playReference() {
    stopAll();
    scheduleNotes([REFERENCE_MIDI], 0, timing.referenceSec);
    return Math.round(timing.referenceSec * 1000);
  }

  /**
   * 코드 하나.
   * @param {number[]} midi
   * @param {{mode?: 'block'|'arp'}} [options] block = 묶어 듣기, arp = 나눠 듣기
   * @returns {number} 소리 길이 (ms)
   */
  function playChord(midi, { mode = 'block' } = {}) {
    stopAll();
    return scheduleChord(midi, 0, mode);
  }

  /**
   * 호출: (기준음 →) 코드
   * @returns {number} 코드 소리가 끝나는 시점까지의 길이 (ms). 반응시간은 이 시점부터 잰다.
   */
  function playCall(midi, { reference = true } = {}) {
    stopAll();
    let offsetMs = 0;
    if (reference) {
      scheduleNotes([REFERENCE_MIDI], 0, timing.referenceSec);
      offsetMs = Math.round((timing.referenceSec + timing.gapSec) * 1000);
    }
    return offsetMs + scheduleChord(midi, offsetMs, 'block');
  }

  /** 코드 여러 개를 차례로. items: [{ midi, sec }] */
  function playSequence(items, { gapSec = 0 } = {}) {
    stopAll();
    let offsetMs = 0;
    items.forEach((item, i) => {
      // 다음 코드와 겹치지 않도록 조금 일찍 뗀다
      scheduleNotes(item.midi, offsetMs, Math.max(0.1, item.sec - 0.06));
      offsetMs += item.sec * 1000;
      if (i < items.length - 1) offsetMs += gapSec * 1000;
    });
    return Math.round(offsetMs);
  }

  /** 진행 듣기: ii 1초 → V 1초 → I 2초 */
  function playProgression(chords) {
    const secs = timing.progressionSec;
    return playSequence(chords.map((midi, i) => ({ midi, sec: secs[i] ?? secs[secs.length - 1] })));
  }

  // 효과음: 맞히면 띵, 내 빙고 줄이 새로 생기면 따라란 (게임-리마스터-설계문서 6장, 부록 B.4)
  // 파일 없이 PolySynth(Tone.Synth)로 만든다. 피아노보다 확실히 작게(-14dB) 리미터 출력에 잇는다.
  let sfxSynth = null;
  const SFX = {
    ding: { type: 'sine', notes: [['A5', 0], ['E6', 0.07]], dur: 0.12 },
    tada: { type: 'triangle', notes: [['C5', 0], ['E5', 0.07], ['G5', 0.14], ['C6', 0.21]], dur: 0.12, lastDur: 0.2 },
  };

  /**
   * 효과음 하나를 낸다. 설정이 꺼짐, 소리를 아직 못 켬, Tone.js 없음,
   * 코드·기준음·진행 소리가 예약돼 있으면 내지 않는다.
   * @param {'ding'|'tada'} name
   * @param {{enabled?: boolean}} [options] enabled: 설정 sfxOn
   * @returns {boolean} 소리를 예약했는지
   */
  function playSfx(name, { enabled = true } = {}) {
    const sfx = SFX[name];
    if (!enabled || !sfx || !Tone || !unlocked || typeof Tone.Synth !== 'function' || typeof Tone.PolySynth !== 'function') return false;
    if (pending.size > 0) return false; // 코드·진행 소리가 예약돼 있으면 버린다
    try {
      clearSfxTimers();
      if (!sfxSynth) {
        sfxSynth = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: sfx.type },
          envelope: { attack: 0.005, decay: 0.15, sustain: 0.15, release: 0.1 },
        });
        sfxSynth.maxPolyphony = 8;
        sfxSynth.volume.value = -14;
        sfxSynth.connect(getOutput());
      } else if (typeof sfxSynth.set === 'function') {
        sfxSynth.set({ oscillator: { type: sfx.type } });
      }
      sfx.notes.forEach(([note, at], i) => {
        const last = i === sfx.notes.length - 1;
        const dur = last && sfx.lastDur ? sfx.lastDur : sfx.dur;
        const offsetMs = Math.round(at * 1000);
        const playNote = () => {
          try {
            sfxSynth.triggerAttackRelease(note, dur, Tone.now());
          } catch { /* 정리된 뒤 호출 무시 */ }
        };
        if (offsetMs <= 0) playNote();
        else afterSfx(offsetMs, playNote);
      });
    } catch {
      clearSfxTimers();
      return false;
    }
    return true;
  }

  /** 소리 확인: 도-미-솔과 Cmaj7 */
  function playSoundCheck() {
    stopAll();
    const stepMs = 380;
    [60, 64, 67].forEach((note, i) => scheduleNotes([note], i * stepMs, 0.34, 0.8));
    const chordAt = 3 * stepMs + 150;
    return chordAt + scheduleChord([48, 52, 55, 59], chordAt, 'block');
  }

  return {
    get status() {
      return status;
    },
    get unlocked() {
      return unlocked;
    },
    get loadError() {
      return loadError;
    },
    /** 소리를 낼 준비가 끝났는지 (피아노든 합성음이든) */
    get ready() {
      return status === 'piano' || status === 'synth' || status === 'unavailable';
    },
    prepare,
    unlock,
    playReference,
    playChord,
    playCall,
    playSequence,
    playProgression,
    playSoundCheck,
    playSfx,
    stopAll,
  };
}
