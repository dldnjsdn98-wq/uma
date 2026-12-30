/**
 * 완료 기준 1: 같은 입력이면 같은 산출물(결정적 출력), 커밋된 generated와 일치.
 */
import { describe, expect, it } from 'vitest';
import { buildAll } from '../src/build';
import { diffAll } from '../src/output';
import { buildCatalog } from '../src/steps/catalog';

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
      'guides/scenario-gimmicks.json',
      'margins/index.json',
      'courses/index.json',
      'kr-jp-offset.json',
      'limit-break.json',
      'races.json',
      'manifest.json',
    ]) {
      expect(paths.has(p), p).toBe(true);
    }
  });
});

describe('추정일 경과 경고', () => {
  it('예상일이 7일 이상 지났는데 krDate가 없는 항목만 나열한다', async () => {
    const { staleEstimates } = await import('../src/build');
    const d = (krDate: string | null, krEstimated: string | null) => ({
      krDate,
      krEstimated,
      jpDate: null,
    });
    const out = staleEstimates(
      {
        card: [
          { id: 'a', dates: d(null, '2026-12-04') }, // 7일 지남 → 경고
          { id: 'b', dates: d(null, '2026-12-05') }, // 6일 → 아직
          { id: 'c', dates: d('2026-11-01', null) }, // 확정
        ],
        competition: [{ id: 'cm1', dates: d(null, '2026-01-01') }],
      },
      '2026-12-11',
    );
    expect(out).toEqual(['card a(예상 2026-12-04)', 'competition cm1(예상 2026-01-01)']);
  });
});

describe('인벤 한국 목록 보충(DOM-08 확정/추정 구분)', () => {
  const { files } = buildAll('2026-12-13');
  const items = (path: string) =>
    JSON.parse(files.find((f) => f.path === path)!.content).items as {
      id: string;
      dates: { krDate: string | null; krEstimated: string | null; jpDate: string | null };
    }[];
  const all = new Map(
    [...items('cards.json'), ...items('supports.json')].map((x) => [x.id, x.dates]),
  );

  it('인벤 목록에만 있는 항목은 krDate가 아니라 krEstimated(격차 모델)', () => {
    const dates = (kr: string | null, listed: boolean) =>
      buildCatalog({
        catalog: { cards: [], supports: [{ id: 1, command: 0, publishedAt: null }] },
        ko: { cards: {}, supports: {} },
        skills: { characters: [], supports: [], skills: [] },
        releases: { cards: [], supports: [{ id: '1', jp: '2025-07-22', kr }] },
        model: JSON.parse(files.find((f) => f.path === 'kr-jp-offset.json')!.content),
        presence: { checkedAt: '2026-12-23', cards: [], supports: listed ? ['1'] : [] },
      });
    const filled = dates(null, true);
    expect(filled.supports[0]!.dates).toMatchObject({ krDate: null, krEstimated: '2026-11-10' });
    expect(filled.presenceFilled).toEqual(['support 1']);
    expect(dates('2026-11-10', true).supports[0]!.dates.krDate).toBe('2026-11-10');
  });

  it('GameTora 출시일 스냅숏으로 확정한 카드(인벤 한국 목록에도 있음)', () => {
    for (const [id, day] of [
      ['103103', '2026-10-30'],
      ['20089', '2026-10-30'],
      ['110902', '2026-11-10'],
      ['111301', '2026-11-10'],
      ['30259', '2026-11-10'],
      ['10129', '2026-11-10'],
      ['30263', '2026-11-19'],
      ['30269', '2026-12-18'],
      ['10084', '2024-02-07'],
    ] as const)
      expect(all.get(id), id).toMatchObject({ krDate: day, krEstimated: null });
    // GameTora에는 날짜가 있지만 사용자가 한국 미출시로 확인했고 인벤 목록에도 없다
    expect(all.get('30240')).toMatchObject({
      krDate: null,
      krEstimated: null,
      krUnreleased: true,
    });
  });

  it('공식 근거(보도자료, R은 같은 캐릭터 SSR 일정에서 추론)가 있는 4.5주년 7장은 overrides로 krDate 2026-12-13', () => {
    for (const id of ['109701', '30264', '30265', '30266', '10132', '10133', '10134'])
      expect(all.get(id), id).toMatchObject({ krDate: '2026-12-13', krEstimated: null });
  });

  it('공식 12월 스케줄로 확정한 카드와 제12회 리그 오브 히어로스', () => {
    for (const [day, ids] of [
      ['2026-11-19', ['108802', '108902', '30261', '10131', '30262']],
      ['2026-12-03', ['109102']],
      ['2026-12-18', ['109302', '110602', '30267', '10135', '30268', '10136']],
      ['2026-12-29', ['108101', '30270']],
    ] as const)
      for (const id of ids)
        expect(all.get(id), id).toMatchObject({ krDate: day, krEstimated: null });
    // 스케줄에 이름이 없던 비코 페가수스는 출시 뒤 GameTora 한국 출시일로 확정했다
    expect(all.get('20090')).toMatchObject({ krDate: '2026-12-29', krEstimated: null });
    // 정글 포켓은 사용자가 한국 미출시로 확인했다. 출처의 한국 날짜를 다시 받아도 확정하지 않는다
    expect(all.get('30240')).toMatchObject({
      krDate: null,
      krEstimated: null,
      krUnreleased: true,
    });
    const loh = items('competitions.json').find((c) => c.id === 'loh12')!;
    // 스케줄은 날짜만 알려 준다. 코스·날씨는 일본 회차 기준이라 대회 조건은 예상으로 남는다
    expect(loh).toMatchObject({ status: 'estimated', endKr: '2026-12-13' });
    expect(loh.dates.krDate).toBe('2026-12-04');
  });
});
