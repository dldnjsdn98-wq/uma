/**
 * 생성 파일 경로 ↔ 스키마 대응표. 로더와 검증 테스트가 같이 쓴다.
 */
import type { z } from 'zod';
import * as S from '@uma/schema/data';

export const DATA_FILES = {
  characters: { path: 'characters.json', schema: S.CharactersFile },
  cards: { path: 'cards.json', schema: S.CardsFile },
  supports: { path: 'supports.json', schema: S.SupportsFile },
  skillIndex: { path: 'skills/index.json', schema: S.SkillIndexFile },
  skillDetails: { path: 'skills/details.json', schema: S.SkillDetailsFile },
  skillConditions: { path: 'skills/conditions.json', schema: S.SkillConditionsFile },
  inheritedSkills: { path: 'inherited-skills.json', schema: S.InheritedSkillsFile },
  supportPerformance: { path: 'support-performance.json', schema: S.SupportPerformanceFile },
  supportPerformanceDetail: {
    path: 'support-performance-detail.json',
    schema: S.SupportPerformanceDetailFile,
  },
  /** 가진 스킬의 수만큼 강해지는 고유 효과(T07·T21) */
  supportSkillBonus: { path: 'support-skill-bonus.json', schema: S.SupportSkillBonusFile },
  /** 이벤트 선택지가 부딪치는 서포트의 스킬 묶음(T07 추천 덱) */
  supportSkillOptions: { path: 'support-skill-options.json', schema: S.SupportSkillOptionsFile },
  affinity: { path: 'affinity.json', schema: S.AffinityFile },
  factorCatalog: { path: 'factor-catalog.json', schema: S.FactorCatalogFile },
  factorDetails: { path: 'factor-details.json', schema: S.FactorDetailsFile },
  competitions: { path: 'competitions.json', schema: S.CompetitionsFile },
  guidesManifest: { path: 'guides/manifest.json', schema: S.GuidesManifest },
  /** 시나리오 기믹 공략(GDE-04, T08) */
  scenarioGimmicks: { path: 'guides/scenario-gimmicks.json', schema: S.ScenarioGimmicksFile },
  marginsIndex: { path: 'margins/index.json', schema: S.MarginsIndex },
  coursesIndex: { path: 'courses/index.json', schema: S.CoursesIndex },
  /** 레이스 목록(T06 목표 레이스 고르기) */
  races: { path: 'races.json', schema: S.RacesFile },
  krJpOffset: { path: 'kr-jp-offset.json', schema: S.KrJpOffsetModel },
  limitBreak: { path: 'limit-break.json', schema: S.LimitBreakFile },
  scenarios: { path: 'scenarios.json', schema: S.ScenariosFile },
  /** 시나리오가 주는 흰 스킬(T12b 인자 출처) */
  scenarioSkills: { path: 'scenario-skills.json', schema: S.ScenarioSkillsFile },
  eventTitles: { path: 'events/titles.json', schema: S.TrainingEventTitlesFile },
  manifest: { path: 'manifest.json', schema: S.DataManifest },
  futureIncome: { path: 'future/income.json', schema: S.FutureIncomeFile },
  futureBanners: { path: 'future/banners.json', schema: S.FutureBannersFile },
  futureEvents: { path: 'future/events.json', schema: S.FutureEventsFile },
  /** 픽업·대회에 붙는 유튜버 의견(FUT-03, T14) */
  futureOpinions: { path: 'future/opinions.json', schema: S.FutureOpinionsFile },
  gachaRules: { path: 'future/gacha-rules.json', schema: S.GachaRulesFile },
} as const satisfies Record<string, { path: string; schema: z.ZodTypeAny }>;

export type DataFileKey = keyof typeof DATA_FILES;
export type DataFileValue<K extends DataFileKey> = z.infer<(typeof DATA_FILES)[K]['schema']>;

/** 경로 패턴으로 스키마를 찾는다(코스·마신차·공략처럼 키가 붙는 파일 포함). */
export function schemaForPath(path: string): z.ZodTypeAny | null {
  for (const f of Object.values(DATA_FILES)) if (f.path === path) return f.schema;
  if (/^courses\/\d+\.json$/.test(path)) return S.CourseFile;
  if (/^margins\/\d+\.json$/.test(path)) return S.MarginsFile;
  if (/^guides\/[a-z0-9-]+\/[a-z0-9-]+\.json$/.test(path)) return S.GuideFile;
  if (/^events\/(support|chara)\/\d+\.json$/.test(path)) return S.TrainingEventsFile;
  if (path === TRAINING_EVENTS_COMMON_PATH) return S.TrainingEventsCommonFile;
  if (path === SCENARIO_EVENTS_PATH) return S.ScenarioEventsFile;
  return null;
}

export const coursePath = (courseKey: string): string => `courses/${courseKey}.json`;
export const marginsPath = (courseKey: string): string => `margins/${courseKey}.json`;
export const guidePath = (key: string): string => `guides/${key}.json`;
export const trainingEventsPath = (kind: 'support' | 'chara', id: string): string =>
  `events/${kind}/${id}.json`;
/** 공통 육성 이벤트. 로더 밖에서 직접 읽지 말고 `client.trainingEvents('common')`을 쓴다 */
export const TRAINING_EVENTS_COMMON_PATH = 'events/common.json';
/** 시나리오 이벤트. `client.trainingEvents('scenario')`로 읽는다 */
export const SCENARIO_EVENTS_PATH = 'events/scenario.json';
