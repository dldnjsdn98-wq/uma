import { z } from 'zod';
import { GIMMICK_CHOICE_MAX, GimmickActions } from '@uma/schema/data';
import { defineStore } from '@uma/storage';
import { EMPTY_GIMMICK_EDITS, MAX_EDIT_CHOICES, type GimmickEdits } from '@uma/domain/guides';

const Text = (max: number) => z.string().max(max);
const Choice = z.object({ text: Text(GIMMICK_CHOICE_MAX), hidden: z.boolean() }).strict();
const Slug = z.string().regex(/^[a-z0-9-]+$/);

/**
 * 시나리오 기믹 공략 사용자 편집(store: guides.gimmickEdits, v1, GDE-04). 기기에 저장하고 백업에 넣는다.
 * - edits: 기본 기믹(키 '{시나리오}/{기믹}') → 추천 선택(순서·교체·추가·숨김)·이유·메모 + 고칠 때의 기본값(base)
 * - added: 사용자가 직접 추가한 기믹(턴 기믹)
 * actions(그 턴에 할 행동)는 나중에 더한 선택 칸이라 예전 기록에는 없다. 그대로 읽힌다.
 * 데이터가 갱신돼도 여기 값은 그대로다. 기본값이 바뀌었는지는 base와 비교해 화면에만 알린다.
 */
export const gimmickEditsSchema = z
  .object({
    edits: z.record(
      z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/),
      z
        .object({
          choices: z.array(Choice).max(MAX_EDIT_CHOICES),
          reason: Text(80).nullable(),
          memo: Text(200),
          actions: GimmickActions.optional(),
          base: z.object({ choices: z.array(z.string()), reason: z.string() }).strict(),
        })
        .strict(),
    ),
    added: z.array(
      z
        .object({
          id: z.string().regex(/^u-[a-z0-9-]+$/),
          scenarioId: Slug,
          name: z.string().min(1).max(40),
          timing: z
            .object({
              kind: z.literal('turns'),
              from: z.number().int().min(1).max(80),
              to: z.number().int().min(1).max(80),
            })
            .strict(),
          choices: z.array(Choice).max(MAX_EDIT_CHOICES),
          reason: Text(80),
          memo: Text(200),
          actions: GimmickActions.optional(),
        })
        .strict(),
    ),
  })
  .strict() satisfies z.ZodType<GimmickEdits>;

export const gimmickEditsStore = defineStore<GimmickEdits>({
  name: 'guides.gimmickEdits',
  version: 1,
  schema: gimmickEditsSchema,
  defaults: () => structuredClone(EMPTY_GIMMICK_EDITS),
});
