/** 영수증 이어붙이기: legacy receipt-matcher.js와 receipts.js 합성 공식 */
import { stitchScenarios } from '../../../../fixtures/vision/synth.mjs';
import { legacy } from '../lib/legacy.mjs';

/** legacy receipts.js의 sample(): 자른 영역을 폭 width로 리샘플한 회색조(캔버스 대신 면적 평균) */
function legacySample(img, crop, width) {
  const sy = Math.round((img.height * crop.top) / 100);
  const sh = Math.round((img.height * (100 - crop.top - crop.bottom)) / 100);
  const sx = Math.round((img.width * crop.left) / 100);
  const sw = Math.round((img.width * (100 - crop.left - crop.right)) / 100);
  const h = Math.round((sh * width) / sw);
  const data = new Uint8Array(width * h);
  const fx = sw / width;
  const fy = sh / h;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < width; x++) {
      let acc = 0;
      let wsum = 0;
      const x0 = x * fx;
      const x1 = x0 + fx;
      const y0 = y * fy;
      const y1 = y0 + fy;
      for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) {
        const wy = Math.min(yy + 1, y1) - Math.max(yy, y0);
        if (wy <= 0) continue;
        for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
          const wx = Math.min(xx + 1, x1) - Math.max(xx, x0);
          if (wx <= 0) continue;
          const o = ((sy + yy) * img.width + sx + xx) * 4;
          acc +=
            (img.data[o] * 0.299 + img.data[o + 1] * 0.587 + img.data[o + 2] * 0.114) * wx * wy;
          wsum += wx * wy;
        }
      }
      data[y * width + x] = Math.round(acc / wsum);
    }
  return { width, height: h, data, sy, sh, sx, sw };
}

/** receipts.js의 "겹침 검사 후 이어붙이기" 계산부(그리기 제외) */
async function legacyPlan(images, crop) {
  const { checkSequencePair, matchOverlap, orderScreens } = await legacy('receipt-matcher.js');
  let samples = images.map((img) => legacySample(img, crop, 640));
  const ordered = orderScreens(samples);
  if (!ordered.ok) return { ok: false, reason: ordered.reason };
  const imgs = ordered.order.map((i) => images[i]);
  samples = ordered.order.map((i) => samples[i]);
  const cuts = [];
  for (let i = 1; i < samples.length; i++) {
    const match = checkSequencePair(samples[i - 1], samples[i]);
    if (!match.ok) return { ok: false, reason: match.reason };
    const wa = samples[i - 1].sw;
    const na = legacySample(imgs[i - 1], crop, wa);
    const nb = legacySample(imgs[i], crop, wa);
    const center = (match.shift * wa) / 640;
    const precise = matchOverlap(na, nb, {
      min: Math.max(24, Math.floor(center) - 5),
      max: Math.ceil(center) + 5,
    });
    if (!precise.ok) return { ok: false, reason: 'precise' };
    cuts.push((precise.overlap / nb.height) * nb.sh);
  }
  const preserve = imgs.every((m) => m.width === imgs[0].width);
  const width = Math.min(1080, preserve ? imgs[0].width : Math.min(...samples.map((s) => s.sw)));
  const strips = samples.map((s, i) => ({
    sy: s.sy + (i ? cuts[i - 1] : 0),
    sh: s.sh - (i ? cuts[i - 1] : 0),
  }));
  const heights = strips.map((s, i) =>
    Math.round((s.sh * width) / (preserve ? imgs[i].width : samples[i].sw)),
  );
  const top = preserve ? (samples[0].sy * width) / imgs[0].width : 0;
  const last = samples.at(-1);
  const bottom = preserve
    ? ((imgs.at(-1).height - last.sy - last.sh) * width) / imgs.at(-1).width
    : 0;
  const height = Math.round(top + bottom + heights.reduce((a, b) => a + b, 0));
  const scale = Math.min(1, 16000 / height, Math.sqrt(24000000 / (width * height)));
  return {
    ok: true,
    order: ordered.order,
    duplicates: ordered.duplicates,
    cuts: cuts.map((c) => Math.round(c)),
    preserve,
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}

/** 합성 스크롤 화면 3세트의 순서·겹침·결과 크기 */
export async function stitchCases() {
  const cases = [];
  for (const s of stitchScenarios()) {
    const images = s.order.map((i) => s.fx.screens[i]);
    const plan = await legacyPlan(images, s.fx.crop);
    console.log(`legacy stitch ${s.name}: ${JSON.stringify(plan)}`);
    cases.push({ name: s.name, order: s.order, plan });
  }
  return {
    meta: {
      name: 'vision-stitch',
      generatedBy: 'tools/golden/src/vision.mjs',
      engine: 'legacy/dist/receipt-matcher.js + receipts.js 합성 공식(샘플링은 면적 평균으로 대체)',
      inputs: 'fixtures/vision/synth.mjs',
    },
    cases,
  };
}
