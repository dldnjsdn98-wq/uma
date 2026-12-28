/** 실제 공략·스킬 자료로 본 유효 스킬(FAC-11) */
import { expect, it } from 'vitest';
import { buildFactorCatalog, overviewRounds, splitStars } from '@uma/domain/factors';
import { guideTargetsFor } from '@uma/domain/guides';
import { buildGoalProfile } from '@uma/domain/goal';
import type { GuideFile, GuidesManifest } from '@uma/schema/data';
import {
  competitionById,
  competitionGoal,
  competitions,
  details,
  index,
  skillsFile,
} from './goals.ts';
import { courseFiles, factorFiles, readJson } from './load.ts';

const catalog = buildFactorCatalog({ skills: skillsFile.items, ...factorFiles() });
const G = 'packages/data/generated/guides/';

it('심퍼시는 1월 챔미(cm40) 선입에서 공략의 조건부 후보로 유효하다', () => {
  const goal = competitionGoal('cm40', '3');
  const guides = readJson<GuidesManifest>(`${G}manifest.json`)
    .items.filter((e) => e.eventId === 'cm40')
    .map((e) => readJson<GuideFile>(`${G}${e.key}.json`));
  const input = {
    skills: index.all,
    details,
    competitions,
    ...courseFiles(competitionById.get('cm40')!.courseKey),
  };
  const guide = guideTargetsFor(guides, goal, { profile: buildGoalProfile(goal, input) })!;
  const [v] = overviewRounds(
    [
      {
        round: 0,
        complete: true,
        source: 'capture',
        updatedAt: '',
        factors: [{ id: 'a', name: '심퍼시', stars: 1, reviewed: false, sources: [] }],
      },
    ],
    {
      catalog,
      profile: buildGoalProfile(goal, { ...input, guide }),
      marks: { conditional: new Set(guide.conditionalSkillIds) },
    },
  );
  expect(v!.effective).toMatchObject([{ name: '심퍼시', stars: 1, basis: 'conditional' }]);
});

it('사전의 모든 이름은 그대로 두고, 별 수를 붙여 쓰거나 띄어 써도 같은 이름과 별이 된다(D381)', () => {
  const isName = (n: string) => !!catalog.get(n);
  const wrong = catalog.names().filter((n) => {
    const bare = splitStars(n, isName);
    const spaced = splitStars(`${n} 2`, isName);
    const attached = splitStars(`${n}2`, isName);
    return (
      bare.name !== n ||
      bare.stars !== null ||
      spaced.name !== n ||
      spaced.stars !== 2 ||
      attached.name !== n ||
      attached.stars !== 2
    );
  });
  expect(wrong).toEqual([]);
});
