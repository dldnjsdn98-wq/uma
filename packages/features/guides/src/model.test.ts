import { describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import type { Competition, GuideFile } from '@uma/schema/data';
import {
  deckRequest,
  defaultEvent,
  eventOptions,
  filterItems,
  goalRequest,
  guideItems,
  guideReferences,
  paceOptions,
  requiredSkillIds,
  searchTargets,
  type GuideItem,
} from './model.ts';
import { m } from './messages.ts';
import { repeatedItems, scenarioChoice } from './model.ts';
import { ScenarioGimmick, type TrainingScenario } from '@uma/schema/data';
import {
  guideEvidence,
  guideProfile,
  guideRanks,
  guideTargetsFor,
  hasTargets,
  itemTargets,
  REASON_MAX,
  skillConflict,
  skillReason,
} from '@uma/domain/guides';
import { buildSkillIndex } from '@uma/domain/skills';

const client = createDataClient({ fetchJson: readFromDirectory() });
const guides = await client.guides('cm39');
const items = guideItems(guides);
const targets = (i: GuideItem) => searchTargets(i, i.runner?.name ?? null, m.paces[i.group.pace]);

const REVISION = 'cm39/revision-6191261:group-leader';

describe('현행 공략 2종(cm39)이 데이터로 보인다', () => {
  it('주자 3명 + 주자 한정 없는 도주·선입·추입·선행 공략', () => {
    expect(items.map((i) => i.id)).toEqual([
      'cm39/campaign:100202',
      'cm39/campaign:106601',
      'cm39/campaign:113301',
      'cm39/campaign:group-front',
      'cm39/campaign:group-stalker',
      'cm39/campaign:group-closer',
      REVISION,
    ]);
    const chrono = items[2]!;
    expect(chrono.group.pace).toBe('2');
    expect(chrono.presets.map((p) => p.id)).toEqual(['guide', 'fine']);
    expect(items.find((i) => i.id === REVISION)!.presets).toHaveLength(4);
  });
  it('각질 필터에 대도주와 선행이 모두 있다(현행 마크업 버그 수정)', () => {
    expect(paceOptions(items)).toEqual(['all', 'escape', '1', '2', '3', '4']);
    const escape = filterItems(items, { query: '', pace: 'escape' }, targets);
    expect(escape.map((i) => i.runner?.name)).toEqual(['수영복 사일런스 스즈카', '트윈 터보']);
    const leader = filterItems(items, { query: '', pace: '2' }, targets);
    expect(leader.map((i) => i.id)).toEqual(['cm39/campaign:113301', REVISION]);
  });
  it('검색: 주자 이름·각질·필수 스킬·초성', () => {
    const q = (query: string) =>
      filterItems(items, { query, pace: 'all' }, targets).map((i) => i.id);
    expect(q('트윈')).toEqual(['cm39/campaign:106601']);
    // 도주 공통 칸은 메모에 '대도주·도주'가 있어 함께 걸린다
    expect(q('대도주')).toEqual([
      'cm39/campaign:100202',
      'cm39/campaign:106601',
      'cm39/campaign:group-front',
    ]);
    expect(q('우마무스메 애호가')).toEqual([
      'cm39/campaign:113301',
      'cm39/revision-6191261:group-leader',
    ]);
    expect(q('ㅌㅇㅌㅂ')).toEqual(['cm39/campaign:106601']);
    expect(q('교묘한 스텝')).toEqual(['cm39/revision-6191261:group-leader']);
    expect(filterItems(items, { query: '트윈', pace: '2' }, targets)).toEqual([]);
  });
});

describe('목표·덱 요청(intent payload)', () => {
  const suzuka = items[0]!;
  const revision = items.find((i) => i.id === REVISION)!;
  it('goal.setActive: 대회 + 각질 + 필수 스킬 id + 주자 한정 공략의 주자', () => {
    expect(goalRequest(suzuka, '이름')).toEqual({
      race: { kind: 'competition', competitionId: 'cm39' },
      pace: 'escape',
      name: '이름',
      // 원래 필수 4개 + 원문 우선순위의 필수(앵글링×스키밍·훌륭한 진수성찬! 계승)
      required: ['201262', '200452', '210052', '201601', '900201', '910681'],
      runnerCardId: '100202',
      guideKey: 'cm39/campaign',
    });
    expect(goalRequest(revision, 'x').required).toEqual([]);
    expect(goalRequest(revision, 'x')).not.toHaveProperty('runnerCardId');
  });
  it('id를 못 맞춘 스킬은 지정에서 뺀다', () => {
    const item: GuideItem = {
      ...suzuka,
      group: {
        ...suzuka.group,
        required: [
          { id: null, name: '없음' },
          { id: '1', name: 'a' },
          { id: '1', name: 'a' },
        ],
      },
    };
    expect(requiredSkillIds(item)).toEqual(['1']);
  });
  it('deck.designFor: 주자 + 필수 → 편성 목표 → 추천 순서, 중복 없음', () => {
    const r = deckRequest(suzuka, null, null)!;
    expect(r.cardId).toBe('100202');
    expect(r.targetSkills!.slice(0, 4)).toEqual(['201262', '200452', '210052', '201601']);
    expect(new Set(r.targetSkills).size).toBe(r.targetSkills!.length);
    const preset = revision.presets[0]!;
    const rr = deckRequest(revision, preset, '113301')!;
    expect(rr.cardId).toBe('113301');
    expect(rr.targetSkills!.slice(0, 4)).toEqual(preset.targets.map((t) => t.id));
  });
  it('덱 설계에 본육성 편성 제안을 붙인다(GDE-03: 미보유는 첫 장만 대여 칸)', () => {
    const chrono = items.find((i) => i.id === 'cm39/campaign:113301')!;
    // 첫 본육성 편성 '공략 기반 기본 편성' = 30242·30209·30256·30234·30233·30257
    const owned = (id: string) => ['30242', '30256', '30257'].includes(id);
    const r = deckRequest(chrono, null, null, owned)!;
    expect(r.mainDeck).toEqual(['30242', '30256', '30257', null, null, '30209']);
    // 보유 판정을 넘기지 않으면 제안하지 않는다
    expect(deckRequest(chrono, null, null)!.mainDeck).toBeUndefined();
    // 고른 편성이 본육성이면 그 편성(fine)
    const fine = chrono.presets[1]!;
    expect(deckRequest(chrono, fine, null, () => true)!.mainDeck).toEqual(fine.cards);
    // 인자작 편성만 있는 공략(개정 공략)은 제안 없음
    expect(
      deckRequest(revision, revision.presets[0]!, '113301', () => true)!.mainDeck,
    ).toBeUndefined();
  });
  it('주자 없는 공략은 현재 목표의 주자가 없으면 덱으로 보낼 수 없다', () => {
    expect(deckRequest(revision, null, null)).toBeNull();
  });
});

describe('대회 선택', () => {
  const comp = (id: string, krDate: string, endKr: string) =>
    ({ id, name: id, dates: { krDate, krEstimated: null, jpDate: null }, endKr }) as Competition;
  const comps = [comp('a', '2026-11-13', '2026-11-19'), comp('b', '2026-12-20', '2026-12-26')];
  const g = (eventId: string) => ({ eventId }) as Pick<GuideFile, 'eventId'>;
  it('공략이 있는 대회만 최신순, 종료 표시', () => {
    const opts = eventOptions([g('a'), g('b'), g('a'), g('zz')], comps, '2026-12-10');
    expect(opts.map((o) => [o.id, o.ended])).toEqual([
      ['b', false],
      ['a', true],
      ['zz', false],
    ]);
  });
  it('기본: 끝나지 않은 가장 가까운 대회, 없으면 가장 최근', () => {
    expect(defaultEvent(eventOptions([g('a'), g('b')], comps, '2026-12-10'))).toBe('b');
    expect(defaultEvent(eventOptions([g('a')], comps, '2026-12-10'))).toBe('a');
    expect(defaultEvent([])).toBeNull();
  });
});

describe('GuideFile v3: cm39 목표 값(디시 일섭 공략 6084769·6084770·6084775·6084776)', () => {
  const t = (id: string) => itemTargets(items.find((i) => i.id === id)!);
  it('모든 공략이 v3로 읽힌다', () => {
    expect(guides.every((g) => g.schemaVersion === 3)).toBe(true);
  });
  it('각질별 목표 스탯·온존 컷(사용자 지정: 도주·선행 1700, 선입·추입 1650), 가속 개수는 원문에 없어 null', () => {
    const row = (id: string) => {
      const x = t(id);
      return [
        x.stats.speed,
        x.stats.stamina,
        x.stats.power,
        x.stats.guts,
        x.stats.wit,
        x.staminaCut,
        x.accelMin,
      ];
    };
    expect(row('cm39/campaign:100202')).toEqual([1850, 1700, 1600, 1100, 1300, 1700, null]);
    expect(row('cm39/campaign:group-front')).toEqual([1850, 1700, 1600, 1100, 1300, 1700, null]);
    expect(row('cm39/campaign:113301')).toEqual([1850, 1500, 1700, 1200, 1300, 1700, null]);
    expect(row('cm39/campaign:group-stalker')).toEqual([1850, 1400, 1700, 1200, 1300, 1650, null]);
    expect(row('cm39/campaign:group-closer')).toEqual([1850, 1500, 1700, 1200, 1300, 1650, null]);
  });
  it('우선순위: 원문 순서, "초반 가속"·"힐 스킬"은 분류 참조(프로필 없으면 pending)', () => {
    const esc = t('cm39/campaign:100202');
    expect(esc.prioritySource).toBe('guide');
    expect(esc.prioritizedSkillIds.slice(0, 3)).toEqual([
      '900201', // 앵글링×스키밍
      '201262', // 위험 회피(사행 3종 펼침, 초반 가속은 프로필이 없어 건너뜀)
      '200452',
    ]);
    expect(esc.pendingCategories).toEqual(['early-accel', 'heal']);
    const group = items.find((i) => i.id === 'cm39/campaign:100202')!.group;
    expect(group.priority[1]).toEqual({ id: null, name: '초반 가속', category: 'early-accel' });
    expect(group.priority.find((r) => r.name === '반짝이는 별의 보드빌')?.id).toBe('900051');
  });
  it('선입 우선순위는 선입·추입 글에서 합성(추입 전용 스킬 없음)', () => {
    const st = t('cm39/campaign:group-stalker');
    expect(st.prioritySource).toBe('guide');
    expect(st.prioritizedSkillIds[0]).toBe('900591'); // 저편, 그 너머로…
    expect(st.prioritizedSkillIds).toContain('201382'); // 선입 직선○
    expect(st.prioritizedSkillIds).not.toContain('201452'); // 추입 직선○
    expect(hasTargets(t(REVISION))).toBe(false);
  });
});

describe('시나리오 탭 선택(GDE-04)', () => {
  const sc = (id: string, order: number) =>
    ({
      id,
      nameKo: id,
      aliases: [],
      order,
      dates: { krDate: '2026-01-01', krEstimated: null, jpDate: null },
      evidence: ['x'],
    }) as TrainingScenario;
  const listed = [sc('ura', 1), sc('mujinto', 11), sc('legends', 10)];
  const gim = ScenarioGimmick.parse({
    id: 'a',
    scenarioId: 'legends',
    name: 'a',
    timing: { kind: 'turns', from: 1, to: 2 },
    choices: ['x'],
    reason: 'r',
    source: 'https://example.com',
    checkedAt: '2026-12-12',
  });
  it('최근 출시 순, 기본은 기믹이 있는 가장 최근 시나리오', () => {
    const r = scenarioChoice(listed, [gim], null);
    expect(r.options.map((s) => s.id)).toEqual(['mujinto', 'legends', 'ura']);
    expect(r.current?.id).toBe('legends');
  });
  it('요청한 시나리오 우선, 기믹이 없으면 가장 최근, 목록이 비면 null', () => {
    expect(scenarioChoice(listed, [gim], 'ura').current?.id).toBe('ura');
    expect(scenarioChoice(listed, [], null).current?.id).toBe('mujinto');
    expect(scenarioChoice([], [gim], null).current).toBeNull();
  });
  it("'미출시 포함'이어도 기본은 나온 시나리오. 요청하면 나오지 않은 것도 고른다", () => {
    const isOut = (s: TrainingScenario) => s.id !== 'legends';
    const ura = { ...gim, id: 'u', scenarioId: 'ura' };
    const pick = (gimmicks: (typeof gim)[], requested: string | null) =>
      scenarioChoice(listed, gimmicks, requested, isOut).current?.id;
    expect(pick([gim, ura], null)).toBe('ura');
    expect(pick([gim, ura], 'legends')).toBe('legends');
    expect(pick([gim], null)).toBe('legends');
  });
});

describe('참고 자료 링크', () => {
  it('같은 주소·같은 시나리오는 한 번만, 출처가 없는 시나리오는 뺀다', () => {
    const link = (url: string) => ({ url, label: url });
    const scenario = (id: string, source: string | null) => ({ id, name: id, source });
    const refs = guideReferences([
      { links: [link('a'), link('b')], scenario: scenario('x', 's') },
      { links: [link('a')], scenario: scenario('x', 's') },
      { links: [], scenario: scenario('y', null) },
      { links: [], scenario: null },
    ] as unknown as GuideFile[]);
    expect(refs.links.map((l) => l.url)).toEqual(['a', 'b']);
    expect(refs.scenarios).toEqual([{ id: 'x', name: 'x', source: 's' }]);
  });
});

describe('1월 챔피언스 미팅(cm40) 유튜브 공략', () => {
  const targetsOf = async (pace: '1' | '2' | '3' | '4', runnerCardId: string | null = null) =>
    guideTargetsFor(await client.guides('cm40'), {
      target: { kind: 'competition', competitionId: 'cm40' },
      pace,
      runnerCardId,
    })!;

  it('도주·선행·추입 목표가 유튜브 공략을 쓴다', async () => {
    const got = await Promise.all((['1', '2', '4'] as const).map((p) => targetsOf(p)));
    expect(got.map((t) => [t.itemId, t.stats.stamina, t.staminaCut])).toEqual([
      ['cm40/youtube:group-front', 1600, 1200],
      ['cm40/youtube:group-leader', 1400, 1150],
      ['cm40/youtube:group-closer', 1300, 1050],
    ]);
    expect(got[2]!.prioritizedSkillIds[0]).toBe('203902');
    expect(got.every((t) => t.prioritySource === 'guide')).toBe(true);
  });
  it('선입 목표는 먼저 등록한 공략을 그대로 쓴다', async () => {
    expect((await targetsOf('3')).guideKey).toBe('cm40/campaign');
    expect((await targetsOf('3', '109701')).itemId).toBe('cm40/campaign:109701');
  });
  it('선입 목표에서 유튜브 공략을 고르면 그 값을 쓴다', async () => {
    const files = await client.guides('cm40');
    const goal = {
      target: { kind: 'competition' as const, competitionId: 'cm40' },
      pace: '3' as const,
      runnerCardId: null,
      guideKey: 'cm40/youtube',
    };
    const t = guideTargetsFor(files, goal)!;
    expect([t.itemId, t.stats.stamina, t.staminaCut]).toEqual([
      'cm40/youtube:group-stalker',
      1300,
      1060,
    ]);
    expect(guideTargetsFor(files, { ...goal, runnerCardId: '109701' })!.itemId).toBe(
      'cm40/youtube:109701',
    );
  });
  it('다른 공략에도 있는 주자와 각질 공통만 겹친 항목으로 본다', async () => {
    const list = guideItems(await client.guides('cm40'));
    expect([...repeatedItems(list)]).toEqual([
      'cm40/campaign:109701',
      'cm40/campaign:group-stalker',
      'cm40/youtube:109701',
      'cm40/youtube:group-stalker',
    ]);
    expect(repeatedItems(items).size).toBe(0);
  });
  it('id를 못 찾은 스킬은 넣지 않는다', async () => {
    const file = (await client.guides('cm40')).find((g) => g.key === 'cm40/youtube')!;
    const refs = file.groups.flatMap((g) => [
      ...g.required,
      ...g.recommended,
      ...g.conditional,
      ...g.parentSkills,
      ...g.priority,
    ]);
    expect(refs.filter((r) => r.id == null)).toEqual([]);
  });
});

describe('1월 챔피언스 미팅(cm40) 선입 공략', () => {
  const STILL = '109701';
  /** 스틸 인 러브의 진화 스킬과 그 발동 조건(충동) */
  const STILL_ONLY = ['109701211', '203781'];
  const targetsOf = async (runnerCardId: string | null) =>
    guideTargetsFor(await client.guides('cm40'), {
      target: { kind: 'competition', competitionId: 'cm40' },
      pace: '3',
      runnerCardId,
    })!;

  it('스틸 인 러브 전용 필수는 스틸 인 러브에게만 요구한다', async () => {
    const list = guideItems(await client.guides('cm40')).filter(
      (i) => i.guide.key === 'cm40/campaign',
    );
    expect(list.map((i) => i.id)).toEqual([
      `cm40/campaign:${STILL}`,
      'cm40/campaign:group-stalker',
    ]);
    const [still, common] = list.map(requiredSkillIds);
    expect(still!.slice(0, 2)).toEqual(STILL_ONLY);
    expect(common!.filter((id) => STILL_ONLY.includes(id))).toEqual([]);
    expect((await targetsOf(STILL)).prioritizedSkillIds.slice(0, 2)).toEqual(STILL_ONLY);
    // 다른 주자(러브즈 온리 유)와 주자를 정하지 않은 목표는 공통 값을 쓴다
    for (const runner of ['113201', null]) {
      const t = await targetsOf(runner);
      expect(t.itemId).toBe('cm40/campaign:group-stalker');
      expect(t.prioritizedSkillIds.filter((id) => STILL_ONLY.includes(id))).toEqual([]);
    }
  });

  it('계속 계속 반짝여서는 공통에서 필수, 가속이 충분한 스틸 인 러브는 조건부', async () => {
    const [still, common] = guideItems(await client.guides('cm40')).map(({ group }) =>
      [group.required, group.conditional, group.parentSkills].map((refs) =>
        refs.some((s) => s.id === '92111091'),
      ),
    );
    // [필수, 조건부, 계승기]
    expect(common).toEqual([true, false, true]);
    expect(still).toEqual([false, true, true]);
  });
});

describe('스킬 이유와 근거(GDE-05): 실제 공략 전체', async () => {
  const [index, details, competitions, catalog, all] = await Promise.all([
    client.load('skillIndex'),
    client.load('skillDetails'),
    client.load('competitions'),
    client.catalog(),
    client.guides(),
  ]);
  const skills = buildSkillIndex(index, details).all;
  const byId = new Map(details.items.map((d) => [d.id, d]));
  const cases = await Promise.all(
    guideItems(all).map(async (item) => {
      const { courseKey } = competitions.items.find((c) => c.id === item.guide.eventId)!;
      const card = item.runner && catalog.card(item.runner.cardId);
      const profile = guideProfile(item, {
        skills,
        details: byId,
        competitions: competitions.items,
        course: (await client.course(courseKey!)).course,
        runnerSkillIds: card ? [...card.skills.unique, ...card.skills.evolution] : [],
      })!;
      const g = item.group;
      const lists = [g.required, g.recommended, g.conditional, g.parentSkills, g.priority];
      const refs = [...lists, item.runner?.priority ?? []].flat();
      return { item, profile, ids: [...new Set(refs.flatMap((s) => (s.id ? [s.id] : [])))] };
    }),
  );

  it.each(cases.map((c) => [c.item.id, c] as const))(
    '%s: 이유는 40자까지, 앱 판정과 어긋나는 스킬은 없다',
    (_, { item, profile, ids }) => {
      const ranks = guideRanks(item);
      for (const id of ids) {
        const valuation = profile.skills[profile.index[id]!]!;
        expect(skillConflict(valuation), id).toBeNull();
        for (const rank of [null, ranks.get(id) ?? null]) {
          const line = skillReason({ rank, valuation, course: profile.course });
          if (line != null) expect(line.length, line).toBeLessThanOrEqual(REASON_MAX);
        }
      }
    },
  );

  it('공략이 순서를 정하지 않았으면 순위를 말하지 않는다', () => {
    expect(guideRanks(items.find((i) => i.id === REVISION)!).size).toBe(0);
  });

  it('근거: 참고한 글 수와 기준 서버. 서버를 모르면 비운다', () => {
    const evidence = (key: string) => guideEvidence(all.find((g) => g.key === key)!);
    expect(evidence('cm40/campaign')).toEqual({
      articles: 9,
      server: 'jp',
      checkedAt: '2026-12-23',
    });
    expect(evidence('cm39/revision-6191261')).toMatchObject({ articles: 1, server: null });
  });
});
