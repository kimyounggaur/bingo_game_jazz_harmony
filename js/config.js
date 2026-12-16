// 조정용 상수를 한곳에 모아 둔다. (설계 문서 4.6, 7장, 8.2, 10.2, 11.1)

export const APP = {
  // 게임 이름은 아직 확정 전이다. 설계 문서 15장의 추천안(1번)을 임시로 쓴다.
  name: '투파이브 빙고',
  nameIsProvisional: true,
  version: '0.1.0',
};

// 첫 버전에서 고를 수 있는 키. G와 E♭은 theory.js에 데이터만 들어 있다.
export const ENABLED_KEYS = ['C', 'F', 'Bb'];

// 소리와 화면의 시간값 (설계 8.2, 9.2)
export const TIMING = {
  referenceSec: 0.6,       // 기준음 길이
  gapSec: 0.2,             // 기준음과 코드 사이
  chordSec: 1.6,           // 코드 길이
  arpStepSec: 0.25,        // 나눠 듣기: 음 사이 간격
  arpHoldSec: 1.0,         // 나눠 듣기: 다 쌓은 뒤 유지
  progressionSec: [1, 1, 2], // 진행 듣기: ii, V, I
  feedbackCorrectMs: 600,  // 맞았을 때 처리 표시
  feedbackWrongMs: 1200,   // 틀리거나 시간 초과일 때 (정답 이름을 읽을 시간)
  bingoPauseMs: 500,       // 빙고 줄을 강조하고 진행 소리를 시작하기 전
  fastReactionMs: 3000,    // 이보다 빨리 맞히면 말랑이가 "오, 빠르다!" (게임-리마스터-설계문서 4.3)
  confettiMs: 1200,        // 축하 창 색종이가 떨어지는 시간 (게임-리마스터-설계문서 4.5)
};

export const TIME_LIMITS = [0, 12, 8, 5]; // 0 = 제한 없음

// 첫 화면 난이도 묶음 (첫화면-개편-설계문서 4.6). 저장하지 않고 세 값과 비교만 한다.
export const HOME_PRESETS = [
  { id: 'easy',   label: '편하게', timeLimitSec: 0,  cpuLevel: 'easy', targetLines: 1 },
  { id: 'normal', label: '보통',   timeLimitSec: 12, cpuLevel: 'easy', targetLines: 1 },
  { id: 'hard',   label: '도전',   timeLimitSec: 8,  cpuLevel: 'hard', targetLines: 2 },
];

// 컴퓨터 수준 (설계 7장)
export const CPU_LEVELS = {
  easy:   { id: 'easy',   label: '쉬움',   hitRate: 0.75, strategy: 'random' },
  normal: { id: 'normal', label: '보통',   hitRate: 1,    strategy: 'random' },
  hard:   { id: 'hard',   label: '어려움', hitRate: 1,    strategy: 'best' },
};

// 3단계 호출 변형 비율 (설계 4.6). 합이 100이 아니어도 비율대로 고른다.
export const VARIANT_WEIGHTS = {
  ii: [['base', 60], ['m9', 40]],
  V:  [['base', 40], ['tension', 30], ['sub', 30]],
  I:  [['base', 60], ['maj9', 20], ['69', 20]],
};
export const V_TENSIONS = ['9', '7b9', '13']; // V의 텐션 변형은 셋 중 하나를 고르게 고른다

// 판 만들기 (설계 5장)
export const BOARD = {
  size: 5,
  cells: 25,
  maxSameChord: 5,     // 같은 코드는 최대 5칸
  plantedTriples: 5,   // 심는 ii-V-I 묶음 수
  decoys: 5,           // 미끼
  others: 5,           // 기타
  plantTries: 500,     // 심기 재시도 한도
  buildTries: 50,      // 검증 실패 때 전체를 다시 만드는 한도
  subDecoyRate: 0.5,   // 3단계: 미끼 V 칸을 대리 코드로 바꿀 확률
};

export const STORAGE = {
  settingsKey: 'jazzBingo.v1.settings',
  recordsKey: 'jazzBingo.v1.records',
  schemaVersion: 1,
  maxRecords: 1000,
};

// 기본 설정 (설계 10.2)
export const DEFAULT_SETTINGS = {
  stage: 1,
  keysByStage: { 1: ['C', 'F'], 2: ['C', 'F', 'Bb'], 3: ['C', 'F', 'Bb'] },
  timeLimitSec: 12,
  cpuLevel: 'easy',
  targetLines: 1,
  referenceFirst: true,
  alwaysHint: 'none',   // 'none' | 'tones' | 'roman'
  guideOn: false,       // 진행 길잡이 (2·3단계)
  tileColors: true,     // 칸을 코드 성질 색으로 (게임-리마스터-설계문서 7.1, D2)
  sfxOn: true,          // 맞힘 띵, 빙고 따라란 효과음 (게임-리마스터-설계문서 6장, D9)
  seen: { intro: false, progressionRule: false },
};
