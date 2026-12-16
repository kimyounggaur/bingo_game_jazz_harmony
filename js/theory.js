// 화성 데이터: 코드, 키, 구성음, 힌트 문구 (설계 문서 4장)
// 이 파일은 화면을 모른다.

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SOLFEGE = { C: '도', D: '레', E: '미', F: '파', G: '솔', A: '라', B: '시' };
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// 뿌리음 번호: C=0, D♭=1, D=2, E♭=3, E=4, F=5, G♭=6, G=7, A♭=8, A=9, B♭=10, B=11

/** 코드 종류 (설계 4.1). intervals = 뿌리음에서 반음 간격, degrees = 철자 계산용 도수 */
export const QUALITIES = {
  maj7: { intervals: [0, 4, 7, 11], degrees: [1, 3, 5, 7], suffix: 'maj7', spoken: '메이저 세븐' },
  m7: { intervals: [0, 3, 7, 10], degrees: [1, 3, 5, 7], suffix: 'm7', spoken: '마이너 세븐' },
  7: { intervals: [0, 4, 7, 10], degrees: [1, 3, 5, 7], suffix: '7', spoken: '세븐' },
  m7b5: { intervals: [0, 3, 6, 10], degrees: [1, 3, 5, 7], suffix: 'm7♭5', spoken: '마이너 세븐 플랫 파이브' },
  // 3단계에서 호출 변형으로만 쓰는 텐션 코드
  m9: { intervals: [0, 3, 7, 10, 14], degrees: [1, 3, 5, 7, 9], suffix: 'm9', spoken: '마이너 나인', base: 'm7', tension: '9' },
  9: { intervals: [0, 4, 7, 10, 14], degrees: [1, 3, 5, 7, 9], suffix: '9', spoken: '나인', base: '7', tension: '9' },
  '7b9': { intervals: [0, 4, 7, 10, 13], degrees: [1, 3, 5, 7, 9], suffix: '7(♭9)', spoken: '세븐 플랫 나인', base: '7', tension: '♭9' },
  13: { intervals: [0, 4, 10, 14, 21], degrees: [1, 3, 7, 9, 13], suffix: '13', spoken: '서틴', base: '7', tension: '13' },
  maj9: { intervals: [0, 4, 7, 11, 14], degrees: [1, 3, 5, 7, 9], suffix: 'maj9', spoken: '메이저 나인', base: 'maj7', tension: '9' },
  69: { intervals: [0, 4, 7, 9, 14], degrees: [1, 3, 5, 6, 9], suffix: '6/9', spoken: '식스 나인', base: 'maj7', tension: '6·9' },
};

export const BASE_QUALITIES = ['maj7', 'm7', '7', 'm7b5'];

/** 'Bb' → 10, 'F#' → 6 */
export function noteToPc(name) {
  let pc = LETTER_PC[name[0]];
  for (const ch of name.slice(1)) {
    if (ch === 'b') pc -= 1;
    else if (ch === '#') pc += 1;
  }
  return ((pc % 12) + 12) % 12;
}

