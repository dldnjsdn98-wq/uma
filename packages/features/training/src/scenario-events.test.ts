/** 무인도의 시나리오 이벤트 둘(T28 G2): 실제 자료로 화면의 글자를 알아보고 결과를 보이는지 */
import { describe, expect, it } from 'vitest';
import {
  buildEventIndex,
  buildSkillDictionary,
  choiceOutcome,
  replay,
  summarizeChoice,
  type TrainingEntry,
} from '@uma/domain/training';
import { ScenarioEventsFile, TrainingEventsCommonFile, TrainingEventsFile } from '@uma/schema/data';
import chara from '../../../data/generated/events/chara/100101.json';
import common from '../../../data/generated/events/common.json';
import scenario from '../../../data/generated/events/scenario.json';
import { noChoiceText } from './choice-advice-view.ts';
import { describeChoice } from './model.ts';

const events = buildEventIndex({
  supports: [],
  // 육성마를 알면 공통 이벤트는 그 육성마의 것만 남는다
  chara: { id: '100101', file: TrainingEventsFile.parse(chara) },
  common: TrainingEventsCommonFile.parse(common),
  scenario: ScenarioEventsFile.parse(scenario).items,
});
const ctx = { events, skills: buildSkillDictionary([]) };
const shown = (key: string, seq: number, title: string, choices: string[]): TrainingEntry => ({
  kind: 'event',
  key,
  seq,
  at: seq * 60_000,
  title,
  choices,
});
const TUCKER = ['무인도 개척에 도움이 될 것 같은 책', '트레센섬의 멋진 사진집'];
const outcome = (log: TrainingEntry[]) =>
  choiceOutcome({
    state: replay(log, ctx),
    events,
    tiers: null,
    gradeOf: () => 'core',
    energy: 80,
    mood: 'best',
    gaps: null,
  });
const effects = (id: string) =>
  events.byId(id)!.event.choices.map((c) => describeChoice(summarizeChoice(c)));

describe('시나리오 이벤트', () => {
  it("'터커 씨의 포상!': 책의 발전 Pt를 보이고, 같은 이벤트라고 하지 않는다", () => {
    const log = [shown('a', 1, '터커 씨의 포상!', TUCKER)];
    const { current } = replay(log, ctx);
    expect(current).toMatchObject({ sure: true });
    expect(effects(current!.eventId!)).toEqual([['스킬 Pt +3', '발전 Pt +80'], ['스킬 Pt +3']]);
    expect(outcome(log)).toEqual({ pick: null, none: { why: 'unclear' } });
    // 외출마다 다시 나온다
    const again = [...log, shown('b', 9, '터커 씨의 포상!', TUCKER)];
    expect(replay(again, ctx).current?.eventId).toBe(current!.eventId);
    expect(outcome(again)).toEqual(outcome(log));
  });

  it("'트레센섬 인증마크': 모르는 결과를 모른다고 하고 권하지 않는다", () => {
    // 한 글자를 잘못 읽었고, 여섯 가운데 아래의 넷만 읽었다
    const log = [
      shown('a', 1, '트레센섬 인증아크', [
        '메지로 라이언',
        '사쿠라 치요노 오',
        '타마모 크로스',
        '터커 브라인',
      ]),
    ];
    const { current } = replay(log, ctx);
    expect(current).toMatchObject({ sure: true });
    expect(effects(current!.eventId!)).toEqual([
      ['결과 모름'],
      ['결과 모름'],
      ['결과 모름'],
      ['결과 모름'],
      ['힌트 꼬리 솟구쳐 오르기 Lv1'],
      ['힌트 텐션 오르는데! Lv1'],
    ]);
    const o = outcome(log);
    expect(o).toEqual({ pick: null, none: { why: 'unknown' } });
    expect(noChoiceText(o!.none!)).toBeTruthy();
  });
});
