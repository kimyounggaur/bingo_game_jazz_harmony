// 한 판의 상태와 흐름 (설계 문서 8장)
// Match  = 규칙만 아는 한 판의 상태 (시간과 소리를 모른다)
// GameRunner = 호출 → 응답 → 처리 흐름을 시간에 맞춰 진행한다. 화면에는 "무슨 일이 일어났는지"만 알린다.

import { TIMING } from './config.js';
import { createRng } from './rng.js';
import { modeOf } from './modes.js';
import { createBoards } from './board.js';
import { allProgressions, countBingos, countMarks, decideOutcome, isLineFull, LINES } from './judge.js';
import { candidateCells, chooseCell } from './cpu.js';
import { chordVoicing } from './theory.js';

// 기록에서 "힌트 사용"으로 세는 힌트 (다시 듣기와 기준음은 세지 않는다. 설계 3.2)
const COUNTED_HINTS = new Set(['arp', 'tones', 'roman', 'noTension']);

export class Match {
  /**
   * @param {object} config { stage, keys, cpuLevel, targetLines, timeLimitSec, guideOn, alwaysHint }
   * @param {number} [seed] 같은 씨앗이면 같은 판과 같은 호출 순서가 나온다
   */
  constructor(config, seed) {
    this.config = {
      stage: config.stage,
      keys: config.keys.slice(),
      cpuLevel: config.cpuLevel,
      targetLines: config.targetLines,
      timeLimitSec: config.timeLimitSec,
      guideOn: Boolean(config.guideOn) && config.stage >= 2,
      alwaysHint: config.alwaysHint || 'none',
    };
    this.mode = modeOf(config.stage);
    const rng = createRng(seed);
    this.seed = rng.seed;
    const built = createBoards(this.mode, this.config.keys, rng.fork());
    this.set = built.set;
    this.my = built.my;
    this.cpu = built.cpu;
    this.myBoard = built.my.board;
    this.cpuBoard = built.cpu.board;
    this.deck = built.deck;
    this.callRng = rng.fork();
    this.cpuRng = rng.fork();
    this.myMarks = new Array(this.myBoard.length).fill(false);
    this.cpuMarks = new Array(this.cpuBoard.length).fill(false);
    this.callNumber = 0;
    this.current = null;
    this.log = [];
    this.myBingoAtCall = [];
    this.ended = null;
  }

  get total() {
    return this.deck.length;
  }

  /** 덱에서 한 장을 꺼낸다. */
  nextCall() {
    if (this.ended) throw new Error('이미 끝난 판이다');
    if (this.current && !this.current.resolved) throw new Error('앞 호출이 아직 끝나지 않았다');
    const card = this.deck[this.callNumber];
    this.callNumber += 1;
    const sound = this.mode.renderCall(card, this.callRng, this.config.keys);
    this.current = {
      number: this.callNumber,
      card,
      sound,
      hints: new Set(),
      excludeReaction: false,
      resolved: false,
    };
    return this.current;
  }

  /** 지금 호출에 맞는 내 칸들 (아직 표시 안 한 것) */
  candidates() {
    if (!this.current) return [];
    return candidateCells(this.myBoard, this.myMarks, this.current.card, this.mode);
  }

  addHint(type) {
    if (this.current && !this.current.resolved) this.current.hints.add(type);
  }

  /** 일시정지로 다시 들은 호출은 반응시간 통계에서 뺀다 (설계 8.4) */
  excludeReaction() {
    if (this.current && !this.current.resolved) this.current.excludeReaction = true;
  }

  /** 지금 호출의 힌트 문구 */
  hintTexts() {
    if (!this.current) return { tones: '', roman: '' };
    return this.mode.hints(this.current.sound, this.config.keys);
  }

  /**
   * 칸 하나를 누른다. 시도는 호출마다 한 번이다.
   * @returns {object|null} 처리 결과. 이미 표시한 칸이면 null (무시, 감점 없음)
   */
  answer(cell, reactionMs = null) {
    if (!this.current || this.current.resolved) return null;
    if (cell < 0 || cell >= this.myBoard.length) return null;
    if (this.myMarks[cell]) return null;
    const correct = this.mode.matches(this.current.card, this.myBoard[cell]);
    return this.#resolve(correct ? 'correct' : 'wrong', cell, reactionMs);
  }

  /** 시간 초과. 틀림과 같다. */
  timeout() {
    if (!this.current || this.current.resolved) return null;
    return this.#resolve('timeout', null, null);
  }

