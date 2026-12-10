/**
 * 인벤 원문 보정 표(sources/training-events-kr/overrides.json).
 * 인벤 원본·캐시는 그대로 두고, 정규화 단계에서 확인된 오류만 고친다 → 다음 수집 때도 유지된다.
 * 적용할 곳을 못 찾은 보정은 오류로 멈춘다(인벤이 고쳤거나 문구가 바뀐 것이므로 표를 정리해야 함).
 */
import { z } from 'zod';
import type { TrainingEvent } from '@uma/schema/data';

export const SkillIdOverride = z
  .object({
    kind: z.enum(['chara', 'support', 'common']),
    ownerIds: z.array(z.string().regex(/^\d+$/)).min(1),
    /** 이벤트명(단계 번호 제외) */
    event: z.string().min(1),
    /** 선택지 index(0부터) */
    choice: z.number().int().nonnegative(),
    fromSkillId: z.string().regex(/^\d+$/),
    toSkillId: z.string().regex(/^\d+$/),
    reason: z.string().min(1),
    checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();
export type SkillIdOverride = z.infer<typeof SkillIdOverride>;

export const EventOverridesFile = z
  .object({ schemaVersion: z.literal(1), skillIds: z.array(SkillIdOverride) })
  .strict();
export type EventOverridesFile = z.infer<typeof EventOverridesFile>;

/** 한 소유자의 이벤트에 보정을 적용한다. `used`에 적용된 보정 번호를 더한다 */
export function applySkillIdOverrides(
  events: TrainingEvent[],
  kind: SkillIdOverride['kind'],
  ownerId: string,
  overrides: SkillIdOverride[],
  used: Set<number>,
): TrainingEvent[] {
  const mine = overrides
    .map((o, i) => ({ o, i }))
    .filter(({ o }) => o.kind === kind && o.ownerIds.includes(ownerId));
  if (!mine.length) return events;
  return events.map((e) => ({
    ...e,
    choices: e.choices.map((c) => ({
      ...c,
      outcomes: c.outcomes.map((oc) => ({
        ...oc,
        rewards: oc.rewards.map((r) => {
          if ((r.type !== 'skillHint' && r.type !== 'skill') || !r.skillId) return r;
          const hit = mine.find(
            ({ o }) => o.event === e.nameKo && o.choice === c.index && o.fromSkillId === r.skillId,
          );
          if (!hit) return r;
          used.add(hit.i);
          return { ...r, skillId: hit.o.toSkillId, fix: 'manual' as const };
        }),
      })),
    })),
  }));
}
