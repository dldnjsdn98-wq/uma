/** 목표 기반 자동 설계 예시 셋(planner-report.test.ts·리포트 공용). 개체는 합성(실제 개인 데이터 아님) */
import { buildAffinityIndex } from '@uma/domain/affinity';
import { buildFactorCatalog } from '@uma/domain/factors';
import { APTITUDE_NAMES } from '@uma/domain/grades';
import { raceTypes, type IndividualSource, type LineageRace } from '@uma/domain/lineage';
import {
  AFFINITY_ONLY,
  buildObjective,
  mergeInheritedSkills,
  newTrainingSlots,
  OBJECTIVE_PRESETS,
  objectivePool,
  searchPlans,
  toIndividualSource,
  type ObjectiveWeights,
  type TargetSkill,
} from '@uma/domain/lineage-search';
import type { AffinityFile, CardsFile, InheritedSkillsFile } from '@uma/schema/data';
import type { FactorIndividual } from '@uma/schema/factors';
import type { GoalPace } from '@uma/schema/goal';
import { index, profileFor, skillsFile } from './goals.ts';
import { factorFiles, readJson } from './load.ts';

const cards = readJson<CardsFile>('packages/data/generated/cards.json').items;
const byId = new Map(cards.map((c) => [c.id, c]));
const affinity = buildAffinityIndex(
  readJson<AffinityFile>('packages/data/generated/affinity.json'),
);
const inherited = mergeInheritedSkills(
  readJson<InheritedSkillsFile>('packages/data/generated/inherited-skills.json').items,
);
const factorCatalog = buildFactorCatalog({ skills: skillsFile.items, ...factorFiles() });
const skillName = (id: string) => index.byId(id)?.name ?? id;
const owned = new Set(cards.filter((_, i) => i % 4 !== 3).map((c) => c.id));
/** 합성 FAC 개체(실제 개인 데이터 아님): 이름·별은 인자 사전에 있는 정식명 */
function individual(id: string, cardId: string, factors: [string, 1 | 2 | 3][]): FactorIndividual {
  return {
    id,
    name: `${byId.get(cardId)?.name ?? cardId} 개체`,
    complete: true,
    images: [],
    composite: null,
    imageSettings: { crop: { top: 0, bottom: 0, left: 0, right: 0 }, columns: 1 },
    source: 'manual',
    cardId,
    memo: '',
    createdAt: '',
    updatedAt: '',
    factors: factors.map(([name, stars], k) => ({
      id: `${id}-${k}`,
      name,
      stars,
      reviewed: true,
      sources: [],
    })),
  };
}

interface Example {
  title: string;
  competitionId: string;
  pace: GoalPace;
  runner: string;
  /** 개체: 카드, 적인자, 흰 인자 개수(목표 흰 스킬 상위에서) */
  individuals: {
    cardId: string;
    red: [keyof typeof APTITUDE_NAMES, 1 | 2 | 3][];
    whites: number[];
  }[];
}

export const EXAMPLES: Example[] = [
  {
    title: '11월 챔미 CLASSIC(한신 잔디 2200) 선행, 크로노 제네시스',
    competitionId: 'cm39',
    pace: '2',
    runner: '113301',
    individuals: [
      {
        cardId: '100301',
        red: [
          ['middle', 3],
          ['leader', 2],
          ['middle', 2],
        ],
        whites: [0, 1],
      },
      {
        cardId: '101301',
        red: [
          ['long', 3],
          ['middle', 1],
        ],
        whites: [2],
      },
      {
        cardId: '100101',
        red: [
          ['middle', 2],
          ['turf', 3],
        ],
        whites: [0, 3],
      },
    ],
  },
  {
    title: '4월 챔미 MILE(1600) 도주, 사일런스 스즈카',
    competitionId: 'cm42',
    pace: '1',
    runner: '100201',
    individuals: [
      {
        cardId: '106601',
        red: [
          ['mile', 3],
          ['runner', 3],
        ],
        whites: [0, 1, 2],
      },
      {
        cardId: '102001',
        red: [
          ['mile', 2],
          ['runner', 2],
        ],
        whites: [1],
      },
      { cardId: '100101', red: [['mile', 3]], whites: [3] },
    ],
  },
  {
    title: '5월 챔미 LONG(2500) 추입, 골드 십',
    competitionId: 'cm43',
    pace: '4',
    runner: '100701',
    individuals: [
      {
        cardId: '101301',
        red: [
          ['long', 3],
          ['long', 2],
        ],
        whites: [0],
      },
      {
        cardId: '100301',
        red: [
          ['long', 2],
          ['chaser', 1],
        ],
        whites: [1, 2],
      },
      { cardId: '102001', red: [['long', 3]], whites: [0, 3] },
    ],
  },
];

