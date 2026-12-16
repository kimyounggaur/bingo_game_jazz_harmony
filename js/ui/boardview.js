// 빙고 판 그리기 (설계 문서 10.3, 게임-리마스터-설계문서 4.2)
// 칸은 버튼, 줄과 길잡이는 판 위에 겹친 SVG로 그린다. 색만으로 구분하지 않는다.
// 칸 색은 data-quality(코드 성질)로 CSS가 고른다. 고른 칸은 체크, 틀린 칸은 ✕ 동그라미가 붙는다.

import { CHORDS } from '../theory.js';
import { LINES } from '../judge.js';
import { h, svg, clear } from './dom.js';

const SIZE = 5;

// SVG 좌표: 판 전체가 500 x 500, 칸 하나가 100 x 100
const center = (cell) => ({ x: (cell % SIZE) * 100 + 50, y: Math.floor(cell / SIZE) * 100 + 50 });

// 체크와 ✕ 동그라미 안의 그림 (24 x 24, 둥근 선)
const CHECK_PATH = 'M5 12.5l4.5 4.5L19 7.5';
const X_PATH = 'M7 7l10 10M17 7L7 17';
const badgeIcon = (d) => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, svg('path', { d }));

/** 'B♭maj7' → ['B♭', 'maj7'] */
export function splitLabel(label) {
  const m = /^([A-G][♭♯]?)(.*)$/.exec(label);
  return m ? [m[1], m[2]] : [label, ''];
}

/**
 * @param {object} options
 * @param {string[]} options.board 코드 id 25개
 * @param {'main'|'compare'|'mini'} [options.variant]
 * @param {boolean} [options.showNames] false면 이름 없이 표시만 보인다 (컴퓨터 작은 판)
 * @param {function} [options.onPress] 칸을 눌렀을 때 (칸 번호). 있으면 칸이 버튼이 된다.
 * @param {string} [options.label] 판 이름 (화면 낭독기용)
 */
