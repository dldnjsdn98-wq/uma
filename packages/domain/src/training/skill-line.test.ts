/** 스킬 화면 한 줄 맞추기(APK 132 실기기: D207·D208·D211). 이름·비용은 실제 스킬의 값이다 */
import { describe, expect, it } from 'vitest';
import type { BudgetSkills } from '../budget/index.ts';
import { buildSkillDictionary } from './catalog.ts';
import { replay, type TrainingContext, type TrainingEntry } from './session.ts';
import { areSkillPlates, placeSkillLine } from './skill-line.ts';

const LIST = [
  { id: 'peer', name: '비할 바 없는', cost: 200 },
  { id: 'shadow', name: '그림자 밟기', cost: 180 },
  { id: 'heart', name: '간절한 마음', cost: 200 },
  { id: 'pass', name: '능숙한 패스', cost: 160 },
  { id: 'good', name: '품행방정', cost: 180 },
  { id: 'h1', name: '선입 주저', cost: 130 },
  { id: 'h2', name: '선행 주저', cost: 130 },
  { id: 'lead2', name: '선행 직선◎', cost: 140 },
  { id: 'lead1', name: '선행 직선○', cost: 130 },
  { id: 'grow', name: '외장 탱크', cost: 180 },
];
const skills = buildSkillDictionary(LIST);
const tiers: BudgetSkills = {
  byId: (id) => LIST.find((s) => s.id === id),
  family: (id) => (id.startsWith('lead') ? ['lead2', 'lead1'] : [id]),
  lower: (id) => (id === 'lead2' ? ['lead1'] : []),
};
const place = (
  name: string,
  hintLv: number | null,
  cost: number | null,
  d: number | null = null,
) => {
  const x = placeSkillLine({ name, hintLv, cost }, skills, tiers, d);
  return x && [x.skill.id, x.hintLv, x.sure];
};

describe('이름이 조금 틀린 줄은 비용으로 확인한다(D208)', () => {
  it('한 글자 틀려도 비용이 그 스킬의 것이면 확실하다', () => {
    expect(place('비할 바 업는', 1, 180)).toEqual(['peer', 1, true]);
    expect(place('그림지 밟기', 3, 126)).toEqual(['shadow', 3, true]);
    expect(place('간절한 미음', 3, 140)).toEqual(['heart', 3, true]);
    expect(place('능숙한 페스', 3, 112)).toEqual(['pass', 3, true]);
  });
  it('비용이 맞지 않거나 못 읽었으면 확인이 필요하다', () => {
    expect(place('그림지 밟기', 3, 130)).toEqual(['shadow', 3, false]);
    expect(place('그림지 밟기', 3, null)).toEqual(['shadow', 3, false]);
    expect(placeSkillLine({ name: '그림지 밟기', hintLv: 3, cost: 126 }, skills)?.sure).toBe(false);
  });
  it('다른 이름과 똑같이 가깝고 비용으로도 가릴 수 없으면 어느 쪽으로도 적지 않는다(D399)', () => {
    expect(place('선일 주저', 3, 91)).toBeNull();
    expect(place('선일 주저', 3, null)).toBeNull();
    // 실기기: '선입 직선◎'의 첫 글자를 잘못 읽고 비용도 16으로 읽어 '선행 직선○'이 되었다
    const lines = [
      ...LIST,
      { id: 'mid1', name: '선입 직선○', cost: 130 },
      { id: 'mid2', name: '선입 직선◎', cost: 140 },
    ];
    const both = { ...tiers, byId: (id: string) => lines.find((s) => s.id === id) };
    const dictionary = buildSkillDictionary(lines);
    for (const name of ['선일 직선○', '선일 직선◎'])
      for (const cost of [16, null])
        expect(placeSkillLine({ name, hintLv: 4, cost }, dictionary, both), name).toBeNull();
    expect(
      placeSkillLine(
        { name: '선일 직선○', hintLv: null, cost: null, acquired: true },
        dictionary,
        both,
      ),
    ).toBeNull();
  });
  it('끝에 ○가 붙은 이름은 한 글자만 틀려도 비용 없이는 확실하지 않다(D399)', () => {
    // ○를 세 글자로 세어 비슷함이 0.86이 되지만, 실제로는 다섯 글자 가운데 하나가 틀렸다
    expect(place('선행 작선○', 4, 16)).toEqual(['lead1', 4, false]);
    expect(place('선행 작선○', 3, 91)).toEqual(['lead1', 3, true]);
  });
  it('비슷하게 가까운 다른 이름의 비용을 모르면 확인이 필요하다', () => {
    // 비용을 모르는 스킬도 그 비용일 수 있다
    const more = [...LIST, { id: 'new', name: '그림책 밟기', cost: null }];
    const known = { ...tiers, byId: (id: string) => more.find((s) => s.id === id) };
    const read = { name: '그림지 밟기', hintLv: 3, cost: 126 };
    expect(placeSkillLine(read, buildSkillDictionary(more), known)?.sure).toBe(false);
  });
});

