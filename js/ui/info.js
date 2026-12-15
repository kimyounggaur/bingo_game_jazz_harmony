// 게임 방법과 앱 정보 (설계 문서 3장, 10.2, 9.5. 제목은 첫화면-개편-설계문서 T28)

import { h } from './dom.js';
import { progressionFigure, showGuide } from './guide.js';

export function infoScreen(ctx) {
  const el = h('main', { class: 'screen screen--info' },
    h('header', { class: 'page-head' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onClick: () => ctx.go('home') }, '← 처음'),
      h('h1', { class: 'page-head__title', tabindex: '-1', 'data-screen-title': '' }, '게임 방법')),

    h('section', { class: 'card' },
      h('h2', { class: 'card__title' }, '한 판의 흐름'),
      h('ol', { class: 'steps' },
        h('li', null, '나와 컴퓨터가 5×5 판을 하나씩 받아요. 두 판에는 같은 코드 25개가 서로 다른 자리에 놓여 있어요.'),
        h('li', null, '호출마다 기준음 도(C) 다음에 코드 하나가 울려요.'),
        h('li', null, '내 판에서 그 코드가 적힌 칸 하나를 눌러요. 기회는 호출마다 한 번이에요.'),
        h('li', null, '같은 코드가 여러 칸에 있어도 한 번의 호출에 한 칸만 표시돼요. 같은 코드는 그만큼 여러 번 호출돼요.'),
        h('li', null, '목표한 줄 수만큼 먼저 빙고를 만들면 이겨요. 같은 호출에서 함께 만들면 무승부예요.'),
        h('li', null, '카드 25장을 다 쓰도록 승부가 안 나면 빙고 줄 수, 그다음 표시한 칸 수로 가려요.'))),

    h('section', { class: 'card' },
      h('h2', { class: 'card__title' }, '단계'),
      h('dl', { class: 'deflist' },
        h('div', null,
          h('dt', null, '1단계 코드 빙고'),
          h('dd', null, '가로, 세로, 대각선 어느 줄이든 5칸을 모두 채우면 빙고예요. C키 또는 C+F키의 7화음이 나와요.')),
        h('div', null,
          h('dt', null, '2단계 진행 빙고'),
          h('dd', null, '줄을 다 채우고, 그 줄 안에 ii → V → I 가 순서대로 나란히 있어야 빙고예요. 순서가 없으면 "줄만 완성"으로 표시되고 빙고로 세지 않아요.')),
        h('div', null,
          h('dt', null, '3단계 응용 빙고'),
          h('dd', null, '코드가 텐션을 얹은 소리(예: G7(♭9))나 트라이톤 대리 코드(예: G7 대신 D♭7)로 들릴 수 있어요. G7 칸과 D♭7 칸은 같은 호출로 보고, ii → 대리 V → I 도 진행으로 인정해요.'))),
      progressionFigure()),

    h('section', { class: 'card' },
      h('h2', { class: 'card__title' }, '힌트'),
      h('dl', { class: 'deflist' },
        h('div', null, h('dt', null, '다시 듣기 · 기준음'), h('dd', null, '몇 번이든 쓸 수 있고 힌트로 세지 않아요.')),
        h('div', null, h('dt', null, '나눠 듣기'), h('dd', null, '코드의 음을 아래부터 한 음씩 들려줘요.')),
        h('div', null, h('dt', null, '구성음'), h('dd', null, '코드를 이루는 음 이름을 보여 줘요. 예: 레·파·라·도')),
        h('div', null, h('dt', null, '로마숫자'), h('dd', null, '키 안에서의 자리를 보여 줘요. 예: C키의 ii')),
        h('div', null, h('dt', null, '텐션 빼고 듣기'), h('dd', null, '3단계에서 텐션을 뺀 기본 코드로 들려줘요.'))),
      h('p', { class: 'field__hint' }, '나눠 듣기, 구성음, 로마숫자, 텐션 빼고 듣기를 쓴 호출은 "힌트 없이 정답"에서 빠져요.')),

    h('section', { class: 'card' },
      h('h2', { class: 'card__title' }, '키보드'),
      h('dl', { class: 'deflist deflist--keys' },
        h('div', null, h('dt', null, h('kbd', { class: 'kbd' }, '방향키')), h('dd', null, '칸 이동')),
        h('div', null, h('dt', null, h('kbd', { class: 'kbd' }, 'Enter')), h('dd', null, '칸 고르기')),
        h('div', null, h('dt', null, h('kbd', { class: 'kbd' }, 'Space')), h('dd', null, '다시 듣기')),
        h('div', null, h('dt', null, h('kbd', { class: 'kbd' }, 'R')), h('dd', null, '기준음')),
        h('div', null, h('dt', null, h('kbd', { class: 'kbd' }, 'Esc')), h('dd', null, '일시정지')))),

    h('section', { class: 'card' },
      h('h2', { class: 'card__title' }, '이 앱 정보'),
      h('p', null, `${ctx.app.name}${ctx.app.nameIsProvisional ? ' (가칭, 이름은 아직 정해지지 않았어요)' : ''} · 버전 ${ctx.app.version}`),
      h('p', null, '기록과 설정은 이 기기의 브라우저에만 저장돼요. 어디로도 보내지 않아요.'),
      h('h3', { class: 'card__subtitle' }, '소리와 도구 출처'),
      h('ul', { class: 'credits' },
        h('li', null, '피아노 소리: Salamander Grand Piano V3, Alexander Holm 제작, CC BY 3.0 라이선스. 이 앱에 맞게 길이를 줄이고 다시 압축해서 썼어요.'),
        h('li', null, '소리 재생: Tone.js, MIT 라이선스.')),
      h('div', { class: 'actions actions--left' },
        h('button', {
          type: 'button',
          class: 'btn',
          onClick: () => showGuide(ctx, { scenes: ['sound', 'call', 'progression'], lastLabel: '닫기' }),
        }, '처음 안내 다시 보기'))));

  return { el };
}
