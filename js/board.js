// 묶음(25장), 판, 호출 덱 만들기와 생성 직후 검증 (설계 문서 5장)
// 판(board)은 코드 id 25개의 배열이다.

import { BOARD } from './config.js';
import { CHORDS, diatonicPool, roleMap, twoFiveOne } from './theory.js';
import { LINES, allProgressions } from './judge.js';

/** 1단계 묶음 (설계 5.2): 다이어토닉 코드를 고르게 나눠 25장 */
export function buildChordSet(keys, rng) {
  const pool = diatonicPool(keys);
  const base = Math.floor(BOARD.cells / pool.length);
  const cards = [];
  for (const id of pool) {
    for (let i = 0; i < base; i += 1) cards.push(id);
  }
  cards.push(...rng.sample(pool, BOARD.cells - cards.length));
  return { kind: 'chord', cards };
}

/** 1단계 배치: 섞어서 25칸에 차례로 */
export function placeShuffled(set, rng) {
  return { board: rng.shuffle(set.cards), planted: [], fallback: false, tries: 1 };
}

/**
 * 2단계 묶음 (설계 5.3): ii-V-I 묶음 5개 + 미끼 5장 + 기타 5장
 */
export function buildProgressionSet(keys, rng) {
  const order = rng.shuffle(keys);
  const triples = [];
  for (let i = 0; i < BOARD.plantedTriples; i += 1) {
    const key = order[i % order.length];
    const t = twoFiveOne(key);
    triples.push({ key, chords: [t.ii, t.V, t.I] });
  }

  const roles = roleMap(keys);
  const roleChords = [...roles.entries()].filter(([, r]) => r.role !== 'subV').map(([id]) => id);
  const otherChords = diatonicPool(keys).filter((id) => !roles.has(id));

  // 기타: 역할이 없는 코드에서. 종류가 충분하면 서로 다른 코드로 고른다.
  const others = otherChords.length >= BOARD.others
    ? rng.sample(otherChords, BOARD.others)
    : Array.from({ length: BOARD.others }, () => rng.pick(otherChords));

  // 미끼: ii·V·I 코드에서 무작위. 같은 코드가 5칸을 넘으면 다시 뽑는다.
  let decoys = [];
  for (let guard = 0; guard < 200; guard += 1) {
    decoys = Array.from({ length: BOARD.decoys }, () => rng.pick(roleChords));
    const counts = countById([...triples.flatMap((t) => t.chords), ...decoys, ...others]);
    if (Math.max(...counts.values()) <= BOARD.maxSameChord) break;
  }

  const cards = [...triples.flatMap((t) => t.chords), ...decoys, ...others];
  return { kind: 'progression', cards, triples, decoys, others };
}

/**
 * 2단계 배치 (설계 5.3): ii-V-I 세 칸 묶음 5개를 서로 다른 줄에 먼저 심고 나머지 10칸을 채운다.
 */
export function plantBoard(set, rng) {
  const lineIndexes = LINES.map((_, i) => i);
  for (let attempt = 1; attempt <= BOARD.plantTries; attempt += 1) {
    const board = new Array(BOARD.cells).fill(null);
    const planted = [];
    const chosen = rng.sample(lineIndexes, set.triples.length);
    let ok = true;
    for (let i = 0; i < chosen.length; i += 1) {
      const line = LINES[chosen[i]];
      const start = rng.int(3);
      const cells = [line[start], line[start + 1], line[start + 2]];
      if (cells.some((c) => board[c] !== null)) {
        ok = false;
        break;
      }
      cells.forEach((c, j) => {
        board[c] = set.triples[i].chords[j];
      });
      planted.push({ lineIndex: chosen[i], cells, key: set.triples[i].key });
    }
    if (!ok) continue;
    fillRest(board, [...set.decoys, ...set.others], rng);
    return { board, planted, fallback: false, tries: attempt };
  }

  // 안전 배치: 가로 5줄에 묶음 하나씩, 시작 위치만 무작위
  const board = new Array(BOARD.cells).fill(null);
  const planted = [];
  set.triples.forEach((triple, row) => {
    const line = LINES[row];
    const start = rng.int(3);
    const cells = [line[start], line[start + 1], line[start + 2]];
    cells.forEach((c, j) => {
      board[c] = triple.chords[j];
    });
    planted.push({ lineIndex: row, cells, key: triple.key });
  });
  fillRest(board, [...set.decoys, ...set.others], rng);
  return { board, planted, fallback: true, tries: BOARD.plantTries };
}

