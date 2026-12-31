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
