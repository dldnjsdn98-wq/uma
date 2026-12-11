/**
 * T09 완료 기준 3: 실제 개체(인자 평가 FAC 개체)를 넣은 목표 기반 자동 설계 예시 리포트.
 * 실제 데이터로 목표 프로필을 만들고, 보유 75%(id 규칙) + 합성 FAC 개체 3명으로
 * 상성만(현행) / 균형(개체 없음) / 균형(개체 사용) / 스킬 우선(개체 사용)을 비교한다.
 *
 * `PLANNER_REPORT=1 pnpm vitest run tools/golden/test/planner-report.test.ts`로 돌리면
 * docs/tasks/img/T09-report.md에 표를 쓴다.
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAffinityIndex } from '@uma/domain/affinity';
import { buildFactorCatalog } from '@uma/domain/factors';
import { buildGoalProfile } from '@uma/domain/goal';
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
import { buildSkillIndex } from '@uma/domain/skills';
import type {
  AffinityFile,
  CardsFile,
  CourseFile,
  FactorCatalogFile,
  FactorDetailsFile,
  InheritedSkillsFile,
  MarginsFile,
} from '@uma/schema/data';
import type { FactorIndividual } from '@uma/schema/factors';
import type { Goal, GoalPace } from '@uma/schema/goal';
import { competitionsFile, readJson, skillDetailsFile, skillIndexFile } from './load.ts';

const cards = readJson<CardsFile>('packages/data/generated/cards.json').items;
const byId = new Map(cards.map((c) => [c.id, c]));
const affinity = buildAffinityIndex(
  readJson<AffinityFile>('packages/data/generated/affinity.json'),
);
const inherited = mergeInheritedSkills(
  readJson<InheritedSkillsFile>('packages/data/generated/inherited-skills.json').items,
);
const skillsFile = skillIndexFile();
const detailsFile = skillDetailsFile();
const index = buildSkillIndex(skillsFile, detailsFile);
const details = new Map(detailsFile.items.map((d) => [d.id, d]));
const competitions = competitionsFile().items;
const factorCatalog = buildFactorCatalog({
  skills: skillsFile.items,
  details: readJson<FactorDetailsFile>('packages/data/generated/factor-details.json').items,
  catalog: readJson<FactorCatalogFile>('packages/data/generated/factor-catalog.json'),
});
const skillName = (id: string) => index.byId(id)?.name ?? id;
const owned = new Set(cards.filter((_, i) => i % 4 !== 3).map((c) => c.id));
const tryRead = <T>(rel: string): T | null => {
  try {
    return readJson<T>(rel);
  } catch {
    return null;
  }
};

function profileFor(competitionId: string, pace: GoalPace, runnerCardId: string) {
  const comp = competitions.find((c) => c.id === competitionId)!;
  const key = comp.courseKey;
  const goal: Goal = {
    id: competitionId,
    name: comp.name,
    target: { kind: 'competition', competitionId },
    pace,
    runnerCardId,
    adjustments: { required: [], excluded: [], weights: {} },
    balance: null,
    valuator: 'auto',
    createdAt: '',
    updatedAt: '',
  };
  return buildGoalProfile(goal, {
    skills: index.all,
    details,
    competitions,
    course: key
      ? (tryRead<CourseFile>(`packages/data/generated/courses/${key}.json`)?.course ?? null)
      : null,
    margins: key ? tryRead<MarginsFile>(`packages/data/generated/margins/${key}.json`) : null,
  })!;
}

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

const EXAMPLES: Example[] = [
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

function runExample(ex: Example) {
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

describe('목표 기반 자동 설계 예시(실제 개체 포함)', () => {
  const results = EXAMPLES.map(runExample);
  it('모든 예시에서 설계 결과가 나온다', () => {
    for (const r of results)
      for (const row of r.rows) expect(row.error, `${r.example.title} ${row.label}`).toBeNull();
  });
  it('스킬 우선은 상성만보다 스킬 기대값이 같거나 높고, 적어도 한 예시는 개체를 부모로 쓴다', () => {
    for (const r of results)
      expect(r.rows[3]!.skillRaw!).toBeGreaterThanOrEqual(r.rows[0]!.skillRaw!);
    expect(results.some((r) => r.rows.slice(2).some((row) => row.individuals !== '없음'))).toBe(
      true,
    );
  });
  it.runIf(process.env.PLANNER_REPORT)('리포트 쓰기', () => {
    const md = [
      '# T09 목표 기반 자동 설계 예시(실제 개체 포함)',
      '',
      '`PLANNER_REPORT=1 pnpm vitest run tools/golden/test/planner-report.test.ts`로 다시 만든다. 빠른 탐색(빔 40·검증 300) 결과다.',
      '보유는 카드 목록 4장 중 3장(id 순 규칙), 실제 개체는 합성(인자 사전 정식명, 개인 데이터 아님)이다.',
      '합계 = 스킬×wS + 적인자×wR − 새 육성×wN(상성만은 상성). 스킬 = 목표 가치 × 확보 확률(상성 배율 반영) 기대값을 도달 가능 상한(목표마다 후보 풀 최대 단일 출처 확률) 대비로(상한 대비), 원래 값 = 전체 목표 가치 대비. 확률은 추정치(한섭 미검증).',
      '',
      ...results.flatMap((r) => [
        `## ${r.example.title}`,
        '',
        `- 남길 적인자: ${APTITUDE_NAMES[r.output]} 3★, 목표 스킬 ${r.targets.length}개(${r.targets
          .slice(0, 6)
          .map((t) => t.name)
          .join(', ')} …)`,
        `- 실제 개체: ${r.individuals.map((i) => `${i.name}(${i.factors.map((f) => `${APTITUDE_NAMES[f.type]}${f.stars}★`).join(' ')}, 흰 인자 ${Object.keys(i.skills).length})`).join(' / ')}`,
        '',
        '| 설정 | 합계 | 상성 | 스킬(상한 대비) | 스킬(원래 값) | 적인자 | 새 육성 | 쓴 개체 | 덱으로 챙길 스킬 | 부모·조부모 |',
        '|---|---:|---:|---:|---:|---:|---:|---|---|---|',
        ...r.rows.map(
          (x) =>
            `| ${x.label} | ${x.total ?? '—'} | ${x.affinity ?? '—'} | ${x.skill ?? '—'}% | ${x.skillRaw ?? '—'}% | ${x.red ?? '—'}% | ${x.newTrainings ?? '—'} | ${x.individuals} | ${x.undeliverable} | ${x.top} |`,
        ),
        '',
      ]),
    ].join('\n');
    writeFileSync(new URL('../../../docs/tasks/img/T09-report.md', import.meta.url), md + '\n');
  });
});
