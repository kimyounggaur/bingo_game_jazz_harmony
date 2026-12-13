// 성장 그래프: 선 그래프 하나 (설계 문서 11.3). 라이브러리 없이 SVG로 직접 그린다.
// 가로축은 날짜, 한 점은 그날 한 판들의 평균이다.

import { h, svg, clear } from './dom.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const toTime = (date) => Date.parse(`${date}T00:00:00`);
const shortDate = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const longDate = (date) => `${date.slice(0, 4)}년 ${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;

/**
 * @param {object} options
 * @param {string} options.title
 * @param {string} [options.note] 제목 아래 한 줄 설명
 * @param {{name: string, points: {date: string, value: number|null, games: number}[]}[]} options.series 최대 2개
 * @param {number} options.yMin
 * @param {number} options.yMax
 * @param {number[]} options.yTicks
 * @param {function} options.format 값 → 글 (예: 83 → '83%')
 * @param {string} [options.emptyText]
 */
export function lineChart({ title, note = '', series, yMin, yMax, yTicks, format, emptyText = '아직 그릴 기록이 없어요.' }) {
  const lines = series.map((s, i) => ({
    name: s.name,
    index: i + 1,
    points: s.points.filter((p) => p.value !== null && p.value !== undefined && Number.isFinite(p.value)),
  }));
  const dates = [...new Set(lines.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const gamesByDate = new Map();
  for (const s of series) for (const p of s.points) gamesByDate.set(p.date, p.games);

  const plot = h('div', { class: 'chart__plot' });
  const tooltip = h('div', { class: 'chart__tooltip', hidden: true });
  const titleId = `chart-${Math.random().toString(36).slice(2, 8)}`;

  const legend = lines.length >= 2
    ? h('ul', { class: 'chart__legend', 'aria-label': '범례' },
      lines.map((s) => h('li', null, h('span', { class: `chart__swatch chart__swatch--${s.index}`, 'aria-hidden': 'true' }), s.name)))
    : null;

  const table = h('table', { class: 'chart__table' },
    h('thead', null, h('tr', null,
      h('th', { scope: 'col' }, '날짜'),
      lines.map((s) => h('th', { scope: 'col' }, s.name)),
      h('th', { scope: 'col' }, '판 수'))),
    h('tbody', null, dates.map((date) => h('tr', null,
      h('th', { scope: 'row' }, longDate(date)),
      lines.map((s) => {
        const p = s.points.find((q) => q.date === date);
        return h('td', null, p ? format(p.value) : '-');
      }),
      h('td', null, `${gamesByDate.get(date) ?? '-'}판`)))));

  const el = h('section', { class: 'chart', 'aria-labelledby': titleId },
    h('h3', { class: 'chart__title', id: titleId }, title),
    note ? h('p', { class: 'chart__note' }, note) : null,
    dates.length === 0
      ? h('p', { class: 'empty' }, emptyText)
      : [
        legend,
        h('div', { class: 'chart__wrap' }, plot, tooltip),
        h('details', { class: 'chart__details' }, h('summary', null, '표로 보기'), h('div', { class: 'chart__tablewrap' }, table)),
      ]);

  if (dates.length === 0) return { el, redraw() {}, destroy() {} };

  const t0 = toTime(dates[0]);
  const t1 = toTime(dates[dates.length - 1]);
  let active = -1;
  let geometry = null;

  function draw() {
    const width = Math.max(260, Math.round(plot.clientWidth || el.clientWidth || 340));
    const height = width < 420 ? 208 : 236;
    const m = { left: 42, right: 50, top: 14, bottom: 44 };
    const plotW = width - m.left - m.right;
    const plotH = height - m.top - m.bottom;
    const x = (date) => (t1 === t0 ? m.left + plotW / 2 : m.left + ((toTime(date) - t0) / (t1 - t0)) * plotW);
    const y = (value) => m.top + (1 - (Math.min(yMax, Math.max(yMin, value)) - yMin) / (yMax - yMin)) * plotH;
    geometry = { width, height, m, plotW, plotH, x, y };

    const root = svg('svg', {
      class: 'chart__svg',
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': `${title}. 값은 아래 "표로 보기"에서 읽을 수 있어요.`,
      tabindex: '0',
    });

    // 가로 눈금선과 세로축 숫자
    for (const tick of yTicks) {
      const ty = y(tick);
      root.appendChild(svg('line', { class: 'chart__grid', x1: m.left, x2: m.left + plotW, y1: ty, y2: ty }));
      root.appendChild(svg('text', { class: 'chart__axis', x: m.left - 8, y: ty + 4, 'text-anchor': 'end' }, format(tick)));
    }

    // 가로축 날짜: 겹치지 않을 만큼만
    const maxLabels = Math.max(2, Math.floor(plotW / 58));
    const step = Math.max(1, Math.ceil((dates.length - 1) / (maxLabels - 1)));
    const labelDates = dates.filter((_, i) => i % step === 0 || i === dates.length - 1);
    let lastX = -Infinity;
    const lastDateX = x(dates[dates.length - 1]);
    for (const date of labelDates) {
      const dx = x(date);
      const isLast = date === dates[dates.length - 1];
      if (!isLast && (dx - lastX < 44 || lastDateX - dx < 44)) continue;
      if (isLast && dx - lastX < 44 && lastX > -Infinity) continue;
      root.appendChild(svg('text', { class: 'chart__axis', x: dx, y: height - 8, 'text-anchor': 'middle' }, shortDate(date)));
      lastX = dx;
    }

    // 그날 판 수: 점이 적을 때만 점 아래에 적는다 (많으면 눌러 보기와 표에서 본다)
    if (dates.length <= 14) {
      let prev = -Infinity;
      for (const date of dates) {
        const dx = x(date);
        if (dx - prev < 30) continue;
        root.appendChild(svg('text', { class: 'chart__count', x: dx, y: m.top + plotH + 15, 'text-anchor': 'middle' }, `${gamesByDate.get(date)}판`));
        prev = dx;
      }
    }

    // 눌러 보기용 세로선
    const cross = svg('line', { class: 'chart__cross', y1: m.top, y2: m.top + plotH, x1: 0, x2: 0, visibility: 'hidden' });
    root.appendChild(cross);

    // 선과 점
    const dense = dates.length > 45;
    const ends = [];
    for (const s of lines) {
      if (s.points.length === 0) continue;
      const d = s.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.date).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
      root.appendChild(svg('path', { class: `chart__line chart__line--${s.index}`, d }));
      s.points.forEach((p, i) => {
        if (dense && i !== s.points.length - 1) return;
        root.appendChild(svg('circle', {
          class: `chart__dot chart__dot--${s.index}`,
          cx: x(p.date).toFixed(1),
          cy: y(p.value).toFixed(1),
          r: 4,
          dataset: { date: p.date },
        }));
      });
      const end = s.points[s.points.length - 1];
      ends.push({ s, x: x(end.date), y: y(end.value), text: format(end.value) });
    }

    // 선 끝의 값. 두 선의 글자가 겹치면 위아래로 벌리고, 그래프 영역 안에 머물게 한다.
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i += 1) {
      if (ends[i].y - ends[i - 1].y < 15) {
        const mid = (ends[i].y + ends[i - 1].y) / 2;
        ends[i - 1].y = mid - 7.5;
        ends[i].y = mid + 7.5;
      }
    }
    const minEndY = m.top;
    const maxEndY = m.top + plotH - 2;
    for (const end of ends) {
      end.y = Math.max(minEndY, Math.min(maxEndY, end.y));
    }
    if (ends.length === 2 && ends[1].y - ends[0].y < 15) {
      if (ends[0].y <= minEndY) ends[1].y = Math.min(maxEndY, minEndY + 15);
      else if (ends[1].y >= maxEndY) ends[0].y = Math.max(minEndY, maxEndY - 15);
    }
    for (const end of ends) {
      root.appendChild(svg('text', { class: 'chart__end', x: Math.min(end.x + 9, width - 2), y: end.y + 4 }, end.text));
    }

    function show(index) {
      active = index;
      if (index < 0) {
        cross.setAttribute('visibility', 'hidden');
        tooltip.hidden = true;
        for (const dot of root.querySelectorAll('.chart__dot.is-active')) dot.classList.remove('is-active');
        return;
      }
      const date = dates[index];
      const dx = x(date);
      cross.setAttribute('x1', dx);
      cross.setAttribute('x2', dx);
      cross.setAttribute('visibility', 'visible');
      for (const dot of root.querySelectorAll('.chart__dot')) dot.classList.toggle('is-active', dot.dataset.date === date);
      clear(tooltip);
      tooltip.appendChild(h('div', { class: 'chart__tipdate' }, `${longDate(date)} · ${gamesByDate.get(date)}판`));
      for (const s of lines) {
        const p = s.points.find((q) => q.date === date);
        tooltip.appendChild(h('div', { class: 'chart__tiprow' },
          h('span', { class: `chart__swatch chart__swatch--${s.index}`, 'aria-hidden': 'true' }),
          h('span', null, s.name),
          h('b', null, p ? format(p.value) : '-')));
      }
      tooltip.hidden = false;
      const rect = root.getBoundingClientRect();
      const cssWidth = rect.width || width;
      const cssDx = (dx / width) * cssWidth;
      const tipW = tooltip.offsetWidth || 150;
      const left = Math.min(Math.max(4, cssDx - tipW / 2), Math.max(4, cssWidth - tipW - 4));
      tooltip.style.left = `${left}px`;
    }

    function nearest(clientX) {
      const rect = root.getBoundingClientRect();
      const scale = rect.width > 0 ? width / rect.width : 1;
      const px = (clientX - rect.left) * scale;
      let best = 0;
      let bestDist = Infinity;
      dates.forEach((date, i) => {
        const dist = Math.abs(x(date) - px);
        if (dist < bestDist) {
          best = i;
          bestDist = dist;
        }
      });
      return best;
    }

    root.addEventListener('pointermove', (e) => show(nearest(e.clientX)));
    root.addEventListener('pointerdown', (e) => show(nearest(e.clientX)));
    root.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') show(-1);
    });
    root.addEventListener('blur', () => show(-1));
    root.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') show(Math.min(dates.length - 1, active + 1));
      else if (e.key === 'ArrowLeft') show(Math.max(0, active < 0 ? dates.length - 1 : active - 1));
      else if (e.key === 'Escape') show(-1);
      else return;
      e.preventDefault();
    });

    clear(plot);
    plot.appendChild(root);
    tooltip.hidden = true;
    active = -1;
  }

  // 화면에 붙은 뒤에 너비를 재서 그린다. 너비가 바뀌면 다시 그린다.
  let lastWidth = 0;
  let ro = null;
  let fallbackTimer = null;
  const redraw = () => {
    const width = plot.clientWidth || 0;
    if (width === 0) return;
    if (geometry && width === lastWidth) return;
    lastWidth = width;
    draw();
  };
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => redraw());
    ro.observe(plot);
  } else {
    fallbackTimer = setTimeout(redraw, 0);
  }
  draw();

  return {
    el,
    redraw,
    dates,
    destroy() {
      if (ro) ro.disconnect();
      if (fallbackTimer !== null) clearTimeout(fallbackTimer);
    },
  };
}

/** 세로축 최댓값을 보기 좋은 숫자로 올린다. 예: 4.3 → 5, 7.2 → 8 */
export function niceMax(value, minimum = 1) {
  const v = Math.max(minimum, value);
  const steps = [1, 2, 4, 5, 6, 8, 10, 12, 15, 20, 30, 40, 60];
  return steps.find((s) => s >= v) || Math.ceil(v / 10) * 10;
}

export const chartDayMs = DAY_MS;
