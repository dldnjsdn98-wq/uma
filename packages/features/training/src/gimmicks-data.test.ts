/**
 * TRN-08: 기본 기믹 데이터(`guides/scenario-gimmicks.json`, T08 #122)로 턴 기준 카드가 뜨는지(실제 생성 파일).
 * 시나리오 id(덱 설정 값·예전 이름) → 턴(HUD 시기 글자) → 카드, 숨김, 시점이 지나면 사라짐.
 */
import { describe, expect, it } from 'vitest';
import { mergeGimmicks, EMPTY_GIMMICK_EDITS } from '@uma/domain/guides';
import { parseTrainingDate, resolveScenario, scenarioOptions } from '@uma/domain/training';
import { ScenarioGimmicksFile, ScenariosFile } from '@uma/schema/data';
import gimmicksJson from '../../../data/generated/guides/scenario-gimmicks.json';
import scenariosJson from '../../../data/generated/scenarios.json';
import { gimmickCards } from './model.ts';

const gimmicks = ScenarioGimmicksFile.parse(gimmicksJson).items;
const scenarios = ScenariosFile.parse(scenariosJson).items;
const merged = mergeGimmicks(gimmicks, EMPTY_GIMMICK_EDITS);

const cardsAt = (scenario: string, date: string, items = merged) =>
  gimmickCards(items, {
    scenarioId: resolveScenario(scenario, scenarios)?.id ?? null,
    turn: parseTrainingDate(date)?.turn ?? null,
  });

