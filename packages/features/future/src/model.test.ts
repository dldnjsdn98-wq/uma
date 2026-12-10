import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  FutureBannersFile,
  FutureEventsFile,
  FutureIncomeFile,
  GachaRulesFile,
  KrJpOffsetModel,
} from '@uma/schema/data';
import { createMemoryBackend, createStorage } from '@uma/storage';
import {
  buildPlanView,
  buildScenarios,
  bannerOdds,
  expectedJewels,
  goalTargetFor,
  type FutureData,
} from './model.ts';
import { DEFAULT_PLAN, futureOverridesStore, futurePlanStore, type FuturePlan } from './store.ts';
import { csvCell, planCsv } from './csv.ts';
import { m } from './messages.ts';

const GEN = path.resolve(__dirname, '../../../data/generated');
const read = <T>(f: string): T => JSON.parse(readFileSync(path.join(GEN, f), 'utf8')) as T;
const data: FutureData = {
  income: read<FutureIncomeFile>('future/income.json'),
  banners: read<FutureBannersFile>('future/banners.json'),
  events: read<FutureEventsFile>('future/events.json'),
  gachaRules: read<GachaRulesFile>('future/gacha-rules.json'),
  offset: read<KrJpOffsetModel>('kr-jp-offset.json'),
};
const fixture = JSON.parse(
  readFileSync(
    path.resolve(__dirname, '../../../../tools/build-data/test/fixtures/future-sheet.json'),
    'utf8',
  ),
);
const calc = fixture.calculator;

/** 시트 계산기 탭과 같은 입력 */
const sheetPlan: FuturePlan = {
  ...DEFAULT_PLAN,
  base: calc.base,
  holdings: calc.holdings,
  ...calc.income,
  simpleExpected: calc.expectedJewels,
  plans: Object.fromEntries(
    calc.blocks.map((b: { bannerId: string; plan: object }) => [
      b.bannerId,
      { ...b.plan, jewelsOverride: null, targetLimitBreak: 4 },
    ]),
  ),
  horizon: '2027-11-30',
};

describe('미래시 화면 계산(시트 입력)', () => {
  const view = buildPlanView(data, sheetPlan, [], '2026-12-10');

  it('계산기 탭의 픽업별 예상 보유와 같다', () => {
    for (const b of calc.blocks) {
      const p = view.projections.find((x) => x.bannerId === b.bannerId);
      expect(p?.after, b.start).toEqual(b.expected.after);
    }
  });

  it('부족 표시: 시트에서 음수인 티켓 잔액', () => {
    const first = view.projections.find((p) => p.bannerId === calc.blocks[0].bannerId)!;
    expect(first.shortfall).toEqual({ charTickets: 2, supportTickets: 2 });
  });

  it('픽업 확률: 계획대로 뽑으면 확률이 0~1', () => {
    const b = view.upcoming.find((x) => x.id === calc.blocks[0].bannerId)!;
    const p = view.projections.find((x) => x.bannerId === b.id)!;
    const odds = bannerOdds(b, view.plans[b.id]!, p, data.gachaRules, view.options);
    expect(odds.map((o) => o.pool)).toEqual(['chara', 'support']);
    for (const o of odds) {
      expect(o.one).toBeGreaterThan(0);
      expect(o.one).toBeLessThanOrEqual(1);
      expect(o.target).toBeLessThanOrEqual(o.one);
    }
  });

  it('사용자 픽업 추가·숨김', () => {
    const target = view.upcoming[1]!.id;
    const v = buildPlanView(
      data,
      sheetPlan,
      [
        { id: 'hide-1', kind: 'hide', target },
        {
          id: 'user-banner-1',
          kind: 'banner',
          name: '내 픽업',
          start: '2027-01-02',
          end: null,
          bannerKind: 'chara',
          freePulls: 0,
        },
      ],
      '2026-12-10',
    );
    expect(v.upcoming.some((b) => b.id === target)).toBe(false);
    expect(v.upcoming.some((b) => b.id === 'user-banner-1')).toBe(true);
  });

  it('계산 기대값 모드: 천장 포함 기대 쥬얼', () => {
    const e = expectedJewels({ ...sheetPlan, expectedMode: 'calc' }, data.gachaRules);
    expect(e.chara).toBe(104 * 150);
    expect(e.support).toBeGreaterThan(e.chara);
  });

  it('시나리오: 패스 미구매면 최종 잔액이 줄고, 뽑기를 빼면 늘어난다', () => {
    const s = buildScenarios(data, sheetPlan, [], '2026-12-10', m.scenarios);
    const cur = s.find((x) => x.id === 'current')!;
    expect(s.find((x) => x.id === 'pass')!.final.jewels).toBeLessThan(cur.final.jewels);
    expect(s.find((x) => x.id === 'noPull')!.final.jewels).toBeGreaterThan(cur.final.jewels);
    expect(s.filter((x) => x.id.startsWith('skip:')).length).toBeGreaterThan(0);
  });

  it('CSV: BOM, 헤더, 픽업 행', () => {
    const csv = planCsv(view.upcoming, view.projections, view.plans);
    expect(csv.startsWith('﻿픽업,시작')).toBe(true);
    expect(csv.trim().split('\r\n')).toHaveLength(view.projections.length + 1);
  });
});

