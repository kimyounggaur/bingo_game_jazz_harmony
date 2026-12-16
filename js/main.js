// 앱의 시작점: 화면 전환과 공통 상태 (설계 문서 10.1, 12.3)

import { APP } from './config.js';
import { createStorage } from './storage.js';
import { createAudio } from './audio.js';
import { createUi, clear } from './ui/dom.js';
import { homeScreen } from './ui/home.js';
import { gameScreen } from './ui/game.js';
import { resultScreen } from './ui/result.js';
import { reviewScreen } from './ui/review.js';
import { recordsScreen } from './ui/records.js';
import { infoScreen } from './ui/info.js';
import { showGuide } from './ui/guide.js';

const SCREENS = {
  home: homeScreen,
  game: gameScreen,
  result: resultScreen,
  review: reviewScreen,
  records: recordsScreen,
  info: infoScreen,
};

/**
 * 설정에 따라 앱 전체의 겉모습을 바꾼다. 지금은 칸 색 끄기(html.tiles-plain) 하나다 (게임-리마스터-설계문서 7.1).
 * 앱을 띄울 때와 설정을 바꿀 때 부른다.
 */
export function applyLook(settings, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !doc.documentElement) return;
  doc.documentElement.classList.toggle('tiles-plain', Boolean(settings) && settings.tileColors === false);
}

const defaultTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (id) => clearTimeout(id),
};

/**
 * 앱을 만든다. 시험할 때는 저장소, 소리, 시계를 바꿔 끼울 수 있다.
 * @param {object} options
 * @param {HTMLElement} options.root 화면을 그릴 곳
 */
