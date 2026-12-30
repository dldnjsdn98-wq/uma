/**
 * 스킬의 발동 조건·시간·효과를 한국 서버의 지금 값으로(D358). GameTora 공개 데이터 skills에서
 * 원본(legacy)과 다른 스킬만 sources/skill-groups.json에 쓴다. build는 이 스냅숏만 읽는다.
 *
 * `--check`는 아무것도 쓰지 않고, 지금 커밋된 자료와 출처가 다른 스킬의 수만 알린다.
 */
import path from 'node:path';
import type { SkillDetailsFile } from '@uma/schema/data';
import { todayKst } from '@uma/data/server-date';
import { legacy } from '../emit/context';
import { GENERATED, SOURCES } from '../paths';
import { buildSkills, detailGroups, type SkillGroupsSource } from '../steps/skills';
import { byId, readJson, sid, stringify, writeFile } from '../util';
import { gametoraDataUrl, politeJson } from './http';
import type { CollectOptions } from './types';

type Item = SkillGroupsSource['items'][number];

/** 한국판 값(`loc.ko`)이 따로 있으면 그것, 없으면 공통 값. 계승 스킬은 원래 스킬 안(`gene_version`)에 있다 */
export function koreanGroups(skills: readonly any[]): Map<string, Item['groups']> {
  const out = new Map<string, Item['groups']>();
  const add = (s: any, ko: any) => {
    const groups = ko?.condition_groups ?? s.condition_groups;
    out.set(
      sid(s.id),
      detailGroups(groups, (g) => g.precondition ?? ''),
    );
  };
  for (const s of skills) {
    const ko = s.loc?.ko;
    add(s, ko);
    if (s.gene_version) add(s.gene_version, ko?.gene_version);
  }
  return out;
}

/** 두 자료에 모두 있는 스킬 가운데 값이 다른 것. 새 값으로 돌려준다 */
export function changedGroups(
  ours: readonly Item[],
  theirs: ReadonlyMap<string, Item['groups']>,
): Item[] {
  return ours.flatMap(({ id, groups }) => {
    const now = theirs.get(id);
    return now && JSON.stringify(now) !== JSON.stringify(groups) ? [{ id, groups: now }] : [];
  });
}

export async function collectSkillGroups({ check }: CollectOptions): Promise<void> {
  const remote = koreanGroups((await politeJson(await gametoraDataUrl('skills'), 1500)) as any[]);
  if (check) {
    const file = path.join(GENERATED, 'skills/details.json');
    const { items } = readJson<SkillDetailsFile>(file);
    const changed = changedGroups(items, remote).map((s) => s.id);
    const missing = items.filter((s) => !remote.has(s.id)).map((s) => s.id);
    const added = [...remote.keys()].filter((id) => !items.some((s) => s.id === id));
    console.log(
      [
        `skill-groups: 우리 스킬 ${items.length}개 가운데 출처와 값이 다른 것 ${changed.length}개`,
        ...(changed.length ? [`  ${changed.join(', ')}`] : []),
        `출처에서 사라진 것 ${missing.length}개, 우리에게 없는 것 ${added.length}개`,
        ...(changed.length ? ['반영하려면 --check 없이 다시 실행한 뒤 build:data'] : []),
      ].join('\n'),
    );
    return;
  }
  const original = buildSkills(
    legacy('skills.json'),
    legacy('skill-details.json'),
    { skills: [] },
    [],
    new Set(),
  );
  const out: SkillGroupsSource = {
    source: 'https://gametora.com/ko/umamusume/skills',
    checkedAt: todayKst(),
    items: changedGroups(original.details, remote).sort(byId),
  };
  const file = path.join(SOURCES, 'skill-groups.json');
  writeFile(file, stringify(out, true));
  console.log(`skill-groups: 원본과 다른 스킬 ${out.items.length}개 → ${file}`);
}
