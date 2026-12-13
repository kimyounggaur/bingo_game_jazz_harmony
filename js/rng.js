// 씨앗을 넣을 수 있는 난수 (설계 5.6). 같은 씨앗이면 같은 판이 나온다.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  return (Math.floor(Math.random() * 0xffffffff) ^ (Date.now() & 0xffffffff)) >>> 0;
}

export function createRng(seed = randomSeed()) {
  const next = mulberry32(seed);
  const rng = {
    seed: seed >>> 0,
    /** 0 이상 1 미만 */
    next,
    /** 0 이상 n 미만의 정수 */
    int(n) {
      return Math.floor(next() * n);
    },
    /** p의 확률로 true */
    chance(p) {
      return next() < p;
    },
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    /** 원본을 바꾸지 않고 섞은 새 배열을 돌려준다 */
    shuffle(list) {
      const out = list.slice();
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    /** 서로 다른 k개를 무작위로 */
    sample(list, k) {
      return rng.shuffle(list).slice(0, k);
    },
    /** [[값, 비중], ...] 에서 비중대로 하나 */
    weighted(pairs) {
      const total = pairs.reduce((sum, [, w]) => sum + w, 0);
      let r = next() * total;
      for (const [value, w] of pairs) {
        r -= w;
        if (r < 0) return value;
      }
      return pairs[pairs.length - 1][0];
    },
    /** 이 난수에서 갈라져 나온 독립 난수 */
    fork() {
      return createRng(Math.floor(next() * 0xffffffff) >>> 0);
    },
  };
  return rng;
}
