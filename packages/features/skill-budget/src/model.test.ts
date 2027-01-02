import { describe, expect, it } from 'vitest';
import type { BudgetPlan, PurchaseRead } from '@uma/domain/budget';
import {
  addSkill,
  applyImport,
  chooseSkill,
  mergeReads,
  parseBackup,
  resetState,
  toBackupJson,
  type SkillInfo,
} from './model.ts';
import { m } from './messages.ts';
import { budgetStore, type BudgetState } from './store.ts';
import type { PointsState } from './sync-model.ts';
import { headline } from './view.ts';

const S: Record<string, SkillInfo> = {
  '10': { id: '10', name: '직선 가속', cost: 160, rarity: 1, inherited: false },
  '11': { id: '11', name: '금색 스킬', cost: 240, rarity: 2, inherited: false },
  '12': { id: '12', name: '계승 고유', cost: 200, rarity: 1, inherited: true },
  '13': { id: '13', name: '본체 고유', cost: null, rarity: 3, inherited: false },
};
const lookup = (id: string) => S[id];
const empty = (): BudgetState => budgetStore.defaults();
const read = (o: Partial<PurchaseRead>): PurchaseRead => ({
  skillId: '10',
  options: ['10'],
  name: '직선 가속',
  hintLv: 1,
  screenCost: 144,
  raw: '직선 가속 Lv1 144',
  line: 0,
  ...o,
});

describe('mergeReads', () => {
  it('새 행: 확인 전, 화면 비용을 총비용 후보로, 금색·계승은 필수', () => {
    const r = mergeReads(
      empty(),
      [read({}), read({ skillId: '11', options: ['11'], name: '금색 스킬' })],
      'photo',
      lookup,
    );
    expect(r.added).toBe(2);
    expect(r.state.rows[0]).toMatchObject({
      reviewed: false,
      cost: 144,
      hintLv: 1,
      required: false,
      source: 'photo',
    });
    expect(r.state.rows[1]!.required).toBe(true);
    expect(budgetStore.schema.safeParse(r.state).success).toBe(true);
  });

  it('같은 스킬이 다르게 읽히면 힌트·비용을 비운다(충돌)', () => {
    const a = mergeReads(empty(), [read({})], 'photo', lookup).state;
    const b = mergeReads(a, [read({ hintLv: 2, screenCost: 128 })], 'photo', lookup);
    expect(b.added).toBe(0);
    expect(b.conflicts).toBe(1);
    expect(b.state.rows[0]).toMatchObject({ hintLv: null, cost: null, screenCost: null });
  });

  it('확인했거나 습득한 행은 그대로 두고, 확인 전 행은 빈 값만 채운다', () => {
    const base = mergeReads(empty(), [read({ hintLv: null })], 'photo', lookup).state;
    const filled = mergeReads(base, [read({ hintLv: 3, raw: '둘째' })], 'text', lookup);
    expect(filled).toMatchObject({ added: 0, conflicts: 0 });
    expect(filled.state.rows[0]).toMatchObject({
      hintLv: 3,
      cost: 144,
      screenCost: 144,
      raw: '직선 가속 Lv1 144\n둘째',
      source: 'photo',
    });
    for (const flag of ['reviewed', 'owned'] as const) {
      const state = { ...base, rows: base.rows.map((r) => ({ ...r, [flag]: true })) };
      const kept = mergeReads(state, [read({ hintLv: 5, screenCost: 1 })], 'photo', lookup);
      expect(kept).toEqual({ state, added: 0, conflicts: 0, owned: 0 });
    }
  });

  it('획득 완료: 있던 후보는 습득함으로 바꾸고, 새 스킬은 습득한 행으로 넣는다(D191)', () => {
    const base = mergeReads(empty(), [read({}), read({ skillId: '12' })], 'photo', lookup).state;
    const own = (id: string) =>
      read({ skillId: id, options: [id], owned: true, hintLv: null, screenCost: null });
    const r = mergeReads(base, [own('10'), own('12'), own('11')], 'photo', lookup);
    expect(r).toMatchObject({ added: 0, owned: 3 });
    expect(r.state.rows.map((x) => [x.skillId, x.owned, x.reviewed])).toEqual([
      ['10', true, true],
      ['12', true, true],
      ['11', true, true],
    ]);
    // 금색이어도 습득한 행은 우선 구매가 아니다
    expect(r.state.rows[2]!.required).toBe(false);
    expect(budgetStore.schema.safeParse(r.state).success).toBe(true);
    // 고유와 이름이 같은 스킬은 새로 넣지 않는다(육성마의 고유일 수 있다)
    const unique = mergeReads(empty(), [own('12')], 'photo', lookup);
    expect(unique).toMatchObject({ added: 0, owned: 0, state: { rows: [] } });
  });

  it('이름이 정해지지 않은 후보도 행으로 넣는다(options 유지)', () => {
    const r = mergeReads(empty(), [read({ skillId: null, options: ['10', '11'] })], 'text', lookup);
    expect(r.state.rows[0]).toMatchObject({ skillId: null, options: ['10', '11'] });
    const chosen = chooseSkill(r.state, r.state.rows[0]!.key, S['11']!);
    expect(chosen.rows[0]).toMatchObject({ skillId: '11', required: true });
  });
});

