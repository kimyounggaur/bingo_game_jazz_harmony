// 복습 화면 (설계 문서 10.5)

import { CHORDS, KEYS, chordVoicing, romanText } from '../theory.js';
import { LINE_NAMES } from '../judge.js';
import { answerLabels } from '../modes.js';
import { h, replace } from './dom.js';
import { finishedBoard } from './result.js';

const keyLabelOfRoot = (root) => {
  const key = Object.values(KEYS).find((k) => k.tonic === root);
  return key ? `${key.label}키` : '';
};

export function reviewScreen(ctx) {
  const last = ctx.last;
  if (!last) {
    return {
      el: h('main', { class: 'screen' },
        h('h1', { tabindex: '-1', 'data-screen-title': '' }, '복습할 판이 없어요'),
        h('button', { type: 'button', class: 'btn btn--primary', onClick: () => ctx.go('home') }, '처음으로')),
    };
  }
  const { match } = last;
  const mode = match.mode;
  const keys = match.config.keys;
  const hasProgressions = mode.rules.needsProgression;
  const misses = match.log.filter((e) => e.outcome !== 'correct');
  const groups = hasProgressions ? match.progressions('my') : [];
  let tab = 'wrong';
  let destroyed = false;
  const panel = h('div', { class: 'review__panel', role: 'tabpanel', id: 'review-panel', tabindex: '0' });
  const playNote = h('p', { class: 'review__playing', role: 'status' });

  async function play(fn) {
    const unlocking = ctx.audio.unlock();
    await ctx.waitAudio(unlocking);
    if (destroyed) return;
    fn();
  }

  function wrongItem(entry) {
    const answers = answerLabels(mode, entry.card).join(' 또는 ');
    const heardDiffers = entry.sound.kind !== 'base';
    const roman = mode.hints(entry.sound, keys).roman;
    const pressed = entry.pressedChordId ? CHORDS[entry.pressedChordId] : null;
    const heardMidi = entry.sound.midi;
    const pressedMidi = pressed ? chordVoicing(pressed.id) : null;
    return h('li', { class: 'review__item' },
      h('div', { class: 'review__line' },
        h('span', { class: 'review__no' }, `호출 ${entry.number}`),
        h('strong', { class: 'review__answer' }, `정답 ${answers}`),
        entry.outcome === 'timeout' ? h('span', { class: 'tag tag--muted' }, '시간 초과') : null),
      h('dl', { class: 'review__facts' },
        heardDiffers ? h('div', null, h('dt', null, '들린 소리'), h('dd', null, entry.soundLabel)) : null,
        h('div', null, h('dt', null, '구성음'), h('dd', null, entry.sound.tones)),
        roman ? h('div', null, h('dt', null, '로마숫자'), h('dd', null, roman)) : null,
        h('div', null, h('dt', null, '내가 누른 코드'), h('dd', null, pressed ? `${pressed.label} (${pressed.tones})` : '누르지 못했어요'))),
      h('div', { class: 'review__buttons' },
        h('button', {
          type: 'button',
          class: 'btn btn--sm',
          onClick: () => play(() => {
            ctx.audio.playChord(heardMidi);
            playNote.textContent = `정답 소리: ${entry.soundLabel}`;
          }),
        }, '정답 듣기'),
        pressed ? h('button', {
          type: 'button',
          class: 'btn btn--sm',
          onClick: () => play(() => {
            ctx.audio.playChord(pressedMidi);
            playNote.textContent = `내가 누른 코드: ${pressed.label}`;
          }),
        }, '내가 누른 코드 듣기') : null,
        pressed ? h('button', {
          type: 'button',
          class: 'btn btn--sm',
          onClick: () => play(() => {
            ctx.audio.playSequence([
              { midi: heardMidi, sec: 1.6 },
              { midi: pressedMidi, sec: 1.6 },
              { midi: heardMidi, sec: 1.6 },
            ], { gapSec: 0.3 });
            playNote.textContent = `번갈아 듣기: ${entry.soundLabel} → ${pressed.label} → ${entry.soundLabel}`;
          }),
        }, '번갈아 듣기') : null));
  }

  function renderWrong() {
    if (misses.length === 0) {
      replace(panel, h('p', { class: 'empty' }, '모두 맞혔어요! 복습할 호출이 없어요.'));
      return;
    }
    replace(panel,
      h('p', { class: 'review__lead' }, `틀리거나 놓친 호출 ${misses.length}개를 다시 들어 보세요.`),
      h('ul', { class: 'review__list' }, misses.map(wrongItem)));
  }

  function renderProgressions() {
    const view = finishedBoard(match, 'my', '내 판의 ii-V-I 묶음');
    view.setGuide(groups);
    const items = groups.map((p, idx) => {
      const names = p.chords.map((id) => CHORDS[id].label).join(' → ');
      const romans = p.sub ? 'ii → V의 대리 → I' : 'ii → V → I';
      const button = h('button', {
        type: 'button',
        class: 'review__group',
        onClick: () => play(() => {
          view.setGuide(groups, { highlight: idx });
          ctx.audio.playProgression(p.chords.map(chordVoicing));
          playNote.textContent = `듣는 중: ${names}`;
        }),
      },
      h('span', { class: 'review__groupline' }, LINE_NAMES[p.lineIndex]),
      h('strong', { class: 'review__groupname' }, names),
      h('span', { class: 'review__groupmeta' }, `${keyLabelOfRoot(p.key)} ${romans}`),
      h('span', { class: `tag ${p.completed ? 'tag--good' : 'tag--muted'}` }, p.completed ? '✓ 줄 완성' : '놓침'));
      return h('li', null, button);
    });
    const done = groups.filter((p) => p.completed).length;
    replace(panel,
      h('p', { class: 'review__lead' }, `내 판에는 ii-V-I 묶음이 ${groups.length}개 있었고, 그중 ${done}개의 줄을 완성했어요. 누르면 소리로 들려드려요.`),
      h('div', { class: 'review__board' }, view.el),
      h('ul', { class: 'review__groups' }, items));
  }

  const tabButtons = {};
  function selectTab(next) {
    tab = next;
    for (const [name, button] of Object.entries(tabButtons)) {
      button.setAttribute('aria-selected', name === tab ? 'true' : 'false');
      button.setAttribute('tabindex', name === tab ? '0' : '-1');
    }
    panel.setAttribute('aria-labelledby', `tab-${tab}`);
    playNote.textContent = '';
    ctx.audio.stopAll();
    if (tab === 'wrong') renderWrong();
    else renderProgressions();
  }

  function makeTab(name, label) {
    const button = h('button', {
      type: 'button',
      role: 'tab',
      id: `tab-${name}`,
      class: 'tabs__tab',
      'aria-controls': 'review-panel',
      onClick: () => selectTab(name),
      onKeydown: (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const names = Object.keys(tabButtons);
        const idx = names.indexOf(name);
        const nextName = names[(idx + (e.key === 'ArrowRight' ? 1 : names.length - 1)) % names.length];
        e.preventDefault();
        selectTab(nextName);
        tabButtons[nextName].focus();
      },
    }, label);
    tabButtons[name] = button;
    return button;
  }

  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': '복습 내용' },
    makeTab('wrong', `틀린 호출 ${misses.length}`),
    hasProgressions ? makeTab('progressions', `진행 ${groups.length}`) : null);

  const el = h('main', { class: 'screen screen--review' },
    h('header', { class: 'page-head' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onClick: () => ctx.go('result') }, '← 결과'),
      h('h1', { class: 'page-head__title', tabindex: '-1', 'data-screen-title': '' }, '복습')),
    tabs,
    playNote,
    panel,
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn btn--primary', onClick: () => ctx.go('result') }, '결과로 돌아가기'),
      h('button', { type: 'button', class: 'btn btn--ghost', onClick: () => ctx.go('home') }, '처음으로')));

  selectTab('wrong');

  return {
    el,
    destroy() {
      destroyed = true;
      ctx.audio.stopAll();
    },
  };
}

// 화면 밖에서도 쓰는 문구 도우미 (기록 화면의 약한 코드 설명)
export function chordFacts(chordId, keys) {
  const c = CHORDS[chordId];
  return { label: c.label, tones: c.tones, roman: romanText(chordId, keys) };
}