interface Row {
  label: string;
  total: number | null;
  affinity: number | null;
  skill: number | null;
  skillRaw: number | null;
  undeliverable: string;
  red: number | null;
  newTrainings: number | null;
  individuals: string;
  top: string;
  error: string | null;
}

export function runExample(ex: Example) {
  const profile = profileFor(ex.competitionId, ex.pace, ex.runner);
  const runner = byId.get(ex.runner)!;
  const race: LineageRace = {
    surface: profile.race.ground === 2 ? 'dirt' : 'turf',
    distance: profile.race.distance,
    pace: ex.pace,
  };
  const output = raceTypes(race).find((t) => runner.aptitudes[t] < 7) ?? raceTypes(race)[1];
  const inhById = new Map(inherited.map((s) => [s.id, s]));
  const targets: TargetSkill[] = profile.skills
    .filter(
      (s) =>
        s.grade !== 'none' &&
        s.score > 0 &&
        (inhById.has(s.skillId) || index.byId(s.skillId)?.factorEligible),
    )
    .slice(0, 12)
    .map((s) => ({
      id: s.skillId,
      name: skillName(s.skillId),
      value: s.score,
      ...(inhById.get(s.skillId) ? { cards: inhById.get(s.skillId)!.cards } : {}),
    }));
  const whites = targets.filter((t) => !t.cards && factorCatalog.get(t.name)?.skill);
  const individuals: IndividualSource[] = ex.individuals.map((d, k) =>
    toIndividualSource(
      individual(`ex-${k}`, d.cardId, [
        ...d.red.map(([t, s]) => [APTITUDE_NAMES[t], s] as [string, 1 | 2 | 3]),
        ...d.whites.flatMap((w) =>
          whites[w] ? [[whites[w]!.name, 3] as [string, 1 | 2 | 3]] : [],
        ),
      ]),
      factorCatalog,
    )!,
  );
  const run = (label: string, weights: ObjectiveWeights, useInd: boolean): Row => {
    const objective = buildObjective({
      weights,
      runner,
      race,
      output,
      targets,
      isOwned: (id) => owned.has(id),
      affinity,
      pool: objectivePool(cards, useInd ? individuals : [], runner, (id) => byId.get(id)),
    });
    const out = searchPlans({
      runner,
      cards,
      isOwned: (id) => owned.has(id),
      affinity,
      race,
      output,
      individuals: useInd ? individuals : [],
      objective,
    });
    const a = out.alternatives[0];
    if (!a)
      return {
        label,
        total: null,
        affinity: null,
        skill: null,
        skillRaw: null,
        undeliverable: '',
        red: null,
        newTrainings: null,
        individuals: '',
        top: '',
        error: out.error?.code ?? '?',
      };
    const top = a.slots.map((k) =>
      k ? (k.startsWith('i:') ? individuals.find((x) => `i:${x.id}` === k)! : null) : null,
    );
    const parts = a.objective!.parts;
    const fresh = newTrainingSlots(
      a.plan,
      a.slots.map((k) =>
        k
          ? { card: byId.get(top.find((x) => x && `i:${x.id}` === k)?.cardId ?? k)!, key: k }
          : null,
      ),
    );
    return {
      label,
      total: Math.round(a.objective!.total),
      affinity: parts.affinity,
      skill: Math.round(Math.min(100, parts.skill)),
      skillRaw: Math.round(parts.skillRaw),
      undeliverable: objective.scale.undeliverable.map((t) => t.name).join(', ') || '없음',
      red: Math.round(parts.red),
      newTrainings: fresh.length,
      individuals:
        a.slots
          .flatMap((k, i) =>
            k.startsWith('i:') ? [`#${i} ${individuals.find((x) => `i:${x.id}` === k)!.name}`] : [],
          )
          .join(', ') || '없음',
      top: a.slots
        .slice(1, 7)
        .map((k, j) =>
          k
            ? `#${j + 1} ${byId.get(k.startsWith('i:') ? individuals.find((x) => `i:${x.id}` === k)!.cardId : k)?.name}`
            : `#${j + 1} (개체 계통)`,
        )
        .join(', '),
      error: null,
    };
  };
  return {
    example: ex,
    output,
    targets,
    individuals,
    rows: [
      run('상성만(현행)', AFFINITY_ONLY, false),
      run('균형, 개체 없음', OBJECTIVE_PRESETS.balanced, false),
      run('균형, 개체 사용', OBJECTIVE_PRESETS.balanced, true),
      run('스킬 우선, 개체 사용', OBJECTIVE_PRESETS.skill, true),
    ],
  };
}