describe('addSkill', () => {
  it('확인된 Lv0 행, 중복은 null', () => {
    const s = addSkill(empty(), S['10']!)!;
    expect(s.rows[0]).toMatchObject({ hintLv: 0, reviewed: true, source: 'manual' });
    expect(addSkill(s, S['10']!)).toBeNull();
  });
});

describe('applyImport (intent skillBudget.importCandidates)', () => {
  it('힌트 → 확인된 행, 같은 스킬은 큰 Lv, 모르는·구입 불가 id는 unknown', () => {
    const r = applyImport(
      empty(),
      {
        hints: [
          { skillId: '10', hintLv: 1 },
          { skillId: '10', hintLv: 3 },
          { skillId: '12', hintLv: 9 },
          { skillId: '99', hintLv: 1 },
          { skillId: '13', hintLv: 1 },
        ],
        points: 1234.4,
      },
      lookup,
    );
    expect(r.result).toEqual({ added: 2, updated: 0, unknown: ['99', '13'] });
    expect(r.state.points).toBe(1234);
    expect(r.state.rows).toMatchObject([
      { skillId: '10', hintLv: 3, reviewed: true, cost: null, source: 'training' },
      { skillId: '12', hintLv: 5, required: true },
    ]);
  });

  it('비용 자료가 없는 계승 스킬의 힌트도 받는다(고유는 unknown)', () => {
    const inherited = { id: '14', name: '새 계승', cost: null, rarity: 6, inherited: true };
    const find = (id: string) => (id === '14' ? inherited : lookup(id));
    const hints = [
      { skillId: '14', hintLv: 2 },
      { skillId: '13', hintLv: 1 },
    ];
    const r = applyImport(empty(), { hints }, find);
    expect(r.result).toEqual({ added: 1, updated: 0, unknown: ['13'] });
    expect(r.state.rows[0]).toMatchObject({ skillId: '14', hintLv: 2, cost: null });
  });

  it('merge: 기존 행 힌트를 올리고 owned를 표시, replace: 비우고 넣는다', () => {
    const base = applyImport(empty(), { hints: [{ skillId: '10', hintLv: 1 }] }, lookup).state;
    const merged = applyImport(
      base,
      { hints: [{ skillId: '10', hintLv: 2 }], owned: ['12'] },
      lookup,
    );
    expect(merged.result).toEqual({ added: 1, updated: 1, unknown: [] });
    expect(merged.state.rows.find((x) => x.skillId === '12')).toMatchObject({ owned: true });
    const replaced = applyImport(
      merged.state,
      { hints: [{ skillId: '11', hintLv: 0 }], mode: 'replace' },
      lookup,
    );
    expect(replaced.state.rows.map((x) => x.skillId)).toEqual(['11']);
  });
});

describe('백업·초기화', () => {
  it('왕복과 검증', () => {
    const s = { ...addSkill(empty(), S['10']!)!, points: 900 };
    const r = parseBackup(toBackupJson(s), lookup);
    expect(r).toEqual({ ok: true, state: s });
    expect(parseBackup('{', lookup)).toEqual({ ok: false, error: 'json' });
    expect(parseBackup('{"kind":"x"}', lookup)).toEqual({ ok: false, error: 'kind' });
    const bad = JSON.parse(toBackupJson(s));
    bad.points = 30000;
    expect(parseBackup(JSON.stringify(bad), lookup)).toEqual({ ok: false, error: 'invalid' });
    bad.points = 1;
    bad.rows[0].skillId = '777';
    expect(parseBackup(JSON.stringify(bad), lookup)).toEqual({ ok: false, error: 'unknown-skill' });
  });

  it('초기화는 할인·균형 설정을 둔다', () => {
    const s = {
      ...addSkill(empty(), S['10']!)!,
      points: 900,
      discount: 10 as const,
      balance: false,
    };
    expect(resetState(s)).toEqual({ ...s, points: 0, rows: [] });
  });
});

