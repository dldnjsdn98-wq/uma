import { describe, expect, it } from 'vitest';
import type { TrainingEvent } from '@uma/schema/data';
import {
  cardOptions,
  findDeckCases,
  MAX_WANTED,
  narrowCases,
  type CaseCard,
  type CaseInput,
} from './index.ts';

// ─── 합성 이벤트(실제 데이터 아님) ───────────────────
type Outcome = TrainingEvent['choices'][number]['outcomes'][number];
const hint = (skillId: string, hintLv = 1) =>
  ({ type: 'skillHint', skillId, nameKo: skillId, hintLv }) as const;
const END = { type: 'chainEnd' } as const;
const gives = (...rewards: Outcome['rewards']): Outcome[] => [{ when: null, rewards, raw: [] }];
function event(
  id: string,
  choices: Outcome[][],
  over: Partial<Pick<TrainingEvent, 'step' | 'nameKo'>> = {},
): TrainingEvent {
  return {
    id,
    nameKo: `이벤트 ${id}`,
    step: null,
    condition: null,
    jpRef: null,
    choices: choices.map((outcomes, index) => ({
      index,
      label: choices.length > 1 ? `선택지 ${index + 1}` : null,
      kind: choices.length > 1 ? 'choice' : 'none',
      outcomes,
    })),
    ...over,
  };
}
/** 갈래마다 "앞 단계에서 N번째 선택지 선택" 조건을 단다 */
function premised(e: TrainingEvent, step: number): TrainingEvent {
  const choices = e.choices.map((c) => ({
    ...c,
    kind: 'condition' as const,
    label: `「${'①②③'[step - 1]} 앞 이벤트」이벤트에서 ${c.index + 1}번째 선택지 선택`,
  }));
  return { ...e, choices };
}
const card = (id: string, over: Partial<CaseCard> = {}): CaseCard => ({
  id,
  characterId: `c${id}`,
  owned: true,
  hintSkills: [],
  eventSkills: [],
  ...over,
});
const find = (
  cards: CaseCard[],
  wanted: string[],
  over: Partial<Omit<CaseInput, 'events'>> & { events?: Record<string, TrainingEvent[]> } = {},
) => findDeckCases({ cards, wanted, ...over, events: new Map(Object.entries(over.events ?? {})) });
const sets = (options: readonly { skills: readonly string[] }[]) =>
  options.map((o) => [...o.skills].sort().join('')).sort();

