import { z } from 'zod';
import { IsoDate, NumericId, dataFile } from './common';

/**
 * 공략 데이터(GDE, T08).
 *
 * - 매니페스트 `guides/manifest.json`: 공략 목록. 빌드(`pnpm build:data`)가 공략 파일을 모아 만든다.
 * - 공략 파일 `guides/{eventId}/{slug}.json`: 아래 `GuideFile`. 새 공략은
 *   `tools/build-data/sources/guides/{eventId}/{slug}.json`에 이 형식으로 넣기만 하면 등록된다
 *   (작성법: packages/features/guides/README.md). 형식 v3(v2도 읽힘).
 */
export const GuideKind = z.enum(['campaign', 'revision']);
export type GuideKind = z.infer<typeof GuideKind>;

export const GuideEntry = z
  .object({
    /** '{eventId}/{slug}' 고유 키(파일 경로와 같다) */
    key: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/),
    eventId: z.string(),
    /** campaign = 주자별 대회 공략, revision = 특정 글 기반 편성 선택안 */
    kind: GuideKind,
    title: z.string(),
    /** 데이터 루트 기준 상대 경로(guides/{eventId}/…) */
    file: z.string(),
    checkedAt: IsoDate.nullable(),
    sources: z.array(z.string()),
  })
  .strict();
export type GuideEntry = z.infer<typeof GuideEntry>;
export const GuidesManifest = dataFile(GuideEntry);
export type GuidesManifest = z.infer<typeof GuidesManifest>;

/** 각질: 'escape' = 대도주, '1'~'4' = 도주·선행·선입·추입(`@uma/schema/goal`의 GoalPace와 같은 값) */
export const GuidePace = z.enum(['escape', '1', '2', '3', '4']);
export type GuidePace = z.infer<typeof GuidePace>;

/**
 * 스킬 분류 참조(v3): 공략글의 "초반 가속", "힐 스킬"처럼 특정 스킬이 아닌 묶음.
 * - early-accel: 초반(0~1/6 구간)에 발동하는 가속 스킬
 * - heal: 회복 스킬
 * 목표 프로필의 스킬 분류로 실제 스킬 목록에 펼친다(`@uma/domain/guides`의 expandSkillRefs).
 */
export const GuideSkillCategory = z.enum(['early-accel', 'heal']);
export type GuideSkillCategory = z.infer<typeof GuideSkillCategory>;

/**
 * 스킬 참조. 이름은 원문 표기, id는 스킬 데이터와 맞춘 값(못 맞추면 null — 표시만 하고 지정에서는 뺀다).
 * category가 있으면 분류 참조다(이때 id는 null). 필수(required)에 넣으면 목표 필수에는 들어가지 않고
 * 우선순위에서만 펼쳐진다.
 */
export const GuideSkillRef = z
  .object({
    id: NumericId.nullable(),
    name: z.string().min(1),
    category: GuideSkillCategory.optional(),
  })
  .strict()
  .refine((r) => r.category == null || r.id == null, {
    message: '분류 참조(category)는 id를 null로 둔다',
  });
export type GuideSkillRef = z.infer<typeof GuideSkillRef>;

/** 원문·참고 링크 */
export const GuideLink = z.object({ label: z.string().min(1), url: z.string().url() }).strict();
export type GuideLink = z.infer<typeof GuideLink>;

/**
 * 서포트 편성 프리셋.
 * - purpose: main = 본육성 덱, factor = 인자작 덱(부모 육성용)
 * - cards: 서포트 id 6장(순서 = 슬롯). rental은 그중 대여 칸으로 둘 카드(없으면 null)
 * - targets: 이 편성으로 노리는 스킬
 */
export const GuideDeckPreset = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    label: z.string().min(1),
    purpose: z.enum(['main', 'factor']),
    cards: z.array(NumericId).length(6),
    rental: NumericId.nullable(),
    targets: z.array(GuideSkillRef),
    note: z.string().nullable(),
    source: z.string().url().nullable(),
  })
  .strict();
export type GuideDeckPreset = z.infer<typeof GuideDeckPreset>;

const Stat = z.number().int().min(0).max(2000).nullable().default(null);

/** 목표 스탯(v3). 모르는 값은 null(빼도 된다) */
export const GuideStats = z
  .object({ speed: Stat, stamina: Stat, power: Stat, guts: Stat, wit: Stat })
  .strict();
export type GuideStats = z.infer<typeof GuideStats>;

/**
 * 공략이 정한 목표 값(v3, 모두 선택). 그룹과 주자 양쪽에 둘 수 있고 주자 값이 그룹 값을 덮는다
 * (스탯은 항목별, priority는 비어 있지 않으면 통째로).
 * - stats: 목표 스탯
 * - staminaCut: 온존 컷. 지구력 온존(중반 45.8~62.5% 구간에서 남은 체력이 풀 스퍼트 필요량의
 *   약 1.03~1.04배 미만이면 목표 속도를 낮춤)을 피하는 스태미나 기준. 회복 스킬 필요 판단에 쓴다
 * - accelMin: 종반 가속 스킬 최소 개수
 * - priority: 스킬 우선순위(앞이 가장 높음). 비어 있으면 required → recommended → conditional 순서
 */
