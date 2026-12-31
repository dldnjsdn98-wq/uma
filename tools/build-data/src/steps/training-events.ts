/**
 * 육성 이벤트(한국어, 인벤) sources/training-events-kr → events/{chara,support}/{id}.json + events/common.json
 * 카탈로그와 id를 대조해 idCheck 플래그를 단다(불일치도 빼지 않는다).
 */
import type { FileMeta, TrainingEventsCommonFile, TrainingEventsFile } from '@uma/schema/data';
import type { KrEventsSource } from '../collect/inven/types';
import { checkOwner, checkSkill, type CatalogEntry } from '../collect/inven/id-check';

export interface TrainingEventsInput {
  chara: KrEventsSource;
  support: KrEventsSource;
  common: KrEventsSource;
}

export function buildTrainingEvents(
  src: TrainingEventsInput,
  catalog: {
    cards: CatalogEntry[];
    supports: CatalogEntry[];
    skills: { id: string; name: string }[];
  },
): {
  owners: { kind: 'chara' | 'support'; file: TrainingEventsFile }[];
  common: TrainingEventsCommonFile;
  warnings: string[];
} {
  const warnings: string[] = [];
  const meta = (s: KrEventsSource, notes: string[], checkedAt = s.source.checkedAt): FileMeta => ({
    sources: [{ name: s.source.name, url: s.source.url, checkedAt }],
    notes,
  });
  const skillNames = new Map(catalog.skills.map((s) => [s.id, s.name]));
  const unknownSkills = new Set<string>();
  const noteSkills = (events: TrainingEventsFile['items']) => {
    for (const e of events)
      for (const c of e.choices)
        for (const o of c.outcomes)
          for (const r of o.rewards)
            if (
              (r.type === 'skillHint' || r.type === 'skill') &&
              r.skillId &&
              checkSkill({ skillId: r.skillId, nameKo: r.nameKo }, skillNames) === 'unknownId'
            )
              unknownSkills.add(r.skillId);
  };

  const owners: { kind: 'chara' | 'support'; file: TrainingEventsFile }[] = [];
  for (const [kind, s, entries] of [
    ['chara', src.chara, catalog.cards],
    ['support', src.support, catalog.supports],
  ] as const) {
    const byId = new Map(entries.map((e) => [e.id, e]));
    const flagged: string[] = [];
    for (const o of s.items) {
      if (!o.events.length && !o.commonEventIds.length) continue;
      const status = checkOwner(o.invenName, byId.get(o.ownerId));
      if (status === 'unknownId') flagged.push(o.ownerId);
      noteSkills(o.events);
      owners.push({
        kind,
        file: {
          schemaVersion: 1,
          meta: meta(
            s,
            ['인벤 code = 게임 카드 id. idCheck는 build 시점 카탈로그 대조 결과'],
            o.checkedAt,
          ),
          attribution: { ...s.attribution, checkedAt: o.checkedAt ?? s.attribution.checkedAt },
          owner: { kind, id: o.ownerId },
          idCheck: { status, invenName: o.invenName },
          commonEventIds: o.commonEventIds,
          items: withCatalogSkillNames(o.events, skillNames),
        },
      });
    }
    if (flagged.length)
      warnings.push(
        `육성 이벤트(${kind}): 카탈로그에 없는 id ${flagged.length}개(idCheck=unknownId로 포함): ${flagged.join(', ')}`,
      );
  }
  const commonEvents = src.common.items.flatMap((o) => o.events);
  noteSkills(commonEvents);
  if (unknownSkills.size)
    warnings.push(
      `육성 이벤트: 스킬 인덱스에 없는 스킬 id ${unknownSkills.size}개: ${[...unknownSkills].sort().join(', ')}`,
    );

  return {
    owners,
    common: {
      schemaVersion: 1,
      meta: meta(src.common, [
        '육성마 이벤트 목록에 공통으로 나오는 이벤트. 육성마 파일의 commonEventIds가 이 id를 가리킨다',
      ]),
      attribution: src.common.attribution,
      items: withCatalogSkillNames(commonEvents, skillNames),
    },
    warnings,
  };
}

/** 스킬 보상 이름을 카탈로그 한국어 이름으로 통일한다(id가 기준, 인벤 번역 차이 흡수) */
export function withCatalogSkillNames(
  events: TrainingEventsFile['items'],
  names: Map<string, string>,
): TrainingEventsFile['items'] {
  return events.map((e) => ({
    ...e,
    choices: e.choices.map((c) => ({
      ...c,
      outcomes: c.outcomes.map((o) => ({
        ...o,
        rewards: o.rewards.map((r) => {
          if ((r.type !== 'skillHint' && r.type !== 'skill') || !r.skillId) return r;
          const name = names.get(r.skillId);
          return name && name !== r.nameKo ? { ...r, nameKo: name } : r;
        }),
      })),
    })),
  }));
}
