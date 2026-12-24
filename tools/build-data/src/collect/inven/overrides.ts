/**
 * 인벤 원문 보정 표(sources/training-events-kr/overrides.json).
 * 인벤 원본·캐시는 그대로 두고, 정규화 단계에서 확인된 오류만 고친다 → 다음 수집 때도 유지된다.
 * 적용할 곳을 못 찾은 보정은 오류로 멈춘다(인벤이 고쳤거나 문구가 바뀐 것이므로 표를 정리해야 함).
 */
import { z } from 'zod';
import type { TrainingEvent } from '@uma/schema/data';
import { normalizeEvents, type OwnerPrefix } from './normalize';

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

/** 게임과 다른 이벤트명. 이벤트 id는 처음 이름(from)의 것을 유지한다: 저장된 육성 기록이 id로 가리킨다 */
export const TitleOverride = z
  .object({
    kind: z.enum(['chara', 'support']),
    ownerId: z.string().regex(/^\d+$/),
    from: z.string().min(1),
    to: z.string().min(1),
    reason: z.string().min(1),
    checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();
export type TitleOverride = z.infer<typeof TitleOverride>;

/** 게임 화면과 다른 체력 값. 그 이벤트에서 from과 같은 체력을 모두 to로 바꾼다 */
export const EnergyOverride = z
  .object({
    kind: z.enum(['chara', 'support']),
    ownerId: z.string().regex(/^\d+$/),
    event: z.string().min(1),
    from: z.object({ value: z.number().int(), max: z.number().int().optional() }).strict(),
    to: z.number().int(),
    /** 고친 값의 출처 */
    source: z.string().min(1),
    reason: z.string().min(1),
    checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();
export type EnergyOverride = z.infer<typeof EnergyOverride>;

export const EventOverridesFile = z
  .object({
    schemaVersion: z.literal(1),
    skillIds: z.array(SkillIdOverride),
    titles: z.array(TitleOverride),
    energy: z.array(EnergyOverride),
  })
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

/**
 * 이벤트명을 게임 표기로 고친다. 인벤이 이미 고친 이름(to)으로 나와도 id는 from의 것으로 맞춘다.
 * `used`에 적용된 보정을 더한다
 */
export function applyTitleOverrides(
  events: TrainingEvent[],
  kind: TitleOverride['kind'],
  ownerId: string,
  overrides: readonly TitleOverride[],
  used: Set<TitleOverride>,
): TrainingEvent[] {
  const prefix: OwnerPrefix = kind === 'support' ? 's' : 'c';
  const mine = overrides.filter((o) => o.kind === kind && o.ownerId === ownerId);
  if (!mine.length) return events;
  return events.map((e) => {
    const o = mine.find((x) => x.from === e.nameKo || x.to === e.nameKo);
    if (!o) return e;
    used.add(o);
    const [original] = normalizeEvents([{ name: o.from, content: [] }], prefix, ownerId);
    return { ...e, id: original!.id, nameKo: o.to };
  });
}

/** 체력 값을 게임 화면의 것으로 고친다. 인벤 값이 from과 다르면 그대로 두고 `used`에도 더하지 않는다 */
export function applyEnergyOverrides(
  events: TrainingEvent[],
  kind: EnergyOverride['kind'],
  ownerId: string,
  overrides: readonly EnergyOverride[],
  used: Set<EnergyOverride>,
): TrainingEvent[] {
  const mine = overrides.filter((o) => o.kind === kind && o.ownerId === ownerId);
  if (!mine.length) return events;
  return events.map((e) => {
    const o = mine.find((x) => x.event === e.nameKo);
    if (!o) return e;
    return {
      ...e,
      choices: e.choices.map((c) => ({
        ...c,
        outcomes: c.outcomes.map((oc) => ({
          ...oc,
          rewards: oc.rewards.map((r) => {
            if (r.type !== 'energy' || r.value !== o.from.value || r.max !== o.from.max) return r;
            used.add(o);
            const { max: _max, ...rest } = r;
            return { ...rest, value: o.to };
          }),
        })),
      })),
    };
  });
}