  #resolve(outcome, cell, reactionMs) {
    const call = this.current;
    const rules = this.mode.rules;
    const correctCells = this.candidates();
    const myBefore = countBingos(this.myBoard, this.myMarks, rules);
    const cpuBefore = countBingos(this.cpuBoard, this.cpuMarks, rules);

    // 1~2. 내 표시
    if (outcome === 'correct') this.myMarks[cell] = true;

    // 4. 컴퓨터 표시 (수준에 따라 놓칠 수 있음)
    const cpuCell = chooseCell({
      level: this.config.cpuLevel,
      board: this.cpuBoard,
      marks: this.cpuMarks,
      card: call.card,
      mode: this.mode,
      rng: this.cpuRng,
    });
    if (cpuCell !== null) this.cpuMarks[cpuCell] = true;

    // 6. 빙고 세기
    const myAfter = countBingos(this.myBoard, this.myMarks, rules);
    const cpuAfter = countBingos(this.cpuBoard, this.cpuMarks, rules);
    const side = (board, before, after) => ({
      bingoLines: after.bingoLines,
      fullOnlyLines: after.fullOnlyLines,
      count: after.count,
      newBingoLines: after.bingoLines.filter((l) => !before.bingoLines.includes(l)),
      newFullOnlyLines: after.fullOnlyLines.filter((l) => !before.fullOnlyLines.includes(l)),
    });
    const my = side(this.myBoard, myBefore, myAfter);
    const cpu = side(this.cpuBoard, cpuBefore, cpuAfter);
    for (let i = 0; i < my.newBingoLines.length; i += 1) this.myBingoAtCall.push(call.number);

    // 5. 호출 기록
    const usedHints = [...call.hints];
    const hinted = usedHints.some((h) => COUNTED_HINTS.has(h))
      || this.config.alwaysHint !== 'none'
      || this.config.guideOn;
    const entry = {
      number: call.number,
      card: call.card,
      soundLabel: call.sound.label,
      sound: call.sound,
      outcome,
      cell,
      pressedChordId: cell === null ? null : this.myBoard[cell],
      correctCells,
      reactionMs: outcome === 'correct' && !call.excludeReaction && reactionMs !== null ? Math.max(0, Math.round(reactionMs)) : null,
      hints: usedHints,
      hinted,
      cpuCell,
    };
    this.log.push(entry);
    call.resolved = true;

    // 7. 종료 조건
    const ended = decideOutcome({
      myBingos: my.count,
      cpuBingos: cpu.count,
      myMarked: countMarks(this.myMarks),
      cpuMarked: countMarks(this.cpuMarks),
      target: this.config.targetLines,
      deckExhausted: this.callNumber >= this.deck.length,
    });
    if (ended) {
      this.ended = {
        ...ended,
        atCall: call.number,
        myBingos: my.count,
        cpuBingos: cpu.count,
        myMarked: countMarks(this.myMarks),
        cpuMarked: countMarks(this.cpuMarks),
      };
    }

    return { ...entry, my, cpu, ended: this.ended };
  }

  /** 내 판의 ii-V-I 묶음들과 완성 여부 (복습 화면, 길잡이) */
  progressions(side = 'my') {
    if (!this.mode.rules.needsProgression) return [];
    const board = side === 'my' ? this.myBoard : this.cpuBoard;
    const marks = side === 'my' ? this.myMarks : this.cpuMarks;
    return allProgressions(board, this.mode.rules.allowSub).map((p) => ({
      ...p,
      completed: isLineFull(marks, LINES[p.lineIndex]),
    }));
  }

  /** 저장할 한 판의 기록 (설계 11.1). 판이 끝난 뒤에만 부른다. */
  summary(now = new Date()) {
    if (!this.ended) throw new Error('아직 끝나지 않은 판이다');
    const correctEntries = this.log.filter((e) => e.outcome === 'correct');
    const reactions = correctEntries.map((e) => e.reactionMs).filter((ms) => ms !== null);
    const perChord = {};
    for (const e of this.log) {
      const slot = perChord[e.card] || (perChord[e.card] = { called: 0, correct: 0 });
      slot.called += 1;
      if (e.outcome === 'correct') slot.correct += 1;
    }
    return {
      id: makeRecordId(now, this.seed),
      playedAt: localIso(now),
      stage: this.config.stage,
      keys: this.config.keys.slice(),
      timeLimitSec: this.config.timeLimitSec,
      cpuLevel: this.config.cpuLevel,
      targetLines: this.config.targetLines,
      guideOn: this.config.guideOn,
      alwaysHint: this.config.alwaysHint,
      result: this.ended.result,
      endedAtCall: this.ended.atCall,
      myBingoAtCall: this.myBingoAtCall.slice(),
      myBingos: this.ended.myBingos,
      cpuBingos: this.ended.cpuBingos,
      calls: this.log.length,
      correct: correctEntries.length,
      wrong: this.log.filter((e) => e.outcome === 'wrong').length,
      timeout: this.log.filter((e) => e.outcome === 'timeout').length,
      correctNoHint: correctEntries.filter((e) => !e.hinted).length,
      avgReactionMs: reactions.length ? Math.round(reactions.reduce((a, b) => a + b, 0) / reactions.length) : null,
      perChord,
      missedProgressions: this.progressions('my').filter((p) => !p.completed).length,
      seed: this.seed,
    };
  }
}