export function createBoardView({ board, variant = 'main', showNames = true, onPress = null, label = '빙고 판' }) {
  const interactive = typeof onPress === 'function';
  let marks = new Array(board.length).fill(false);
  let focusIndex = 0;
  const cells = [];
  const flashTimers = new Map();

  function cellLabel(i) {
    const row = Math.floor(i / SIZE) + 1;
    const col = (i % SIZE) + 1;
    const name = showNames ? CHORDS[board[i]].spoken : '칸';
    return `${name}, ${row}행 ${col}열${marks[i] ? ', 표시됨' : ''}`;
  }

  function makeCell(i) {
    const chord = CHORDS[board[i]];
    const [root, suffix] = splitLabel(chord.label);
    const inner = showNames
      ? [
        h('span', { class: (root + suffix).length >= 5 ? 'cell__name cell__name--long' : 'cell__name' }, h('span', { class: 'cell__root' }, root), h('span', { class: 'cell__suffix' }, suffix)),
        h('span', { class: 'cell__check', 'aria-hidden': 'true' }, badgeIcon(CHECK_PATH)),
        h('span', { class: 'cell__x', 'aria-hidden': 'true' }, badgeIcon(X_PATH)),
        h('span', { class: 'cell__order', 'aria-hidden': 'true' }),
      ]
      // 이름 없는 작은 판: 칸 색으로 코드를 알 수 없게 성질도 붙이지 않는다
      : [h('span', { class: 'cell__order', 'aria-hidden': 'true' })];
    const dataset = showNames ? { cell: String(i), quality: chord.quality } : { cell: String(i) };
    if (!interactive) {
      return h('div', { class: 'cell', role: variant === 'mini' ? null : 'gridcell', dataset }, inner);
    }
    return h('button', {
      type: 'button',
      class: 'cell',
      role: 'gridcell',
      tabindex: i === focusIndex ? '0' : '-1',
      'aria-label': cellLabel(i),
      dataset,
      onClick: () => onPress(i),
      onFocus: () => setFocusIndex(i, false),
      onKeydown: (e) => onCellKey(e, i),
      onKeyup: (e) => {
        // 스페이스는 "다시 듣기"로 쓴다. 버튼이 눌리지 않게 막는다.
        if (e.key === ' ' || e.key === 'Spacebar') e.preventDefault();
      },
    }, inner);
  }

  function setFocusIndex(i, moveFocus) {
    if (!interactive) return;
    cells[focusIndex].setAttribute('tabindex', '-1');
    focusIndex = i;
    cells[i].setAttribute('tabindex', '0');
    if (moveFocus) cells[i].focus();
  }

  function onCellKey(e, i) {
    const row = Math.floor(i / SIZE);
    const col = i % SIZE;
    let next = null;
    if (e.key === 'ArrowRight') next = row * SIZE + Math.min(SIZE - 1, col + 1);
    else if (e.key === 'ArrowLeft') next = row * SIZE + Math.max(0, col - 1);
    else if (e.key === 'ArrowDown') next = Math.min(SIZE - 1, row + 1) * SIZE + col;
    else if (e.key === 'ArrowUp') next = Math.max(0, row - 1) * SIZE + col;
    else if (e.key === 'Home') next = row * SIZE;
    else if (e.key === 'End') next = row * SIZE + SIZE - 1;
    else if (e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault(); // 다시 듣기는 게임 화면이 처리한다
      return;
    } else return;
    e.preventDefault();
    setFocusIndex(next, true);
  }

  const rows = [];
  for (let r = 0; r < SIZE; r += 1) {
    const rowCells = [];
    for (let c = 0; c < SIZE; c += 1) {
      const cell = makeCell(r * SIZE + c);
      cells.push(cell);
      rowCells.push(cell);
    }
    rows.push(h('div', { class: 'board__row', role: variant === 'mini' ? null : 'row' }, rowCells));
  }

  const guideLayer = svg('g', { class: 'board__guides' });
  const lineLayer = svg('g', { class: 'board__lines' });
  const overlay = svg('svg', { class: 'board__overlay', viewBox: '0 0 500 500', 'aria-hidden': 'true', focusable: 'false' }, guideLayer, lineLayer);

  const el = h('div', {
    class: `board board--${variant}${showNames ? '' : ' board--blind'}`,
    role: variant === 'mini' ? 'img' : 'grid',
    'aria-label': label,
  }, h('div', { class: 'board__grid', role: variant === 'mini' ? null : 'presentation' }, rows), overlay);

  function refreshLabels() {
    if (!interactive) return;
    cells.forEach((cell, i) => cell.setAttribute('aria-label', cellLabel(i)));
  }

  function setMarks(next) {
    marks = next.slice();
    cells.forEach((cell, i) => cell.classList.toggle('is-marked', Boolean(marks[i])));
    refreshLabels();
  }

  /** 방금 누른 칸의 반응: 'correct' 번쩍, 'wrong' 흔들림, 'ignored' 살짝 */
  function flash(i, kind) {
    const cell = cells[i];
    if (!cell) return;
    const cls = `is-${kind}`;
    const key = `${i}:${cls}`;
    if (flashTimers.has(key)) clearTimeout(flashTimers.get(key));
    cell.classList.remove(cls);
    // 같은 반응을 연달아 보여도 다시 움직이도록 한 번 비운다
    void cell.offsetWidth;
    cell.classList.add(cls);
    const id = setTimeout(() => {
      flashTimers.delete(key);
      cell.classList.remove(cls);
    }, 900);
    flashTimers.set(key, id);
  }

  function drawLine(lineIndex, cls) {
    const line = LINES[lineIndex];
    const a = center(line[0]);
    const b = center(line[line.length - 1]);
    lineLayer.appendChild(svg('line', { class: `board__line ${cls}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
  }

  /**
   * 완성한 줄 표시.
   * @param {{bingo?: number[], fullOnly?: number[]}} lines 줄 번호들. bingo = 굵은 줄, fullOnly = 회색 줄("줄만 완성")
   */
  function setLines({ bingo = [], fullOnly = [] } = {}) {
    clear(lineLayer);
    for (const i of fullOnly) drawLine(i, 'board__line--full');
    for (const i of bingo) drawLine(i, 'board__line--bingo');
    // 빙고 줄의 칸에도 빛 테두리 (게임-리마스터-설계문서 4.2). 새로 생긴 줄의 칸만 차례로 톡 튄다.
    const inBingo = new Map();
    for (const lineIndex of bingo) {
      LINES[lineIndex].forEach((cellIndex, n) => {
        if (!inBingo.has(cellIndex)) inBingo.set(cellIndex, n);
      });
    }
    cells.forEach((cell, i) => {
      const on = inBingo.has(i);
      if (on && !cell.classList.contains('is-bingo')) cell.style.setProperty('--bingo-delay', `${inBingo.get(i) * 0.06}s`);
      cell.classList.toggle('is-bingo', on);
    });
  }

  /** ii → V → I 칸에 1, 2, 3 순서 번호를 붙인다. */
  function setOrders(progressions = []) {
    for (const cell of cells) {
      cell.classList.remove('has-order');
      cell.querySelector('.cell__order').textContent = '';
    }
    for (const p of progressions) {
      p.cells.forEach((cellIndex, n) => {
        const cell = cells[cellIndex];
        cell.classList.add('has-order');
        cell.querySelector('.cell__order').textContent = String(n + 1);
      });
    }
  }

  /** 길잡이: ii-V-I 묶음에 옅은 테두리를 두른다. */
  function setGuide(progressions = [], { highlight = null } = {}) {
    clear(guideLayer);
    progressions.forEach((p, idx) => {
      const a = center(p.cells[0]);
      const b = center(p.cells[2]);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      const half = 44;
      guideLayer.appendChild(svg('rect', {
        class: `board__guide${highlight === idx ? ' is-active' : ''}${p.completed ? ' is-done' : ''}`,
        x: -length / 2 - half,
        y: -half,
        width: length + half * 2,
        height: half * 2,
        rx: half,
        transform: `translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2}) rotate(${angle})`,
      }));
    });
  }

  /** 지금 소리가 나는 칸을 강조한다. null이면 지운다. */
  function setSounding(cellIndex) {
    cells.forEach((cell, i) => cell.classList.toggle('is-sounding', i === cellIndex));
  }

  /** 응답을 받을 수 있는 상태인지 (듣는 동안에는 흐리게) */
  function setEnabled(enabled) {
    el.classList.toggle('is-waiting', !enabled);
  }

  function focus() {
    if (interactive) cells[focusIndex].focus();
  }

  function setLabel(text) {
    el.setAttribute('aria-label', text);
  }

  return { el, cells, setMarks, flash, setLines, setOrders, setGuide, setSounding, setEnabled, focus, setLabel };
}
