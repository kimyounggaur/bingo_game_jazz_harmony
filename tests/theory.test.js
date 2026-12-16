// 14.1 데이터: 코드, 키, ii-V-I
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_QUALITIES, CHORDS, KEYS, QUALITIES, chordVoicing, diatonicPool, makeSound, midiName,
  noteToPc, roleMap, romanText, spell, twoFiveOne,
} from '../js/theory.js';
import { isTwoFiveOne } from '../js/judge.js';

test('모든 코드의 구성음 개수와 간격이 종류 표와 맞는다', () => {
  for (const c of Object.values(CHORDS)) {
    const q = QUALITIES[c.quality];
    assert.ok(BASE_QUALITIES.includes(c.quality), `${c.id}: 판에 놓는 코드는 기본 4종이어야 한다`);
    assert.equal(c.notes.length, q.intervals.length, `${c.id}: 구성음 개수`);
    const pcs = c.notes.map(noteToPc);
    assert.equal(pcs[0], c.root, `${c.id}: 첫 음이 뿌리음`);
    const expected = q.intervals.map((i) => (c.root + i) % 12);
    assert.deepEqual(pcs, expected, `${c.id}: 반음 간격`);
  }
});

test('표에 적은 구성음 철자가 계산한 철자와 같다', () => {
  for (const c of Object.values(CHORDS)) {
    assert.deepEqual(c.notes, spell(c.rootName, c.quality), `${c.id}`);
  }
});

test('설계 문서 4.4의 힌트 문구', () => {
  assert.equal(CHORDS.Dm7.tones, '레·파·라·도');
  assert.equal(CHORDS.Bbmaj7.tones, '시♭·레·파·라');
  assert.equal(CHORDS.Bm7b5.label, 'Bm7♭5');
  assert.equal(CHORDS.Db7.tonesHint, '레♭·파·라♭·도♭ (도♭은 시 건반)');
  assert.equal(CHORDS.Gb7.tonesHint, '솔♭·시♭·레♭·파♭ (파♭은 미 건반)');
  assert.equal(CHORDS.B7.tones, '시·레♯·파♯·라');
});

test('다섯 키의 다이어토닉 코드는 그 키의 음계 음만 쓴다', () => {
  const major = [0, 2, 4, 5, 7, 9, 11];
  const qualities = ['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5'];
  for (const key of Object.values(KEYS)) {
    const scale = new Set(major.map((s) => (key.tonic + s) % 12));
    key.diatonic.forEach((id, degree) => {
      const c = CHORDS[id];
      assert.equal(c.quality, qualities[degree], `${key.id} ${id} 종류`);
      assert.equal(c.root, (key.tonic + major[degree]) % 12, `${key.id} ${id} 뿌리음`);
      for (const n of c.notes) assert.ok(scale.has(noteToPc(n)), `${key.id} ${id}의 ${n}`);
    });
  }
});

test('다섯 키의 ii, V, I가 isTwoFiveOne을 통과한다', () => {
  for (const k of Object.keys(KEYS)) {
    const t = twoFiveOne(k);
    assert.ok(isTwoFiveOne(CHORDS[t.ii], CHORDS[t.V], CHORDS[t.I], false), k);
    assert.ok(isTwoFiveOne(CHORDS[t.ii], CHORDS[t.V], CHORDS[t.I], true), k);
  }
});

test('다섯 키의 ii, 대리 V, I는 대리 허용일 때만 통과한다', () => {
  for (const k of Object.keys(KEYS)) {
    const t = twoFiveOne(k);
    assert.equal(isTwoFiveOne(CHORDS[t.ii], CHORDS[t.subV], CHORDS[t.I], false), false, k);
    assert.equal(isTwoFiveOne(CHORDS[t.ii], CHORDS[t.subV], CHORDS[t.I], true), true, k);
    // 대리 코드는 V에서 반음 6개 떨어진 7th 코드다
    assert.equal((CHORDS[t.subV].root - CHORDS[t.V].root + 12) % 12, 6, k);
    assert.equal(CHORDS[t.subV].quality, '7');
  }
});

test('서로 다른 코드 수: C 7종, C+F 11종, C+F+B♭ 15종', () => {
  assert.equal(diatonicPool(['C']).length, 7);
  assert.equal(diatonicPool(['C', 'F']).length, 11);
  assert.equal(diatonicPool(['C', 'F', 'Bb']).length, 15);
});

test('로마숫자 힌트 문구', () => {
  assert.equal(romanText('Dm7', ['C']), 'C키의 ii');
  assert.equal(romanText('Dm7', ['C', 'F']), 'C키의 ii · F키의 vi');
  assert.equal(romanText('Db7', ['C', 'F', 'Bb']), 'C키 V의 대리');
  assert.equal(romanText('Bbmaj7', ['C', 'F', 'Bb']), 'F키의 IV · B♭키의 I');
  assert.equal(romanText('Bm7b5', ['C']), 'C키의 viiø7');
  assert.equal(romanText('Em7b5', ['C', 'F']), 'F키의 viiø7');
});

test('역할 표: 세 키의 ii·V·I 9종과 대리 3종', () => {
  const roles = roleMap(['C', 'F', 'Bb']);
  assert.deepEqual(roles.get('Dm7'), { role: 'ii', key: 'C' });
  assert.deepEqual(roles.get('C7'), { role: 'V', key: 'F' });
  assert.deepEqual(roles.get('Bbmaj7'), { role: 'I', key: 'Bb' });
  assert.deepEqual(roles.get('B7'), { role: 'subV', key: 'Bb' });
  assert.equal(roles.has('Em7'), false);
  assert.equal(roles.size, 12);
});

test('소리: 기본 위치, 뿌리음은 C3~B3', () => {
  assert.deepEqual(chordVoicing('Dm7').map(midiName), ['D3', 'F3', 'A3', 'C4']);
  assert.deepEqual(chordVoicing('Bm7b5').map(midiName), ['B3', 'D4', 'F4', 'A4']);
  for (const id of Object.keys(CHORDS)) {
    const v = chordVoicing(id);
    assert.ok(v[0] >= 48 && v[0] <= 59, id);
  }
});

test('텐션 변형 소리', () => {
  const g13 = makeSound('G7', '13');
  assert.equal(g13.label, 'G13');
  assert.deepEqual(g13.notes, ['G', 'B', 'F', 'A', 'E']);
  assert.equal(g13.midi.length, 5);
  assert.deepEqual(g13.baseMidi, chordVoicing('G7'));
  assert.equal(makeSound('G7', '7b9').label, 'G7(♭9)');
  assert.equal(makeSound('G7', '7b9').tones, '솔·시·레·파·라♭');
  assert.equal(makeSound('Dm7', 'm9').tones, '레·파·라·도·미');
  assert.equal(makeSound('Cmaj7', '69').label, 'C6/9');
  assert.equal(makeSound('Bbmaj7', 'maj9').tones, '시♭·레·파·라·도');
  assert.throws(() => makeSound('Dm7', '13'));
  // 가장 높은 음도 샘플 범위(A5 = 81) 안이다
  for (const [id, q] of [['F7', '13'], ['Bbmaj7', 'maj9'], ['Bm7b5', undefined]]) {
    assert.ok(Math.max(...makeSound(id, q).midi) <= 81, `${id} ${q}`);
  }
});
