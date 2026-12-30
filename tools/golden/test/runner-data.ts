/** 시험용: 실제 데이터(packages/data/generated)로 1월 챔피언스 미팅 CLASSIC(cm40) 선입 목표를 만든다 */
import { readFileSync } from 'node:fs';
import type {
  CardsFile,
  CompetitionsFile,
  Course,
  GuideFile,
  GuidesManifest,
  SkillDetailsFile,
  SkillIndexFile,
} from '@uma/schema/data';
import type { Goal, GoalProfile } from '@uma/schema/goal';
import { buildGoalProfile } from '@uma/domain/goal';
import { guideTargetsFor } from '@uma/domain/guides';
import { buildSkillIndex } from '@uma/domain/skills';
import {
  guideRequiredIds,
  runnerGuideOf,
  type RunnerContext,
  type RunnerInput,
} from '@uma/domain/runner-analysis';

const read = <T>(path: string): T =>
  JSON.parse(
    readFileSync(new URL(`../../../packages/data/generated/${path}`, import.meta.url), 'utf8'),
  ) as T;

export const STILL = '109701';
export const URGE = '203781';
/** 천부적인 재능(금색) / 정점을 향해(그 하위) */
export const GIFTED = '203831';
export const SUMMIT = '203832';

const details = read<SkillDetailsFile>('skills/details.json');
export const index = buildSkillIndex(read<SkillIndexFile>('skills/index.json'), details);
const detailById = new Map(details.items.map((d) => [d.id, d]));
const cards = read<CardsFile>('cards.json').items;
const competitions = read<CompetitionsFile>('competitions.json').items;
const course = read<{ course: Course }>('courses/10807.json').course;

/** 실제 공략 파일(대회마다 하나 이상) */
export const guides = read<GuidesManifest>('guides/manifest.json').items.map((e) =>
  read<GuideFile>(e.file),
);

export const cardOf = (id: string) => cards.find((c) => c.id === id)!;

export function goalOf(patch: Partial<Goal> = {}): Goal {
  return {
    id: 'g',
    name: '1월 챔미',
    target: { kind: 'competition', competitionId: 'cm40' },
    pace: '3',
    runnerCardId: STILL,
    adjustments: { required: [], excluded: [], weights: {} },
    balance: null,
    valuator: 'auto',
    createdAt: '',
    updatedAt: '',
    ...patch,
  };
}

export function profileOf(goal: Goal, guides: readonly GuideFile[] = []): GoalProfile {
  const card = goal.runnerCardId ? cardOf(goal.runnerCardId) : null;
  const data = {
    skills: index.all,
    details: detailById,
    competitions,
    course,
    margins: null,
    runnerSkillIds: card ? [...card.skills.unique, ...card.skills.evolution] : null,
  };
  const first = buildGoalProfile(goal, data)!;
  const guide = guideTargetsFor(guides, goal, { profile: first });
  return guide ? buildGoalProfile(goal, { ...data, guide })! : first;
}

export function contextOf(
  profile: GoalProfile,
  cardId: string | null = STILL,
  files: readonly GuideFile[] = [],
): RunnerContext {
  return {
    profile,
    index,
    details: detailById,
    card: cardId ? cardOf(cardId) : null,
    course,
    targets: null,
    guide: runnerGuideOf(files, profile, cardId),
    guideRequired: guideRequiredIds(files, profile.goal),
  };
}

export const runnerOf = (patch: Partial<RunnerInput> = {}): RunnerInput => ({
  cardId: STILL,
  stats: { speed: 1600, stamina: 1000, power: 1200, guts: 800, wit: 1000 },
  aptitudes: { turf: 7, middle: 8, betweener: 7 },
  skillIds: [],
  ...patch,
});