describe('pickRows 정렬', () => {
  it('같은 이유 안에서 공략 우선순위 → 가치', async () => {
    const { pickRows } = await import('./view.ts');
    const c = (id: string, value: number) => ({ key: id, id, value }) as never;
    const plan = {
      candidates: [],
      report: null,
      result: {
        ok: true,
        items: [c('x', 1), c('y', 0.1), c('z', 0.5)],
        why: { x: 'value', y: 'guide', z: 'guide' },
      },
    } as never;
    expect(pickRows(plan, ['z', 'y']).map((r) => r.key)).toEqual(['z', 'y', 'x']);
    expect(pickRows(plan).map((r) => r.key)).toEqual(['z', 'y', 'x']);
  });
});

/**
 * T15 육성 도우미 힌트 표와 구입장이 같은 SP를 내는지(TRN-03 후속): 육성 상태 → importCandidates와 같은
 * 행(applyImport) → 구입장 후보 비용(prepareCandidates)을, 육성 도우미 힌트 표(hintRows)와 실제 스킬 데이터로 비교한다.
 */
describe('육성 도우미 힌트 표 = 구입장 비용', async () => {
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const { buildSkillIndex } = await import('@uma/domain/skills');
  const { prepareCandidates } = await import('@uma/domain/budget');
  const { buildSkillDictionary, hintRows, hintsForBudget, replay } =
    await import('@uma/domain/training');
  const file = JSON.parse(
    readFileSync(
      fileURLToPath(new URL('../../../data/generated/skills/index.json', import.meta.url)),
      'utf8',
    ),
  );
  const index = buildSkillIndex(file);
  const dict = buildSkillDictionary(
    file.items.map((s: { id: string; name: string; cost: number | null }) => ({
      id: s.id,
      name: s.name,
      cost: s.cost,
    })),
  );
  // 상위·하위 단계가 섞인 힌트: 금색(하위 ◎·○ 미힌트), ◎(하위 ○ 힌트), 단독 스킬
  const lvs: Record<string, number> = { '200014': 2, '200021': 1, '200022': 3, '200762': 4 };
  const state = replay(
    Object.entries(lvs).map(([skillId, hintLv], i) => ({
      kind: 'set-hint' as const,
      skillId,
      hintLv,
      key: `m${i}`,
      seq: i + 1,
      at: i,
    })),
  );

  for (const discount of [0, 4, 10] as const) {
    it(`상태 할인 ${discount}%`, () => {
      const imported = applyImport(empty(), { hints: hintsForBudget(state) }, index.byId).state;
      const budget = new Map(
        prepareCandidates(imported.rows, { skills: index, profile: null, discount }).map((c) => [
          c.id,
          c.cost,
        ]),
      );
      const training = hintRows(state, dict, { tiers: index, discount });
      expect(training.map((r) => r.skillId).sort()).toEqual(Object.keys(lvs).sort());
      for (const r of training) {
        expect(r.cost).not.toBeNull();
        expect(r.cost).toBe(budget.get(r.skillId));
      }
      // 금색은 하위 단계 합산이 들어간다(단독 비용보다 크다)
      const gold = training.find((r) => r.skillId === '200014')!;
      expect(gold.cost!).toBeGreaterThan(gold.baseCost!);
    });
  }
});

describe('분류·계산 제외 목록', () => {
  it('skillClass: 계승 → 레어 → 패시브 → 회복 → 일반', async () => {
    const { skillClass } = await import('./view.ts');
    const s = (o: Partial<{ rarity: number; inherited: boolean; passive: boolean }>) => ({
      rarity: 1,
      inherited: false,
      passive: false,
      ...o,
    });
    expect(skillClass(s({ inherited: true, rarity: 2 }), null)).toBe('inherited');
    expect(skillClass(s({ rarity: 2, passive: true }), null)).toBe('rare');
    expect(skillClass(s({ passive: true }), { category: 'recovery' })).toBe('passive');
    expect(skillClass(s({}), { category: 'recovery' })).toBe('recovery');
    expect(skillClass(s({}), { category: 'speed' })).toBe('normal');
    expect(skillClass(undefined, null)).toBe('normal');
  });

  it('excludedGroups: 사유별로 이름을 모은다', async () => {
    const { excludedGroups } = await import('./view.ts');
    const c = (name: string, reason: string | null) => ({ name, reason }) as never;
    const plan = {
      candidates: [c('a', 'unreviewed'), c('b', null), c('c', 'unsuitable'), c('d', 'unreviewed')],
    } as never;
    expect(excludedGroups(plan)).toEqual([
      { reason: 'unreviewed', names: ['a', 'd'] },
      { reason: 'unsuitable', names: ['c'] },
    ]);
    expect(excludedGroups(null)).toEqual([]);
  });
});