describe('cardOptions: 카드 한 장으로 함께 챙길 수 있는 스킬', () => {
  const wanted = new Set(['a', 'b', 'c']);
  it('힌트 스킬은 모두 함께, 원하지 않는 스킬만 있으면 빈 목록', () => {
    expect(sets(cardOptions({ hintSkills: ['a', 'b', 'z'], eventSkills: [] }, [], wanted))).toEqual(
      ['ab'],
    );
    expect(cardOptions({ hintSkills: ['z'], eventSkills: [] }, [], wanted)).toEqual([]);
  });
  it('한 이벤트의 서로 다른 선택지에만 있으면 나눈다. 고를 선택지와 힌트 Lv을 함께 준다', () => {
    const e = event('e1', [gives(hint('a', 3)), gives(hint('b'))]);
    const options = cardOptions({ hintSkills: ['c'], eventSkills: ['a', 'b'] }, [e], wanted);
    expect(sets(options)).toEqual(['ac', 'bc']);
    expect(options[0]!.picks).toEqual([
      expect.objectContaining({
        eventId: 'e1',
        choiceIndex: 0,
        label: '선택지 1',
        skills: [{ skillId: 'a', hintLv: 3, conditional: false, when: null }],
      }),
    ]);
  });
  it('힌트나 다른 이벤트로도 얻으면 충돌이 아니다', () => {
    const e1 = event('e1', [gives(hint('a')), gives(hint('b'))]);
    const e2 = event('e2', [gives(hint('b'))]);
    expect(sets(cardOptions({ hintSkills: ['a'], eventSkills: ['a', 'b'] }, [e1], wanted))).toEqual(
      ['ab'],
    );
    expect(
      sets(cardOptions({ hintSkills: [], eventSkills: ['a', 'b'] }, [e1, e2], wanted)),
    ).toEqual(['ab']);
  });
  it('연속 이벤트: 앞 단계에서 끊기지 않게 거쳐야 하는 선택지를 순서대로 적는다', () => {
    const chain = [
      event('s3', [gives(hint('a'))], { step: 3 }),
      event('s1', [gives()], { step: 1 }),
      event('s2', [gives(END), gives()], { step: 2 }),
    ];
    const [only, ...rest] = cardOptions({ hintSkills: [], eventSkills: ['a'] }, chain, wanted);
    expect(rest).toEqual([]);
    expect(only!.picks.map((p) => [p.eventId, p.choiceIndex, p.skills.length])).toEqual([
      ['s2', 1, 0],
      ['s3', 0, 1],
    ]);
  });
  it('연속 이벤트를 끊는 선택지의 스킬과 뒤 단계의 스킬은 함께 못 얻고, 나머지 이벤트는 얻는다', () => {
    const events = [
      event('s1', [gives(hint('a'), END), gives()], { nameKo: '취재① : 시작' }),
      event('s2', [gives(hint('b'))], { nameKo: '취재② : 끝' }),
      event('e', [gives(hint('c'))]),
    ];
    const options = cardOptions({ hintSkills: [], eventSkills: ['a', 'b', 'c'] }, events, wanted);
    expect(sets(options)).toEqual(['ac', 'bc']);
  });
  it('단계가 없어도 연속 이벤트를 끊는 이벤트는 관문이다: 거절하면 연속 이벤트의 스킬을 못 얻는다', () => {
    const events = [
      event('s1', [gives(hint('b'))], { step: 1 }),
      event('gate', [gives(), gives(hint('a'), END)]),
    ];
    const options = cardOptions({ hintSkills: [], eventSkills: ['a', 'b'] }, events, wanted);
    expect(sets(options)).toEqual(['a', 'b']);
    const chain = options.find((o) => o.skills.includes('b'))!;
    expect(chain.picks.map((p) => [p.eventId, p.step, p.choiceIndex])).toEqual([
      ['gate', null, 0],
      ['s1', 1, 0],
    ]);
  });
  it('외출을 끊으면 외출이 이어져야 나오는 이벤트의 스킬도 못 얻는다', () => {
    const later = event('later', [gives(hint('b'))]);
    later.choices[0]!.label = '(안심자와 외출 가능 시 클래식급 1월 전반에 발생)';
    const failed = event('end', [gives(hint('c'))]);
    failed.choices[0]!.label = '(육성 종료 시, 외출 이벤트 모두 완료하지 못함)';
    const gate = event('gate', [gives(), gives(hint('a'), END)]);
    const card = { hintSkills: [], eventSkills: ['a', 'b', 'c'] };
    const options = cardOptions(card, [failed, later, gate], wanted);
    expect(sets(options)).toEqual(['ac', 'bc']);
    const kept = options.find((o) => o.skills.includes('b'))!;
    expect(kept.picks[0]).toMatchObject({ eventId: 'gate', choiceIndex: 0, skills: [] });
  });
  it('결과가 갈려 한쪽에서만 나오는 스킬은 나누고 조건을 적는다. 모든 결과에 있으면 확실하다', () => {
    const outcomes: Outcome[] = [
      { when: '성공 시', rewards: [hint('a', 3), hint('b', 3)], raw: [] },
      { when: '또는', rewards: [hint('b', 1), hint('c')], raw: [] },
    ];
    const card = { hintSkills: [], eventSkills: ['a', 'b', 'c'] };
    const options = cardOptions(card, [event('e', [outcomes])], wanted);
    expect(sets(options)).toEqual(['ab', 'bc']);
    const sure = { skillId: 'b', hintLv: 1, conditional: false, when: null };
    expect(options.map((o) => o.picks[0]!.skills)).toEqual([
      [{ skillId: 'a', hintLv: 3, conditional: true, when: '성공 시' }, sure],
      [sure, { skillId: 'c', hintLv: 1, conditional: true, when: null }],
    ]);
  });
  it('같은 스킬이면 확실한 선택지를 고르고, 뒤 단계가 끊길 수 있으면 알린다', () => {
    const maybe: Outcome[] = [
      { when: null, rewards: [], raw: [] },
      { when: '또는', rewards: [END], raw: [] },
    ];
    const last = event('s2', [gives(hint('a'))], { step: 2 });
    const pick = (first: Outcome[][]) =>
      cardOptions(
        { hintSkills: [], eventSkills: ['a'] },
        [event('s1', first, { step: 1 }), last],
        wanted,
      )[0]!.picks;
    expect(pick([maybe, gives()])[0]).toMatchObject({ choiceIndex: 1, mayEndChain: false });
    expect(pick([maybe])[0]).toMatchObject({ choiceIndex: 0, mayEndChain: true });
    expect(pick([maybe])[1]).toMatchObject({ mayEndChain: false });
  });
  it('뒤 단계가 앞 단계의 선택에 달려 있으면 맞는 갈래만 얻고, 전제 선택을 남긴다(D69)', () => {
    const last = premised(event('s3', [gives(hint('b')), gives(hint('c'))], { step: 3 }), 1);
    const give = (first: Outcome[][]) =>
      cardOptions(
        { hintSkills: [], eventSkills: ['a', 'b', 'c'] },
        [event('s1', first, { step: 1 }), event('s2', [gives()], { step: 2 }), last],
        wanted,
      );
    const options = give([gives(hint('a')), gives()]);
    expect(sets(options)).toEqual(['ab', 'c']);
    const c = options.find((o) => o.skills.includes('c'))!;
    expect(c.picks.map((p) => [p.eventId, p.kind, p.choiceIndex, p.skills.length])).toEqual([
      ['s1', 'choice', 1, 0],
      ['s3', 'condition', 1, 1],
    ]);
  });
  it('전제로 적힌 단계가 자료에 없으면 막지 않는다', () => {
    const e = premised(event('s2', [gives(hint('a')), gives(hint('b'))], { step: 2 }), 1);
    const options = cardOptions({ hintSkills: [], eventSkills: ['a', 'b'] }, [e], wanted);
    expect(sets(options)).toEqual(['a', 'b']);
  });
  it('선택지가 하나뿐이면 고르는 것이 아니라 발생 조건으로 본다', () => {
    const e = event('e', [gives(hint('a'))]);
    e.choices[0]!.kind = 'choice';
    e.choices[0]!.label = '(외출 가능 시 발생)';
    const [o] = cardOptions({ hintSkills: [], eventSkills: ['a'] }, [e], wanted);
    expect(o!.picks[0]).toMatchObject({ kind: 'condition', label: '(외출 가능 시 발생)' });
  });
  it('자료에 없는 이벤트 스킬은 선택지 미확인으로 두고, 선택지가 빈 이벤트는 건너뛴다', () => {
    const [o] = cardOptions(
      { hintSkills: ['a'], eventSkills: ['c'] },
      [event('s1', [], { step: 1 })],
      wanted,
    );
    expect(o).toEqual({ skills: ['a', 'c'], picks: [], unconfirmed: ['c'] });
    expect(cardOptions({ hintSkills: [], eventSkills: ['a'] }, null, wanted)).toEqual([
      { skills: ['a'], picks: [], unconfirmed: ['a'] },
    ]);
  });
});