const targetFields = {
  stats: GuideStats.nullable().default(null),
  staminaCut: z.number().int().min(0).max(2000).nullable().default(null),
  accelMin: z.number().int().min(0).max(10).nullable().default(null),
  priority: z.array(GuideSkillRef).default([]),
};

/**
 * 각질 그룹: 같은 각질 주자가 함께 쓰는 스킬 목록.
 * required → 목표의 필수 스킬, recommended·conditional은 표시와 덱 설계 대상, parentSkills = 계승기.
 * presets는 주자를 가리지 않는 편성(예: 선행 공통 인자작 편성)이다.
 */
export const GuideGroup = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    pace: GuidePace,
    note: z.string().nullable(),
    source: z.string().url().nullable(),
    required: z.array(GuideSkillRef),
    recommended: z.array(GuideSkillRef),
    conditional: z.array(GuideSkillRef),
    parentSkills: z.array(GuideSkillRef),
    presets: z.array(GuideDeckPreset),
    ...targetFields,
  })
  .strict();
export type GuideGroup = z.infer<typeof GuideGroup>;

/** 공략 주자. 각질은 그룹(group = GuideGroup.id)을 따른다 */
export const GuideRunner = z
  .object({
    /** 육성 카드 id(6자리) */
    cardId: NumericId,
    /** 원문 표기 이름(카드 데이터에 없을 때 대신 보인다) */
    name: z.string().min(1),
    group: z.string(),
    /** 주자 조건(진화·고유 발동 조건 등) */
    condition: z.string().nullable(),
    conditionSource: z.string().url().nullable(),
    presets: z.array(GuideDeckPreset),
    ...targetFields,
  })
  .strict();
export type GuideRunner = z.infer<typeof GuideRunner>;

export const GuideScenario = z
  .object({
    id: z.string(),
    name: z.string(),
    status: z.string().nullable(),
    source: z.string().url().nullable(),
  })
  .strict();
export type GuideScenario = z.infer<typeof GuideScenario>;

/**
 * 공략 본문(schemaVersion 3). 목표 대상은 eventId(대회 데이터 competitions.json의 id)다.
 * v2 파일도 읽는다: v3에서 더한 목표 값(stats·staminaCut·accelMin·priority)이 없을 뿐이라
 * 빈 값으로 채우고 schemaVersion을 3으로 올린다(읽은 결과는 항상 v3).
 */
export const GUIDE_SCHEMA_VERSION = 3;
export const GuideFile = z
  .object({
    schemaVersion: z.union([z.literal(2), z.literal(3)]),
    key: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/),
    eventId: z.string().min(1),
    kind: GuideKind,
    title: z.string().min(1),
    /** 원문 게시 시각(ISO 8601, 모르면 null) */
    publishedAt: z.string().nullable(),
    checkedAt: IsoDate.nullable(),
    /** 참고한 글이 기준으로 한 서버. 모르면 뺀다(화면에 적지 않는다) */
    sourceServer: z.enum(['kr', 'jp']).optional(),
    links: z.array(GuideLink),
    scenario: GuideScenario.nullable(),
    groups: z.array(GuideGroup).min(1),
    runners: z.array(GuideRunner),
    /** 공략이 권하는 계승기와 그 스킬을 가진 카드 */
    inherited: z
      .array(
        z
          .object({ id: NumericId.nullable(), name: z.string(), cards: z.array(NumericId) })
          .strict(),
      )
      .default([]),
    /** 인자작 서포트 후보 */
    factorSupports: z.array(NumericId).default([]),
    notes: z.array(z.string()).default([]),
  })
  .strict()
  .superRefine((g, ctx) => {
    const groups = new Set(g.groups.map((x) => x.id));
    if (groups.size !== g.groups.length)
      ctx.addIssue({ code: 'custom', message: '그룹 id가 겹친다', path: ['groups'] });
    g.runners.forEach((r, i) => {
      if (!groups.has(r.group))
        ctx.addIssue({ code: 'custom', message: `없는 그룹: ${r.group}`, path: ['runners', i] });
    });
    const presets = (list: readonly GuideDeckPreset[], path: (string | number)[]) =>
      list.forEach((p, i) => {
        if (p.rental && !p.cards.includes(p.rental))
          ctx.addIssue({ code: 'custom', message: '대여 카드가 편성에 없다', path: [...path, i] });
      });
    g.groups.forEach((x, i) => presets(x.presets, ['groups', i, 'presets']));
    g.runners.forEach((r, i) => presets(r.presets, ['runners', i, 'presets']));
  })
  .transform((g) => ({ ...g, schemaVersion: 3 as const }));
export type GuideFile = z.infer<typeof GuideFile>;
