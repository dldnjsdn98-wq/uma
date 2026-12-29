/** 시나리오 이벤트(sources/scenario-events.json, T28 G2) → events/scenario.json. 인벤에 없어 손으로 적는다 */
import { z } from 'zod';
import {
  EventOutcome,
  EventReward,
  SourceRef,
  type ScenarioEventsFile,
  type TrainingEvent,
} from '@uma/schema/data';
import { checkSkill } from '../collect/inven/id-check';
import { hash8 } from '../collect/inven/normalize';
import { titleKey } from './extra-events';

export const ScenarioEventsSource = z
  .object({
    note: z.string(),
    sources: z.array(SourceRef.required({ checkedAt: true })).min(1),
    items: z.array(
      z
        .object({
          scenarioId: z.string().min(1),
          nameKo: z.string().min(1),
          /** 화면의 순서대로. 결과를 확인하지 못한 선택지는 outcomes가 비어 있다 */
          choices: z
            .array(
              z
                .object({
                  label: z.string().min(1),
                  outcomes: z.array(
                    EventOutcome.omit({ raw: true }).extend({
                      rewards: z.array(EventReward).min(1),
                    }),
                  ),
                })
                .strict(),
            )
            .min(2),
          reason: z.string().min(1),
        })
        .strict(),
    ),
  })
  .strict();

export function buildScenarioEvents(
  src: unknown,
  known: {
    scenarioIds: ReadonlySet<string>;
    skills: readonly { id: string; name: string }[];
    common: readonly TrainingEvent[];
  },
): ScenarioEventsFile {
  const { note, sources, items } = ScenarioEventsSource.parse(src);
  const skillNames = new Map(known.skills.map((s) => [s.id, s.name]));
  const commonTitles = new Set(known.common.map((e) => titleKey(e.nameKo)));
  return {
    schemaVersion: 1,
    meta: { sources, notes: [note] },
    items: items.map(({ scenarioId, nameKo, choices }) => {
      const label = `시나리오 이벤트 ${scenarioId} "${nameKo}"`;
      if (!known.scenarioIds.has(scenarioId)) throw new Error(`${label}: 없는 시나리오`);
      if (commonTitles.has(titleKey(nameKo)))
        throw new Error(`${label}: 인벤 공통 이벤트에도 있음. scenario-events.json에서 지우세요`);
      for (const r of choices.flatMap((c) => c.outcomes.flatMap((o) => o.rewards)))
        if (
          (r.type === 'skillHint' || r.type === 'skill') &&
          (!r.skillId ||
            checkSkill({ skillId: r.skillId, nameKo: r.nameKo }, skillNames) !== 'match')
        )
          throw new Error(`${label}: 스킬 id와 이름이 맞지 않음(${r.nameKo})`);
      return {
        id: `g0-${hash8(`${scenarioId}|${nameKo}`)}`,
        scenarioId,
        nameKo,
        step: null,
        condition: null,
        choices: choices.map((c, index) => ({
          index,
          label: c.label,
          kind: 'choice' as const,
          outcomes: c.outcomes.map((o) => ({ ...o, raw: [] })),
        })),
        jpRef: null,
      };
    }),
  };
}
