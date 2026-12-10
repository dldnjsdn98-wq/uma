/**
 * 비전 테스트용 합성 이미지(개인정보 없음, 결정적).
 * - 영수증: 긴 "목록" 그림을 그리고 고정 헤더·푸터가 있는 화면 창으로 스크롤해 자른다.
 * - @uma/vision 테스트와 tools/golden(현행 엔진 기준값)이 같은 입력을 쓴다.
 */

/** mulberry32 */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function image(width, height, rgb) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

function fill(img, x, y, w, h, rgb) {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(img.width, Math.round(x + w));
  const y1 = Math.min(img.height, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) {
      const o = (yy * img.width + xx) * 4;
      img.data[o] = rgb[0];
      img.data[o + 1] = rgb[1];
      img.data[o + 2] = rgb[2];
    }
}

/** 2열 인자 카드 목록(행마다 내용이 다르다) */
export function receiptList({ width = 1080, height = 3600, seed = 7 } = {}) {
  const r = rng(seed);
  const img = image(width, height, [246, 244, 238]);
  const rowH = 170;
  const colW = width / 2;
  for (let row = 0; row * rowH < height; row++) {
    for (let col = 0; col < 2; col++) {
      const x = col * colW + 24;
      const y = row * rowH + 14;
      const w = colW - 48;
      const h = rowH - 28;
      const tone = [
        [70, 130, 210],
        [215, 80, 110],
        [90, 175, 95],
        [235, 235, 230],
      ][Math.floor(r() * 4)];
      fill(img, x - 3, y - 3, w + 6, h + 6, [120, 110, 100]);
      fill(img, x, y, w, h, tone);
      // 글자처럼 보이는 막대
      let gx = x + 20;
      const glyphs = 5 + Math.floor(r() * 9);
      for (let g = 0; g < glyphs && gx < x + w - 40; g++) {
        const gw = 14 + Math.floor(r() * 26);
        const gh = 22 + Math.floor(r() * 18);
        // 글자 획: 가는 세로·가로 획(실제 글자처럼 에지가 촘촘하다)
        const gy = y + 22 + (40 - gh) / 2;
        const ink = [30 + r() * 40, 30, 40];
        for (let sx = 0; sx < gw; sx += 5 + Math.floor(r() * 3)) {
          // 세로로 짧은 조각 여러 개(한글 자모처럼 위아래로 끊긴다)
          for (let sy = Math.floor(r() * 4); sy < gh - 3; sy += 6 + Math.floor(r() * 6))
            fill(img, gx + sx, gy + sy, 3, 3 + Math.floor(r() * 4), ink);
        }
        fill(img, gx, gy + Math.floor(r() * gh), gw, 2, ink);
        gx += gw + 6 + Math.floor(r() * 10);
      }
      // 별 1~3개
      const stars = 1 + Math.floor(r() * 3);
      for (let s = 0; s < stars; s++) fill(img, x + w / 2 - 50 + s * 38, y + 88, 26, 26, [240, 190, 40]);
      // 행 번호 점 패턴(반복 방지)
      for (let b = 0; b < 8; b++)
        if ((row * 2 + col) & (1 << b)) fill(img, x + w - 30, y + 10 + b * 15, 10, 10, [20, 20, 20]);
    }
  }
  return img;
}

/**
 * 목록을 화면 창으로 잘라 스크린샷을 만든다.
 * 화면 = 헤더(고정) + 목록 창(offset부터) + 푸터(고정)
 */
export function receiptScreens({
  list = receiptList(),
  offsets = [0, 700, 1400],
  windowHeight = 1200,
  header = 300,
  footer = 220,
} = {}) {
  const w = list.width;
  const h = header + windowHeight + footer;
  const screens = offsets.map((off, i) => {
    const img = image(w, h, [255, 255, 255]);
    fill(img, 0, 0, w, header, [60, 160, 70]);
    fill(img, 40, 60, 400, 80, [250, 250, 250]);
    fill(img, 0, header + windowHeight, w, footer, [40, 40, 50]);
    fill(img, w / 2 - 150, header + windowHeight + 60, 300, 90, [250, 250, 250]);
    // 화면마다 다른 시계 표시(고정 UI가 조금 달라도 잘라 내면 상관없음)
    fill(img, w - 160, 20, 30 + i * 20, 20, [255, 255, 255]);
    for (let y = 0; y < windowHeight; y++) {
      const from = ((off + y) * w) * 4;
      img.data.set(list.data.subarray(from, from + w * 4), ((header + y) * w) * 4);
    }
    return img;
  });
  const crop = { top: (header / h) * 100, bottom: (footer / h) * 100, left: 0, right: 0 };
  /** 기대 합성: 헤더 + 목록[0, 마지막 offset + 창] + 푸터 */
  const last = offsets[offsets.length - 1];
  const expectedHeight = header + last + windowHeight + footer;
  return { screens, crop, header, footer, windowHeight, offsets, expectedHeight, list };
}

/** 영수증 비교 시나리오(tools/golden·tools/vision-check 공용) */
export function stitchScenarios() {
  const listA = receiptList({ seed: 7 });
  const listB = receiptList({ seed: 11, height: 4200 });
  return [
    { name: 'three-shuffled', fx: receiptScreens({ list: listA }), order: [2, 0, 1] },
    {
      name: 'four-with-duplicate',
      fx: receiptScreens({ list: listB, offsets: [0, 650, 1300, 1950] }),
      order: [3, 1, 0, 2, 1],
    },
    {
      name: 'small-overlap',
      fx: receiptScreens({ list: listB, offsets: [0, 900], windowHeight: 1200 }),
      order: [1, 0],
    },
  ];
}