describe('조건이 맞아야 더해 받는 결과', () => {
  const LINK = '시나리오 링크 시';
  const event = (outcomes: Outcome[]) =>
    ({
      id: 'x',
      nameKo: '메이와의 인연',
      step: null,
      condition: null,
      jpRef: null,
      choices: [{ index: 0, label: null, kind: 'none', outcomes }],
    }) as TrainingEvent;
  const skills = (outcomes: Outcome[], ids: string[]) =>
    cardOptions({ hintSkills: [], eventSkills: ids }, [event(outcomes)], new Set(ids)).map((o) =>
      o.picks.flatMap((x) => x.skills),
    );
  it('늘 받는 힌트는 조건이 있는 결과가 붙어도 조건부가 아니다(10094·30160 직선 달인)', () => {
    const outcomes = [
      { when: null, rewards: [hint('직선', 3)], raw: [] },
      { when: LINK, rewards: [], raw: [] },
    ];
    expect(skills(outcomes, ['직선'])).toEqual([
      [{ skillId: '직선', hintLv: 3, conditional: false, when: null }],
    ]);
  });
  it("'또는'으로 갈려도 양쪽에 있으면 확실하다(10104·30188 ⑤)", () => {
    const outcomes = [
      { when: null, rewards: [hint('달인', 3)], raw: [] },
      { when: '또는', rewards: [hint('달인', 1)], raw: [] },
      { when: LINK, rewards: [], raw: [] },
    ];
    expect(skills(outcomes, ['달인'])).toEqual([
      [{ skillId: '달인', hintLv: 1, conditional: false, when: null }],
    ]);
  });
  it('조건이 맞아야 받는 힌트는 늘 받는 힌트와 함께 챙기되 조건부다', () => {
    const outcomes = [
      { when: null, rewards: [hint('늘')], raw: [] },
      { when: LINK, rewards: [hint('늘', 2), hint('조건', 2)], raw: [] },
    ];
    expect(skills(outcomes, ['늘', '조건'])).toEqual([
      [
        { skillId: '늘', hintLv: 1, conditional: false, when: null },
        { skillId: '조건', hintLv: 2, conditional: true, when: LINK },
      ],
    ]);
  });
});

