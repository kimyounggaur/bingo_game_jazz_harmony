// 설정과 기록 저장 (설계 문서 11장)
// 기기의 localStorage만 쓴다. 저장소를 못 쓰는 환경에서는 메모리에만 들고 있는다.
// 나중에 계정 저장을 붙일 때는 이 모듈만 바꾸면 된다.

import { CPU_LEVELS, DEFAULT_SETTINGS, STORAGE, TIME_LIMITS } from './config.js';
import { CHORDS, KEYS } from './theory.js';
import { MODES } from './modes.js';

const RESULTS = ['win', 'lose', 'draw'];
const ALWAYS_HINTS = ['none', 'tones', 'roman'];

const isInt = (v) => Number.isInteger(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sameKeys = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);

/** 저장된 값이 무엇이든 쓸 수 있는 설정으로 고친다. 모르는 값은 기본값으로 돌린다. */
export function sanitizeSettings(raw) {
  const src = isObj(raw) ? raw : {};
  const out = {
    stage: [1, 2, 3].includes(src.stage) ? src.stage : DEFAULT_SETTINGS.stage,
    keysByStage: {},
    timeLimitSec: TIME_LIMITS.includes(src.timeLimitSec) ? src.timeLimitSec : DEFAULT_SETTINGS.timeLimitSec,
    cpuLevel: Object.hasOwn(CPU_LEVELS, src.cpuLevel) ? src.cpuLevel : DEFAULT_SETTINGS.cpuLevel,
    targetLines: [1, 2, 3].includes(src.targetLines) ? src.targetLines : DEFAULT_SETTINGS.targetLines,
    referenceFirst: typeof src.referenceFirst === 'boolean' ? src.referenceFirst : DEFAULT_SETTINGS.referenceFirst,
    alwaysHint: ALWAYS_HINTS.includes(src.alwaysHint) ? src.alwaysHint : DEFAULT_SETTINGS.alwaysHint,
    guideOn: typeof src.guideOn === 'boolean' ? src.guideOn : DEFAULT_SETTINGS.guideOn,
    tileColors: typeof src.tileColors === 'boolean' ? src.tileColors : DEFAULT_SETTINGS.tileColors,
    sfxOn: typeof src.sfxOn === 'boolean' ? src.sfxOn : DEFAULT_SETTINGS.sfxOn,
    seen: {
      intro: Boolean(isObj(src.seen) && src.seen.intro),
      progressionRule: Boolean(isObj(src.seen) && src.seen.progressionRule),
    },
  };
  for (const stage of [1, 2, 3]) {
    const saved = isObj(src.keysByStage) ? src.keysByStage[stage] : null;
    const option = Array.isArray(saved) && MODES[stage].keyOptions.find((opt) => sameKeys(opt, saved));
    out.keysByStage[stage] = (option || MODES[stage].defaultKeys).slice();
  }
  return out;
}

/** 한 판의 기록이 쓸 수 있는 모양이면 정리해서 돌려주고, 아니면 null */
export function sanitizeRecord(raw) {
  if (!isObj(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 60) return null;
  if (typeof raw.playedAt !== 'string' || Number.isNaN(Date.parse(raw.playedAt))) return null;
  if (!/^\d{4}-\d{2}-\d{2}T/.test(raw.playedAt)) return null;
  if (![1, 2, 3].includes(raw.stage)) return null;
  if (!RESULTS.includes(raw.result)) return null;
  const counts = ['calls', 'correct', 'wrong', 'timeout', 'correctNoHint', 'endedAtCall'];
  for (const key of counts) {
    if (!isInt(raw[key]) || raw[key] < 0 || raw[key] > 25) return null;
  }
  if (raw.calls < 1 || raw.correct + raw.wrong + raw.timeout !== raw.calls || raw.correctNoHint > raw.correct) return null;
  if (!Array.isArray(raw.keys) || raw.keys.length === 0 || raw.keys.some((k) => typeof k !== 'string' || !Object.hasOwn(KEYS, k))) return null;

  const perChord = {};
  if (isObj(raw.perChord)) {
    for (const [id, v] of Object.entries(raw.perChord)) {
      if (!Object.hasOwn(CHORDS, id) || !isObj(v)) continue;
      if (!isInt(v.called) || !isInt(v.correct) || v.called < 1 || v.correct < 0 || v.correct > v.called) continue;
      perChord[id] = { called: v.called, correct: v.correct };
    }
  }
  const bingoCalls = Array.isArray(raw.myBingoAtCall)
    ? raw.myBingoAtCall.filter((n) => isInt(n) && n >= 1 && n <= 25).slice(0, 12)
    : [];
  return {
    id: raw.id,
    playedAt: raw.playedAt,
    stage: raw.stage,
    keys: [...new Set(raw.keys)].slice(0, 5),
    timeLimitSec: TIME_LIMITS.includes(raw.timeLimitSec) ? raw.timeLimitSec : 0,
    cpuLevel: Object.hasOwn(CPU_LEVELS, raw.cpuLevel) ? raw.cpuLevel : 'easy',
    targetLines: [1, 2, 3].includes(raw.targetLines) ? raw.targetLines : 1,
    guideOn: Boolean(raw.guideOn),
    alwaysHint: ALWAYS_HINTS.includes(raw.alwaysHint) ? raw.alwaysHint : 'none',
    result: raw.result,
    endedAtCall: raw.endedAtCall,
    myBingoAtCall: bingoCalls,
    myBingos: isInt(raw.myBingos) && raw.myBingos >= 0 ? Math.min(raw.myBingos, 12) : bingoCalls.length,
    cpuBingos: isInt(raw.cpuBingos) && raw.cpuBingos >= 0 ? Math.min(raw.cpuBingos, 12) : 0,
    calls: raw.calls,
    correct: raw.correct,
    wrong: raw.wrong,
    timeout: raw.timeout,
    correctNoHint: raw.correctNoHint,
    avgReactionMs: Number.isFinite(raw.avgReactionMs) && raw.avgReactionMs >= 0 ? Math.round(raw.avgReactionMs) : null,
    perChord,
    missedProgressions: isInt(raw.missedProgressions) && raw.missedProgressions >= 0 ? Math.min(raw.missedProgressions, 12) : 0,
  };
}

const byPlayedAt = (a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** 기록 목록을 정리한다: 깨진 것과 같은 id를 빼고, 시간순으로 놓고, 한도까지만 남긴다. */
export function sanitizeRecords(list, max = STORAGE.maxRecords) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const rec = sanitizeRecord(raw);
    if (!rec || seen.has(rec.id)) continue;
    seen.add(rec.id);
    out.push(rec);
  }
  out.sort(byPlayedAt);
  return out.length > max ? out.slice(out.length - max) : out;
}

