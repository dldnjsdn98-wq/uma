/** 스킬: skills/{index,details,conditions}, inherited-skills */
import * as S from '@uma/schema/data';
import type { FileMeta } from '@uma/schema/data';
import { applyOverrides } from '../steps/overrides';
import {
  applySkillGroups,
  buildSkills,
  type SkillGroupsSource,
  type SkillsOutput,
} from '../steps/skills';
import { GT, kstDay, legacy, source, type BuildContext } from './context';

export function emitSkills(
  { emit, warnings, overrides }: BuildContext,
  skills: any,
  inheritedSrc: any,
  unreleased: ReadonlySet<string>,
): SkillsOutput {
  const skillDetails = legacy('skill-details.json');
  const evolutions = source('skill-evolutions.json');
  const sk = buildSkills(skills, skillDetails, inheritedSrc, evolutions.items, unreleased);
  warnings.push(...sk.warnings);
  const newer = source('skill-groups.json') as SkillGroupsSource;
  applySkillGroups(sk, newer);
  applyOverrides(overrides, { skill: sk.index }, warnings);
  const skMeta: FileMeta = {
    sources: [
      { name: `${GT} 스킬(한국 서버)`, url: skills.source, checkedAt: kstDay(skills.collectedAt) },
      { name: `${GT} 스킬 상세`, url: skillDetails.sourceData, checkedAt: skillDetails.checkedAt },
      {
        name: `${GT} 스킬 조건·효과(한국 서버, 새로 확인한 ${newer.items.length}개)`,
        url: newer.source,
        checkedAt: newer.checkedAt,
      },
    ],
    notes: [...(skillDetails.notes ?? [])],
  };
  const indexMeta: FileMeta = {
    ...skMeta,
    sources: [
      ...skMeta.sources,
      { name: `${GT} 진화 스킬`, url: evolutions.source, checkedAt: evolutions.collectedAt },
    ],
  };
  emit('skills/index.json', S.SkillIndexFile, {
    schemaVersion: 1,
    meta: indexMeta,
    items: sk.index,
  });
  emit('skills/details.json', S.SkillDetailsFile, {
    schemaVersion: 1,
    meta: skMeta,
    items: sk.details,
  });
  emit('skills/conditions.json', S.SkillConditionsFile, {
    schemaVersion: 1,
    meta: {
      sources: [
        {
          name: `${GT} 스킬 조건 정의`,
          url: skillDetails.source,
          checkedAt: skillDetails.checkedAt,
        },
      ],
    },
    items: sk.conditions,
  });
  emit('inherited-skills.json', S.InheritedSkillsFile, {
    schemaVersion: 1,
    meta: { sources: [{ name: `${GT} 계승 스킬`, url: inheritedSrc.source }] },
    items: sk.inherited,
  });
  return sk;
}