describe('○와 ◎는 비용으로 가린다(D211)', () => {
  it('98 Pt(Lv 3)는 ◎다. ○로 읽었거나 기호를 놓쳤어도 같다', () => {
    for (const name of ['선행 직선○', '선행 직선', '선행 직선◎'])
      expect(place(name, 3, 98)).toEqual(['lead2', 3, true]);
    // ◎로 읽었는데 비용이 ○의 것이면 비용을 잘못 읽었을 수도 있다
    expect(place('선행 직선◎', 3, 91)).toEqual(['lead1', 3, false]);
  });
  it('기호를 글자로 읽었어도 비용이 하나에만 맞으면 그것이다(D335)', () => {
    expect(place('선행 직선이', 3, 98)).toEqual(['lead2', 3, true]);
    expect(place('선행 직선으,', 3, 91)).toEqual(['lead1', 3, true]);
    expect(place('선행 직선이', 3, 100)).toBeNull();
  });
  it('비용으로 가릴 수 없으면 읽은 대로 두고, 기호를 놓쳤으면 정하지 않는다', () => {
    // 100 Pt는 어느 쪽의 Lv 3 값도 아니다
    expect(place('선행 직선◎', 3, 100)).toEqual(['lead2', 3, true]);
    expect(place('선행 직선', 3, 100)).toBeNull();
    expect(place('선행 직선', 3, null)).toBeNull();
  });
});

describe('비용으로 정해지는 힌트 Lv(D207)', () => {
  it("'최대'를 1로 읽었어도 비용에 맞는 Lv이 하나면 그 Lv이다", () => {
    // 108은 Lv 5이거나 Lv 3 + 수완가(10%)다: 할인을 모르면 바꾸지 않는다
    expect(place('품행방정', 1, 108)).toEqual(['good', 1, true]);
    expect(place('품행방정', 1, 108, 0)).toEqual(['good', 5, true]);
    expect(place('품행방정', 1, 108, 10)).toEqual(['good', 1, true]);
    expect(place('선입 주저', 1, 78, 0)).toEqual(['h1', 5, true]);
    // 비용 한 자리를 잘못 읽은 것일 수 있어 최대가 아닌 Lv으로는 고치지 않는다(117 = Lv 4)
    expect(place('품행방정', 3, 117)).toEqual(['good', 3, true]);
  });
  it("'최대'를 4로 읽은 ○를 ◎로 바꾸지 않는다", () => {
    // 마일 직선 100/110: 60 Pt는 ○의 최대이거나, ◎의 Lv 4에 할인 10%다
    const list = [
      { id: 'm2', name: '마일 직선◎', cost: 110 },
      { id: 'm1', name: '마일 직선○', cost: 100 },
    ];
    const t: BudgetSkills = {
      byId: (id) => list.find((s) => s.id === id),
      family: () => ['m2', 'm1'],
      lower: (id) => (id === 'm2' ? ['m1'] : []),
    };
    const read = { name: '마일 직선○', hintLv: 4, cost: 60 };
    const at = (d: number | null) => placeSkillLine(read, buildSkillDictionary(list), t, d);
    expect(at(0)).toMatchObject({ skill: { id: 'm1' }, hintLv: 5, sure: true });
    expect(at(null)!.sure).toBe(false);
  });
  it('이름이 흐리거나 맞는 Lv이 없으면 읽은 Lv 그대로다', () => {
    expect(place('품햄방정', 1, 108, 0)).toEqual(['good', 1, false]);
    expect(place('품행방정', 1, 33)).toEqual(['good', 1, true]);
  });
});