function memoryBackend() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

/** 브라우저 저장소를 쓸 수 있는지 실제로 써 보고 확인한다. */
function probe(backend) {
  try {
    const key = `${STORAGE.settingsKey}.probe`;
    backend.setItem(key, '1');
    backend.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function defaultBackend() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * @param {Storage} [backend] localStorage와 같은 모양. 없거나 못 쓰면 메모리에만 저장한다.
 */
export function createStorage(backend = defaultBackend()) {
  const persistent = Boolean(backend) && probe(backend);
  const store = persistent ? backend : memoryBackend();
  let lastError = null;

  function read(key) {
    let text = null;
    try {
      text = store.getItem(key);
    } catch (err) {
      lastError = err;
      return null;
    }
    if (text === null || text === undefined) return null;
    try {
      return JSON.parse(text);
    } catch (err) {
      // 깨진 데이터: 앱은 그대로 열고, 원본은 다른 이름으로 옮겨 둔다
      lastError = err;
      try {
        store.setItem(`${key}.broken`, text);
      } catch { /* 옮기지 못해도 앱은 계속 간다 */ }
      return null;
    }
  }

  function write(key, value) {
    try {
      store.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      lastError = err;
      return false;
    }
  }

  function loadSettings() {
    const data = read(STORAGE.settingsKey);
    return sanitizeSettings(isObj(data) ? data.settings : null);
  }

  function saveSettings(settings) {
    const clean = sanitizeSettings(settings);
    write(STORAGE.settingsKey, { schemaVersion: STORAGE.schemaVersion, settings: clean });
    return clean;
  }

  function loadRecords() {
    const data = read(STORAGE.recordsKey);
    return sanitizeRecords(isObj(data) ? data.records : null);
  }

  function saveRecords(records) {
    const clean = sanitizeRecords(records);
    const ok = write(STORAGE.recordsKey, { schemaVersion: STORAGE.schemaVersion, records: clean });
    return { ok, records: clean };
  }

  /** 한 판을 덧붙인다. 한도를 넘으면 오래된 것부터 지운다. */
  function addRecord(record) {
    return saveRecords([...loadRecords(), record]);
  }

  function clearRecords() {
    try {
      store.removeItem(STORAGE.recordsKey);
      return true;
    } catch (err) {
      lastError = err;
      return false;
    }
  }

  /** 내보내기용 글. 기록과 설정을 함께 담는다. */
  function exportText(now = new Date()) {
    return JSON.stringify({
      app: 'jazz-bingo',
      schemaVersion: STORAGE.schemaVersion,
      exportedAt: now.toISOString(),
      settings: loadSettings(),
      records: loadRecords(),
    }, null, 2);
  }

  /**
   * 내보낸 파일의 글을 읽어 기록에 합친다. 같은 id는 한 번만 넣는다.
   * @returns {{ok: boolean, added?: number, skipped?: number, total?: number, message?: string}}
   */
  function importText(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { ok: false, message: '파일을 읽을 수 없어요. 이 앱에서 내보낸 파일인지 확인해 주세요.' };
    }
    if (isObj(data) && isInt(data.schemaVersion) && data.schemaVersion > STORAGE.schemaVersion) {
      return { ok: false, message: '더 새로운 버전에서 내보낸 파일이라 읽을 수 없어요.' };
    }
    const list = Array.isArray(data) ? data : (isObj(data) ? data.records : null);
    if (!Array.isArray(list)) {
      return { ok: false, message: '이 파일에는 기록이 들어 있지 않아요.' };
    }
    const incoming = sanitizeRecords(list, Infinity);
    const current = loadRecords();
    const known = new Set(current.map((r) => r.id));
    const fresh = incoming.filter((r) => !known.has(r.id));
    const saved = saveRecords([...current, ...fresh]);
    if (!saved.ok) return { ok: false, message: '기록을 저장하지 못했어요. 저장 공간을 확인해 주세요.' };
    const keptIds = new Set(saved.records.map((r) => r.id));
    const added = fresh.filter((r) => keptIds.has(r.id)).length;
    return { ok: true, added, skipped: list.length - added, total: saved.records.length };
  }

  return {
    persistent,
    get lastError() {
      return lastError;
    },
    loadSettings,
    saveSettings,
    loadRecords,
    saveRecords,
    addRecord,
    clearRecords,
    exportText,
    importText,
  };
}
