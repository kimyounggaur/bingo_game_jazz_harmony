// 14.1 저장: 그대로 다시 읽기, 깨진 데이터에도 앱이 열리기
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorage, sanitizeRecord, sanitizeRecords, sanitizeSettings } from '../js/storage.js';
import { DEFAULT_SETTINGS, STORAGE } from '../js/config.js';
import { Match } from '../js/game.js';

function fakeLocalStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function playedRecord(seed, date, hitEvery = 1) {
  const m = new Match({ stage: 2, keys: ['C', 'F', 'Bb'], cpuLevel: 'easy', targetLines: 1, timeLimitSec: 12 }, seed);
  let n = 0;
  while (!m.ended) {
    m.nextCall();
    n += 1;
    if (n % hitEvery === 0 || hitEvery === 1) m.answer(m.candidates()[0], 2000 + n * 10);
    else m.timeout();
  }
  return m.summary(date);
}

test('저장한 기록을 그대로 다시 읽는다', () => {
  const backend = fakeLocalStorage();
  const storage = createStorage(backend);
  assert.equal(storage.persistent, true);
  const a = playedRecord(1, new Date(2026, 11, 13, 8, 30, 0));
  const b = playedRecord(2, new Date(2026, 11, 14, 9, 0, 0), 2);
  storage.addRecord(a);
  storage.addRecord(b);
  const again = createStorage(backend).loadRecords();
  assert.equal(again.length, 2);
  const { seed: _s1, ...aSaved } = a;
  const { seed: _s2, ...bSaved } = b;
  assert.deepEqual(again[0], aSaved);
  assert.deepEqual(again[1], bSaved);
  const raw = JSON.parse(backend.map.get(STORAGE.recordsKey));
  assert.equal(raw.schemaVersion, 1);
});

test('설정을 저장하고 다시 읽는다. 모르는 값은 기본값으로 돌린다', () => {
  const backend = fakeLocalStorage();
  const storage = createStorage(backend);
  assert.deepEqual(storage.loadSettings(), DEFAULT_SETTINGS);
  const changed = {
    ...DEFAULT_SETTINGS, stage: 2, timeLimitSec: 8, cpuLevel: 'hard', targetLines: 2,
    keysByStage: { 1: ['C'], 2: ['C', 'F'], 3: ['C', 'F', 'Bb'] },
    referenceFirst: false, alwaysHint: 'roman', guideOn: true, seen: { intro: true, progressionRule: false },
  };
  storage.saveSettings(changed);
  assert.deepEqual(createStorage(backend).loadSettings(), changed);

  const odd = sanitizeSettings({ stage: 9, timeLimitSec: 7, cpuLevel: 'god', targetLines: 0, keysByStage: { 1: ['G'], 2: ['C'] }, alwaysHint: 'all', seen: 'yes' });
  assert.deepEqual(odd, DEFAULT_SETTINGS);
  assert.deepEqual(sanitizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(sanitizeSettings('{}'), DEFAULT_SETTINGS);
});

test('깨진 데이터가 있어도 앱이 열리고, 원본은 따로 남긴다', () => {
  const backend = fakeLocalStorage({
    [STORAGE.settingsKey]: '{"schemaVersion":1,"settings":{"stage":',
    [STORAGE.recordsKey]: 'not json at all',
  });
  const storage = createStorage(backend);
  assert.deepEqual(storage.loadSettings(), DEFAULT_SETTINGS);
  assert.deepEqual(storage.loadRecords(), []);
  assert.equal(backend.map.get(`${STORAGE.recordsKey}.broken`), 'not json at all');
  // 그 뒤에도 정상으로 저장된다
  storage.addRecord(playedRecord(3, new Date(2026, 11, 13, 10, 0, 0)));
  assert.equal(storage.loadRecords().length, 1);
});

test('모양이 틀린 기록은 버리고 나머지는 살린다', () => {
  const good = playedRecord(4, new Date(2026, 11, 13, 10, 0, 0));
  const backend = fakeLocalStorage({
    [STORAGE.recordsKey]: JSON.stringify({
      schemaVersion: 1,
      records: [good, null, 'x', { id: 'no-fields' }, { ...good, id: 'bad-sum', correct: 99 }, { ...good, id: 'bad-date', playedAt: 'yesterday' }, good],
    }),
  });
  const list = createStorage(backend).loadRecords();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, good.id);
  assert.equal(sanitizeRecord({ ...good, stage: 4 }), null);
  assert.equal(sanitizeRecord({ ...good, result: 'unknown' }), null);
  assert.equal(sanitizeRecord({ ...good, keys: ['XYZ'] }), null);
  assert.deepEqual(sanitizeRecord({ ...good, keys: ['C', 'C', 'F'] }).keys, ['C', 'F']);
  assert.equal(sanitizeRecord([]), null);
  // 이상하거나 등록되지 않은 코드 이름은 perChord에서만 뺀다
  const withOdd = sanitizeRecord({
    ...good,
    perChord: {
      ...good.perChord,
      '<script>': { called: 1, correct: 1 },
      UnknownChord: { called: 6, correct: 1 },
      Am9: { called: 5, correct: 2 },
      Dm7: { called: 2, correct: 5 },
    },
  });
  assert.equal(Object.hasOwn(withOdd.perChord, '<script>'), false);
  assert.equal(Object.hasOwn(withOdd.perChord, 'UnknownChord'), false);
  assert.equal(Object.hasOwn(withOdd.perChord, 'Am9'), false);
});