describe('기록에서', () => {
  let seq = 0;
  const E = (key: string, body: object, at = ++seq * 1000) =>
    ({ key, seq: ++seq, at, ...body }) as unknown as TrainingEntry;
  const line = (
    key: string,
    name: string,
    hintLv: number | null,
    cost: number | null,
    at?: number,
  ) => E(key, { kind: 'skill-seen', name, hintLv, cost }, at);
  const run = (log: TrainingEntry[], over: Partial<TrainingContext> = {}) =>
    replay(log, { skills, tiers, ...over });

  it('[맞음]을 누른 힌트와 또렷이 읽은 힌트는 흐린 읽기로 되돌아가지 않는다(D208)', () => {
    const blur = (key: string) => line(key, '그림지 밟기', 3, null);
    const ok = E('m', { kind: 'set-hint', skillId: 'shadow', hintLv: 3 });
    expect(run([blur('a')]).hints['shadow']!.uncertain).toBe(true);
    expect(run([blur('a'), ok, blur('b')]).hints['shadow']).toMatchObject({
      hintLv: 3,
      uncertain: false,
      manual: true,
    });
    const clear = line('a', '그림자 밟기', 3, 126);
    expect(run([clear, blur('b')]).hints['shadow']!.uncertain).toBe(false);
    // 또렷한 읽기로 Lv이 오르는 것은 그대로다
    const up = line('c', '그림자 밟기', 4, 117);
    expect(run([blur('a'), ok, up]).hints['shadow']!.hintLv).toBe(4);
  });

  it('사용자가 0으로 지운 힌트는 흐린 읽기로 되살아나지 않는다(D246)', () => {
    const blur = (key: string) => line(key, '그림지 밟기', 1, null);
    const off = E('m', { kind: 'set-hint', skillId: 'shadow', hintLv: 0 });
    expect(run([blur('a'), off, blur('b')]).hints['shadow']).toBeUndefined();
    // 또렷이 읽으면 받은 것이다
    const clear = line('c', '그림자 밟기', 3, 126);
    expect(run([blur('a'), off, clear]).hints['shadow']!.hintLv).toBe(3);
  });

  it('함께 읽은 두 스킬이 할인 없음을 가리키면 Lv 최대를 바로잡는다(D207)', () => {
    const at = 1_000_000;
    const max = line('a', '품행방정', 1, 108, at);
    const others = [line('b', '그림자 밟기', 3, 126, at), line('c', '비할 바 없는', 1, 180, at)];
    expect(run([max, ...others]).hints['good']!.hintLv).toBe(5);
    expect(run([max, others[0]!]).hints['good']!.hintLv).toBe(1);
    // 오래전에 읽은 줄은 지금의 할인을 말하지 않는다
    const old = others.map((e) => ({ ...e, at: at - 600_000 }));
    expect(run([...old, max]).hints['good']!.hintLv).toBe(1);
  });

  it('○를 배운 자리의 ◎는 ◎로 적고, ○의 획득은 그대로다(D211)', () => {
    const got = E('a', {
      kind: 'skill-seen',
      name: '선행 직선○',
      hintLv: null,
      cost: null,
      acquired: true,
    });
    const s = run([got, { ...line('b', '선행 직선○', 3, 98), at: got.at + 60_000 }]);
    expect(s.acquired['lead1']?.acquired).toBe(true);
    expect(s.hints['lead2']).toMatchObject({ hintLv: 3, uncertain: false });
    expect(s.hints['lead1']).toBeUndefined();
  });

  it('비용 없이 ○로 읽었던 줄이 ◎로 밝혀지면 ○의 힌트는 남지 않는다. 따로 받은 힌트는 남는다', () => {
    const early = line('a', '선행 직선○', 3, null);
    const priced = line('b', '선행 직선○', 3, 98);
    expect(Object.keys(run([early, priced]).hints)).toEqual(['lead2']);
    const got = E('hint:n1', { kind: 'hint', text: '선행 직선○의 힌트 Lv이 3 올랐다' });
    const again = [line('c', '선행 직선○', 3, null), line('d', '선행 직선○', 3, 98)];
    expect(Object.keys(run([got, ...again]).hints).sort()).toEqual(['lead1', 'lead2']);
  });

  it('줄을 읽은 뒤에 따로 받은 힌트도 남고, 비용을 잘못 읽은 ◎는 지워지지 않는다', () => {
    const early = line('a', '선행 직선○', 1, null);
    const got = E('hint:n1', { kind: 'hint', text: '선행 직선○의 힌트 Lv이 2 올랐다' });
    const priced = line('b', '선행 직선○', 3, 98);
    expect(run([early, got, priced]).hints['lead1']!.hintLv).toBe(3);
    const hi = [line('c', '선행 직선◎', 3, null), line('d', '선행 직선◎', 3, 91)];
    expect(run(hi).hints['lead2']).toMatchObject({ hintLv: 3, uncertain: false });
    // 흐리게 ○로 읽었던 줄도 ◎로 밝혀지면 남지 않는다
    const blur = [line('e', '선햄 직산○', 3, null), line('f', '선행 직선○', 3, 98)];
    expect(run(blur.slice(0, 1)).hints['lead1']!.uncertain).toBe(true);
    expect(Object.keys(run(blur).hints)).toEqual(['lead2']);
  });

  it('이벤트 결과로만 센 힌트는 흐린 줄의 Lv이 다르면 그 값을 쓰고 확인을 받는다', () => {
    const got = E('hint:n1', { kind: 'hint', text: '그림자 밟기의 힌트 Lv이 1 올랐다' });
    const row = (lv: number) => line(`r${lv}`, '그림지 밟기', lv, null);
    expect(run([got, row(3)]).hints['shadow']).toMatchObject({ hintLv: 3, uncertain: true });
    expect(run([got, row(1)]).hints['shadow']).toMatchObject({ hintLv: 1, uncertain: false });
  });

  it('Lv을 못 읽은 줄은 비용으로 알 수 있을 때만 적고, 이미 아는 Lv을 덮지 않는다(D207)', () => {
    // 162 = 180의 90%: Lv 1이거나 Lv 0에 할인 10%
    expect(run([line('a', '그림자 밟기', null, 162)]).hints).toEqual({});
    expect(run([line('a', '그림자 밟기', null, 117)]).hints['shadow']).toMatchObject({
      hintLv: 4,
      uncertain: false,
    });
    const known = line('a', '그림자 밟기', 3, 126);
    expect(run([known, line('b', '그림자 밟기', null, 117)]).hints['shadow']!.hintLv).toBe(3);
    expect(run([known, line('b', '그림자 밟기', null, null)]).hints['shadow']!.hintLv).toBe(3);
    // 흐린 이름과, ○·◎ 어느 쪽인지 모르는 비용으로는 정하지 않는다
    expect(run([line('a', '그림지 밟기', null, 117)]).hints).toEqual({});
    expect(run([line('a', '선행 직선○', null, 98)]).hints).toEqual({});
  });

  it('실기기 캡처의 스킬 화면(truth-132): 최대를 1로 읽었어도 5다', () => {
    const list = [
      { id: 'a', name: '투쟁심', cost: 160 },
      { id: 'b', name: '타개책', cost: 180 },
      { id: 'c', name: '품행방정', cost: 180 },
    ];
    const over = {
      skills: buildSkillDictionary(list),
      tiers: {
        byId: (id: string) => list.find((s) => s.id === id),
        family: (id: string) => [id],
        lower: () => [],
      },
    };
    const at = 2_000_000_000;
    for (const max of [1, null, 5]) {
      const rows = [
        line('1', '투쟁심', 1, 144, at),
        line('2', '타개책', 3, 126, at),
        line('3', '품행방정', max, 108, at),
      ];
      expect(run(rows, over).hints['c']!.hintLv).toBe(5);
    }
  });

  it('사용자가 무시한 줄은 상태 할인의 근거가 아니다', () => {
    const at = 1_000_000_000;
    const rows = [
      line('a', '품행방정', 1, 108, at),
      line('b', '그림자 밟기', 3, 126, at),
      line('c', '비할 바 없는', 1, 180, at),
    ];
    const reject = E('m', { kind: 'reject', target: 'c' });
    expect(run([...rows, reject]).hints['good']!.hintLv).toBe(1);
  });

  it("이름만으로 못 맞춘 같은 이름은 '확인 필요' 한 묶음이고, 맞춘 줄이 있으면 없다(D211)", () => {
    const lost = [line('a', '선행 직선', 3, null), line('b', '선행 직선', 3, 100)];
    const { unresolved } = run(lost);
    expect(new Set(unresolved.map((u) => u.group)).size).toBe(1);
    expect(run([...lost, line('c', '선행 직선', 3, 98)]).unresolved).toEqual([]);
  });

  it("'확인 필요'의 스킬 줄에서 사용자가 고른 스킬을 쓴다", () => {
    const lost = line('a', '선행 직선', 3, null);
    const pick = (skillId: string | null) => E('m', { kind: 'assign-hint', target: 'a', skillId });
    expect(run([lost, pick('lead1')])).toMatchObject({
      unresolved: [],
      hints: { lead1: { hintLv: 3, uncertain: false } },
    });
    // 고른 뒤 새로 읽은 줄은 감추지 않는다
    const later = line('z', '선행 직선', 4, null);
    expect(run([lost, pick('lead1'), later]).unresolved).toMatchObject([{ key: 'z' }]);
    // 고른 힌트는 같은 이름의 줄이 ◎로 밝혀져도 지우지 않는다
    const twin = line('y', '선행 직선○', 3, 98);
    expect(run([lost, pick('lead1'), twin]).hints['lead1']!.hintLv).toBe(3);
    expect(run([lost, pick(null)])).toMatchObject({ unresolved: [], hints: {} });
  });

  it('결과 창의 스킬 이름판을 선택지로 읽은 이벤트는 고를 것이 없다(D209)', () => {
    const event = (choices: string[]) =>
      run([E('event:e1', { kind: 'event', title: '성장의 힌트', choices })]);
    const plates = event(['외장 탱크 +1', '선행 직선']);
    expect(plates.unresolved[0]!.choices).toBe(false);
    expect(plates.current!.choices).toEqual([]);
    expect(event(['외장 탱크를 배우자', '조금 쉬자']).unresolved[0]!.choices).toBe(true);
    expect(areSkillPlates([], skills)).toBe(false);
  });
});
