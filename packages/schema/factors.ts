/**
 * 인자 개체(FAC, T12). 육성을 마친 개체(부모 후보)와 그 계승 인자 목록.
 *
 * - 저장 형식은 zod로 검증한다(`factors.individuals` store, 백업, intent 입력).
 * - 사진은 `@uma/storage` media id만 들고, 원본은 media 저장소에 있다(소유자 `factors:<개체 id>`).
 * - 분류 키는 영문 코드다. 청·적·녹은 디자인 토큰 `factor-stat`·`factor-aptitude`·`factor-unique`와 같은 이름이고,
 *   나머지(흰 인자 세부 분류)는 색이 `factor-skill`(흰색)이다: `FACTOR_TONE`.
 *   화면 이름(청인자·적인자…)은 `@uma/domain/factors`의 `FACTOR_CATEGORY_LABELS`.
 */
import { z } from 'zod';

/** 인자 분류 11종(FAC-09). 순서가 화면 열 순서다 */
export const FACTOR_CATEGORIES = [
  'stat', // 청인자: 능력치
  'aptitude', // 적인자: 마장·거리·각질 적성
  'unique', // 녹인자: 고유 스킬 계승
  'race', // 경기장(레이스) 인자
  'skill', // 흰 인자: 스킬 힌트
  'scenario',
  'awakening', // 각성
  'gene', // 유전자
  'hidden', // 히든
  'other', // 기타
  'unclassified', // 미분류
] as const;
export const FactorCategory = z.enum(FACTOR_CATEGORIES);
export type FactorCategory = z.infer<typeof FactorCategory>;

/** 분류 → 인자 색(디자인 토큰 `factor-<tone>`). 흰 인자 세부 분류는 모두 skill(흰색) */
export type FactorTone = 'stat' | 'aptitude' | 'unique' | 'skill';
export const FACTOR_TONE: Record<FactorCategory, FactorTone> = {
  stat: 'stat',
  aptitude: 'aptitude',
  unique: 'unique',
  race: 'skill',
  skill: 'skill',
  scenario: 'skill',
  awakening: 'skill',
  gene: 'skill',
  hidden: 'skill',
  other: 'skill',
  unclassified: 'skill',
};

/** 사진 인식이 카드 색(청·적·녹)으로 고른 분류 후보 */
export const FactorColor = z.enum(['stat', 'aptitude', 'unique']);
export type FactorColor = z.infer<typeof FactorColor>;

export const FactorStars = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type FactorStars = z.infer<typeof FactorStars>;

export const FACTOR_LIMITS = {
  name: 200,
  factorsPerIndividual: 2000,
  individuals: 200,
  imagesPerIndividual: 10,
  required: 100,
  sources: 20,
  /** 재획득 묶음 수와 묶음당 회차 수(파일이 커지는 것을 막는 상한. 게임의 최대 회차 수가 아니다) */
  rerolls: 100,
  roundsPerReroll: 100,
  /** 키운 정보의 힌트 스킬 수(FAC-12) */
  raisingHints: 300,
} as const;

/** 자르기 비율(%). 각 변 0~90, 마주 보는 두 변 합 100 미만 */
export const FactorCrop = z
  .object({
    top: z.number().min(0).max(90),
    bottom: z.number().min(0).max(90),
    left: z.number().min(0).max(90),
    right: z.number().min(0).max(90),
  })
  .refine((c) => c.top + c.bottom < 100 && c.left + c.right < 100, '자르기 범위가 너무 큽니다');
export type FactorCrop = z.infer<typeof FactorCrop>;

/**
 * 인자 한 줄. 사진 인식·텍스트·다른 기능(intent)에서 들어온 값은 확인 전(`reviewed: false`)이다.
 * 이름은 인자 사전의 정식명으로 보정될 수 있지만 확정하지 않는다(FAC-03).
 */