describe('제목(headline)', () => {
  const candidate = (o: object) => ({ reason: null, value: 1, cost: 160, ...o });
  const plan = (result: object, candidates: object[] = [candidate({})]) =>
    ({ candidates, held: [], report: null, result }) as unknown as BudgetPlan;
  const ok = (items: number, cost = 0, remaining = 0) => ({
    ok: true,
    items: Array.from({ length: items }),
    cost,
    remaining,
  });
  const say = (
    p: BudgetPlan | null,
    points: number | null,
    o = { rows: 1, working: false },
    state: PointsState = 'manual',
  ) => headline(p, { points, state }, o);

  it('살 것이 있으면 무엇을 얼마에 사는지 말한다', () => {
    expect(say(plan(ok(3, 1160, 40)), 1200)).toEqual({
      title: '1,200 Pt로 스킬 3개를 사면 돼요',
      note: '1,160 Pt를 쓰고 40 Pt가 남아요',
    });
    expect(say(plan(ok(1, 160)), 160).note).toBe('160 Pt를 모두 써요');
  });

  it('비용을 모르는 부족은 확실한 부족으로 말하지 않는다', () => {
    const over = { code: 'required-over', required: 306, points: 260, short: 46, unsure: true };
    const p = (kind: 'soft' | 'partial', unsure: boolean) =>
      ({
        ...plan({ ok: false, error: { ...over, unsure } } as never),
        relaxed: { kind, result: ok(1, 126, 134), dropped: [], report: null },
      }) as never;
    expect(say(p('soft', false), 260).note).toBe('126 Pt를 쓰고 134 Pt가 남아요');
    expect(say(p('soft', true), 260).note).toBe(m.headline.unsure);
    expect(say(p('partial', true), 260).title).toBe(m.headline.maybeOver(46));
    expect(m.relaxed(over as never, ['가'])).toContain('확실하지 않아');
    expect(m.relaxed(over as never, ['가'])).not.toContain('더 필요해');
    expect(m.error(over as never)).not.toContain('부족해요');
    expect(m.error({ ...over, unsure: false } as never)).toContain('46 Pt 부족해요');
  });

  it('아직 말할 수 없으면 다음에 할 일을 말한다', () => {
    const none = { rows: 0, working: false };
    expect(say(null, 0, none).title).toBe('구입 화면을 가져오면\n살 스킬을 골라 드려요');
    expect(say(null, 500).title).toBe('살 스킬을 고르고 있어요');
    expect(say(plan(ok(2)), 500, { rows: 1, working: true }).title).toBe('살 스킬을 고르고 있어요');
    const unread = [candidate({ reason: 'unreviewed' }), candidate({})];
    expect(say(plan(ok(0), unread), 100).title).toBe('읽은 스킬을 확인하면\n살 스킬을 골라 드려요');
  });

  it('Pt를 모르는 것과 정말 0 Pt인 것을 다르게 말한다(B19)', () => {
    const unknown = (required: number) =>
      plan({ ok: false, error: { code: 'points-unknown', required } });
    expect(say(unknown(0), null)).toEqual({ title: '보유 Pt를 적으면\n살 스킬을 골라 드려요' });
    expect(say(unknown(240), null, undefined, 'pending')).toEqual({
      title: '게임에서 스킬 Pt를 읽으면\n살 스킬을 골라 드려요',
      note: '우선 구매에만 240 Pt가 필요해요',
    });
    expect(say(plan(ok(0)), 0, undefined, 'confirmed').title).toBe(
      '160 Pt를 더 모으면\n첫 스킬을 살 수 있어요',
    );
  });

  it('우선 구매가 넘치면 대안을 말한다: 기본 우선만 풀면 살 것을, 그래도 모자라면 모자란 Pt를', () => {
    const over = (relaxed: object) => ({
      ...plan({ ok: false, error: { code: 'required-over', short: 140 } }),
      relaxed,
    });
    const result = ok(2, 90, 10);
    expect(say(over({ kind: 'soft', result }) as unknown as BudgetPlan, 100)).toEqual({
      title: '100 Pt로 스킬 2개를 사면 돼요',
      note: '90 Pt를 쓰고 10 Pt가 남아요',
    });
    expect(say(over({ kind: 'partial', result }) as unknown as BudgetPlan, 100)).toEqual({
      title: '우선 구매 스킬을 다 사려면\n140 Pt가 더 필요해요',
      note: '지금은 그 가운데 2개를 90 Pt로 살 수 있어요',
    });
  });

  it('Pt가 모자라면 가장 가까운 스킬까지, 살 만한 것이 없으면 없다고 말한다', () => {
    const list = [
      candidate({ cost: 240 }),
      candidate({ cost: 160 }),
      candidate({ cost: 90, value: 0 }),
    ];
    expect(say(plan(ok(0), list), 100).title).toBe('60 Pt를 더 모으면\n첫 스킬을 살 수 있어요');
    const no = [candidate({ reason: 'unsuitable' })];
    expect(say(plan(ok(0), no), 100).title).toBe('지금은 살 스킬이 없어요');
  });

  it('하위 힌트를 몰라 살 수도 있으면 모자란다고 말하지 않는다', () => {
    const maybe = candidate({ cost: 340, costLow: 260 });
    expect(say(plan(ok(0), [maybe]), 300).title).toBe(m.headline.maybe);
    expect(say(plan(ok(0), [maybe]), 200).title).toBe(
      '60~140 Pt를 더 모으면\n첫 스킬을 살 수 있어요',
    );
    const skip = (unsure: boolean) =>
      m.skip({ code: 'short', short: 40, least: unsure ? -40 : 40, unsure }, String);
    expect(skip(false)).toBe('40 Pt 부족');
    expect(skip(true)).not.toBe(skip(false));
    expect(skip(true)).toContain('최대 40 Pt');
  });

  it('비용이 260~340이면 부족도 1~81로 말한다(3차 검수)', () => {
    const over = { code: 'required-over', required: 340, points: 259, short: 81, least: 1 };
    const error = { ...over, unsure: false };
    expect(m.error(error as never)).toBe('우선 구매 260~340 Pt, 보유 259 Pt. 1~81 Pt 부족해요');
    expect(say(plan({ ok: false, error }), 259).title).toContain('1~81 Pt가 더 필요해요');
    expect(m.skip({ code: 'short', short: 81, least: 1, unsure: false }, String)).toBe(
      '1~81 Pt 부족',
    );
    expect(m.relaxed(error as never, [])).toContain('1~81 Pt가 더 필요해');
    const unknown = plan({
      ok: false,
      error: { code: 'points-unknown', required: 340, least: 260 },
    });
    expect(say(unknown, null).note).toBe('우선 구매에만 260~340 Pt가 필요해요');
  });

  it('우선 구매 때문에 고르지 못하면 고칠 것을 말한다', () => {
    const fail = (error: object) => plan({ ok: false, error });
    expect(
      say(fail({ code: 'required-over', required: 240, points: 100, short: 140 }), 100).title,
    ).toBe('우선 구매 스킬을 다 사려면\n140 Pt가 더 필요해요');
    expect(say(fail({ code: 'required-same-family', group: 'g' }), 100).title).toBe(
      '우선 구매 스킬을\n먼저 고쳐 주세요',
    );
  });
});

