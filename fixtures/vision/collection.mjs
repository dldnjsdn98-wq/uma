/**
 * 사진 보유 등록(IMP-01) 테스트용 합성 "보유 목록" 스크린샷.
 * 저장소의 도감 이미지(packages/assets/images, WebP)를 게임 보유 목록처럼 격자로 배치한다.
 * 개인 보유 목록·실제 스크린샷이 아니다(개인정보 없음). 같은 입력이면 같은 결과(결정적).
 *
 * sharp는 호출하는 쪽이 넘긴다(이 폴더는 패키지가 아니어서 의존성을 갖지 않는다).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng } from './synth.mjs';

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../packages/assets/images');

/**
 * @param sharp sharp 모듈
 * @param o.kind 'cards' | 'supports'
 * @param o.ids 배치할 id(왼쪽 위부터)
 * @param o.columns 열 수(기본 5)
 * @param o.tile 초상화 폭(px, 기본 170)
 * @param o.width 화면 폭(기본 1080)
 * @param o.seed 장식 난수
 * @param o.jpeg JPEG 품질(주면 한 번 압축해 화질 손실을 흉내 낸다)
 * @returns {{ width, height, data: Uint8ClampedArray, layout: { id, x, y }[] }} layout은 초상화 중심(정답)
 */
export async function collectionScreenshot(sharp, o) {
  const kind = o.kind;
  const columns = o.columns ?? 5;
  const width = o.width ?? 1080;
  const tile = o.tile ?? 170;
  const r = rng(o.seed ?? 1);
  // 서포트 카드는 세로로 긴 그림(3:4), 육성 카드는 정사각형
  const tileH = kind === 'supports' ? Math.round((tile * 4) / 3) : tile;
  const gapX = Math.floor((width - columns * tile) / (columns + 1));
  const cellH = tileH + 64;
  const header = 220;
  const rows = Math.ceil(o.ids.length / columns);
  const height = header + rows * cellH + 160;

  const composites = [];
  const layout = [];
  const rect = (x, y, w, h, rgb) =>
    composites.push({
      input: { create: { width: w, height: h, channels: 4, background: { r: rgb[0], g: rgb[1], b: rgb[2], alpha: 1 } } },
      left: x,
      top: y,
    });
  // 헤더·탭 모양
  rect(0, 0, width, 140, [110, 190, 70]);
  rect(30, 40, 360, 60, [255, 255, 255]);
  rect(0, 140, width, 60, [235, 240, 228]);
  for (let i = 0; i < o.ids.length; i++) {
    const id = o.ids[i];
    const col = i % columns;
    const row = Math.floor(i / columns);
    const x = gapX + col * (tile + gapX);
    const y = header + row * cellH;
    // 테두리(등급 색)
    rect(x - 5, y - 5, tile + 10, tileH + 10, [[200, 160, 60], [170, 170, 190], [210, 120, 200]][Math.floor(r() * 3)]);
    const img = await sharp(path.join(ASSETS, kind, `${id}.webp`))
      .resize(tile, tileH, { fit: 'cover' })
      .png()
      .toBuffer();
    composites.push({ input: img, left: x, top: y });
    // 레벨 배지·별(초상화 위에 겹치는 장식)
    rect(x + 4, y + tileH - 30, 58, 26, [40, 40, 50]);
    rect(x + 10, y + tileH - 24, 18 + Math.floor(r() * 24), 14, [255, 255, 255]);
    const stars = 1 + Math.floor(r() * 5);
    for (let s = 0; s < stars; s++) rect(x + 8 + s * 30, y + tileH + 14, 22, 22, [245, 190, 40]);
    layout.push({ id, x: x + tile / 2, y: y + tileH / 2 });
  }
  let pipeline = sharp({
    create: { width, height, channels: 4, background: { r: 250, g: 248, b: 242, alpha: 1 } },
  }).composite(composites);
  if (o.jpeg) {
    const jpg = await pipeline.jpeg({ quality: o.jpeg }).toBuffer();
    pipeline = sharp(jpg).ensureAlpha();
  }
  const { data, info } = await pipeline.raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), layout };
}

/** 결과 채점: 정답 위치(60px 이내) 묶음의 대표가 정답이면 top, 대안에라도 있으면 any */
export function scoreOwnership(groups, layout) {
  const near = (g, t) => Math.hypot(g.x - t.x, g.y - t.y) < 60;
  let top = 0;
  let any = 0;
  const missed = [];
  for (const t of layout) {
    const gs = groups.filter((g) => near(g, t));
    if (gs.some((g) => g.ids[0] === t.id)) top++;
    if (gs.some((g) => g.ids.includes(t.id))) any++;
    else missed.push(t.id);
  }
  const extra = groups.filter((g) => !layout.some((t) => near(g, t))).length;
  return { truth: layout.length, top, any, extra, missed };
}