describe('CSV 셀', () => {
  it('따옴표·쉼표·수식 주입', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(-200)).toBe('-200');
    expect(csvCell(null)).toBe('');
  });
});

describe('store', () => {
  it('기본값 저장·복원, 오버라이드', async () => {
    const backend = createMemoryBackend();
    const a = createStorage(backend);
    await a.register([futurePlanStore, futureOverridesStore]);
    await a.single(futurePlanStore).set(sheetPlan);
    await a.keyed(futureOverridesStore).put('h', { id: 'h', kind: 'hide', target: 'x' });
    const b = createStorage(backend);
    await b.register([futurePlanStore, futureOverridesStore]);
    expect((await b.single(futurePlanStore).get()).holdings).toEqual(calc.holdings);
    expect(await b.keyed(futureOverridesStore).list()).toHaveLength(1);
  });
});

describe('goalTargetFor(T06 goal.setActive)', () => {
  const courses = {
    schemaVersion: 1 as const,
    meta: { sources: [] },
    tracks: [{ trackId: '10008', name: '교토', nameJa: null }],
    items: [
      {
        courseKey: '10811',
        trackId: '10008',
        length: 2200,
        terrain: 1,
        turn: 1,
        inout: 2,
        distanceCategory: 3,
        file: 'courses/10811.json',
      },
    ],
  };
  it('경기장·거리·마장으로 코스를 찾으면 레이스 목표', () => {
    expect(
      goalTargetFor({ course: { trackName: '교토', distance: 2200, ground: 'turf' } }, courses),
    ).toEqual({
      kind: 'race',
      courseKey: '10811',
      season: 0,
      weather: 0,
      condition: 0,
    });
  });
  it('못 찾으면 직접 입력, 코스 정보가 없으면 null', () => {
    expect(
      goalTargetFor({ course: { trackName: '교토', distance: 1800, ground: 'dirt' } }, courses),
    ).toMatchObject({
      kind: 'custom',
      ground: 2,
      distance: 1800,
      trackId: 10008,
    });
    expect(goalTargetFor({ course: null }, courses)).toBeNull();
  });
});

describe('보유 돌파 자동 반영(T02 ownership)', () => {
  const view = buildPlanView(data, sheetPlan, [], '2026-12-10');
  const b = view.upcoming.find((x) => x.id === calc.blocks[0].bannerId)!;
  const p = view.projections.find((x) => x.bannerId === b.id)!;
  const sup = b.targets!.supports[0]!;
  const card = b.targets!.cards[0]!;
  const lookup = (lb: number | null | undefined, hasCard = false) => ({
    hasCard: (id: string) => hasCard && id === card,
    supportLB: (id: string) => (id === sup ? lb : undefined),
  });
  // 시트 계획의 한계돌파석(2개)이 섞이지 않게 0개로 본다
  const base = { ...view.plans[b.id]!, useStones: 0 };
  const odds = (plan = base, own?: ReturnType<typeof lookup>) =>
    bannerOdds(b, plan, p, data.gachaRules, view.options, undefined, own);
  const support = (o: ReturnType<typeof odds>) => o.find((x) => x.pool === 'support')!;
  const chara = (o: ReturnType<typeof odds>) => o.find((x) => x.pool === 'chara')!;

  it('대상 매핑: 첫 대상 카드·서포트', () => {
    expect(support(odds()).targetId).toBe(sup);
    expect(chara(odds()).targetId).toBe(card);
  });

  it('보유 목록의 돌파로 필요 장수가 준다', () => {
    const o = support(odds(undefined, lookup(2)));
    expect(o).toMatchObject({ ownedFrom: 'collection', ownedLimitBreak: 2, copies: 2 });
    expect(support(odds()).copies).toBe(5);
  });

  it('직접 입력이 우선', () => {
    const o = support(odds({ ...base, ownedLimitBreak: 4 }, lookup(1)));
    expect(o).toMatchObject({ ownedFrom: 'manual', ownedLimitBreak: 4, copies: 0, target: 1 });
  });

  it('돌파 미입력(null)은 보유로 치지 않고 표시만', () => {
    expect(support(odds(undefined, lookup(null)))).toMatchObject({
      ownedFrom: 'unknown',
      ownedLimitBreak: null,
      copies: 5,
    });
  });

  it('말 카드를 이미 가지면 확보 100%', () => {
    expect(chara(odds(undefined, lookup(undefined, true)))).toMatchObject({
      ownedFrom: 'collection',
      copies: 0,
      one: 1,
    });
  });
});