test('기록은 최근 1,000판까지만 남긴다', () => {
  const base = playedRecord(5, new Date(2026, 0, 1, 0, 0, 0));
  const many = [];
  for (let i = 0; i < 1005; i += 1) {
    const d = new Date(2026, 0, 1, 0, i, 0);
    many.push({ ...base, id: `rec-${String(i).padStart(4, '0')}`, playedAt: d.toISOString().replace('.000Z', '+00:00') });
  }
  const kept = sanitizeRecords(many);
  assert.equal(kept.length, 1000);
  assert.equal(kept[0].id, 'rec-0005');
  assert.equal(kept.at(-1).id, 'rec-1004');
  const storage = createStorage(fakeLocalStorage());
  storage.saveRecords(many.slice(0, 1000));
  const after = storage.addRecord(many[1000]);
  assert.equal(after.records.length, 1000);
  assert.equal(after.records[0].id, 'rec-0001');
});

test('가져오기: 1,000판 한도로 오래된 기록이 밀려나면 실제 남긴 수만 added로 보고한다', () => {
  const base = playedRecord(10, new Date(2026, 0, 1, 0, 0, 0));
  const storage = createStorage(fakeLocalStorage());
  const existing = [];
  for (let i = 0; i < 1000; i += 1) {
    const d = new Date(Date.UTC(2026, 0, 2, 0, i, 0));
    existing.push({ ...base, id: `keep-${String(i).padStart(4, '0')}`, playedAt: d.toISOString().replace('.000Z', '+00:00') });
  }
  storage.saveRecords(existing);

  // 기존 1,000판보다 모두 오래된 기록만 가져오기 → 실제로 남는 판이 없으므로 added = 0
  const older = [0, 1, 2].map((i) => ({
    ...base,
    id: `old-${i}`,
    playedAt: new Date(Date.UTC(2026, 0, 1, 0, i, 0)).toISOString().replace('.000Z', '+00:00'),
  }));
  const resOld = storage.importText(JSON.stringify({ schemaVersion: 1, records: older }));
  assert.deepEqual(resOld, { ok: true, added: 0, skipped: 3, total: 1000 });

  // 오래된 1판 + 최신 2판 가져오기 → 최신 2판만 살아남아 added = 2, skipped = 1
  const mixed = [
    { ...base, id: 'old-extra', playedAt: new Date(Date.UTC(2026, 0, 1, 1, 0, 0)).toISOString().replace('.000Z', '+00:00') },
    { ...base, id: 'new-1', playedAt: new Date(Date.UTC(2026, 0, 5, 0, 0, 0)).toISOString().replace('.000Z', '+00:00') },
    { ...base, id: 'new-2', playedAt: new Date(Date.UTC(2026, 0, 5, 0, 1, 0)).toISOString().replace('.000Z', '+00:00') },
  ];
  const resMixed = storage.importText(JSON.stringify({ schemaVersion: 1, records: mixed }));
  assert.deepEqual(resMixed, { ok: true, added: 2, skipped: 1, total: 1000 });
  assert.equal(storage.loadRecords().at(-1).id, 'new-2');
});

test('내보낸 글을 지운 뒤 가져오면 되살아난다. 두 번 가져와도 겹치지 않는다', () => {
  const storage = createStorage(fakeLocalStorage());
  storage.addRecord(playedRecord(6, new Date(2026, 11, 10, 8, 0, 0)));
  storage.addRecord(playedRecord(7, new Date(2026, 11, 11, 8, 0, 0), 3));
  const text = storage.exportText(new Date(2026, 11, 13));
  const before = storage.loadRecords();
  storage.clearRecords();
  assert.deepEqual(storage.loadRecords(), []);
  const r1 = storage.importText(text);
  assert.deepEqual({ ok: r1.ok, added: r1.added, total: r1.total }, { ok: true, added: 2, total: 2 });
  assert.deepEqual(storage.loadRecords(), before);
  const r2 = storage.importText(text);
  assert.deepEqual({ ok: r2.ok, added: r2.added, skipped: r2.skipped, total: r2.total }, { ok: true, added: 0, skipped: 2, total: 2 });
});

test('가져오기: 읽을 수 없는 파일은 이유를 알려 주고 기록을 건드리지 않는다', () => {
  const storage = createStorage(fakeLocalStorage());
  storage.addRecord(playedRecord(8, new Date(2026, 11, 10, 8, 0, 0)));
  assert.equal(storage.importText('<<<').ok, false);
  assert.equal(storage.importText('{"hello":1}').ok, false);
  assert.equal(storage.importText(JSON.stringify({ schemaVersion: 99, records: [] })).ok, false);
  const futureNoRecords = storage.importText(JSON.stringify({ schemaVersion: 99, games: [] }));
  assert.equal(futureNoRecords.ok, false);
  assert.match(futureNoRecords.message, /더 새로운 버전/);
  assert.equal(storage.loadRecords().length, 1);
});

test('저장소를 못 쓰는 환경에서는 메모리에만 저장하고 멈추지 않는다', () => {
  const throwing = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  };
  for (const backend of [throwing, null, undefined]) {
    const storage = createStorage(backend);
    assert.equal(storage.persistent, false);
    assert.deepEqual(storage.loadSettings(), DEFAULT_SETTINGS);
    storage.addRecord(playedRecord(9, new Date(2026, 11, 10, 8, 0, 0)));
    assert.equal(storage.loadRecords().length, 1);
  }
});
