import { z } from 'zod';
import { NumericId, dataFile } from './common';

/**
 * 서포트 카드 한 장에서 함께 얻을 수 있는 이벤트 스킬 묶음(support-skill-options.json, T07 추천 덱 탐색용).
 * 이벤트 선택지가 부딪쳐 묶음이 둘 이상인 카드만 있다. **없는 카드는 이벤트 스킬을 모두 함께 얻을 수 있다.**
 * 힌트로도 주는 스킬은 언제나 얻을 수 있어 넣지 않는다.
 */
export const SupportSkillOptions = z
  .object({
    /** 서포트 id */
    id: NumericId,
    /** 묶음마다 스킬 id. 다른 묶음에 완전히 포함되는 묶음은 없다. */
    options: z.array(z.array(NumericId)).min(2),
  })
  .strict();
export type SupportSkillOptions = z.infer<typeof SupportSkillOptions>;
export const SupportSkillOptionsFile = dataFile(SupportSkillOptions);
export type SupportSkillOptionsFile = z.infer<typeof SupportSkillOptionsFile>;
