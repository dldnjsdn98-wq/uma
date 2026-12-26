/**
 * 인벤 원문 보정 표(sources/training-events-kr/overrides.json).
 * 인벤 원본·캐시는 그대로 두고, 정규화 단계에서 확인된 오류만 고친다 → 다음 수집 때도 유지된다.
 * 적용할 곳을 못 찾은 보정은 오류로 멈춘다(인벤이 고쳤거나 문구가 바뀐 것이므로 표를 정리해야 함).
 */
import { z } from 'zod';
import type { TrainingEvent } from '@uma/schema/data';
import type { RawEvent } from './fetch';
import { textOf } from './html';
import { normalizeEvents, type OwnerPrefix } from './normalize';
import { splitStep } from './reward-parser';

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

/**
 * 게임 화면과 다른 줄. 그 이벤트의 선택지(`choice`가 없으면 모두)에서 `from`과 같은 줄을 `to`의 줄들로 바꾼다.
 * 문구는 인벤과 같게 적는다. 스킬은 "영웅호걸{203501} 힌트 LV+1"
 */
export const LineOverride = z
  .object({
    kind: z.enum(['chara', 'support', 'common']),
    /** 공통 이벤트는 ["0"] */
    ownerIds: z.array(z.string().regex(/^\d+$/)).min(1),
    /** 이벤트명(단계 번호 제외) */
    event: z.string().min(1),
    /** 선택지 index(0부터) */
    choice: z.number().int().nonnegative().optional(),
    replace: z
      .array(z.object({ from: z.string().min(1), to: z.array(z.string().min(1)).min(1) }).strict())
      .min(1),
    /** 고친 값의 출처 */
    source: z.string().min(1),
    reason: z.string().min(1),
    checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();
export type LineOverride = z.infer<typeof LineOverride>;

export const EventOverridesFile = z
  .object({
    schemaVersion: z.literal(1),
    skillIds: z.array(SkillIdOverride),
    titles: z.array(TitleOverride),
    lines: z.array(LineOverride),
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

/** 이름{id} → 인벤의 스킬 링크 */
export const skillLink = (line: string): string =>
  line.replace(/^(.+)\{(\d+)\}/, '<a data-uma-skill-code="$2">$1</a>');

/**
 * 인벤 원문의 줄을 고친다(정규화 전). 모든 `from`을 찾은 이벤트에만 적용하고 `used`에 더한다:
 * 인벤이 값을 바꿨으면 그대로 두고 적용할 곳을 못 찾은 보정으로 알린다.
 * 선택지 문구도 한 줄로 보아 `from`으로 고칠 수 있다
 */
export function applyLineOverrides(
  events: readonly RawEvent[],
  kind: LineOverride['kind'],
  ownerId: string,
  overrides: readonly LineOverride[],
  used: Set<LineOverride>,
): RawEvent[] {
  // 공통 이벤트는 육성마 상세에도 그대로 들어 있다: 함께 고쳐야 공통으로 알아본다
  const mine = overrides.filter(
    (o) =>
      (o.kind === kind && o.ownerIds.includes(ownerId)) ||
      (o.kind === 'common' && kind === 'chara'),
  );
  return events.map((e) => {
    const list = mine.filter((o) => o.event === splitStep(e.name).nameKo);
    return list.reduce<RawEvent>((event, o) => {
      const missing = new Set(o.replace.map((r) => r.from));
      let index = -1;
      const content = event.content.map((html) => {
        if (!isCondition(html)) index++;
        if (isCondition(html) || (o.choice !== undefined && o.choice !== index)) return html;
        return html.replace(
          /<div\b([^>]*)>((?:(?!<\/?div\b)[\s\S])*)<\/div>/g,
          (div, attrs, line) => {
            const hit = o.replace.find((r) => r.from === textOf(line));
            if (!hit) return div;
            missing.delete(hit.from);
            return hit.to.map((x) => `<div${attrs}>${skillLink(x)}</div>`).join('');
          },
        );
      });
      if (missing.size) return event;
      used.add(o);
      return { ...event, content };
    }, e);
  });
}

const isCondition = (html: string): boolean => html.includes('(이벤트 발생 조건)');
