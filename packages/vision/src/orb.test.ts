import { beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { collectionScreenshot } from '../../../fixtures/vision/collection.mjs';
import { createOrbMatcher, featureCount, AbortError, type OpenCv } from './orb.ts';
import { loadCvForTest, readTemplatesForTest } from './test-support.ts';

let cv: OpenCv;
beforeAll(async () => {
  cv = (await loadCvForTest()).cv;
}, 60_000);

describe('featureCount', () => {
  it('면적에 비례하고 6000~16000으로 자른다', () => {
    expect(featureCount(100, 100)).toBe(6000);
    expect(featureCount(1100, 2000)).toBe(10000);
    expect(featureCount(1100, 5000)).toBe(16000);
  });
});

describe('createOrbMatcher (OpenCV.js, 합성 보유 목록)', () => {
  const all = readTemplatesForTest('cards');
  const ids = ['100101', '100302', '101001', '102101', '100801', '101703'];
  // 정답 6개 + 방해 템플릿(같은 캐릭터의 다른 의상 포함)
  const templates = all.filter((t, i) => ids.includes(t.id) || i % 9 === 0);

  it('배치한 초상화를 모두 대표 후보로 찾고 위치가 맞다', async () => {
    const shot = await collectionScreenshot(sharp, { kind: 'cards', ids, columns: 3, jpeg: 85 });
    const matcher = createOrbMatcher(cv);
    const progress: number[] = [];
    const r = await matcher.match(shot, templates, { onProgress: (d) => progress.push(d) });
    matcher.dispose();
    for (const truth of shot.layout) {
      const g = r.groups.find((g) => Math.hypot(g.x - truth.x, g.y - truth.y) < 60);
      expect(g, truth.id).toBeDefined();
      expect(g!.hits[0]!.id, truth.id).toBe(truth.id);
      expect(g!.hits[0]!.count).toBeGreaterThanOrEqual(8);
    }
    expect(progress.at(-1)).toBe(templates.length);
    expect(r.scale).toBe(1);
  }, 60_000);

  it('폭이 1100px을 넘으면 줄여서 처리하고 좌표는 입력 기준으로 돌려준다', async () => {
    const shot = await collectionScreenshot(sharp, {
      kind: 'cards',
      ids: ids.slice(0, 3),
      columns: 3,
      width: 1600,
      tile: 250,
    });
    const r = await createOrbMatcher(cv).match(
      shot,
      templates.filter((t) => ids.includes(t.id)),
    );
    expect(r.scale).toBeCloseTo(1100 / 1600, 6);
    for (const truth of shot.layout) {
      const g = r.groups.find((g) => g.hits[0]!.id === truth.id);
      expect(g, truth.id).toBeDefined();
      expect(Math.hypot(g!.x - truth.x, g!.y - truth.y)).toBeLessThan(60);
    }
  }, 60_000);

  it('취소하면 AbortError', async () => {
    const shot = await collectionScreenshot(sharp, { kind: 'cards', ids: ids.slice(0, 1) });
    const ac = new AbortController();
    const p = createOrbMatcher(cv).match(shot, templates, {
      signal: ac.signal,
      onProgress: (d) => d >= 10 && ac.abort(),
    });
    await expect(p).rejects.toBeInstanceOf(AbortError);
  }, 60_000);
});