/** 'Bb' → 'B♭', 'F#' → 'F♯' */
export function prettyNote(name) {
  return name.replace(/b/g, '♭').replace(/#/g, '♯');
}

/**
 * 두 코드의 구성음을 같은 음 / 앞에만 / 뒤에만으로 나눈다 (게임-리마스터-설계문서 7.3, B.7).
 * 다른 이름의 같은 음(E♭, D♯)은 같은 음으로 본다. 순서는 각 코드의 근음부터, 철자는 각자의 것.
 * @param {string[]} notesA 예: ['D','F','A','C']
 * @param {string[]} notesB
 * @returns {{same: string[], onlyA: string[], onlyB: string[]}} 보기 좋은 이름 ('B♭')
 */
export function toneDiff(notesA, notesB) {
  const pcA = new Set(notesA.map(noteToPc));
  const pcB = new Set(notesB.map(noteToPc));
  return {
    same: notesA.filter((n) => pcB.has(noteToPc(n))).map(prettyNote),
    onlyA: notesA.filter((n) => !pcB.has(noteToPc(n))).map(prettyNote),
    onlyB: notesB.filter((n) => !pcA.has(noteToPc(n))).map(prettyNote),
  };
}

/** 'Bb' → '시♭' */
export function solfege(name) {
  return SOLFEGE[name[0]] + prettyNote(name.slice(1));
}

/** ['D','F','A','C'] → '레·파·라·도' */
export function tonesText(notes) {
  return notes.map(solfege).join('·');
}

/** 흰 건반으로 치는 ♭·♯ 음 안내. 예: C♭ → '도♭은 시 건반' */
export function enharmonicNote(notes) {
  const map = { Cb: '도♭은 시 건반', Fb: '파♭은 미 건반', 'E#': '미♯은 파 건반', 'B#': '시♯은 도 건반' };
  const found = notes.filter((n) => map[n]).map((n) => map[n]);
  return found.length ? found.join(', ') : '';
}

/** 뿌리음 이름과 코드 종류로 구성음 철자를 계산한다. (텐션 변형과 표 검증에 쓴다) */
export function spell(rootName, quality) {
  const q = QUALITIES[quality];
  const rootLetter = LETTERS.indexOf(rootName[0]);
  const rootPc = noteToPc(rootName);
  return q.intervals.map((interval, i) => {
    const letter = LETTERS[(rootLetter + q.degrees[i] - 1) % 7];
    const target = (rootPc + interval) % 12;
    const diff = ((target - LETTER_PC[letter] + 18) % 12) - 6; // -6..5
    const accidental = diff < 0 ? 'b'.repeat(-diff) : '#'.repeat(diff);
    return letter + accidental;
  });
}

// 구성음 철자는 계산하지 않고 표에 직접 적는다 (설계 4.4). 계산값과 같은지는 테스트가 확인한다.
// [id, 뿌리음, 종류, 구성음]
const CHORD_TABLE = [
  // C키
  ['Cmaj7', 'C', 'maj7', 'C E G B'],
  ['Dm7', 'D', 'm7', 'D F A C'],
  ['Em7', 'E', 'm7', 'E G B D'],
  ['Fmaj7', 'F', 'maj7', 'F A C E'],
  ['G7', 'G', '7', 'G B D F'],
  ['Am7', 'A', 'm7', 'A C E G'],
  ['Bm7b5', 'B', 'm7b5', 'B D F A'],
  // F키
  ['Gm7', 'G', 'm7', 'G Bb D F'],
  ['Bbmaj7', 'Bb', 'maj7', 'Bb D F A'],
  ['C7', 'C', '7', 'C E G Bb'],
  ['Em7b5', 'E', 'm7b5', 'E G Bb D'],
  // B♭키
  ['Cm7', 'C', 'm7', 'C Eb G Bb'],
  ['Ebmaj7', 'Eb', 'maj7', 'Eb G Bb D'],
  ['F7', 'F', '7', 'F A C Eb'],
  ['Am7b5', 'A', 'm7b5', 'A C Eb G'],
  // G키 (데이터만. 첫 버전에서는 고를 수 없다)
  ['Gmaj7', 'G', 'maj7', 'G B D F#'],
  ['Bm7', 'B', 'm7', 'B D F# A'],
  ['D7', 'D', '7', 'D F# A C'],
  ['Fsm7b5', 'F#', 'm7b5', 'F# A C E'],
  // E♭키 (데이터만)
  ['Fm7', 'F', 'm7', 'F Ab C Eb'],
  ['Abmaj7', 'Ab', 'maj7', 'Ab C Eb G'],
  ['Bb7', 'Bb', '7', 'Bb D F Ab'],
  ['Dm7b5', 'D', 'm7b5', 'D F Ab C'],
  // 트라이톤 대리 (3단계)
  ['Db7', 'Db', '7', 'Db F Ab Cb'],
  ['Gb7', 'Gb', '7', 'Gb Bb Db Fb'],
  ['B7', 'B', '7', 'B D# F# A'],
  ['Ab7', 'Ab', '7', 'Ab C Eb Gb'],
  ['E7', 'E', '7', 'E G# B D'],
];

function spokenRoot(rootName) {
  return rootName[0] + (rootName.includes('b') ? ' 플랫' : rootName.includes('#') ? ' 샵' : '');
}

function makeChord(id, rootName, quality, notes) {
  const tones = tonesText(notes);
  const extra = enharmonicNote(notes);
  return {
    id,
    rootName,
    root: noteToPc(rootName),
    quality,
    label: prettyNote(rootName) + QUALITIES[quality].suffix,
    notes,
    tones,
    tonesHint: extra ? `${tones} (${extra})` : tones,
    spoken: `${spokenRoot(rootName)} ${QUALITIES[quality].spoken}`,
  };
}

export const CHORDS = Object.fromEntries(
  CHORD_TABLE.map(([id, rootName, quality, notes]) => [id, makeChord(id, rootName, quality, notes.split(' '))]),
);

// 7번째(m7♭5)는 반감7화음 표시를 붙인다 (게임-리마스터-설계문서 복습 카드 예시 "viiø7")
export const ROMANS = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'viiø7'];

