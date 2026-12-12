import { z } from 'zod';
import { IsoDate, dataFile } from './common';

/**
 * 시나리오 기믹 공략(GDE-04, T08). 파일: guides/scenario-gimmicks.json(dataFile 래퍼).
 * 원본: tools/build-data/sources/scenario-gimmicks.json(직접 작성, 작성법은 packages/features/guides/README.md).
 * 육성 도우미(TRN-08, T15)는 기믹 시점에만 카드 하나로 보여 주고, 공략 화면은 "시나리오" 탭에서 시점 순으로 보여 준다.
 * 문단 설명은 두지 않는다(05 원칙): 추천 선택 1~3개 + 이유 한 줄(ⓘ) + 원문 링크.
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
    /** 추천 선택 1~3개(앞이 우선) */
    choices: z.array(z.string().min(1).max(40)).min(1).max(3),
    /** 이유 한 줄(ⓘ 툴팁) */
    reason: z.string().min(1).max(80),
    /** 원문 링크(요약 출처) */
    source: z.string().url(),
    /** 내용을 확인한 날(KST) */
    checkedAt: IsoDate,
  })
  .strict();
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
