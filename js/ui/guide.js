// 첫 실행 안내 (설계 문서 10.7): 세 장면. 건너뛸 수 있다.

import { chordVoicing } from '../theory.js';
import { h, replace } from './dom.js';

/** 진행 규칙 그림: 줄 두 개를 나란히 보여 준다 */
export function progressionFigure() {
  const row = (cells, caption, ok) => h('figure', { class: `rulefig ${ok ? 'is-ok' : 'is-no'}` },
    h('div', { class: 'rulefig__row', 'aria-hidden': 'true' },
      cells.map((c) => h('span', { class: `rulefig__cell${c.n ? ' is-part' : ''}` },
        c.n ? h('span', { class: 'rulefig__order' }, String(c.n)) : null,
        c.name))),
    h('figcaption', null, caption));
  return h('div', { class: 'rulefigs' },
    row([
      { name: 'Am7' },
      { name: 'Dm7', n: 1 },
      { name: 'G7', n: 2 },
      { name: 'Cmaj7', n: 3 },
      { name: 'Fmaj7' },
    ], '✓ 빙고. 줄 안에 Dm7 → G7 → Cmaj7 (C키의 ii → V → I)가 나란히 이어져 있어요.', true),
    row([
      { name: 'Cmaj7' },
      { name: 'G7' },
      { name: 'Dm7' },
      { name: 'Am7' },
      { name: 'Fmaj7' },
    ], '✕ 줄만 완성. 5칸을 다 채워도 ii → V → I 순서가 없으면 빙고가 아니에요.', false));
}

function sceneSound(ctx, note, isActive) {
  return {
    title: '먼저 소리를 확인해요',
    body: [
      h('p', null, '이 게임은 소리를 듣고 푸는 게임이에요. 버튼을 누르면 도-미-솔과 Cmaj7 코드가 울려요.'),
      h('button', {
        type: 'button',
        class: 'btn btn--primary',
        onClick: async () => {
          const unlocking = ctx.audio.unlock();
          note.textContent = '소리 준비 중…';
          await ctx.waitAudio(unlocking);
          if (!isActive()) return;
          if (ctx.audio.status === 'unavailable') {
            note.textContent = '이 브라우저에서는 소리를 낼 수 없어요.';
            return;
          }
          ctx.audio.playSoundCheck();
          note.textContent = '들리면 준비 끝이에요. 안 들리면 기기 음량과 무음 스위치를 확인해 주세요.';
        },
      }, '소리 확인'),
    ],
  };
}

function sceneCall(ctx, note, isActive) {
  return {
    title: '듣고, 맞는 칸 하나를 눌러요',
    body: [
      h('ol', { class: 'steps' },
        h('li', null, h('b', null, '기준음'), ' 도(C)가 먼저 울려요.'),
        h('li', null, h('b', null, '코드'), ' 하나가 이어서 울려요.'),
        h('li', null, '내 판에서 그 코드가 적힌 ', h('b', null, '칸 하나'), '를 눌러요.')),
      h('p', null, '기회는 호출마다 한 번이에요. 같은 코드가 여러 칸에 있어도 한 번에 한 칸만 표시돼요. 어려우면 다시 듣기와 힌트를 쓰세요.'),
      h('button', {
        type: 'button',
        class: 'btn',
        onClick: async () => {
          const unlocking = ctx.audio.unlock();
          await ctx.waitAudio(unlocking);
          if (!isActive()) return;
          ctx.audio.playCall(chordVoicing('Dm7'), { reference: true });
          note.textContent = '기준음 도 다음에 Dm7이 울렸어요.';
        },
      }, '예시 듣기'),
    ],
  };
}

function sceneProgression(ctx, note, isActive) {
  return {
    title: '2단계부터는 진행이 있어야 빙고',
    body: [
      h('p', null, '2·3단계에서는 줄 5칸을 채우는 것만으로는 부족해요. 그 줄 안에 ii → V → I 가 순서대로 나란히 있어야 해요. 읽는 방향은 왼쪽에서 오른쪽, 위에서 아래예요.'),
      progressionFigure(),
      h('button', {
        type: 'button',
        class: 'btn',
        onClick: async () => {
          const unlocking = ctx.audio.unlock();
          await ctx.waitAudio(unlocking);
          if (!isActive()) return;
          ctx.audio.playProgression(['Dm7', 'G7', 'Cmaj7'].map(chordVoicing));
          note.textContent = 'Dm7 → G7 → Cmaj7 진행이에요.';
        },
      }, '진행 듣기'),
    ],
  };
}

const SCENES = { sound: sceneSound, call: sceneCall, progression: sceneProgression };

/**
 * @param {object} ctx
 * @param {{scenes: string[], onDone?: function, lastLabel?: string}} options
 */
export function showGuide(ctx, { scenes, onDone = null, lastLabel = null }) {
  let index = 0;
  let finished = false;
  const title = h('h3', { class: 'guide__title' });
  const content = h('div', { class: 'guide__content' });
  const note = h('p', { class: 'field__hint guide__note', role: 'status' });
  const dots = h('div', { class: 'guide__dots', 'aria-hidden': 'true' });
  const prevButton = h('button', { type: 'button', class: 'btn btn--ghost', onClick: () => move(-1) }, '이전');
  const nextButton = h('button', { type: 'button', class: 'btn btn--primary', dataset: { autofocus: '1' }, onClick: () => move(1) }, '다음');
  const skipButton = h('button', { type: 'button', class: 'btn btn--ghost', onClick: finish }, '건너뛰기');

  function finish() {
    if (finished) return;
    finished = true;
    ctx.audio.stopAll();
    dialog.close();
    if (onDone) onDone();
  }

  function render() {
    const sceneIndex = index;
    const isActive = () => !finished && index === sceneIndex && dialog.el.isConnected;
    const scene = SCENES[scenes[index]](ctx, note, isActive);
    note.textContent = '';
    title.textContent = scene.title;
    replace(content, scene.body);
    replace(dots, scenes.map((_, i) => h('span', { class: `guide__dot${i === index ? ' is-on' : ''}` })));
    prevButton.hidden = index === 0;
    skipButton.hidden = scenes.length === 1 || index === scenes.length - 1;
    const isLast = index === scenes.length - 1;
    nextButton.textContent = isLast ? (lastLabel || (scenes.length === 1 ? '알겠어요' : '시작하기')) : '다음';
  }

  function move(step) {
    ctx.audio.stopAll();
    const next = index + step;
    if (next >= scenes.length) {
      finish();
      return;
    }
    index = Math.max(0, next);
    render();
  }

  const dialog = ctx.ui.modal({
    title: scenes.length === 1 ? '진행 규칙' : `처음 안내 (${scenes.length}장면)`,
    wide: true,
    className: 'guide',
    onDismiss: () => {
      if (finished) return;
      finished = true;
      ctx.audio.stopAll();
      if (onDone) onDone();
    },
    body: [
      title,
      content,
      note,
      h('div', { class: 'guide__nav' }, skipButton, dots, h('div', { class: 'guide__navbtns' }, prevButton, nextButton)),
    ],
  });
  render();
  nextButton.focus();
  return dialog;
}