const pad = (n, len = 2) => String(n).padStart(len, '0');

/** '2026-12-13T08:30:00+09:00' 처럼 기기 시간대를 붙인 시각 */
export function localIso(date) {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    + `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function makeRecordId(date, seed) {
  const tail = ((seed ^ Math.floor(Math.random() * 0xffff)) & 0xffff).toString(16).padStart(4, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-${tail}`;
}

const defaultTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (id) => clearTimeout(id),
};

/**
 * 한 판의 흐름: 호출 → 응답 → 처리 → (다음 호출 | 종료)
 *
 * 알리는 일(emit):
 *   'call'     { call, replay }            호출 소리가 시작됨
 *   'answer'   { call, limitMs }           응답을 받기 시작함 (타이머 시작)
 *   'ignored'  { cell }                    이미 표시한 칸을 눌러 무시함
 *   'hint'     { type, text }              힌트를 씀
 *   'resolved' 처리 결과                    Match.answer / timeout 의 결과
 *   'bingo'    { progression }             내 새 빙고의 진행 소리를 시작함 (2·3단계)
 *   'paused'   { pending }                 일시정지됨
 *   'ended'    { outcome, record }         판이 끝남
 */
export class GameRunner {
  constructor({ match, audio, emit, referenceFirst = true, timing = TIMING, timers = defaultTimers, now = () => Date.now() }) {
    this.match = match;
    this.audio = audio;
    this.emit = emit || (() => {});
    this.referenceFirst = referenceFirst;
    this.timing = timing;
    this.timers = timers;
    this.now = now;
    this.state = 'idle'; // idle | calling | answering | resolving | paused | ended | quit
    this.pausePending = false;
    this.resumeMode = null;
    this.resolvingResult = null;
    this.timer = null;
    this.extraTimer = null;
    this.answerStartedAt = 0;
  }

  start() {
    if (this.state !== 'idle') return;
    this.#call(false);
  }

