/** 서포트 상세 화면(칭호·이름 + 큰 그림 + 돌파) */
import { blit, diamond, fill } from '../shared/pixels.mjs';
import { rng } from '../shared/random.mjs';
import { art, decode, fromRgba, overlaySvg } from '../shared/raster.mjs';
import { esc, FONT } from '../shared/svg.mjs';
import { finish } from './frames.mjs';
import { anchorY, chrome, fillA } from './layout.mjs';
import { LIT, UNLIT } from './list-content.mjs';

/**
 * 서포트 상세 한 프레임. item: { id, limitBreak, name, title }.
 * art: 'clean'(도감 그림) · 'degraded'(흐림 + 절반 가림: 그림 대조가 약해지는 경우) · 'none'(그림 없음: 템플릿에 없는 새 카드)
 */
export async function detailFrame(sharp, item, o) {
  const { W, H, post = {}, seed = 50, art: artMode = 'clean' } = o;
  const img = chrome('support-detail', W, H, seed);
  const [, H0] = anchorY(0, 1, 'top', W, H);
  const aw = Math.round(0.5 * W);
  const ah = Math.round(aw * 1.3333);
  const ax = Math.round(0.25 * W);
  const ay = Math.round(anchorY(0.14, 0.375, 'top', W, H)[0]);
  fill(img, ax - 6, ay - 6, aw + 12, ah + 12, [200, 160, 60]);
  if (artMode === 'none') {
    const r = rng(seed * 7 + 1);
    fill(img, ax, ay, aw, ah, [90, 110, 150]);
    for (let k = 0; k < 40; k++)
      fill(img, ax + r() * aw * 0.9, ay + r() * ah * 0.9, 10 + r() * aw * 0.2, 10 + r() * ah * 0.2, [r() * 255, r() * 255, r() * 255].map(Math.round));
  } else {
    let big = await art(sharp, 'supports', item.id, aw, ah);
    if (artMode === 'degraded') {
      big = await decode(sharp, await fromRgba(sharp, big).blur(5).png().toBuffer());
      fill(big, 0, Math.round(big.height * 0.35), big.width, Math.round(big.height * 0.4), [230, 225, 215]);
    }
    blit(img, big, ax, ay);
  }
  for (let d = 0; d < 4; d++)
    diamond(img, Math.round(ax + (0.2 + d * 0.2) * aw), Math.round(ay + 1.06 * ah), Math.round(aw * 0.065), d < item.limitBreak ? LIT : UNLIT);
  fillA(img, 0.05, 0.6, 0.15, 0.2, 'center', [60, 60, 80]);
  fillA(img, 0.25, 0.66, 0.65, 0.2, 'center', [235, 232, 222]);
  // 칭호(작게)와 캐릭터 이름(크게): 프로필 regions.title·name 자리
  const texts = [];
  const line = (y, h, text, size, color) =>
    texts.push(`<text x="${Math.round(W / 2)}" y="${Math.round(y * H0 + h * H0 * 0.8)}" text-anchor="middle" font-size="${Math.round(size * H0)}" font-family="${FONT}" font-weight="bold" fill="${color}">${esc(text)}</text>`);
  if (item.title) line(0.086, 0.02, item.title, 0.016, 'rgb(110,90,70)');
  if (item.name) line(0.108, 0.026, item.name, 0.021, 'rgb(60,50,45)');
  return finish(sharp, texts.length ? await overlaySvg(sharp, img, texts) : img, post);
}
