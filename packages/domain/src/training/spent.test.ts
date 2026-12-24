import { describe, expect, it } from 'vitest';
import type { BudgetSkills } from '../budget/index.ts';
import {
  buildSkillDictionary,
  hintRows,
  hintsForBudget,
  onlySubset,
  replay,
  type SpentRow,
  type TrainingEntry,
  type TrainingEntryBody,
} from './index.ts';

/** 실기기 APK 129: 스태미나 이터와 미련 없음이 둘 다 112 */
const LIST = [
  { id: '1', name: '스태미나 이터', cost: 160 },
  { id: '2', name: '미련 없음', cost: 160 },
  { id: '3', name: '외장 탱크', cost: 180 },
  { id: '4', name: '좋은 출발', cost: 100 },
  { id: '5', name: '코너 회복◎', cost: 110 },
  { id: '6', name: '코너 회복○', cost: 90 },
];
const [EATER, NOREGRET, TANK, START, HI, LO] = ['1', '2', '3', '4', '5', '6'];
const skills = buildSkillDictionary(LIST);
const tiers: BudgetSkills = {
  byId: (id) => LIST.find((s) => s.id === id),
  family: (id) => (id === HI || id === LO ? [HI!, LO!] : [id]),
  lower: (id) => (id === HI ? [LO!] : []),
};
const line = (name: string, cost: number | null, hintLv: number | null, over = {}): SpentRow => ({
  name,
  cost,
  hintLv,
  acquired: false,
  old: false,
  ...over,
});
const eater = line('스태미나 이터', 112, 3);
const noRegret = line('미련 없음', 112, 3);
const tank = line('외장 탱크', 144, 2);
const start = line('좋은 출발', 90, 1);
const spent = (points: number, ...rows: SpentRow[]): TrainingEntryBody => ({
  kind: 'spent',
  turn: 8,
  points,
  rows,
});
const read = (name: string, cost: number | null): TrainingEntryBody => ({
  kind: 'skill-seen',
  name,
  cost,
  hintLv: cost === null ? null : 3,
  ...(cost === null ? { acquired: true } : {}),
});
const run = (...bodies: TrainingEntryBody[]) =>
  replay(
    [
      ...['1', '2', '3'].map((skillId) => ({ kind: 'set-hint' as const, skillId, hintLv: 3 })),
      ...bodies,
    ].map((b, i) => ({ ...b, key: `k${i}`, seq: i + 1, at: i }) as TrainingEntry),
    { skills, tiers },
  );
const learned = (s: ReturnType<typeof run>) =>
  Object.keys(s.acquired).filter((id) => s.acquired[id]!.acquired);