/** 키별 다이어토닉 7th 코드와 V의 대리 (설계 4.2, 4.3) */
export const KEYS = {
  C: { id: 'C', label: 'C', tonic: 0, diatonic: ['Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7', 'Bm7b5'], subV: 'Db7' },
  F: { id: 'F', label: 'F', tonic: 5, diatonic: ['Fmaj7', 'Gm7', 'Am7', 'Bbmaj7', 'C7', 'Dm7', 'Em7b5'], subV: 'Gb7' },
  Bb: { id: 'Bb', label: 'B♭', tonic: 10, diatonic: ['Bbmaj7', 'Cm7', 'Dm7', 'Ebmaj7', 'F7', 'Gm7', 'Am7b5'], subV: 'B7' },
  G: { id: 'G', label: 'G', tonic: 7, diatonic: ['Gmaj7', 'Am7', 'Bm7', 'Cmaj7', 'D7', 'Em7', 'Fsm7b5'], subV: 'Ab7' },
  Eb: { id: 'Eb', label: 'E♭', tonic: 3, diatonic: ['Ebmaj7', 'Fm7', 'Gm7', 'Abmaj7', 'Bb7', 'Cm7', 'Dm7b5'], subV: 'E7' },
};

export function chord(id) {
  const c = CHORDS[id];
  if (!c) throw new Error(`모르는 코드: ${id}`);
  return c;
}

/** 키의 ii, V, I 코드 id */
export function twoFiveOne(keyId) {
  const d = KEYS[keyId].diatonic;
  return { ii: d[1], V: d[4], I: d[0], subV: KEYS[keyId].subV };
}

/** 'C+F+B♭' 같은 표시 */
export function keysLabel(keys) {
  return keys.map((k) => KEYS[k].label).join('+');
}

/** 고른 키들의 다이어토닉 코드. 겹치는 것은 한 번만. */
export function diatonicPool(keys) {
  const seen = new Set();
  const out = [];
  for (const k of keys) {
    for (const id of KEYS[k].diatonic) {
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

/**
 * 고른 키 안에서 코드가 맡는 ii·V·I 역할.
 * @returns {Map<string, {role: 'ii'|'V'|'I'|'subV', key: string}>}
 */
export function roleMap(keys) {
  const map = new Map();
  for (const k of keys) {
    const t = twoFiveOne(k);
    map.set(t.ii, { role: 'ii', key: k });
    map.set(t.V, { role: 'V', key: k });
    map.set(t.I, { role: 'I', key: k });
  }
  for (const k of keys) {
    const t = twoFiveOne(k);
    if (!map.has(t.subV)) map.set(t.subV, { role: 'subV', key: k });
  }
  return map;
}

/** 로마숫자 힌트 문구 (설계 4.5). 예: 'C키의 ii · F키의 vi', 'C키 V의 대리' */
export function romanText(chordId, keys) {
  const parts = [];
  for (const k of keys) {
    const key = KEYS[k];
    const idx = key.diatonic.indexOf(chordId);
    if (idx >= 0) parts.push(`${key.label}키의 ${ROMANS[idx]}`);
    if (key.subV === chordId) parts.push(`${key.label}키 V의 대리`);
  }
  return parts.join(' · ');
}

/** 소리로 울릴 음 (MIDI 번호). 기본 위치, 뿌리음은 C3~B3 (설계 9.2) */
export function voicing(root, quality) {
  const base = 48 + root;
  return QUALITIES[quality].intervals.map((i) => base + i);
}

export function chordVoicing(chordId) {
  const c = chord(chordId);
  return voicing(c.root, c.quality);
}

/** 60 → 'C4', 61 → 'C#4' */
export function midiName(midi) {
  return SHARP_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
}

export const REFERENCE_MIDI = 60; // 기준음은 항상 도(C4) (설계 9.3)

/**
 * 실제로 울릴 소리 하나를 만든다. 기본 코드 그대로이거나 텐션 변형이다.
 * @param {string} chordId 바탕이 되는 코드
 * @param {string} [variantQuality] 텐션 종류 (m9, 9, 7b9, 13, maj9, 69). 없으면 기본 코드.
 */
export function makeSound(chordId, variantQuality) {
  const c = chord(chordId);
  if (!variantQuality) {
    return {
      chordId,
      baseChordId: chordId,
      quality: c.quality,
      label: c.label,
      notes: c.notes,
      midi: voicing(c.root, c.quality),
      baseMidi: voicing(c.root, c.quality),
      tones: c.tonesHint,
      tension: '',
    };
  }
  const q = QUALITIES[variantQuality];
  if (!q || q.base !== c.quality) throw new Error(`${chordId}에 쓸 수 없는 변형: ${variantQuality}`);
  const notes = spell(c.rootName, variantQuality);
  return {
    chordId: null,
    baseChordId: chordId,
    quality: variantQuality,
    label: prettyNote(c.rootName) + q.suffix,
    notes,
    midi: voicing(c.root, variantQuality),
    baseMidi: voicing(c.root, c.quality),
    tones: tonesText(notes),
    tension: q.tension,
  };
}
