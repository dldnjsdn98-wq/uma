import { z } from 'zod';
import { IsoDate, dataFile } from './common';

/**
 * 시나리오 기믹 공략(GDE-04, T08). 파일: guides/scenario-gimmicks.json(dataFile 래퍼).
 * 원본: tools/build-data/sources/scenario-gimmicks.json(직접 작성, 작성법은 packages/features/guides/README.md).
 * 육성 도우미(TRN-08, T15)는 기믹 시점에만 카드 하나로 보여 주고, 공략 화면은 "시나리오" 탭에서 시점 순으로 보여 준다.
 * 문단 설명은 두지 않는다(05 원칙): 추천 선택 1~4개 + 이유 한 줄(ⓘ) + 원문 링크.
 */

/**
 * 기믹 시점.
 * - turns: 육성 턴 번호 범위(포함). 1~72 = 주니어·클래식·시니어 각 12개월 × 전반·후반, 73~ = 파이널즈
 *   (`@uma/domain/training`의 TrainingDate.turn과 같은 번호)
 * - screen: 화면 종류(시설·요리 선택 화면처럼 화면으로 나오는 기믹). 이름은 화면 인식(T15)과 맞춘다
 */
export const GimmickTiming = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('turns'),
      from: z.number().int().min(1).max(80),
      to: z.number().int().min(1).max(80),
    })
    .strict()
    .refine((t) => t.from <= t.to, { message: 'from ≤ to' }),
  z.object({ kind: z.literal('screen'), screen: z.string().regex(/^[a-z0-9-]+$/) }).strict(),
]);
export type GimmickTiming = z.infer<typeof GimmickTiming>;

/**
 * 턴을 쓰는 행동 하나(GDE-04). 이번 턴 추천(TRN-13)과 견주려고 글로 적은 추천 선택과 따로 둔다.
 * 이름은 `@uma/domain/training-advice`의 TurnChoice.kind와 같다. 훈련의 stat을 빼면 어느 훈련이든이다.
 */
export const GimmickAction = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('training'),
      stat: z.enum(['speed', 'stamina', 'power', 'guts', 'wit']).optional(),
    })
    .strict(),
  z.object({ kind: z.literal('rest') }).strict(),
  z.object({ kind: z.literal('outing') }).strict(),
  z.object({ kind: z.literal('race') }).strict(),
]);
export type GimmickAction = z.infer<typeof GimmickAction>;

/** 그 턴에 할 행동 1~2개. 앞이 추천, 뒤가 대안 */
export const GimmickActions = z.array(GimmickAction).max(2);

/** 추천 선택 하나의 글자 수 상한. 사용자가 고친 것(guides.gimmickEdits)도 같은 데까지다 */
export const GIMMICK_CHOICE_MAX = 60;

/** 기믹 하나 */
export const ScenarioGimmick = z
  .object({
    /** 시나리오 안에서 고유한 슬러그 */
    id: z.string().regex(/^[a-z0-9-]+$/),
    /** 시나리오 id(TRN-01 시나리오 목록과 같은 값) */
    scenarioId: z.string().regex(/^[a-z0-9-]+$/),
    /** 기믹 이름(게임 표기) */
    name: z.string().min(1).max(40),
    timing: GimmickTiming,
    /** 추천 선택 1~4개(앞이 우선) */
    choices: z.array(z.string().min(1).max(GIMMICK_CHOICE_MAX)).min(1).max(4),
    /**
     * 그 턴에 할 행동(턴 기믹만, 앞이 우선). 원문이 행동을 분명히 말할 때만 적는다.
     * 기믹이 턴을 쓰지 않거나(스킬·적성 고르기, 팬 수 조건) 모호하면 뺀다
     */
    actions: GimmickActions.min(1).optional(),
    /**
     * 마감이 있는 조건(턴 기믹만). timing.to가 마감 턴이고, 미리 채울 수 있게 그 앞부터 한 줄로 알린다.
     * 다른 기믹은 그 시점에만 카드로 보인다(사용자 결정)
     */
    deadline: z.literal(true).optional(),
    /** 이유 한 줄(ⓘ 툴팁) */
    reason: z.string().min(1).max(40),
    /** 원문 링크(요약 출처) */
    source: z.string().url(),
    /** 내용을 확인한 날(KST) */
    checkedAt: IsoDate,
  })
  .strict()
  .refine((g) => !g.actions || g.timing.kind === 'turns', {
    message: 'actions는 턴 기믹에만 쓴다',
    path: ['actions'],
  })
  .refine((g) => !g.deadline || g.timing.kind === 'turns', {
    message: 'deadline은 턴 기믹에만 쓴다',
    path: ['deadline'],
  });
export type ScenarioGimmick = z.infer<typeof ScenarioGimmick>;

export const ScenarioGimmicksFile = dataFile(ScenarioGimmick).superRefine((f, ctx) => {
  const seen = new Set<string>();
  f.items.forEach((g, i) => {
    const key = `${g.scenarioId}/${g.id}`;
    if (seen.has(key))
      ctx.addIssue({ code: 'custom', message: `기믹 id가 겹친다: ${key}`, path: ['items', i] });
    seen.add(key);
  });
});
export type ScenarioGimmicksFile = z.infer<typeof ScenarioGimmicksFile>;
