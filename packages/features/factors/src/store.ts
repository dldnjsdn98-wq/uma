import { z } from 'zod';
import { defineStore } from '@uma/storage';
import { FactorCriteria, FactorIndividual, FactorRaising } from '@uma/schema/factors';

/** 인자 개체(키 = 개체 id). 개체 하나 = 레코드 하나 */
export const individualsStore = defineStore<FactorIndividual>({
  kind: 'keyed',
  name: 'factors.individuals',
  version: 1,
  schema: FactorIndividual,
});

/** 키운 정보(FAC-12, 키 = 개체 id). 개체 레코드의 형식을 바꾸지 않으려고 따로 둔다 */
export const raisingsStore = defineStore<FactorRaising>({
  kind: 'keyed',
  name: 'factors.raisings',
  version: 1,
  schema: FactorRaising,
});

export const SORTS = ['score', 'status', 'updated', 'name'] as const;
export type FactorSort = (typeof SORTS)[number];

export const factorPrefs = z.object({
  criteria: FactorCriteria,
  /** 목록 정렬. 기본 = 목표 적합 점수 */
  sort: z.enum(SORTS),
  /** '통과 개체만' */
  passOnly: z.boolean(),
  /** '계승 전용만'(B12). 없으면 전체. 예전 저장값에는 없다 */
  inheritOnlyOnly: z.boolean().optional(),
  /** 비교에 고른 개체 id */
  compare: z.array(z.string()).max(20),
  /** 겹침 표에 목표에 도움이 안 되는 스킬도 보이기(FAC-12). 예전 저장값에는 없다 */
  showUnneeded: z.boolean().optional(),
});
export type FactorPrefs = z.infer<typeof factorPrefs>;

export const prefsStore = defineStore<FactorPrefs>({
  kind: 'single',
  name: 'factors.prefs',
  version: 1,
  schema: factorPrefs,
  defaults: () => ({
    criteria: { minSkills: 0, minHidden: 0, required: [] },
    sort: 'score',
    passOnly: false,
    compare: [],
  }),
});

/** 임시 입력(FAC-07): 하나만 둔다. 사진은 소유자 `factors:draft`로 잡는다 */
export const draftStore = defineStore<{
  individual: FactorIndividual | null;
  /** 영수증(T11)으로 보낸 개체 id. 돌아온 합성본은 임시 입력이 이 개체일 때만 붙인다 */
  receiptsFor?: string;
}>({
  kind: 'single',
  name: 'factors.draft',
  version: 1,
  schema: z.object({
    individual: FactorIndividual.nullable(),
    receiptsFor: z.string().max(100).optional(),
  }),
  defaults: () => ({ individual: null }),
});

/** media 소유자 이름 */
export const OWNER_PREFIX = 'factors:';
export const DRAFT_ID = 'draft';
export const ownerOf = (individualId: string) => `${OWNER_PREFIX}${individualId}`;
/** 편집 중 새로 넣은 사진의 임시 소유자(저장·임시 저장하면 개체·draft가 잡고, 화면을 떠나면 놓는다) */
export const EDIT_OWNER = `${OWNER_PREFIX}edit`;