describe('findDeckCases: 챙길 스킬로 카드 찾기(DECK-14)', () => {
  it('모두 챙길 수 있으면 포기 없는 경우 하나, 필요한 카드만 쓴다', () => {
    const r = find(
      [card('1', { hintSkills: ['a', 'b'] }), card('2', { hintSkills: ['b'] })],
      ['a', 'b'],
    );
    expect(r.cases).toHaveLength(1);
    expect(r.cases[0]).toMatchObject({ skills: ['a', 'b'], givenUp: [] });
    expect(r.cases[0]!.slots.map((s) => s.cardId)).toEqual(['1']);
    expect(r.complete).toBe(true);
  });
  it('자리가 모자라면 포기하는 스킬별로 경우를 나누고, 포기가 적은 순으로 늘어놓는다', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const cards = ids.map((s) => card(s, { hintSkills: [s] }));
    const r = find(cards, ids);
    expect(r.cases.map((c) => c.givenUp.join()).sort()).toEqual(ids);
    expect(r.cases.every((c) => c.slots.length === 6 && c.slots[5]!.rental)).toBe(true);
  });
  it('미보유 카드는 대여 한 장만. 모든 카드로 짜면 제한이 없다', () => {
    const cards = ['a', 'b'].map((s) => card(s, { hintSkills: [s], owned: false }));
    expect(find(cards, ['a', 'b']).cases.map((c) => c.givenUp)).toEqual(
      expect.arrayContaining([['a'], ['b']]),
    );
    const any = find(cards, ['a', 'b'], { anyCard: true }).cases;
    expect(any).toHaveLength(1);
    expect(any[0]!.slots.map((s) => s.owned)).toEqual([false, false]);
  });
  it('모든 카드로 짜도 같은 스킬이면 보유 카드를 쓴다', () => {
    const make = (id: string, s: string, owned: boolean) => card(id, { hintSkills: [s], owned });
    const cards = [
      make('1', 'a', false),
      make('2', 'b', false),
      make('3', 'a', true),
      make('4', 'b', true),
    ];
    const [only] = find(cards, ['a', 'b'], { anyCard: true }).cases;
    expect(only!.slots.map((s) => s.cardId).sort()).toEqual(['3', '4']);
  });
  it('같은 캐릭터 카드는 함께 쓰지 않는다', () => {
    const cards = ['a', 'b'].map((s) => card(s, { hintSkills: [s], characterId: 'x' }));
    expect(
      find(cards, ['a', 'b'])
        .cases.map((c) => c.givenUp.join())
        .sort(),
    ).toEqual(['a', 'b']);
  });
  it('선택지가 충돌하면 경우를 나누되, 다른 카드가 메우면 나누지 않는다', () => {
    const e = event('e', [gives(hint('a')), gives(hint('b'))]);
    const one = card('1', { eventSkills: ['a', 'b'] });
    const events = { 1: [e] };
    expect(find([one], ['a', 'b'], { events }).cases).toHaveLength(2);
    const r = find([one, card('2', { hintSkills: ['b'] })], ['a', 'b'], { events });
    expect(r.cases.map((c) => c.givenUp)).toEqual([[]]);
    expect(r.cases[0]!.slots.find((s) => s.cardId === '1')!.option.picks[0]!.choiceIndex).toBe(0);
  });
  it('같은 스킬을 챙기는 카드는 한 경우로 묶어 바꿔 쓸 카드로 보여 준다', () => {
    const cards = [
      card('1', { hintSkills: ['a'] }),
      card('2', { hintSkills: ['a'], owned: false }),
      card('3', { hintSkills: ['b'], characterId: 'x' }),
      card('4', { hintSkills: ['a'], characterId: 'x' }), // 3번과 같은 캐릭터라 바꿔 넣을 수 없다
    ];
    const r = find(cards, ['a', 'b']);
    expect(r.cases).toHaveLength(1);
    const slot = r.cases[0]!.slots.find((s) => s.cardId === '1')!;
    expect(slot.alternatives.map((a) => [a.cardId, a.owned])).toEqual([['2', false]]);
  });
  it('못 얻는 스킬은 이유와 함께 따로 모으고, 본체로 확보한 스킬은 찾지 않는다', () => {
    const cards = [
      card('1', { hintSkills: ['a'] }),
      card('2', { hintSkills: ['b'], blocked: 'trainee' }),
      card('3', { eventSkills: ['b'], blocked: 'unreleased' }),
    ];
    const r = find(cards, ['a', 'b', 'c', 'd'], { covered: new Set(['d']) });
    expect(r.cases).toMatchObject([{ skills: ['a'], givenUp: [] }]);
    expect(r.unreachable).toEqual([
      {
        skillId: 'b',
        cards: [
          { cardId: '2', blocked: 'trainee' },
          { cardId: '3', blocked: 'unreleased' },
        ],
      },
      { skillId: 'c', cards: [] },
    ]);
    expect(r.already).toEqual(['d']);
  });
  it('30개가 넘는 스킬도 구분하고, 한도를 넘으면 오류', () => {
    const ids = Array.from({ length: MAX_WANTED }, (_, i) => `s${i}`);
    const half = [
      card('1', { hintSkills: ids.slice(0, 31) }),
      card('2', { hintSkills: ids.slice(31) }),
    ];
    expect(find(half, ids).cases).toMatchObject([{ givenUp: [] }]);
    expect(find([half[0]!], ids).cases[0]!.skills).toHaveLength(31);
    expect(() => find(half, [...ids, 'over'])).toThrow(RangeError);
  });
  it('꼭 챙길·포기할 스킬을 정해도 첫 경우가 가장 많이 챙기고, 빠진 경우가 있으면 알린다', () => {
    let seed = 9;
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const ids = Array.from({ length: 12 }, (_, i) => `s${i}`);
    const some = (p: number) => ids.filter(() => rand() < p);
    let checked = 0;
    for (let n = 0; n < 60; n++) {
      const cards = Array.from({ length: 9 }, (_, i) =>
        card(String(i), {
          characterId: `c${Math.floor(rand() * 8)}`,
          owned: rand() < 0.7,
          hintSkills: some(0.2),
        }),
      );
      // 모든 조합을 직접 센다
      const decks: ReadonlySet<string>[] = [];
      const visit = (at: number, deck: CaseCard[]) => {
        if (at === cards.length) {
          decks.push(new Set(deck.flatMap((c) => c.hintSkills)));
          return;
        }
        visit(at + 1, deck);
        const c = cards[at]!;
        if (deck.length === 6 || deck.some((d) => d.characterId === c.characterId)) return;
        if (!c.owned && deck.some((d) => !d.owned)) return;
        visit(at + 1, [...deck, c]);
      };
      visit(0, []);
      const reachable = new Set(cards.flatMap((c) => c.hintSkills));
      const [keep, drop] = [new Set(some(0.1)), new Set(some(0.15))];
      for (const id of keep) drop.delete(id);
      for (const [k, d] of [
        [new Set<string>(), new Set<string>()],
        [keep, new Set<string>()],
        [new Set<string>(), drop],
        [keep, drop],
      ] as const) {
        // 포기한 스킬 없이 더 늘릴 수 없는 묶음 가운데, 꼭 챙길 스킬이 모두 든 것
        const clean = decks.filter((x) => ![...d].some((id) => x.has(id)));
        const key = (x: Iterable<string>) => [...x].sort().join();
        const all = new Set(
          clean
            .filter((x) => x.size && [...k].every((id) => !reachable.has(id) || x.has(id)))
            .filter((x) => !clean.some((y) => y.size > x.size && [...x].every((id) => y.has(id))))
            .map(key),
        );
        const best = Math.max(0, ...[...all].map((x) => x.split(',').length));
        for (const limit of [1, 2, 400]) {
          const r = find(cards, ids, { limit, keep: k, drop: d });
          const shown = narrowCases(r.cases, k, d);
          const first = shown[0];
          // 다 찾았다고 알릴 때는 하나도 빠지지 않아야 한다
          const got = shown.map((c) => key(c.skills)).sort();
          if (r.complete) expect(got, `#${n} ${limit} 전부`).toEqual([...all].sort());
          if (limit === 400) expect(r.complete).toBe(true);
          expect(first?.skills.length ?? 0, `#${n} ${limit}`).toBe(best);
          expect((first?.slots ?? []).filter((x) => !x.owned).length).toBeLessThanOrEqual(1);
          checked += best;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('상태가 한도를 넘으면 다 찾지 못했다고 알린다', () => {
    const ids = Array.from({ length: 9 }, (_, i) => `s${i}`);
    const cards = ids.map((s) => card(s, { hintSkills: [s] }));
    expect(find(cards, ids)).toMatchObject({ complete: true, cases: { length: 84 } });
    const cut = find(cards, ids, { limit: 10 });
    expect(cut.complete).toBe(false);
    expect(cut.cases.length).toBeGreaterThan(0);
    // 꼭 챙길 스킬이 있으면 줄일 때도 그것을 챙긴 경우가 남는다
    const keep = new Set(ids.slice(6));
    const kept = find(cards, ids, { limit: 2, keep });
    expect(narrowCases(kept.cases, keep, new Set()).length).toBeGreaterThan(0);
    // 포기할 스킬도 마찬가지다
    const drop = new Set(ids.slice(0, 3));
    const dropped = find(cards, ids, { limit: 2, drop });
    expect(narrowCases(dropped.cases, new Set(), drop).length).toBeGreaterThan(0);
  });
  it('모두 챙기는 경우를 찾았으면 한도를 넘었어도 다 찾은 것이다(D73)', () => {
    const ids = Array.from({ length: 9 }, (_, i) => `s${i}`);
    const cards = [
      ...ids.map((s) => card(s, { hintSkills: [s] })),
      card('all', { hintSkills: ids }),
    ];
    // 늘 포함되는 카드는 미리 빠지므로, 모두 주는 카드는 대여로만 쓸 수 있게 한다
    cards[9]!.owned = false;
    const r = find(cards, ids, { limit: 3 });
    expect(r.cases.map((c) => c.givenUp)).toEqual([[]]);
    expect(r.complete).toBe(true);
  });
  it('꼭 챙기기·포기로 좁힌다', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const { cases } = find(
      ids.map((s) => card(s, { hintSkills: [s] })),
      ids,
    );
    expect(narrowCases(cases, new Set(['a']), new Set())).toHaveLength(6);
    expect(narrowCases(cases, new Set(['a']), new Set(['b'])).map((c) => c.givenUp)).toEqual([
      ['b'],
    ]);
    expect(narrowCases(cases, new Set(), new Set(['a', 'b']))).toEqual([]);
    // 본체로 이미 확보한 스킬은 어느 경우에도 포기한 것이 아니다
    expect(narrowCases(cases, new Set(['확보']), new Set())).toHaveLength(7);
  });
});

describe('전수 탐색과 같은 경우를 찾는다', () => {
  let seed = 11;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const int = (n: number) => Math.floor(rand() * n);
  const some = (pool: readonly string[], p: number) => pool.filter(() => rand() < p);

  /** 관문(단계 없이 연속 이벤트를 끊음) → 단계 순 → 나머지 */
  const order = (e: TrainingEvent) => {
    const gate = e.choices.some((c) =>
      c.outcomes.some((o) => o.rewards.some((r) => r.type === 'chainEnd')),
    );
    return e.step ?? (gate ? 0 : 99);
  };
  /** 모든 카드 조합 × 모든 선택지·결과에서 챙기는 묶음을 구해 포함되는 것을 뺀다 */
  function brute(cards: CaseCard[], events: Record<string, TrainingEvent[]>, wanted: string[]) {
    const all = new Set<string>();
    const go = (i: number, picked: CaseCard[], got: ReadonlySet<string>) => {
      all.add(wanted.filter((w) => got.has(w)).join(''));
      if (i === cards.length || picked.length === 6) return;
      go(i + 1, picked, got);
      const c = cards[i]!;
      if (picked.some((p) => p.characterId === c.characterId)) return;
      if (!c.owned && picked.some((p) => !p.owned)) return;
      // 연속 이벤트를 단계 순으로 실제로 따라간다
      const runs = (
        list: TrainingEvent[],
        have: string[],
        alive: boolean,
        chose: Record<number, number> = {},
      ): string[][] => {
        const [e, ...rest] = list;
        if (!e) return [have];
        // 끊긴 뒤에는 남은 단계도, 다른 관문도 나오지 않는다(실제 자료에는 관문이 둘인 카드가 없다)
        if (order(e) < 99 && !alive) return runs(rest, have, alive, chose);
        // 앞 단계의 선택이 조건이면 그 갈래만 나온다
        const open = e.choices.filter((ch) => {
          const need = /^「(.) .*(\d)번째/.exec(ch.label ?? '');
          return !need || chose['①②③'.indexOf(need[1]!) + 1] === Number(need[2]) - 1;
        });
        if (!open.length) return runs(rest, have, alive, chose);
        return open.flatMap((ch) =>
          ch.outcomes.flatMap(({ rewards }) => {
            const ids = rewards.flatMap((r) => (r.type === 'skillHint' ? [r.skillId!] : []));
            const ends = rewards.some((r) => r.type === 'chainEnd');
            const now = e.step === null ? chose : { ...chose, [e.step]: ch.index };
            return runs(rest, [...have, ...ids], alive && !ends, now);
          }),
        );
      };
      const list = [...(events[c.id] ?? [])].sort((a, b) => order(a) - order(b));
      for (const ids of runs(list, [...c.hintSkills], true))
        go(i + 1, [...picked, c], new Set([...got, ...ids]));
    };
    go(0, [], new Set());
    const list = [...all].filter(Boolean);
    const inside = (a: string, b: string) => a !== b && [...a].every((ch) => b.includes(ch));
    return list.filter((a) => !list.some((b) => inside(a, b))).sort();
  }

  interface Sample {
    cards: CaseCard[];
    events: Record<string, TrainingEvent[]>;
    wanted: string[];
  }
  const sample = (): Sample => {
    const wanted = 'abcdefghij'.slice(0, 3 + int(8)).split('');
    const events: Record<string, TrainingEvent[]> = {};
    const cards = Array.from({ length: 2 + int(8) }, (_, i) => {
      const id = String(i);
      events[id] = Array.from({ length: int(4) }, (_, k) =>
        event(
          `${id}-${k}`,
          Array.from({ length: 1 + int(2) }, () =>
            Array.from(
              { length: rand() < 0.3 ? 2 : 1 },
              () =>
                gives(
                  ...some(wanted, 0.15).map((s) => hint(s)),
                  ...(rand() < 0.2 ? [END] : []),
                )[0]!,
            ),
          ),
          { step: rand() < 0.6 ? k + 1 : null },
        ),
      ).map((e, k, list) =>
        e.step !== null && list[k - 1]?.step === k && rand() < 0.6 ? premised(e, k) : e,
      );
      const eventSkills = events[id].flatMap((e) =>
        e.choices.flatMap((c) =>
          c.outcomes.flatMap((o) =>
            o.rewards.flatMap((r) => (r.type === 'skillHint' ? [r.skillId!] : [])),
          ),
        ),
      );
      return card(id, {
        characterId: `c${int(8)}`,
        owned: rand() < 0.6,
        hintSkills: some(wanted, 0.12),
        eventSkills,
      });
    });
    return { cards, events, wanted };
  };
  /** 작은 무작위 후보 300묶음. 바쁜 기계에서 한 테스트가 제한 시간을 넘기지 않게 30묶음씩 나눠 확인한다(D60) */
  const samples = Array.from({ length: 300 }, sample);
  const SIZE = 30;
  const batches = Array.from({ length: samples.length / SIZE }, (_, i) => ({
    from: i * SIZE + 1,
    to: (i + 1) * SIZE,
    batch: samples.slice(i * SIZE, (i + 1) * SIZE),
  }));

  it.each(batches)('작은 무작위 후보 묶음 $from ~ $to', ({ batch }) => {
    expect(batch).toHaveLength(SIZE);
    for (const { cards, events, wanted } of batch) {
      const r = find(cards, wanted, { events });
      expect(r.complete).toBe(true);
      expect(r.cases.map((c) => c.skills.join('')).sort()).toEqual(brute(cards, events, wanted));
      for (const c of r.cases) {
        // 보여 주는 카드가 정말 그 스킬을 주고, 덱 규칙을 지키며, 필요한 만큼만 쓴다
        const got = new Set(c.slots.flatMap((s) => s.option.skills));
        expect(wanted.filter((w) => got.has(w))).toEqual(c.skills);
        const chars = c.slots.map((s) => cards[Number(s.cardId)]!.characterId);
        expect(new Set(chars).size).toBe(chars.length);
        expect(c.slots.filter((s) => !s.owned).length).toBeLessThanOrEqual(1);
        expect(c.slots.every((s) => s.owned || s.rental)).toBe(true);
        for (const [i, s] of c.slots.entries())
          for (const a of s.alternatives) {
            const swapped = c.slots.map((x, k) => (k === i ? a : x));
            const have = new Set(swapped.flatMap((x) => x.option.skills));
            expect(c.skills.every((id) => have.has(id))).toBe(true);
            expect(swapped.filter((x) => !x.owned).length).toBeLessThanOrEqual(1);
          }
      }
    }
  });
});
