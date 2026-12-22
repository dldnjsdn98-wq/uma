/** 긴 목록 그림을 화면 창으로 잘라 프레임으로 만들고(스크롤), 영상 압축·에뮬레이터 창을 흉내 낸다 */
import { blit, fill, image } from '../shared/pixels.mjs';
import { rng } from '../shared/random.mjs';
import { decode, fromRgba, jpeg } from '../shared/raster.mjs';
import { chrome, listWindow } from './layout.mjs';

/** 목록 내용을 화면 창으로 잘라 한 프레임 */
export function listFrame(kind, content, offset, W, H, seed) {
  const img = chrome(kind, W, H, seed);
  const { top, height: h } = listWindow(W, H);
  for (let y = 0; y < h; y++) {
    const sy = offset + y;
    if (sy < 0 || sy >= content.height) continue;
    img.data.set(content.data.subarray(sy * W * 4, (sy + 1) * W * 4), (top + y) * W * 4);
  }
  return img;
}

/** 0부터 끝까지 천천히 스크롤(멈춤 포함). step은 화면 높이 비율 */
export function scrollOffsets(contentH, windowH, { step = 0.12, pauses = 2, seed = 5 } = {}) {
  const r = rng(seed);
  const end = Math.max(0, contentH - windowH);
  const out = [0, 0];
  let o = 0;
  while (o < end) {
    o = Math.min(end, Math.round(o + windowH * step * (0.7 + r() * 0.6)));
    out.push(o);
    if (pauses && r() < 0.15) out.push(o);
  }
  out.push(end, end);
  return out;
}

/** 프레임 후처리: JPEG(영상 압축 흉내), 레터박스(에뮬레이터 가로 창) */
export async function finish(sharp, img, o) {
  let out = img;
  if (o.letterbox) {
    // 게임 화면을 가로 창 높이에 맞춰 줄이고 가운데에 둔다(양옆 검은 여백)
    const LW = o.letterbox.width;
    const LH = o.letterbox.height;
    const gw = Math.round((img.width * LH) / img.height);
    const scaled = await decode(sharp, await fromRgba(sharp, img).resize(gw, LH).png().toBuffer());
    out = image(LW, LH, [8, 8, 10]);
    blit(out, scaled, Math.round((LW - gw) / 2), 0);
    // 에뮬레이터 오른쪽 도구 막대(평평한 어두운 회색)
    fill(out, LW - 40, 0, 40, LH, [30, 30, 34]);
  }
  return jpeg(sharp, out, o.jpeg);
}