  #clearTimers() {
    if (this.timer !== null) this.timers.clear(this.timer);
    if (this.extraTimer !== null) this.timers.clear(this.extraTimer);
    this.timer = null;
    this.extraTimer = null;
  }

  #call(replay) {
    this.state = 'calling';
    const call = replay ? this.match.current : this.match.nextCall();
    this.emit('call', { call, replay });
    const ms = this.audio.playCall(call.sound.midi, { reference: this.referenceFirst });
    this.timer = this.timers.set(() => this.#openAnswer(call), ms);
  }

  #openAnswer(call) {
    this.state = 'answering';
    this.answerStartedAt = this.now(); // 코드 소리가 끝나도록 예약한 시각부터 잰다
    const limitMs = this.match.config.timeLimitSec * 1000;
    this.emit('answer', { call, limitMs });
    this.timer = limitMs > 0
      ? this.timers.set(() => this.#finish(this.match.timeout()), limitMs)
      : null;
  }

  /** 칸을 누른다. 받아들였으면 true. */
  press(cell) {
    if (this.state !== 'answering') return false;
    const result = this.match.answer(cell, this.now() - this.answerStartedAt);
    if (!result) {
      this.emit('ignored', { cell });
      return false;
    }
    this.#finish(result);
    return true;
  }

  #finish(result) {
    if (!result) return;
    this.#clearTimers();
    this.audio.stopAll();
    this.state = 'resolving';
    this.resolvingResult = result;
    this.emit('resolved', result);

    let wait = result.outcome === 'correct' ? this.timing.feedbackCorrectMs : this.timing.feedbackWrongMs;
    // 내 새 빙고: 줄을 강조하고 2·3단계는 진행 소리를 재생한다
    if (this.match.mode.rules.needsProgression && result.my.newBingoLines.length > 0) {
      const progression = this.match.progressions('my').find((p) => p.lineIndex === result.my.newBingoLines[0]);
      if (progression) {
        const total = this.timing.progressionSec.reduce((a, b) => a + b, 0) * 1000;
        this.extraTimer = this.timers.set(() => {
          this.extraTimer = null;
          this.emit('bingo', { progression });
          this.audio.playProgression(progression.chords.map(chordVoicing));
        }, this.timing.bingoPauseMs);
        wait = Math.max(wait, this.timing.bingoPauseMs + total + 200);
      }
    }
    this.timer = this.timers.set(() => this.#afterResolve(result), wait);
  }

  #afterResolve(result) {
    this.timer = null;
    if (this.pausePending) {
      this.pausePending = false;
      this.state = 'paused';
      this.resumeMode = result.ended ? 'ended' : 'next';
      this.emit('paused', { pending: false, resumeMode: this.resumeMode });
      return;
    }
    this.resolvingResult = null;
    if (result.ended) {
      this.state = 'ended';
      this.emit('ended', { outcome: result.ended, record: this.match.summary(new Date(this.now())) });
      return;
    }
    this.#call(false);
  }

  /**
   * 일시정지. 호출·응답 중이면 그 호출을 다시 재생할 준비를 하고,
   * 처리 중이면 처리가 끝난 뒤 멈춘다.
   */
  pause() {
    if (this.state === 'calling' || this.state === 'answering') {
      this.#clearTimers();
      this.audio.stopAll();
      this.match.excludeReaction();
      this.state = 'paused';
      this.resumeMode = 'replay';
      this.emit('paused', { pending: false, resumeMode: 'replay' });
      return true;
    }
    if (this.state === 'resolving') {
      if (this.extraTimer !== null) {
        this.timers.clear(this.extraTimer);
        this.extraTimer = null;
      }
      this.audio.stopAll();
      this.pausePending = true;
      const resumeMode = this.resolvingResult && this.resolvingResult.ended ? 'ended' : 'next';
      this.emit('paused', { pending: true, resumeMode });
      return true;
    }
    return false;
  }

  get isPaused() {
    return this.state === 'paused' || this.pausePending;
  }

  resume() {
    if (this.pausePending) {
      this.pausePending = false;
      const result = this.resolvingResult;
      this.#clearTimers();
      this.#afterResolve(result);
      return true;
    }
    if (this.state !== 'paused') return false;
    const mode = this.resumeMode;
    const result = this.resolvingResult;
    this.resumeMode = null;
    this.resolvingResult = null;
    if (mode === 'ended' && result) {
      this.state = 'ended';
      this.emit('ended', { outcome: result.ended, record: this.match.summary(new Date(this.now())) });
      return true;
    }
    this.#call(mode === 'replay');
    return true;
  }

  /** 판을 끝내지 않고 나간다. 기록하지 않는다. */
  quit() {
    this.#clearTimers();
    this.audio.stopAll();
    this.pausePending = false;
    this.resolvingResult = null;
    this.resumeMode = null;
    this.state = 'quit';
  }

  /**
   * 힌트 (설계 3.2). 응답을 받는 동안에만 쓸 수 있다.
   * @param {'replay'|'reference'|'arp'|'tones'|'roman'|'noTension'} type
   * @returns {{type: string, text?: string} | null}
   */
  hint(type) {
    if (this.state !== 'answering') return null;
    const call = this.match.current;
    const out = { type };
    switch (type) {
      case 'replay':
        this.audio.stopAll();
        this.audio.playChord(call.sound.midi, { mode: 'block' });
        break;
      case 'reference':
        this.audio.stopAll();
        this.audio.playReference();
        break;
      case 'arp':
        this.match.addHint('arp');
        this.audio.stopAll();
        this.audio.playChord(call.sound.midi, { mode: 'arp' });
        break;
      case 'noTension':
        if (this.match.config.stage !== 3) return null;
        this.match.addHint('noTension');
        this.audio.stopAll();
        this.audio.playChord(call.sound.baseMidi, { mode: 'block' });
        break;
      case 'tones':
        this.match.addHint('tones');
        out.text = this.match.hintTexts().tones;
        break;
      case 'roman':
        this.match.addHint('roman');
        out.text = this.match.hintTexts().roman;
        break;
      default:
        return null;
    }
    this.emit('hint', out);
    return out;
  }
}