describe('기본 기믹 데이터 → 턴 기준 카드', () => {
  it('모든 기믹의 시나리오 id가 시나리오 목록에 있고, 턴이 육성 턴 범위(1~78) 안', () => {
    const ids = new Set(scenarios.map((s) => s.id));
    expect(gimmicks.length).toBeGreaterThan(0);
    for (const g of gimmicks) {
      expect(ids.has(g.scenarioId), `${g.scenarioId}/${g.id}`).toBe(true);
      if (g.timing.kind === 'turns') {
        expect(g.timing.from).toBeGreaterThanOrEqual(1);
        expect(g.timing.to).toBeLessThanOrEqual(78);
      }
    }
  });

  it('무인도: HUD "시니어급 2월 전반"(턴 51)에 고유 Lv 카드, 다음 턴에는 사라진다', () => {
    const at = cardsAt('mujinto', '시니어급 2월 전반');
    const want = merged.find((g) => g.scenarioId === 'mujinto' && g.id === 'unique-lv-feb')!;
    expect(at.map((c) => c.key)).toContain(want.key);
    expect(at.find((c) => c.key === want.key)!.choices).toEqual(want.choices);
    expect(cardsAt('mujinto', '시니어급 2월 후반').map((c) => c.key)).not.toContain(want.key);
  });

  it("무인도: '트레센섬 인증마크'는 시니어 9월 전반에만 뜬다(한국 서버 육성 기록)", () => {
    const names = (date: string) =>
      cardsAt('mujinto', date).flatMap((c) => (c.deadline ? [] : [c.name]));
    expect(names('시니어급 9월 전반')).toEqual(['트레센섬 인증마크']);
    for (const date of ['시니어급 1월 전반', '시니어급 8월 후반', '시니어급 9월 후반'])
      expect(names(date)).not.toContain('트레센섬 인증마크');
  });

  it('무인도: 고유 스킬 Lv의 조건은 마감 6~7턴 전부터 마감까지 한 줄로 알린다(T28 G7)', () => {
    const lines = (date: string) =>
      cardsAt('mujinto', date)
        .filter((c) => c.deadline)
        .map((c) => `${c.name} / ${c.timing}`);
    const feb = '고유 스킬 Lv업: 팬 6만 / 시니어 2월 전반까지';
    const apr = '고유 스킬 Lv업: 팬 7만·이사장 우정 / 시니어 4월 전반까지';
    const dec = '고유 스킬 Lv업: 팬 12만 / 시니어 12월 후반까지';
    expect(lines('클래식급 10월 후반')).toEqual([]);
    expect(lines('클래식급 11월 전반')).toEqual([feb]);
    expect(lines('클래식급 12월 후반')).toEqual([feb]);
    expect(lines('시니어급 1월 전반')).toEqual([feb, apr]);
    expect(lines('시니어급 2월 전반')).toEqual([feb, apr]);
    expect(lines('시니어급 4월 전반')).toEqual([apr]);
    expect(lines('시니어급 4월 후반')).toEqual([]);
    expect(lines('시니어급 8월 후반')).toEqual([]);
    expect(lines('시니어급 9월 전반')).toEqual([dec]);
    expect(lines('시니어급 12월 후반')).toEqual([dec]);
  });

  it('시니어 4월의 조건에만 이사장 우정을 채웠는지 적고, 모르면 기준만 둔다(B10a)', () => {
    const at = (scenarioId: string, turn: number, director: 'met' | 'short' | null) =>
      gimmickCards(merged, { scenarioId, turn, director }).map((c) => [c.key, c.director]);
    for (const director of ['met', 'short'] as const) {
      expect(at('mujinto', 51, director)).toEqual([
        ['mujinto/unique-lv-feb', undefined],
        ['mujinto/unique-lv-apr', director],
      ]);
      for (const id of ['daihoshoku', 'mecha', 'onsen'])
        expect(at(id, 55, director)).toContainEqual([`${id}/unique-lv-apr`, director]);
      for (const { id } of scenarios)
        for (let turn = 1; turn <= 78; turn++)
          for (const [key, said] of at(id, turn, director))
            expect(said).toBe(key!.endsWith('/unique-lv-apr') ? director : undefined);
    }
    for (const turn of [49, 55])
      expect(gimmickCards(merged, { scenarioId: 'mujinto', turn, director: null })).toEqual(
        gimmickCards(merged, { scenarioId: 'mujinto', turn }),
      );
  });

  it('예전에 저장한 시나리오 이름(별칭)도 같은 카드', () => {
    expect(cardsAt("프로젝트 L'Arc", '클래식급 1월 전반').map((c) => c.name)).toEqual(
      cardsAt('larc', '클래식급 1월 전반').map((c) => c.name),
    );
    expect(cardsAt('larc', '클래식급 1월 전반').length).toBeGreaterThan(0);
  });

  it('다른 시나리오의 기믹은 안 나오고, 시나리오를 모르면 아무것도 없다', () => {
    const ura = cardsAt('ura', '시니어급 2월 전반');
    expect(ura).toEqual([]);
    expect(cardsAt('', '시니어급 2월 전반')).toEqual([]);
  });

  it('온천: 한국 출시 전에는 고를 수 있는 시나리오에 없고, 지금 나온 시나리오의 카드에 섞이지 않는다', () => {
    const ids = (today: string) =>
      scenarioOptions(scenarios, { includeUpcoming: false, today }).map((s) => s.id);
    const onsen = scenarios.find((s) => s.id === 'onsen')!;
    const release = onsen.dates.krDate ?? onsen.dates.krEstimated!;
    expect(ids('2026-12-25')).not.toContain('onsen');
    expect(ids(`${Number(release.slice(0, 4)) + 1}${release.slice(4)}`)).toContain('onsen');
    expect(merged.some((g) => g.scenarioId === 'onsen')).toBe(true);
    for (const id of ids('2026-12-25'))
      for (const c of cardsAt(id, '시니어급 2월 전반')) expect(c.key).not.toMatch(/^onsen\//);
    expect(cardsAt('onsen', '시니어급 2월 전반').map((c) => c.key)).toEqual([
      'onsen/unique-lv-feb',
    ]);
  });

  it('사용자가 추천 선택을 모두 숨기면 그 카드는 안 나온다', () => {
    const g = gimmicks.find((x) => x.scenarioId === 'mujinto' && x.id === 'unique-lv-feb')!;
    const edited = mergeGimmicks(gimmicks, {
      edits: {
        [`${g.scenarioId}/${g.id}`]: {
          choices: g.choices.map((text) => ({ text, hidden: true })),
          reason: null,
          memo: '',
          base: { choices: [...g.choices], reason: g.reason },
        },
      },
      added: [],
    });
    expect(cardsAt('mujinto', '시니어급 2월 전반', edited).map((c) => c.name)).not.toContain(
      g.name,
    );
  });
});

describe('무인도 건설 계획(B11)', () => {
  const BALANCED = ['speed', 'stamina', 'power', 'guts', 'wit', 'friend'] as const;
  const SP2 = ['speed', 'speed', 'power', 'power', 'wit', 'friend'] as const;
  /** APK 473 기기 점검의 덱(TC-133) */
  const NO_STAMINA = ['speed', 'speed', 'power', 'guts', 'wit', 'friend'] as const;
  type At = Parameters<typeof gimmickCards>[1];
  const plans = (turn: number, x: Partial<At> = {}, items = merged) =>
    gimmickCards(items, { scenarioId: 'mujinto', turn, ...x }).filter((c) =>
      c.key.startsWith('mujinto/plan-'),
    );
  const START = [2, 12, 24, 36, 48];

  it('덱을 알면 그 덱의 편성만 보인다. 조건은 편성의 글이 아니라 따로 적는다', () => {
    for (const turn of START) {
      const [own] = plans(turn, { deckTypes: SP2 });
      expect(own!.deck).toBe('스피드 2·파워 2 덱');
      expect(own!.choices).toHaveLength(1);
      const [base] = plans(turn, { deckTypes: BALANCED });
      expect(base!.deck).toBeUndefined();
      for (const c of [...own!.choices, ...base!.choices]) expect(c).not.toContain('덱');
    }
  });
  it('스태미나 카드가 없는 덱에는 지을 수 있는 편성 하나만 보인다(D501)', () => {
    const less = '스태미나 카드 없는 덱';
    expect(
      START.map((turn) => plans(turn, { deckTypes: NO_STAMINA }).map((c) => [c.deck, c.choices])),
    ).toEqual([
      [[undefined, ['스피드·스태미나·파워·근성 1']]],
      [[less, ['바다의 집·지능 1, 스피드·파워 2']]],
      [[less, ['스피드·파워 3(본능), 스태미나·근성 2']]],
      // 시설은 계획마다 한 단계씩 오른다: 스태미나는 3까지다. 게임의 자동 설정과 같다
      [[less, ['스피드·파워 4(본능), 스태미나 3']]],
      [[less, ['스피드·파워 5(본능), 근성 3']]],
    ]);
  });
  it('보인 편성을 계획 1부터 따르면 모두 지을 수 있다: 시설은 계획마다 한 단계씩 오른다(D501)', () => {
    type Types = NonNullable<At['deckTypes']>;
    /** 편성의 글대로 지은 뒤의 시설 레벨. 레벨이 없으면(남는 칸) 한 단계 오른다 */
    const build = (built: Record<string, number>, choice: string) => {
      const next = { ...built };
      for (const part of choice.replace(/\([^)]*\)/g, '').split(', ')) {
        const [, names, level] = /^(?:남는 칸은 )?(\S+|바다의 집\S*)(?: (\d))?$/.exec(part)!;
        for (const name of names!.split('·')) {
          const up = (built[name] ?? 0) + 1;
          expect(level ? Number(level) : up, `${choice}: ${name}`).toBe(up);
          next[name] = up;
        }
      }
      return next;
    };
    const follow = (deckTypes: Types) =>
      START.reduce<Record<string, number>>((built, turn) => {
        const { choices } = plans(turn, { deckTypes })[0]!;
        expect(choices, `${turn}턴 ${deckTypes.join()}`).toHaveLength(1);
        return build(built, choices[0]!);
      }, {});
    expect(follow(BALANCED)).toMatchObject({ 스피드: 5, 스태미나: 5, 파워: 4 });
    expect(follow(SP2)).toMatchObject({ 파워: 5, 근성: 5, 스피드: 4 });
    // 스태미나 카드가 없는 덱 모두. 스피드 3·파워 2처럼 더 많이 넣은 덱도 계획 1부터 같은 길이다
    for (let speed = 0; speed <= 6; speed++)
      for (let power = 0; speed + power <= 6; power++) {
        if (speed === 2 && power === 2) continue;
        const rest = 6 - speed - power;
        const deck = (['speed', 'power', 'wit'] as const).flatMap((type, i) =>
          Array.from({ length: [speed, power, rest][i]! }, () => type),
        );
        expect(follow(deck)).toMatchObject({ 스피드: 5, 파워: 5, 스태미나: 3, 근성: 3 });
      }
  });
  it('스태미나 카드가 있는 기본 덱의 편성은 그대로다(D501)', () => {
    expect(START.map((turn) => plans(turn, { deckTypes: BALANCED })[0]!.choices)).toEqual([
      ['스피드·스태미나·파워·근성 1'],
      ['바다의 집·지능 1, 스피드·스태미나 2'],
      ['스피드·스태미나 3(본능), 남는 칸은 파워·근성'],
      ['스피드·스태미나 4(본능), 파워 3'],
      ['스피드·스태미나 5(본능), 파워 4(또는 파워·근성 3)'],
    ]);
  });
  it('덱을 모르면 지금처럼 모두 보인다', () => {
    for (const turn of START) {
      const g = merged.find((x) => x.key === plans(turn)[0]!.key)!;
      expect(plans(turn, { deckTypes: null })[0]!.choices).toEqual(g.choices);
      expect(plans(turn)[0]!.choices).toEqual(g.choices);
    }
  });
  it('이미 골랐으면 그 카드만 숨는다', () => {
    for (const turn of START) {
      expect(plans(turn + 1)).toHaveLength(1);
      expect(plans(turn + 1, { planChosen: true })).toEqual([]);
    }
    const at = (planChosen: boolean) =>
      gimmickCards(merged, { scenarioId: 'mujinto', turn: 36, planChosen }).map((c) => c.key);
    expect(at(true)).toEqual(at(false).filter((k) => !k.startsWith('mujinto/plan-')));
    expect(at(true)).toContain('mujinto/classic-camp-ticket');
  });
  it('사용자가 고친 편성은 줄이지 않는다', () => {
    const g = gimmicks.find((x) => x.scenarioId === 'mujinto' && x.id === 'plan-3')!;
    const edited = mergeGimmicks(gimmicks, {
      edits: {
        'mujinto/plan-3': {
          choices: [...g.choices, '내 편성'].map((text) => ({ text, hidden: false })),
          reason: null,
          memo: '',
          base: { choices: [...g.choices], reason: g.reason },
        },
      },
      added: [],
    });
    expect(plans(24, { deckTypes: SP2 }, edited)[0]!.choices).toEqual([...g.choices, '내 편성']);
  });
  it('다른 시나리오의 카드는 덱이나 계획 때문에 바뀌지 않는다', () => {
    for (const { id } of scenarios.filter((s) => s.id !== 'mujinto'))
      for (let turn = 1; turn <= 78; turn++)
        expect(
          gimmickCards(merged, { scenarioId: id, turn, deckTypes: SP2, planChosen: true }),
        ).toEqual(gimmickCards(merged, { scenarioId: id, turn }));
  });
});
