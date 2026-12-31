import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { diffDays, expandIncome } from '@uma/domain/income';
import { EMPTY_PLAN, projectBalances } from '@uma/domain/future-plan';
import {
  INCOME_CATEGORIES,
  INCOME_CATEGORY_GROUP,
  INCOME_GROUPS,
  type Competition,
  type FutureBannersFile,
  type FutureEventsFile,
  type FutureIncomeFile,
  type GachaRulesFile,
  type KrJpOffsetModel,
} from '@uma/schema/data';
import {
  collectBackup,
  createMemoryBackend,
  createStorage,
  defineStore,
  restoreBackup,
  storeBackupSlice,
} from '@uma/storage';
import {
  buildPlanView,
  buildScenarios,
  dateResolver,
  incomeState,
  incomeWithOverrides,
  bannerOdds,
  eventReward,
  incomeBefore,
  planBanners,
  pickupTitle,
  railMarkers,
  negativeRuns,
  originalBanner,
  originalIncome,
  bannerEvents,
  activeOrUpcoming,
  PICKUP_EVENT_PREFIX,
  togglePackage,
  expectedJewels,
  goalTargetFor,
  type FutureData,
} from './model.ts';
import {
  futureOverridesStore,
  futurePlanStore,
  DEFAULT_PLAN,
  FuturePlanSchema,
  OverrideSchema,
  type FutureOverride,
  FuturePlanV1Schema,
  stableBannerId,
  migratePlanV1,
  type FuturePlan,
  type FuturePlanV1,
} from './store.ts';
import { csvCell, planCsv } from './csv.ts';
import { monthRail } from './month-rail.ts';
import { changedFields, editBannerId, editIncomeId, overrideRows } from './overrides.ts';
import { GROUP_LABEL, fmtDate, m } from './messages.ts';
import { makeKrCalibration } from '@uma/domain/kr-release';
import { addDays } from '@uma/data/server-date';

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
/** 시트 계산기 탭 입력을 옛 저장 형식(v1, 전역 구매 여부)으로 만들고 v2로 옮긴다 */
const sheetPlanV1: FuturePlanV1 = {
  base: calc.base,
  holdings: calc.holdings,
  ranks: calc.income.ranks,
  pass: calc.income.pass,
  purchases: calc.income.purchases,
  monthlyShop: calc.income.monthlyShop,
  expectedMode: 'simple',
  simpleExpected: calc.expectedJewels,
  plans: Object.fromEntries(
    calc.blocks.map((b: { bannerId: string; plan: object }) => [
      b.bannerId,
      { ...b.plan, jewelsOverride: null, targetLimitBreak: 4 },
    ]),
  ),
  horizon: '2027-11-30',
};
const sheetPlan: FuturePlan = migratePlanV1(sheetPlanV1);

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
  const base = {
    kind: 'champions-meeting' as const,
    dates: { krDate: null, krEstimated: '2027-07-11', jpDate: null },
  };
  it('경기장·거리·마장으로 코스를 찾으면 레이스 목표', () => {
    expect(
      goalTargetFor(
        { ...base, course: { trackName: '교토', distance: 2200, ground: 'turf' } },
        courses,
      ),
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
      goalTargetFor(
        { ...base, course: { trackName: '교토', distance: 1800, ground: 'dirt' } },
        courses,
      ),
    ).toMatchObject({
      kind: 'custom',
      ground: 2,
      distance: 1800,
      trackId: 10008,
    });
    expect(goalTargetFor({ ...base, course: null }, courses)).toBeNull();
  });
  it('목표의 대회 목록에 있으면 날씨·계절까지 든 그 대회로 보낸다', () => {
    const { items } = read<{ items: Competition[] }>('competitions.json');
    const event = (kind: string, start: string) =>
      data.events.items.find((e) => e.kind === kind && e.dates.krEstimated === start)!;
    expect(goalTargetFor(event('champions-meeting', '2027-01-11'), courses, items)).toEqual({
      kind: 'competition',
      competitionId: 'cm40',
    });
    expect(goalTargetFor(event('champions-meeting', '2027-07-11'), courses, items)).toMatchObject({
      kind: 'custom',
    });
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

describe('패키지 구매 일정(FUT-01)', () => {
  const plain: FuturePlan = { ...sheetPlan, purchases: [] };
  const view0 = buildPlanView(data, plain, [], '2026-12-10');
  // 진행 중 픽업은 시작 시점 보유에 수입이 없으니 다음 픽업으로 본다
  const first = view0.projections.find((p) => p.daysUntil < 0)!;

  it('픽업 전에 산 데일리 쥬얼팩 쥬얼이 그 픽업 시작 시점 보유에 들어간다', () => {
    const buy = '2026-12-11';
    const withPack = buildPlanView(
      data,
      {
        ...plain,
        purchases: [{ id: 'p', packageId: 'daily-jewel-pack', from: buy, to: null, count: 1 }],
      },
      [],
      '2026-12-10',
    );
    const days = (Date.parse(first.start) - Date.parse(buy)) / 86_400_000 + 1;
    const p = withPack.projections.find((x) => x.bannerId === first.bannerId)!;
    expect(p.available.jewels - first.available.jewels).toBe(550 + (days - 1) * 50);
  });

  it('1~3월 패스 프리미엄, 4월부터 일반: 패스 보상만 기간대로 달라진다', () => {
    const premium = {
      id: 'p',
      packageId: 'training-pass-premium',
      from: '2027-01-01',
      to: '2027-03-31',
      count: null,
    };
    const v = buildPlanView(data, { ...plain, purchases: [premium] }, [], '2026-12-10');
    const pass = (vv: typeof v) => vv.entries.filter((e) => e.category === 'training-pass');
    const diff = pass(v).map((e, i) => e.reward.jewels - pass(view0)[i]!.reward.jewels);
    const premiumDays = pass(v).filter(
      (e) => e.date >= '2027-01-01' && e.date <= '2027-03-31',
    ).length;
    expect(diff.filter((d) => d > 0)).toHaveLength(premiumDays);
    expect(premiumDays).toBeGreaterThan(0);
  });

  it('시나리오: 패스·쥬얼팩을 계획 전체에서 켜고 끈다', () => {
    expect(togglePackage([], 'medal-shop')).toEqual([
      { id: 'scenario-medal-shop', packageId: 'medal-shop', from: null, to: null, count: null },
    ]);
    expect(
      togglePackage(sheetPlan.purchases, 'training-pass-premium').some(
        (e) => e.packageId === 'training-pass-premium',
      ),
    ).toBe(false);
  });
});

describe('이벤트 보상·픽업 사이 수입(FUT-03b·04)', () => {
  const view = buildPlanView(data, sheetPlan, [], '2026-12-10');
  const find = (kind: string) =>
    data.events.items.find((e) => e.kind === kind && e.incomeIds.length > 0)!;

  it('랭크 보상(챔피언스 미팅)은 지금 랭크로 계산하고 랭크 기준 표시', () => {
    const cm = find('champions-meeting');
    const a = eventReward(cm, '2027-01-01', data, sheetPlan, '2026-12-10');
    expect(a.rankBased).toBe(true);
    expect(a.reward!.jewels).toBeGreaterThan(0);
    const lower = eventReward(
      cm,
      '2027-01-01',
      data,
      {
        ...sheetPlan,
        ranks: { ...sheetPlan.ranks, cm: '【오픈】 B결 3위' },
      },
      '2026-12-10',
    );
    expect(lower.reward!.jewels).toBeLessThan(a.reward!.jewels);
  });

  it('고정 보상(스토리 이벤트)은 쥬얼·티켓·조각 모두', () => {
    const ev = eventReward(find('story-event'), '2027-01-01', data, sheetPlan, '2026-12-10');
    expect(ev.rankBased).toBe(false);
    expect(ev.reward).toMatchObject({ jewels: expect.any(Number), shards: expect.any(Number) });
    expect(ev.reward!.charTickets + ev.reward!.supportTickets + ev.reward!.shards).toBeGreaterThan(
      0,
    );
  });

  it('보상 데이터가 없는 이벤트는 미확인(null)', () => {
    const none = data.events.items.find((e) => e.incomeIds.length === 0)!;
    expect(eventReward(none, '2027-01-01', data, sheetPlan, '2026-12-10')).toEqual({
      reward: null,
      rankBased: false,
    });
  });

  it('픽업 사이 수입: 매일 수입 합계 + 항목 = 그 구간 수입', () => {
    for (const p of view.projections.slice(0, 5)) {
      const b = incomeBefore(view, p.bannerId)!;
      const sum = b.items.reduce(
        (s, e) => ({
          jewels: s.jewels + e.reward.jewels,
          charTickets: s.charTickets + e.reward.charTickets,
          supportTickets: s.supportTickets + e.reward.supportTickets,
          shards: s.shards + e.reward.shards,
        }),
        b.daily,
      );
      expect(sum).toEqual(p.income);
    }
  });
});

describe('저장 형식 v1 → v2, 백업 왕복(FUT-08)', () => {
  const v1Store = defineStore<FuturePlanV1>({
    name: 'future.plan',
    version: 1,
    schema: FuturePlanV1Schema,
    defaults: () => sheetPlanV1,
  });

  it('v1 저장값 일부가 형식에 안 맞아도 맞는 필드는 살리고 기능은 뜬다(리뷰 사소)', () => {
    const broken = {
      ...sheetPlanV1,
      holdings: { jewels: 'x' },
      purchases: { dailyPack: 'yes' },
      expectedMode: 'calc',
    };
    const out = migratePlanV1(broken);
    expect(out.holdings).toEqual(DEFAULT_PLAN.holdings);
    expect(out.purchases).toEqual([]);
    expect(out.expectedMode).toBe('calc');
    expect(out.ranks).toEqual(sheetPlanV1.ranks);
    expect(migratePlanV1(null)).toEqual(DEFAULT_PLAN);
  });

  it('옛 앱(v1)이 저장한 계획을 새 앱이 읽으면 구매 일정으로 옮겨진다', async () => {
    const backend = createMemoryBackend();
    const oldApp = createStorage(backend);
    await oldApp.register([v1Store]);
    await oldApp.single(v1Store).set(sheetPlanV1);
    const newApp = createStorage(backend);
    await newApp.register([futurePlanStore]);
    const got = await newApp.single(futurePlanStore).get();
    expect(got.purchases.map((e) => [e.packageId, e.from, e.to])).toEqual([
      ['daily-jewel-pack', '2025-08-08', null],
      ['training-pass-premium', null, null],
      ['select-ticket', null, null],
      ['medal-shop', null, null],
    ]);
    expect(got.holdings).toEqual(sheetPlanV1.holdings);
    expect(Object.keys(got.plans)).toHaveLength(calc.blocks.length);
    // 옮긴 뒤 계산도 시트와 같다
    const v = buildPlanView(data, got, [], '2026-12-10');
    for (const b of calc.blocks)
      expect(v.projections.find((x) => x.bannerId === b.bannerId)?.after).toEqual(b.expected.after);
  });

  it('백업 내보내기 → 다른 저장소로 가져오기: 계획·구매 일정·오버라이드 그대로', async () => {
    const plan: FuturePlan = {
      ...sheetPlan,
      purchases: [
        {
          id: 'a',
          packageId: 'training-pass-premium',
          from: '2027-01-01',
          to: '2027-03-31',
          count: null,
        },
        { id: 'b', packageId: 'daily-jewel-pack', from: '2027-02-15', to: null, count: 1 },
      ],
    };
    const src = createStorage(createMemoryBackend());
    await src.register([futurePlanStore, futureOverridesStore]);
    await src.single(futurePlanStore).set(plan);
    await src.keyed(futureOverridesStore).put('h', { id: 'h', kind: 'hide', target: 'x' });
    const slice = (st: typeof src) =>
      storeBackupSlice(st, {
        id: 'future',
        title: '미래시',
        stores: [futurePlanStore, futureOverridesStore],
      });
    const backup = await collectBackup([slice(src)]);
    const dst = createStorage(createMemoryBackend());
    await dst.register([futurePlanStore, futureOverridesStore]);
    // ZIP에 쓰는 것처럼 JSON으로 직렬화했다가 되읽는다(payloads는 slice id → 내용 Map)
    const wire = JSON.parse(
      JSON.stringify({ manifest: backup.manifest, payloads: [...backup.payloads] }),
    ) as { manifest: typeof backup.manifest; payloads: [string, never][] };
    const report = await restoreBackup([slice(dst)], {
      manifest: wire.manifest,
      payloads: new Map(wire.payloads),
    });
    expect(report.restored).toContain('future');
    expect(await dst.single(futurePlanStore).get()).toEqual(plan);
    expect(await dst.keyed(futureOverridesStore).list()).toEqual([
      { id: 'h', value: { id: 'h', kind: 'hide', target: 'x' } },
    ]);
  });
});

describe('T18 재점검 후속(F1·F2)', () => {
  it('F1: 시작일이 빈 쥬얼팩도 계획 화면과 기간 수입 탭의 지급일·합계가 같다', () => {
    const plan: FuturePlan = {
      ...sheetPlan,
      purchases: [{ id: 'p', packageId: 'daily-jewel-pack', from: null, to: null, count: null }],
    };
    const view = buildPlanView(data, plan, [], '2026-12-10');
    const pack = (es: typeof view.entries, from: string, to: string) =>
      es.filter((e) => e.category === 'daily-jewel-pack' && e.date > from && e.date <= to);
    // 기간 수입 탭처럼 다른 구간으로 다시 계산
    const from = '2027-02-02';
    const to = '2027-04-30';
    const tab = expandIncome(
      incomeWithOverrides(data, []),
      incomeState(plan, view.base),
      { from, to },
      dateResolver(data),
    );
    expect(pack(tab, from, to)).toEqual(pack(view.entries, from, to));
    // 첫 구매일은 기준일 다음 날로 고정
    expect(pack(view.entries, '2026-12-10', '2026-12-11')[0]).toMatchObject({
      date: '2026-12-11',
      reward: { jewels: 550 },
    });
  });

  it('F2: 이벤트 보상도 구매 조건을 본다(선택권을 산 기간에만)', () => {
    const item = data.income.items.find((i) => i.condition === 'selectTicket')!;
    const ev = { ...data.events.items[0]!, incomeIds: [item.id] };
    const on: FuturePlan = {
      ...sheetPlan,
      purchases: [{ id: 's', packageId: 'select-ticket', from: null, to: null, count: null }],
    };
    const off: FuturePlan = { ...sheetPlan, purchases: [] };
    expect(eventReward(ev, '2027-01-01', data, on, '2026-12-10').reward!.jewels).toBeGreaterThan(0);
    expect(eventReward(ev, '2027-01-01', data, off, '2026-12-10').reward).toEqual({
      jewels: 0,
      charTickets: 0,
      supportTickets: 0,
      shards: 0,
    });
  });
});

describe('수입원 분류·픽업 대상(FUT-02·03)', () => {
  it('모든 수입원이 분류를 갖고, PVP는 대전 콘텐츠 4종이다', () => {
    for (const c of INCOME_CATEGORIES) expect(INCOME_GROUPS).toContain(INCOME_CATEGORY_GROUP[c]);
    for (const g of INCOME_GROUPS) expect(GROUP_LABEL[g]).toBeTruthy();
    expect(INCOME_CATEGORIES.filter((c) => INCOME_CATEGORY_GROUP[c] === 'pvp').sort()).toEqual(
      ['champions-meeting', 'league-of-heroes', 'monthly-match', 'team-race'].sort(),
    );
  });

  it('보상표에도 분류가 붙는다(대전 보상표 = PVP)', () => {
    const pvp = data.income.tables.filter((t) => t.group === 'pvp').map((t) => t.id);
    expect(pvp).toEqual(expect.arrayContaining(['cm', 'loh', 'team-race']));
    expect(data.income.tables.find((t) => t.id === 'circle')!.group).toBe('routine');
  });

  it('픽업에 대상 카드와 메모가 따라온다(사용자 픽업 메모 포함)', () => {
    const resolve = dateResolver(data);
    const src = data.banners.items.find((b) => b.targets.cards.length > 0)!;
    const withNote: FutureData = {
      ...data,
      banners: {
        ...data.banners,
        items: data.banners.items.map((b) => (b.id === src.id ? { ...b, note: '복각' } : b)),
      },
    };
    const list = planBanners(
      withNote,
      [
        {
          id: 'user-banner-1',
          kind: 'banner',
          name: '내 픽업',
          start: '2027-01-01',
          end: null,
          bannerKind: 'chara',
          freePulls: 0,
          note: '메모',
        },
      ],
      resolve,
    );
    const b = list.find((x) => x.id === src.id)!;
    expect(b.targets!.cards).toEqual(src.targets.cards);
    expect(b.note).toBe('복각');
    expect(list.find((x) => x.id === 'user-banner-1')!.note).toBe('메모');
  });
});

describe('계획대로 뽑을 때 확률', () => {
  const rules = data.gachaRules;
  const b = {
    id: 'x',
    name: 'x',
    start: '2027-01-10',
    end: null,
    estimated: false,
    freePulls: 0,
    kind: 'support' as const,
  };
  const R = (jewels: number, shards = 0) => ({
    jewels,
    charTickets: 0,
    supportTickets: 0,
    shards,
  });
  const options = {
    expectedJewels: { chara: 19500, support: 45000 },
    pullCost: rules.pullCost,
    shardsPerStone: rules.shardsPerStone,
  };
  const odds = (pulls: number, over: Partial<typeof EMPTY_PLAN>, shards = 0) => {
    const jewels = pulls * rules.pullCost;
    const plan = {
      ...EMPTY_PLAN,
      pool: 'support' as const,
      pull: true,
      jewelsOverride: jewels,
      ...over,
    };
    const [p] = projectBalances('2027-01-09', R(jewels, shards), [b], { x: plan }, [], options);
    return bannerOdds(b, plan, p!, rules, options)[0]!;
  };
  const text = (o: ReturnType<typeof odds>) => m.plan.odds(o.one, o.target, o.copies);

  it('가진 서포트에 한 장이 더 필요하면 그 한 장의 확률이다(D300)', () => {
    const none = odds(0, { ownedLimitBreak: 3 });
    expect(none).toMatchObject({ copies: 1, one: 0, target: 0 });
    expect(text(none)).toBe(`확보 ${m.pct(0)}`);
    const some = odds(50, { ownedLimitBreak: 3 });
    expect(some.one).toBeCloseTo(1 - 0.9925 ** 50, 6);
    expect(some.one).toBe(some.target);
    // 여러 장이 더 필요해도 '1장'은 더 뽑을 한 장이다
    expect(odds(0, { ownedLimitBreak: 1 })).toMatchObject({ copies: 3, one: 0, target: 0 });
    // 더 필요 없으면 100%, 없는 카드는 돌파석이 남아도 한 장을 뽑아야 한다
    expect(odds(0, { ownedLimitBreak: 4 })).toMatchObject({ copies: 0, one: 1, target: 1 });
    expect(odds(0, { useStones: 5 }, 100)).toMatchObject({ copies: 1, one: 0, target: 0 });
  });

  it('돌파석은 시작 시점에 가진 조각만큼만 쓴다(D303)', () => {
    expect(odds(200, { useStones: 3 }, 0).copies).toBe(5);
    expect(odds(200, { useStones: 3 }, 39).copies).toBe(4);
    expect(odds(200, { useStones: 3 }, 60).copies).toBe(2);
    expect(odds(200, { useStones: 3 }, -20).copies).toBe(5);
    expect(odds(200, { useStones: 3 }, 0).target).toBeLessThan(0.1);
  });
});

describe('한국 서버 일정 보정(DOM-08)', () => {
  /** 마지막 기준점 뒤의 예상 픽업을 days만큼 옮기는 보정 */
  const shifted = (days: number) => {
    const jp = addDays(data.offset.anchors.at(-1)!.jpDate, 30);
    const kr = addDays(makeKrCalibration(data.offset, []).base(jp), days);
    return dateResolver(data, makeKrCalibration(data.offset, [{ jpDate: jp, krDate: kr }]));
  };
  const target = data.banners.items.find(
    (b) =>
      !b.dates.krDate &&
      b.endKr &&
      b.dates.jpDate &&
      b.dates.jpDate > addDays(data.offset.anchors.at(-1)!.jpDate, 30),
  )!;
  const start = target.dates.krEstimated!;
  const length = diffDays(target.endKr!, start);
  const edit = (over: { start?: string; end?: string | null }) => [
    { id: editBannerId(target.id), kind: 'editBanner' as const, target: target.id, ...over },
  ];
  const get = (days: number, overrides: FutureOverride[] = []) =>
    planBanners(data, overrides, shifted(days)).find((b) => b.id === target.id)!;

  it('예상 픽업은 기간을 유지한 채 옮긴다(D301)', () => {
    for (const days of [40, -40]) {
      const b = get(days);
      expect(b.start).toBe(addDays(start, days));
      expect(diffDays(b.end!, b.start)).toBe(length);
    }
  });

  it('확정된 픽업과 일본 날짜가 없는 픽업은 옮기지 않는다(D301)', () => {
    const fixed = [
      { ...target, dates: { ...target.dates, krDate: start } },
      { ...target, dates: { ...target.dates, jpDate: null } },
    ];
    for (const item of fixed) {
      const only = { ...data, banners: { ...data.banners, items: [item] } };
      expect(planBanners(only, [], shifted(40))[0]).toMatchObject({ start, end: target.endKr });
    }
  });

  it('사용자가 고친 시작·종료일은 그대로 둔다(D301)', () => {
    const own = { start: '2028-01-05', end: '2028-01-09' };
    expect(get(40, edit(own))).toMatchObject(own);
    expect(get(40, edit({ end: '2028-03-01' })).end).toBe('2028-03-01');
    expect(get(40, edit({ end: null })).end).toBeNull();
    // 종료일만 고쳤는데 보정된 시작일이 그보다 늦으면 시작일로 맞춘다(D324). 여전히 예상이다
    expect(get(40, edit({ end: target.endKr }))).toMatchObject({
      start: addDays(start, 40),
      end: addDays(start, 40),
      estimated: true,
    });
    // 시작일만 고친 예전 기록: 보정이 어느 쪽이든 데이터의 종료일 그대로
    for (const days of [40, -40])
      expect(get(days, edit({ start }))).toMatchObject({ start, end: target.endKr });
  });

  it('보정을 넘기면 일본 날짜가 있는 항목의 예상일이 보정만큼 옮겨지고, 확정·일본 날짜 없는 항목은 그대로', () => {
    // 기본 모델보다 10일 빠른 쌍
    const base = makeKrCalibration(data.offset, []).base;
    // 보정은 모델의 마지막 기준점보다 뒤여야 그 뒤 날짜에 이어진다(데이터를 새로 받으면 기준점이 늘어난다)
    const jp = addDays(data.offset.anchors.at(-1)!.jpDate, 30);
    const after = addDays(jp, 30);
    const kr = addDays(base(jp), -10);
    const cal = makeKrCalibration(data.offset, [{ jpDate: jp, krDate: kr }]);
    const plain = dateResolver(data, null);
    const calibrated = dateResolver(data, cal);
    const later = { krDate: null, krEstimated: null, jpDate: after };
    expect(calibrated(later)).toEqual({ date: addDays(plain(later).date!, -10), estimated: true });
    const sheet = { krDate: null, krEstimated: '2026-12-25', jpDate: after };
    expect(calibrated(sheet).date).toBe('2026-12-15');
    const noJp = { krDate: null, krEstimated: '2026-12-25', jpDate: null };
    expect(calibrated(noJp)).toEqual(plain(noJp));
    const confirmed = { krDate: '2026-11-10', krEstimated: null, jpDate: '2025-07-22' };
    expect(calibrated(confirmed)).toEqual({ date: '2026-11-10', estimated: false });
  });
});

describe('진행 중 픽업·일정의 픽업 행(APK 108 확인)', () => {
  const anniv = 'b-40c7c1';

  it('오늘 시작·진행 중 픽업도 가챠 계획에 남는다', () => {
    const b = (start: string, end: string | null) => ({
      id: 'x',
      name: 'x',
      start,
      end,
      estimated: false,
      freePulls: 0,
      kind: 'chara' as const,
    });
    expect(activeOrUpcoming(b('2026-12-13', '2027-01-08'), '2026-12-13')).toBe(true);
    expect(activeOrUpcoming(b('2026-12-03', '2026-12-13'), '2026-12-13')).toBe(true);
    expect(activeOrUpcoming(b('2026-12-03', '2026-12-12'), '2026-12-13')).toBe(false);
    expect(activeOrUpcoming(b('2026-12-03', null), '2026-12-13')).toBe(false);
    const on13 = buildPlanView(data, { ...sheetPlan, base: null }, [], '2026-12-13');
    expect(on13.upcoming[0]!.id).toBe('b-b61eda');
    expect(on13.upcoming.map((b) => b.id)).toContain(anniv);
    const after = buildPlanView(data, { ...sheetPlan, base: null }, [], '2026-12-20');
    expect(after.upcoming.map((b) => b.id)).toContain(anniv);
    expect(after.projections.find((p) => p.bannerId === anniv)!.daysUntil).toBe(7);
  });

  it('일정 탭 픽업 행: 시트·한국 공지 픽업은 들어가고 일본 공지로 만든 픽업은 빠진다', () => {
    const view = buildPlanView(data, sheetPlan, [], '2026-12-13');
    const ev = bannerEvents(data, view.banners);
    const ids = new Set(ev.map((e) => e.id));
    expect(ids.has(`${PICKUP_EVENT_PREFIX}${anniv}`)).toBe(true);
    const fromJp = data.banners.items.filter((b) =>
      b.sources.some((s) => s.url?.includes('umamusume.jp')),
    );
    for (const b of fromJp) expect(ids.has(`${PICKUP_EVENT_PREFIX}${b.id}`)).toBe(false);
    const a = ev.find((e) => e.id === `${PICKUP_EVENT_PREFIX}${anniv}`)!;
    expect(a).toMatchObject({ kind: 'gacha', dates: { krDate: '2026-12-13', krEstimated: null } });
    expect(a.durationDays).toBe(26);
  });
});

describe('데이터 항목 고치기·되돌리기(FUT-02·03)', () => {
  const item = data.income.items.find((i) => i.id === 'scenario-login-2025-08-24-94ca60')!;
  const bannerId = 'b-40c7c1';
  const R = (jewels: number) => ({ jewels, charTickets: 0, supportTickets: 0, shards: 0 });

  it('수입 항목: 날짜·보상을 고치면 확정일·고정 보상이 된다', () => {
    const edited = incomeWithOverrides(data, [
      {
        id: editIncomeId(item.id),
        kind: 'editIncome',
        target: item.id,
        date: '2026-12-20',
        reward: R(1234),
      },
    ]).items.find((i) => i.id === item.id)!;
    expect(edited.dates).toEqual({
      krDate: '2026-12-20',
      krEstimated: null,
      jpDate: item.dates.jpDate,
    });
    expect(edited.reward).toEqual({ kind: 'fixed', value: R(1234) });
    // 기간 수입에 고친 날짜로 들어간다
    const out = expandIncome(
      incomeWithOverrides(data, [
        { id: 'e', kind: 'editIncome', target: item.id, date: '2026-12-20', reward: R(1234) },
      ]),
      incomeState(sheetPlan, '2026-12-13'),
      { from: '2026-12-19', to: '2026-12-20' },
      dateResolver(data, null),
    ).filter((e) => e.sourceId === item.id);
    expect(out).toHaveLength(1);
    expect(out[0]!.reward.jewels).toBe(1234);
  });

  it('픽업: 기간·무료 연차·메모를 고친다(시작일을 고치면 예상 아님)', () => {
    const list = planBanners(
      data,
      [
        {
          id: editBannerId(bannerId),
          kind: 'editBanner',
          target: bannerId,
          start: '2026-12-14',
          end: '2027-01-10',
          freePulls: 50,
          note: '연장',
        },
      ],
      dateResolver(data, null),
    );
    expect(list.find((b) => b.id === bannerId)).toMatchObject({
      start: '2026-12-14',
      end: '2027-01-10',
      estimated: false,
      freePulls: 50,
      note: '연장',
    });
  });

  it('내가 바꾼 항목 목록: 고침·숨김·추가 순, 사라진 대상은 id로', () => {
    const rows = overrideRows(data, [
      { id: 'u1', kind: 'income', name: '가', date: '2026-12-20', reward: R(1) },
      { id: 'h1', kind: 'hide', target: 'gone-id' },
      { id: editBannerId(bannerId), kind: 'editBanner', target: bannerId, freePulls: 1 },
    ]);
    expect(rows.map((r) => [r.kind, r.name])).toEqual([
      ['edited', '스틸인러브+쓰굴비,근배겨'],
      ['hidden', 'gone-id'],
      ['added', '가'],
    ]);
  });
});

describe('고치기는 바꾼 필드만 저장(리뷰 #139)', () => {
  const R = (jewels: number) => ({ jewels, charTickets: 0, supportTickets: 0, shards: 0 });
  const resolve = dateResolver(data, null);

  it('changedFields: 같은 값은 빼고 달라진 필드만', () => {
    expect(
      changedFields(
        { start: '2026-12-18', end: null, freePulls: 0, note: '' },
        { start: '2026-12-18', end: null, freePulls: 0, note: '복각' },
      ),
    ).toEqual({ note: '복각' });
    expect(changedFields({ reward: R(1) }, { reward: R(1) })).toEqual({});
    expect(changedFields({ reward: R(1) }, { reward: R(2) })).toEqual({ reward: R(2) });
  });

  it('예상일 픽업에 메모만 고치면 예상 그대로(시작일은 데이터·보정을 따른다)', () => {
    const b = data.banners.items.find((x) => x.dates.krEstimated && !x.dates.krDate)!;
    const orig = originalBanner(data, [], resolve, b.id)!;
    expect(orig.estimated).toBe(true);
    const patch = changedFields(
      { start: orig.start, end: orig.end, freePulls: orig.freePulls, note: orig.note ?? '' },
      { start: orig.start, end: orig.end, freePulls: orig.freePulls, note: '메모' },
    );
    expect(patch).toEqual({ note: '메모' });
    const edits = [{ id: editBannerId(b.id), kind: 'editBanner' as const, target: b.id, ...patch }];
    const after = planBanners(data, edits, resolve).find((x) => x.id === b.id)!;
    expect(after).toMatchObject({ start: orig.start, estimated: true, note: '메모' });
    // 고친 뒤에도 원래 값은 고치기 전 데이터 값
    expect(originalBanner(data, edits, resolve, b.id)!.note).toBe(orig.note);
  });

  it('예상일 수입 항목의 보상만 고치면 날짜는 예상 그대로', () => {
    const item = data.income.items.find(
      (i) => i.dates.krEstimated && !i.dates.krDate && i.reward.kind === 'fixed',
    )!;
    const orig = originalIncome(data, [], sheetPlan, '2026-12-13', item.id, resolve)!;
    const patch = changedFields(orig, { date: orig.date, reward: R(77) });
    expect(patch).toEqual({ reward: R(77) });
    const edited = incomeWithOverrides(data, [
      { id: editIncomeId(item.id), kind: 'editIncome', target: item.id, ...patch },
    ]).items.find((i) => i.id === item.id)!;
    expect(edited.dates).toEqual(item.dates);
    expect(edited.reward).toEqual({ kind: 'fixed', value: R(77) });
  });
});

describe("시나리오 '뽑지 않기'·'건너뛰기'는 그 픽업 지출을 모두 비운다(리뷰 보통 18)", () => {
  it('티켓 10·돌파석 2·직접 지정 30,000인 픽업', () => {
    const base = buildPlanView(data, sheetPlan, [], '2026-12-10');
    const target = base.upcoming.find((b) => base.plans[b.id]?.pull)!;
    const plan: FuturePlan = {
      ...sheetPlan,
      plans: {
        ...sheetPlan.plans,
        [target.id]: {
          ...base.plans[target.id]!,
          useCharTickets: 10,
          useStones: 2,
          jewelsOverride: 30000,
        },
      },
    };
    const s = buildScenarios(data, plan, [], '2026-12-10', m.scenarios);
    const cur = s.find((x) => x.id === 'current')!;
    const rules = data.gachaRules;
    for (const id of ['noPull', `skip:${target.id}`]) {
      const v = s.find((x) => x.id === id)!;
      expect(v.final.charTickets).toBeGreaterThanOrEqual(cur.final.charTickets + 10);
      expect(v.final.shards).toBeGreaterThanOrEqual(cur.final.shards + 2 * rules.shardsPerStone);
      expect(v.final.jewels).toBeGreaterThanOrEqual(cur.final.jewels + 30000);
    }
  });
});

describe('일정 보상에 수입 고치기·숨김 반영(리뷰 사소)', () => {
  it('고친 보상이 보이고, 연결 항목을 모두 숨기면 0', () => {
    const ev = data.events.items.find((e) => e.id === 'kr-anniv-4-5-2')!;
    const id = ev.incomeIds[0]!;
    const R = (jewels: number) => ({ jewels, charTickets: 0, supportTickets: 0, shards: 0 });
    const before = eventReward(ev, '2026-12-13', data, sheetPlan, '2026-12-13').reward!;
    const edited = {
      income: incomeWithOverrides(data, [
        { id: editIncomeId(id), kind: 'editIncome', target: id, reward: R(0) },
      ]),
    };
    const after = eventReward(ev, '2026-12-13', edited, sheetPlan, '2026-12-13').reward!;
    expect(after.jewels).toBeLessThan(before.jewels);
    const hiddenAll = {
      income: incomeWithOverrides(
        data,
        ev.incomeIds.map((t, i) => ({ id: `h${i}`, kind: 'hide' as const, target: t })),
      ),
    };
    expect(eventReward(ev, '2026-12-13', hiddenAll, sheetPlan, '2026-12-13').reward).toEqual(R(0));
  });

  it('내가 추가한 픽업을 숨기면 목록에서 빠지고 되돌릴 수 있다', () => {
    const own = {
      id: 'user-banner-x',
      kind: 'banner' as const,
      name: '내 픽업',
      start: '2027-01-01',
      end: null,
      bannerKind: 'chara' as const,
      freePulls: 0,
    };
    const hide = { id: 'h1', kind: 'hide' as const, target: own.id };
    const resolve = dateResolver(data, null);
    expect(planBanners(data, [own], resolve).some((b) => b.id === own.id)).toBe(true);
    expect(planBanners(data, [own, hide], resolve).some((b) => b.id === own.id)).toBe(false);
    expect(overrideRows(data, [own, hide]).map((r) => [r.kind, r.name])).toEqual([
      ['hidden', '내 픽업'],
      ['added', '내 픽업'],
    ]);
  });
});

describe('픽업 id에서 날짜 빼기(리뷰 보통 5)', () => {
  it('데이터 픽업 id에 날짜가 없고 겹치지 않는다', () => {
    const ids = data.banners.items.map((b) => b.id);
    expect(ids.filter((id) => /^b-\d{4}-/.test(id))).toEqual([]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('옛 id로 저장된 계획·숨김·고치기가 새 id로 옮겨진다', async () => {
    expect(stableBannerId('b-2026-12-13-40c7c1')).toBe('b-40c7c1');
    expect(stableBannerId('scenario-login-2025-08-24-94ca60')).toBe(
      'scenario-login-2025-08-24-94ca60',
    );
    const v2Plan = defineStore<FuturePlan>({
      name: 'future.plan',
      version: 2,
      schema: FuturePlanSchema,
      defaults: () => DEFAULT_PLAN,
      migrations: { 2: (v) => v },
    });
    const v1Over = defineStore<FutureOverride>({
      name: 'future.overrides',
      kind: 'keyed',
      version: 1,
      schema: OverrideSchema,
    });
    const backend = createMemoryBackend();
    const old = createStorage(backend);
    await old.register([v2Plan, v1Over]);
    const bp = { ...EMPTY_PLAN, pull: true, useCharTickets: 3 };
    await old.single(v2Plan).set({ ...DEFAULT_PLAN, plans: { 'b-2026-12-13-40c7c1': bp } });
    await old.keyed(v1Over).put('h1', { id: 'h1', kind: 'hide', target: 'b-2026-12-18-8d2240' });
    await old.keyed(v1Over).put('e1', {
      id: 'e1',
      kind: 'editBanner',
      target: 'b-2026-12-13-40c7c1',
      note: '메모',
    });
    const app = createStorage(backend);
    await app.register([futurePlanStore, futureOverridesStore]);
    expect((await app.single(futurePlanStore).get()).plans).toEqual({ 'b-40c7c1': bp });
    const rows = (await app.keyed(futureOverridesStore).list()).map((r) => r.value);
    expect(rows.map((o) => ('target' in o ? o.target : null)).sort()).toEqual([
      'b-40c7c1',
      'b-8d2240',
    ]);
    // 새 id로 픽업 목록에 적용된다
    const list = planBanners(data, rows, dateResolver(data, null));
    expect(list.some((b) => b.id === 'b-8d2240')).toBe(false);
    expect(list.find((b) => b.id === 'b-40c7c1')!.note).toBe('메모');
  });
});

describe('UI 점검(2026-12-16) #06·#23·#26', () => {
  const names = {
    card: (id: string) => ({ '109701': '스틸 인 러브' })[id],
    support: (id: string) => ({ '30264': '스테이 골드', '30265': '어드마이어 그루브' })[id],
  };

  it('#23 픽업 이름은 도감 정식 이름, 매핑이 없으면 시트 이름', () => {
    const view = buildPlanView(data, sheetPlan, [], '2026-12-13');
    const b = view.banners.find((x) => x.id === 'b-40c7c1')!;
    expect(pickupTitle(b, names)).toBe('스틸 인 러브, 어드마이어 그루브, 스테이 골드');
    expect(pickupTitle(b, null)).toBe(b.name);
    expect(pickupTitle({ ...b, targets: { cards: [], supports: [] } }, names)).toBe(b.name);
  });

  it('#06 레일: 1년 치 픽업을 모두 켜도 라벨은 겹치지 않게 최대 5개', () => {
    const base = buildPlanView(data, sheetPlan, [], '2026-12-13');
    const allOn: FuturePlan = {
      ...sheetPlan,
      plans: Object.fromEntries(
        base.upcoming.map((b) => [b.id, { ...base.plans[b.id]!, pull: true }]),
      ),
    };
    const view = buildPlanView(data, allOn, [], '2026-12-13');
    const marks = railMarkers(view, names);
    const labeled = marks.filter((x) => x.label);
    expect(labeled).toEqual(marks);
    expect(railMarkers(view, names, 2).length).toBeLessThanOrEqual(2);
    expect(labeled.length).toBeGreaterThan(1);
    expect(labeled.length).toBeLessThanOrEqual(5);
    const at = labeled.map((x) => x.at).sort((a, b) => a - b);
    const { length } = monthRail(view.base, view.horizon);
    for (let i = 1; i < at.length; i++)
      expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(length / 5);
    // 잔액이 모자라는 픽업은 먼저 라벨을 단다
    const short = view.projections.find((p) => p.after.jewels < 0);
    if (short) expect(marks.find((x) => x.bannerId === short.bannerId)!.label).not.toBe('');
  });

  it('달 끝에 시작하는 짧은 계획도 표지를 레일의 자리로 띄운다(D473)', () => {
    const base = '2026-12-31';
    const horizon = '2027-01-14';
    const upcoming = [2, 5, 8, 11].map((d) => ({
      id: `p${d}`,
      name: `픽업 ${d}`,
      start: addDays(base, d),
      end: null,
      estimated: false,
      freePulls: 0,
      kind: 'chara' as const,
    }));
    const plans = Object.fromEntries(
      upcoming.map((b) => [b.id, { ...EMPTY_PLAN, pull: true }] as const),
    );
    const rail = monthRail(base, horizon);
    const marks = railMarkers({ base, horizon, upcoming, projections: [], plans }, null);
    expect(marks[0]!.at).toBe(rail.at(upcoming[0]!.start));
    for (const [i, k] of marks.entries())
      if (i) expect(k.at - marks[i - 1]!.at).toBeGreaterThanOrEqual(rail.length / 5);
  });

  it('#06 레일: 아무것도 켜지 않으면 다음 픽업 하나만', () => {
    const view = buildPlanView(data, { ...sheetPlan, plans: {} }, [], '2026-12-13');
    const marks = railMarkers(view, names);
    expect(marks).toHaveLength(1);
    expect(marks[0]!.label).not.toBe('');
  });

  it('#06 잔액 부족은 이어지는 구간 하나로', () => {
    const v = (date: string, value: number) => ({ date, value });
    expect(
      negativeRuns([
        v('2026-12-13', 10),
        v('2026-12-14', -1),
        v('2026-12-15', -5),
        v('2026-12-16', 3),
        v('2026-12-17', -2),
      ]),
    ).toEqual([
      { from: '2026-12-14', to: '2026-12-15' },
      { from: '2026-12-17', to: '2026-12-17' },
    ]);
  });

  it('#26 날짜 표기 하나: 같은 해는 월·일, 다른 해는 두 자리 연도', () => {
    expect(fmtDate('2026-12-15', '2026-12-13')).toBe('12월 15일');
    expect(fmtDate('2027-01-08', '2026-12-13')).toBe('27년 1월 8일');
    expect(m.plan.ongoing('2027-01-08', '2026-12-13')).toBe('진행 중, 27년 1월 8일까지');
    expect(m.purchase.range('2026-12-20', null)).toBe('26년 12월 20일 ~ 계속');
  });
});