function fillRest(board, rest, rng) {
  const shuffled = rng.shuffle(rest);
  let k = 0;
  for (let i = 0; i < board.length; i += 1) {
    if (board[i] === null) {
      board[i] = shuffled[k];
      k += 1;
    }
  }
}

/**
 * 3단계 (설계 5.4): 심은 묶음 중 1~2개의 V 칸과, 미끼 V 칸 일부를 대리 코드 칸으로 바꾼다.
 */
export function applySubstitutes(placed, keys, rng) {
  const board = placed.board.slice();
  const roles = roleMap(keys);
  const plantedCells = new Set(placed.planted.flatMap((p) => p.cells));

  const howMany = Math.min(placed.planted.length, 1 + rng.int(2));
  const picked = rng.sample(placed.planted, howMany);
  const subCells = [];
  for (const p of picked) {
    const vCell = p.cells[1];
    board[vCell] = twoFiveOne(p.key).subV;
    subCells.push(vCell);
  }
  for (let i = 0; i < board.length; i += 1) {
    if (plantedCells.has(i)) continue;
    const role = roles.get(board[i]);
    if (role && role.role === 'V' && rng.chance(BOARD.subDecoyRate)) {
      board[i] = twoFiveOne(role.key).subV;
      subCells.push(i);
    }
  }
  return { ...placed, board, subCells };
}

export function countById(ids) {
  const counts = new Map();
  for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
  return counts;
}

function sameCounts(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    if (b.get(k) !== v) return false;
  }
  return true;
}

/**
 * 생성 직후 자동 검증 (설계 5.5). 문제가 없으면 빈 배열.
 * mode는 modes.js의 단계 정의다.
 */
export function validateBoards({ my, cpu, deck }, mode) {
  const problems = [];
  for (const [name, placed] of [['내 판', my], ['컴퓨터 판', cpu]]) {
    const b = placed.board;
    if (b.length !== BOARD.cells || b.some((id) => !id || !CHORDS[id])) problems.push(`${name}: 25칸이 채워지지 않았다`);
    const counts = countById(b);
    if (Math.max(...counts.values()) > BOARD.maxSameChord) problems.push(`${name}: 같은 코드가 5칸을 넘는다`);
    if (mode.rules.needsProgression) {
      const lines = allProgressions(b, mode.rules.allowSub).length;
      if (lines < BOARD.plantedTriples) problems.push(`${name}: 빙고 가능 줄이 ${lines}개뿐이다`);
    }
  }
  if (deck.length !== BOARD.cells) problems.push('덱이 25장이 아니다');
  const deckCounts = countById(deck);
  const myCounts = countById(my.board.map((id) => mode.cardOf(id)));
  const cpuCounts = countById(cpu.board.map((id) => mode.cardOf(id)));
  if (!sameCounts(deckCounts, myCounts) || !sameCounts(deckCounts, cpuCounts)) problems.push('내 판, 컴퓨터 판, 덱의 구성이 다르다');
  if (my.board.every((id, i) => id === cpu.board[i])) problems.push('두 판의 배치가 같다');
  return problems;
}

/**
 * 한 판에 쓸 것을 모두 만든다 (설계 5.1): 묶음 → 내 판 → 컴퓨터 판 → 덱 → 검증.
 * @returns {{set: object, my: object, cpu: object, deck: string[], attempts: number}}
 */
export function createBoards(mode, keys, rng) {
  if (keys.length < mode.minKeys) throw new Error(`${mode.label}는 키를 ${mode.minKeys}개 이상 골라야 한다`);
  let lastProblems = [];
  for (let attempt = 1; attempt <= BOARD.buildTries; attempt += 1) {
    const set = mode.buildSet(keys, rng);
    const my = mode.placeBoard(set, rng, keys);
    let cpu = mode.placeBoard(set, rng, keys);
    for (let guard = 0; guard < 20 && cpu.board.every((id, i) => id === my.board[i]); guard += 1) {
      cpu = mode.placeBoard(set, rng, keys);
    }
    const deck = rng.shuffle(set.cards);
    lastProblems = validateBoards({ my, cpu, deck }, mode);
    if (lastProblems.length === 0) return { set, my, cpu, deck, attempts: attempt };
  }
  throw new Error(`판을 만들지 못했다: ${lastProblems.join(', ')}`);
}