export const FactorEntry = z.object({
  id: z.string().min(1).max(80),
  name: z.string().max(FACTOR_LIMITS.name),
  /** 별 수. 모르면 null */
  stars: FactorStars.nullable(),
  /** 사용자가 이름·별 수를 확인함 */
  reviewed: z.boolean(),
  /** 사용자가 고른 분류(없으면 사진 색 → 사전 순으로 정한다) */
  category: FactorCategory.optional(),
  /** 사진 카드 색 후보 */
  colorCategory: FactorColor.optional(),
  /** 같은 이름이 서로 다른 별 수로 두 번 이상 들어옴 */
  conflict: z.boolean().optional(),
  variants: z.array(FactorStars.nullable()).max(10).optional(),
  /** 어디서 왔나: 직접 입력·텍스트·사진 인식·다른 기능 */
  origin: z.enum(['manual', 'text', 'ocr', 'intent']).optional(),
  /** 화면 표시용 출처('사진 1 · 2열' 등) */
  sources: z.array(z.string().max(120)).max(FACTOR_LIMITS.sources),
  /** 인식 원문 */
  raw: z.string().max(400).optional(),
  confidence: z.number().min(0).max(100).optional(),
  /** 사진 안 위치(읽기 순서 복원용) */
  position: z
    .object({
      image: z.number().int().min(0),
      column: z.number().int().min(0),
      row: z.number().int().min(0),
    })
    .optional(),
  /** 이름 보정 방식: 사전 일치 / 말미 기호 보정 */
  nameMethod: z.enum(['exact', 'trimmed', 'fuzzy']).optional(),
  /** 별 수를 읽은 방식: 카드 별 줄 / 금색 성분 / 글자 */
  starMethod: z.enum(['strip', 'gold', 'text']).optional(),
});
export type FactorEntry = z.infer<typeof FactorEntry>;

/**
 * `factors.addIndividual` intent로 넘기는 인자. 받는 쪽이 id를 정하고, 확인 전으로 넣는다(`confirmed`만 예외).
 * 화면 인식(T04)·육성 도우미(T15)는 카드 색(colorCategory)·위치·원문을 같이 줄 수 있다.
 */
export const FactorEntryInput = FactorEntry.pick({
  name: true,
  stars: true,
  colorCategory: true,
  raw: true,
  confidence: true,
  position: true,
})
  .partial({ stars: true })
  .extend({
    /**
     * 보내는 쪽 화면에서 사용자가 이 줄의 이름과 별을 직접 보고 맞다고 했다. 앱이 읽은 값이나 일치도만으로 켜지 않는다.
     * `factors.addIndividual`만 쓰고(재획득 회차는 보지 않음), 이름을 사전 이름으로 고치게 되면 확인 전으로 둔다.
     */
    confirmed: z.boolean().optional(),
  });
export type FactorEntryInput = z.infer<typeof FactorEntryInput>;

/** 합성본(영수증 합치기 결과). 있으면 원본 대신 합성본 한 장으로 인식한다(FAC-02) */
export const FactorComposite = z.object({
  mediaId: z.string().min(1),
  /** 원본 몇 장을 합쳤나 */
  sourceCount: z.number().int().min(0).max(FACTOR_LIMITS.imagesPerIndividual),
});
export type FactorComposite = z.infer<typeof FactorComposite>;

/** 인자 개체 하나(부모 후보) */
export const FactorIndividual = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(FACTOR_LIMITS.name),
  /** 이 개체의 전체 인자 목록이며 누락·소속을 확인했다. 인자가 바뀌면 풀린다(FAC-06) */
  complete: z.boolean(),
  factors: z.array(FactorEntry).max(FACTOR_LIMITS.factorsPerIndividual),
  /** 원본 사진(media id, 최대 10장) */
  images: z.array(z.string().min(1)).max(FACTOR_LIMITS.imagesPerIndividual),
  composite: FactorComposite.nullable(),
  /** 사진 인식 설정 */
  imageSettings: z.object({ crop: FactorCrop, columns: z.union([z.literal(1), z.literal(2)]) }),
  /** 어디서 등록했나: 'manual' | 'screens' | 'capture' | 'training' | 'backup' … */
  source: z.string().min(1).max(40),
  /** 육성 카드 id(선택, 가계도 설계용) */
  cardId: z.string().regex(/^\d+$/).nullable(),
  /**
   * '계승 전용': 부모로 쓰려고 둔 개체라는 사용자의 표시(B12). 게임의 제한이 아니고 점수·판정·적성에 쓰지 않는다.
   * 표시하지 않았으면 칸이 없다. 저장된 개체 레코드와 백업의 개체에는 넣지 않고, 인자 평가가 따로 둔 표시를 읽을 때 붙인다
   */
  inheritOnly: z.boolean().optional(),
  memo: z.string().max(500),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type FactorIndividual = z.infer<typeof FactorIndividual>;