describe('숫자 표기·균형 문구(UI 점검 #18·#26)', () => {
  it('fmtInt·parsePoints: 쉼표 표기와 입력 해석', async () => {
    const { fmtInt, parsePoints } = await import('./view.ts');
    expect(fmtInt(1200)).toBe('1,200');
    expect(parsePoints('1,200')).toBe(1200);
    expect(parsePoints(' 20000 ')).toBe(20000);
    expect(parsePoints('20001')).toBeNull();
    expect(parsePoints('1.5')).toBeNull();
    expect(parsePoints('12x')).toBeNull();
    // 비우면 0(D140)
    expect(parsePoints('')).toBe(0);
    expect(parsePoints(' ')).toBe(0);
  });

  it('미충족 경고: 내부 수치 없이 해요체, 추천에 이미 있으면 "더 넣거나"', async () => {
    const { m } = await import('./messages.ts');
    const some = m.balance.short('recovery', 1);
    const none = m.balance.short('recovery', 0);
    expect(some).not.toMatch(/%|권장/);
    expect(some).toContain('추천한 회복 스킬만으로는');
    expect(none).toContain('추천에 회복 스킬이 없어요');
    for (const t of [some, none, m.balance.short('acceleration', 0)]) expect(t).toMatch(/보세요$/);
  });
});