export function createApp({ root, storage = createStorage(), audio = null, timers = defaultTimers, now = () => Date.now() }) {
  const audioListeners = new Set();
  const theAudio = audio || createAudio({
    onChange: (status) => {
      for (const fn of [...audioListeners]) fn(status);
    },
  });
  const ui = createUi(root);
  let current = null;
  let currentName = '';
  let navId = 0;

  const ctx = {
    app: APP,
    root,
    storage,
    audio: theAudio,
    timers,
    now,
    ui,
    settings: storage.loadSettings(),
    /** 방금 끝난 판: { match, record, bests, saved } */
    last: null,

    updateSettings(patch) {
      ctx.settings = storage.saveSettings({ ...ctx.settings, ...patch });
      applyLook(ctx.settings);
      return ctx.settings;
    },

    /** 소리 상태가 바뀔 때 알림을 받는다. 돌려주는 함수를 부르면 그만 받는다. */
    onAudio(fn) {
      audioListeners.add(fn);
      return () => audioListeners.delete(fn);
    },

    get screen() {
      return currentName;
    },

    /** 지금 화면 객체 (시험과 점검용) */
    get currentScreen() {
      return current;
    },

    go(name, params = {}) {
      const make = SCREENS[name];
      if (!make) throw new Error(`모르는 화면: ${name}`);
      navId += 1;
      if (current && current.destroy) current.destroy();
      ui.closeAllModals();
      clear(root);
      currentName = name;
      current = make(ctx, params) || {};
      root.dataset.screen = name;
      if (current.el) root.appendChild(current.el);
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        try {
          window.scrollTo(0, 0);
        } catch { /* 화면이 없는 환경 */ }
      }
      const heading = root.querySelector('[data-screen-title]');
      if (heading) heading.focus({ preventScroll: true });
      if (current.shown) current.shown();
      return current;
    },

    /**
     * 소리가 날 준비가 될 때까지 기다린다 (피아노 샘플이든 대신 쓰는 전자음이든).
     * @param {Promise} [unlocking] audio.unlock() 이 돌려준 약속
     * @param {function} [onWaiting] 기다려야 할 때 한 번 부른다
     */
    async waitAudio(unlocking = null, onWaiting = null) {
      if (unlocking) {
        let raceTimer = null;
        // 소리 켜기가 끝나지 않는 환경에서도 멈추지 않도록 2초만 기다린다
        try {
          await Promise.race([
            Promise.resolve(unlocking).catch(() => false),
            new Promise((resolve) => {
              raceTimer = setTimeout(resolve, 2000);
            }),
          ]);
        } finally {
          if (raceTimer !== null) clearTimeout(raceTimer);
        }
      }
      if (theAudio.ready) return;
      if (onWaiting) onWaiting();
      await new Promise((resolve) => {
        let done = false;
        let tickTimer = null;
        const finish = () => {
          if (done) return;
          done = true;
          if (tickTimer !== null) clearTimeout(tickTimer);
          stop();
          resolve();
        };
        const stop = ctx.onAudio(() => {
          if (theAudio.ready) finish();
        });
        // 알림을 놓쳐도 멈추지 않도록 주기적으로도 확인한다
        const tick = () => {
          if (done) return;
          if (theAudio.ready) finish();
          else tickTimer = setTimeout(tick, 250);
        };
        tickTimer = setTimeout(tick, 250);
      });
    },

    /**
     * 지금 설정으로 한 판을 시작한다. 반드시 사용자가 누른 순간에 부른다 (소리를 켜야 하므로).
     * @param {{onWaiting?: function}} [options] 소리를 준비하느라 기다릴 때 부른다
     */
    async startGame({ onWaiting = null } = {}) {
      const token = navId;
      const settings = ctx.settings;
      const config = {
        stage: settings.stage,
        keys: settings.keysByStage[settings.stage].slice(),
        cpuLevel: settings.cpuLevel,
        targetLines: settings.targetLines,
        timeLimitSec: settings.timeLimitSec,
        guideOn: settings.guideOn,
        alwaysHint: settings.alwaysHint,
        referenceFirst: settings.referenceFirst,
      };
      // 소리 켜기는 누른 순간에 시작해야 한다
      const unlocking = theAudio.unlock();

      // 2·3단계를 처음 고르면 진행 규칙 그림을 먼저 보여 준다 (설계 10.7)
      if (config.stage >= 2 && !settings.seen.progressionRule) {
        await new Promise((resolve) => {
          showGuide(ctx, { scenes: ['progression'], onDone: resolve });
        });
        if (navId !== token) return;
        ctx.updateSettings({ seen: { ...ctx.settings.seen, progressionRule: true } });
      }

      await ctx.waitAudio(unlocking, onWaiting);
      if (navId !== token) return;
      ctx.go('game', { config });
    },
  };

  // 키보드: 지금 화면에 넘긴다. 대화 상자가 열려 있으면 그쪽이 먼저다.
  document.addEventListener('keydown', (e) => {
    if (ui.modalOpen) return;
    if (current && current.onKey) current.onKey(e);
  });

  // 탭을 가리면 화면에 알린다 (게임 화면은 자동으로 일시정지한다. 설계 8.4)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && current && current.onHide) current.onHide();
  });

  // 샘플은 미리 불러온다. 소리 켜기는 첫 터치 때 한다.
  theAudio.prepare();
  applyLook(ctx.settings);

  ctx.go('home');
  if (!ctx.settings.seen.intro) {
    showGuide(ctx, {
      scenes: ['sound', 'call', 'progression'],
      onDone: () => ctx.updateSettings({ seen: { ...ctx.settings.seen, intro: true } }),
    });
  }
  return ctx;
}

// 브라우저에서 바로 연다. 시험할 때는 이 값을 켜 두고 createApp을 직접 부른다.
if (typeof document !== 'undefined' && !globalThis.__JAZZ_BINGO_NO_AUTOBOOT__) {
  const boot = () => {
    const root = document.getElementById('app');
    if (!root) return;
    try {
      globalThis.__JAZZ_BINGO_APP__ = createApp({ root });
      document.documentElement.dataset.booted = '1';
    } catch (err) {
      clear(root);
      const box = document.createElement('div');
      box.className = 'boot-error';
      box.textContent = `앱을 여는 중 문제가 생겼어요. 새로 고침해 주세요. (${err && err.message ? err.message : err})`;
      root.appendChild(box);
      throw err;
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}
