/**
 * SR·R 서포트 대조(D353): 카드 그림을 시작 화면의 칸 크기(88px)로 줄여 다시 찾는다. 전체 563장은 오래 걸려 몇 장마다 하나만 본다
 * (전체로 잰 값은 T04 지시서의 결정 기록).
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { createPooledOrbMatcher, resizeRgba } from '@uma/vision';
import { loadCv, readTemplates, ROOT } from './harness.ts';

const supports = (
  JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/data/generated/supports.json'), 'utf8')) as {
    items: { id: string; rarity: number }[];
  }
).items;

async function tile(id: string) {
  const small = await sharp(path.join(ROOT, 'packages/assets/images/supports', `${id}.webp`))
    .flatten({ background: '#fff' })
    .resize({ width: 88 })
    .jpeg({ quality: 70 })
    .toBuffer();
  const { data, info } = await sharp(small)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const image = { width, height, data: new Uint8ClampedArray(data) };
  return resizeRgba(image, 210, Math.round((height * 210) / width));
}

it('SR·R은 모두 자료가 있고 서로 헷갈리지 않는다. SSR은 SR·R로 읽지 않는다', async () => {
  const { cv } = await loadCv();
  const matcher = createPooledOrbMatcher(cv);
  const low = readTemplates('low-supports');
  const isLow = (s: { rarity: number }) => s.rarity < 3;
  expect(low.map((t) => t.id)).toEqual(supports.filter(isLow).map((s) => s.id));
  const wrong: string[] = [];
  // 30082는 SR·R 하나와 9개가 맞는, 전체에서 가장 헷갈리는 SSR이다
  const some = supports.filter((s, i) => i % 9 === 0 || s.id === '30082');
  for (const s of some) {
    const { groups } = await matcher.match(await tile(s.id), low, {
      params: { featureBudget: { min: 2000, max: 2000, pxPerFeature: 1 } },
    });
    const [best] = groups
      .flatMap((g) => g.hits)
      .filter((h) => h.count >= 15)
      .sort((a, b) => b.count - a.count);
    if ((best?.id ?? null) !== (isLow(s) ? s.id : null)) wrong.push(`${s.id} → ${best?.id}`);
  }
  expect(wrong).toEqual([]);
  matcher.dispose();
}, 60_000);