/** 재획득 회차 하나(FAC-11): 0 = 처음 받은 인자, n = 재획득 n */
export const FactorRerollRound = z.object({
  round: z.number().int().min(0).max(999),
  factors: z.array(FactorEntry).max(FACTOR_LIMITS.factorsPerIndividual),
  /** 결과 목록을 끝까지 읽었다. false면 '덜 읽음'이라 순서를 매기지 않는다 */
  complete: z.boolean(),
  /** 어디서 넣었나: 'manual' | 'capture' … */
  source: z.string().min(1).max(40),
  updatedAt: z.string(),
});
export type FactorRerollRound = z.infer<typeof FactorRerollRound>;

/** 재획득 묶음(FAC-11): 육성 한 번의 처음 결과와 재획득 결과를 회차 순서로 담는다 */
export const FactorReroll = z
  .object({
    id: z.string().min(1).max(80),
    name: z.string().min(1).max(FACTOR_LIMITS.name),
    /** 회차 오름차순. 빠진 회차가 있을 수 있고 같은 회차는 하나다 */
    rounds: z.array(FactorRerollRound).max(FACTOR_LIMITS.roundsPerReroll),
    /** 사용자가 게임에서 남긴 회차. 아직 정하지 않았으면 null */
    keptRound: z.number().int().min(0).nullable(),
    /** 남긴 회차를 등록한 개체 id(개체를 지워도 남을 수 있다) */
    individualId: z.string().min(1).max(80).nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .refine(
    (r) => r.rounds.every((x, i) => i === 0 || r.rounds[i - 1]!.round < x.round),
    '회차는 겹치지 않고 순서대로여야 합니다',
  )
  .refine(
    (r) => r.keptRound === null || r.rounds.some((x) => x.round === r.keptRound),
    '남긴 회차가 묶음에 없습니다',
  );
export type FactorReroll = z.infer<typeof FactorReroll>;

const RaisingCardId = z.string().regex(/^\d+$/).nullable();

/**
 * 개체를 키운 정보(FAC-12). 흰 인자가 어디서 왔는지 나누고 본육성과 겹치는지 볼 때 쓴다.
 * 모르는 칸은 null이다. 개체(`FactorIndividual`)와 따로 두고, 점수·판정에는 쓰지 않는다.
 */
export const FactorRaisingInput = z.object({
  /** 시나리오 id(TrainingScenario.id) */
  scenario: z.string().min(1).max(80).nullable(),
  /** 육성 카드 id */
  trainee: RaisingCardId,
  /** 서포트 카드 id 6칸 */
  supports: z.array(RaisingCardId).length(6),
  /** 부모 2칸: 카드 id가 아니라 인자 개체 id. 지워진 개체를 가리킬 수 있다(없음으로 본다) */
  parents: z
    .array(z.string().min(1).max(80).nullable())
    .length(2)
    .refine((p) => p[0] === null || p[0] !== p[1], '같은 개체를 부모 두 칸에 넣을 수 없습니다'),
  /** 육성 중 힌트를 받은 스킬 id. 기록에서 왔을 때만 있다 */
  hintSkillIds: z.array(z.string().min(1).max(40)).max(FACTOR_LIMITS.raisingHints),
  /** 어디서 넣었나: 'manual' | 'deck' | 'training' … */
  source: z.string().min(1).max(40),
});
export type FactorRaisingInput = z.infer<typeof FactorRaisingInput>;

export const FactorRaising = FactorRaisingInput.extend({ updatedAt: z.string() });
export type FactorRaising = z.infer<typeof FactorRaising>;

/** 평가 기준(FAC-08). 대회·각질은 현재 목표(GoalProfile)를 쓴다 */
export const FactorCriteria = z.object({
  /** 최소 유효 스킬 종류 수 */
  minSkills: z.number().int().min(0).max(999),
  /** 최소 확인한 히든 종류 수 */
  minHidden: z.number().int().min(0).max(999),
  /** 필수 인자: 이름 + 최소 별 수 */
  required: z
    .array(z.object({ name: z.string().trim().min(1).max(FACTOR_LIMITS.name), stars: FactorStars }))
    .max(FACTOR_LIMITS.required),
});
export type FactorCriteria = z.infer<typeof FactorCriteria>;
