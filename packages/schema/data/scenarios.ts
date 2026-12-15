import { z } from 'zod';
import { dataFile, ServerDates } from './common';

/**
 * 육성 시나리오(TRN-01 덱 설정, T15). 한국 서버 이름과 출시일(DOM-08).
 * 목록은 출시 표시 규칙(`@uma/domain/kr-release`의 isListed)으로 거른다: 새 시나리오가 출시되면 저절로 보인다.
 */
export const TrainingScenario = z
  .object({
    /** 안정적인 id(영문 소문자·하이픈). 저장된 덱은 이 값을 쓴다 */
    id: z.string().regex(/^[a-z0-9-]+$/),
    /** 한국 서버 이름(출처에서 확인한 것만) */
    nameKo: z.string().min(1),
    /** 같은 시나리오를 가리키는 다른 이름(예전 앱 문구·커뮤니티 약칭). 저장값 호환용 */
    aliases: z.array(z.string().min(1)),
    /** 출시 순서(1부터, 일본 출시 순) */
    order: z.number().int().positive(),
    dates: ServerDates,
    /** 이 항목의 이름·날짜 근거(meta.sources의 name) */
    evidence: z.array(z.string()).min(1),
  })
  .strict();
export type TrainingScenario = z.infer<typeof TrainingScenario>;

export const ScenariosFile = dataFile(TrainingScenario);
export type ScenariosFile = z.infer<typeof ScenariosFile>;