describe('쓴 Pt로 배운 스킬 가리기(D188)', () => {
  it('맞는 것이 하나뿐이면 배운 것이다. 힌트 표와 구입장에서도 정리된다', () => {
    const s = run(spent(112, eater, tank, start));
    expect(s.acquired).toEqual({ '1': { acquired: true, manual: false, inferred: true } });
    expect(s.spentAsks).toEqual([]);
    expect(hintRows(s, skills, { tiers }).find((r) => r.skillId === EATER)).toMatchObject({
      acquired: true,
      cost: null,
    });
    expect(hintsForBudget(s, tiers).map((h) => h.skillId)).toEqual([NOREGRET, TANK]);
  });

  it('둘 이상이면 고르게 하고, 고르면 사라진다', () => {
    const body = spent(112, eater, noRegret, tank);
    const s = run(body);
    expect(learned(s)).toEqual([]);
    expect(s.spentAsks).toEqual([{ key: 'k3', points: 112, options: [[EATER], [NOREGRET]] }]);
    const picked = run(body, { kind: 'set-acquired', skillId: EATER!, acquired: true });
    expect(learned(picked)).toEqual([EATER]);
    expect(picked.spentAsks).toEqual([]);
    expect(run(body, { kind: 'reject', target: 'k3' }).spentAsks).toEqual([]);
  });

  it('맞는 것이 없으면 아무것도 하지 않는다', () => {
    const s = run(spent(100, eater, tank));
    expect([learned(s), s.spentAsks]).toEqual([[], []]);
  });

  it("'획득'으로 읽은 스킬의 비용을 빼고 나머지만 맞춘다", () => {
    const got = { ...tank, acquired: true };
    expect(learned(run(spent(256, got, eater, start)))).toEqual([EATER]);
    // 모두 설명되면 더 찾지 않는다
    const all = run(spent(144, got, eater, start));
    expect([learned(all), all.spentAsks]).toEqual([[], []]);
  });

  it('조합도 하나뿐이면 정한다. 하나로도 둘로도 맞으면 고르게 한다', () => {
    expect(learned(run(spent(202, eater, tank, start)))).toEqual([EATER, START]);
    const s = run(spent(180, line('외장 탱크', 180, 0), start, line('코너 회복○', 90, 0)));
    expect(learned(s)).toEqual([]);
    expect(s.spentAsks[0]!.options).toEqual([[TANK], [START, LO]]);
  });

  it('비용을 못 읽었거나, 힌트 Lv과 맞지 않거나, 모르는 이름이 있으면 스스로 정하지 않는다', () => {
    for (const odd of [
      line('외장 탱크', null, 2),
      line('외장 탱크', 141, 2),
      line('전혀 모르는 줄', 70, 0),
      // 다녀오는 동안 '획득'만 읽음: 이번에 배웠을 수 있다
      line('좋은 출발', null, null, { acquired: true }),
    ]) {
      const s = run(spent(112, eater, odd));
      expect(learned(s)).toEqual([]);
      expect(s.spentAsks[0]?.options).toEqual([[EATER]]);
    }
    // 전부터 배운 줄은 방해하지 않는다
    const old = line('좋은 출발', null, null, { acquired: true, old: true });
    expect(learned(run(spent(112, eater, old)))).toEqual([EATER]);
  });

  it('상태 할인이 있어도 읽은 비용이 맞으면 정한다', () => {
    // 160 × (100 − 30 − 10)% = 96
    expect(learned(run(spent(96, line('스태미나 이터', 96, 3), tank)))).toEqual([EATER]);
  });

  it('나중에 읽은 비용 줄과 획득 완료가 이긴다', () => {
    const only = spent(112, eater, tank);
    expect(learned(run(only, read('스태미나 이터', 112)))).toEqual([]);
    const two = spent(112, eater, noRegret);
    // 미련 없음은 아직 살 수 있다 → 남은 하나
    expect(learned(run(two, read('미련 없음', 112)))).toEqual([EATER]);
    const done = run(two, read('미련 없음', null));
    expect(learned(done)).toEqual([NOREGRET]);
    expect(done.spentAsks).toEqual([]);
  });

  it('사용자가 배우지 않은 것으로 고친 스킬은 후보가 아니다', () => {
    const no: TrainingEntryBody = { kind: 'set-acquired', skillId: EATER!, acquired: false };
    const s = run(spent(112, eater, tank), no);
    expect(learned(s)).toEqual([]);
    expect(s.spentAsks).toEqual([]);
    expect(learned(run(spent(112, eater, noRegret), no))).toEqual([NOREGRET]);
  });

  it('상위 단계의 비용에는 아래 단계가 들어 있어 둘을 함께 고르게 하지 않는다', () => {
    // ◎ 110 + ○ 90 = 200
    const hi = line('코너 회복◎', 200, 0);
    const lo = line('코너 회복○', 90, 0);
    expect(learned(run(spent(200, hi, lo)))).toEqual([HI]);
    expect(run(spent(290, hi, lo, line('외장 탱크', null, 2))).spentAsks).toEqual([]);
  });

  it('후보가 너무 많거나, 힌트를 받은 스킬이 없으면 묻지 않는다', () => {
    const none = replay(
      [{ ...spent(112, eater, noRegret), key: 'k', seq: 1, at: 0 } as TrainingEntry],
      { skills, tiers },
    );
    expect(none.spentAsks).toEqual([]);
    const same = (id: string, cost: number, name: string) => ({ id, cost, name });
    const six = ['가나', '다라', '마바', '사아', '자차'].map((n, i) => same(`9${i}`, 100, n));
    const s = replay(
      [
        { kind: 'set-hint', skillId: '90', hintLv: 1, key: 'h', seq: 1, at: 0 },
        {
          ...spent(100, ...six.map((x) => line(x.name, 100, 0))),
          key: 'k',
          seq: 2,
          at: 0,
        } as TrainingEntry,
      ],
      { skills: buildSkillDictionary(six) },
    );
    expect(s.spentAsks).toEqual([]);
  });

  it('비용을 확인할 자료가 없으면 묻기만 한다', () => {
    const s = replay(
      [
        { kind: 'set-hint', skillId: EATER!, hintLv: 3, key: 'h', seq: 1, at: 0 },
        { ...spent(112, eater, tank), key: 'k', seq: 2, at: 0 } as TrainingEntry,
      ],
      { skills },
    );
    expect([learned(s), s.spentAsks.length]).toEqual([[], 1]);
  });
});

describe('onlySubset', () => {
  const items = (...costs: number[]) => costs.map((cost, i) => ({ id: i, cost }));
  const ids = (r: ReturnType<typeof onlySubset<{ id: number; cost: number }>>) =>
    Array.isArray(r) ? r.map((x) => x.id).sort() : r;
  it('하나뿐인 조합, 여럿, 없음', () => {
    expect(ids(onlySubset(items(10, 25, 40), 65))).toEqual([1, 2]);
    expect(onlySubset(items(10, 20, 30), 30)).toBe('many');
    expect(onlySubset(items(10, 20), 25)).toBeNull();
    expect(ids(onlySubset(items(10, 20, 40, 80), 150))).toEqual([0, 1, 2, 3]);
  });
  it('줄이 많고 Pt가 커도 빠르다', () => {
    const many = items(...Array.from({ length: 80 }, (_, i) => 60 + ((i * 37) % 140)));
    const t = performance.now();
    onlySubset(many, 4000);
    expect(performance.now() - t).toBeLessThan(200);
  });
});
