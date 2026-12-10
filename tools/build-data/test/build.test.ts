/**
 * 완료 기준 1: 같은 입력이면 같은 산출물(결정적 출력), 커밋된 generated와 일치.
 */
import { describe, expect, it } from 'vitest';
import { buildAll, diffAll } from '../src/build';

describe('build-data', () => {
  const first = buildAll();
  it('두 번 빌드해도 바이트 단위로 같다', () => {
    const second = buildAll();
    expect(second.files.map((f) => [f.path, f.content])).toEqual(
      first.files.map((f) => [f.path, f.content]),
    );
  });
  it('커밋된 packages/data/generated와 같다', () => {
    expect(diffAll(first.files)).toEqual([]);
  });
  it('주요 산출물이 모두 있다', () => {
    const paths = new Set(first.files.map((f) => f.path));
    for (const p of [
      'cards.json',
      'supports.json',
      'characters.json',
      'skills/index.json',
      'skills/details.json',
      'support-performance.json',
      'support-performance-detail.json',
      'affinity.json',
      'inherited-skills.json',
      'factor-catalog.json',
      'factor-details.json',
      'competitions.json',
      'guides/manifest.json',
      'margins/index.json',
      'courses/index.json',
      'kr-jp-offset.json',
      'limit-break.json',
      'manifest.json',
    ]) {
      expect(paths.has(p), p).toBe(true);
    }
  });
});
