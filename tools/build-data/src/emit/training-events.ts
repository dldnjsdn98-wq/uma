/** 육성 이벤트(한국어, 인벤): events/{support,chara}/*, common, titles */
import fs from 'node:fs';
import path from 'node:path';
import * as S from '@uma/schema/data';
import type { TrainingEventsFile } from '@uma/schema/data';
import { TRAINING_EVENTS_COMMON_PATH, trainingEventsPath } from '@uma/data';
import { SOURCES } from '../paths';
import type { CatalogOutput } from '../steps/catalog';
import { mergeEventSkills, missingEventSkills } from '../steps/event-skills';
import type { SkillsOutput } from '../steps/skills';
import { buildTrainingEvents } from '../steps/training-events';
import { source, type BuildContext } from './context';

const KR_EVENTS = 'training-events-kr';

/**
 * 서포트 이벤트에 나오는 스킬 중 hint/event 목록에 없는 것은 `cat.supports`의 eventSkills에 합친다(T07).
 * 그래서 supports.json보다 먼저 부른다. 반환: supports.json meta에 덧붙일 메모
 */
export function emitTrainingEvents(
  { emit, warnings }: BuildContext,
  cat: CatalogOutput,
  sk: SkillsOutput,
): string[] {
  if (!fs.existsSync(path.join(SOURCES, KR_EVENTS))) {
    warnings.push(
      '육성 이벤트 소스 없음(sources/training-events-kr): collect training-events --source inven 필요',
    );
    return [];
  }
  const kr = (k: string) => source(`${KR_EVENTS}/${k}.json`);
  const te = buildTrainingEvents(
    { chara: kr('chara'), support: kr('support'), common: kr('common') },
    { cards: cat.cards, supports: cat.supports, skills: sk.index },
  );
  warnings.push(...te.warnings);
  for (const o of te.owners)
    emit(trainingEventsPath(o.kind, o.file.owner.id), S.TrainingEventsFile, o.file);
  emit(TRAINING_EVENTS_COMMON_PATH, S.TrainingEventsCommonFile, te.common);
  // 제목 색인(덱을 모를 때 대조): 주인 파일 순서 그대로, id 중복 없음
  emit('events/titles.json', S.TrainingEventTitlesFile, {
    schemaVersion: 1,
    meta: {
      ...te.common.meta,
      notes: ['서포트·육성마 이벤트의 id·제목·주인만 모은 색인(T15, 덱을 모를 때 제목 대조)'],
    },
    attribution: te.common.attribution,
    items: te.owners.flatMap((o) =>
      o.file.items.map((e) => ({
        id: e.id,
        nameKo: e.nameKo,
        owner: o.kind,
        ownerId: o.file.owner.id,
      })),
    ),
  });

  const supportEvents = new Map(
    te.owners.filter((o) => o.kind === 'support').map((o) => [o.file.owner.id, o.file]),
  );
  return fillEventSkills(cat, sk, supportEvents, te.common.meta.sources[0]?.checkedAt ?? '');
}

function fillEventSkills(
  cat: CatalogOutput,
  sk: SkillsOutput,
  supportEvents: Map<string, TrainingEventsFile>,
  checkedAt: string,
): string[] {
  const skillIds = new Set(sk.index.map((s) => s.id));
  const merged = mergeEventSkills(cat.supports, supportEvents, skillIds);
  // check:data 규칙: 서포트 이벤트 스킬이 hint/event 목록에서 빠지면 실패
  const missing = missingEventSkills(cat.supports, supportEvents, skillIds);
  if (missing.length)
    throw new Error(`서포트 이벤트 스킬이 hintSkills·eventSkills에 없음: ${missing.join(', ')}`);
  if (!merged.length) return [];
  return [
    `eventSkills 보충(인벤 한국 이벤트 데이터 ${checkedAt}, 일본 DB 목록에 없던 스킬) ${merged.length}장: ${merged.map((m) => `${m.supportId}(${m.added.join('·')})`).join(', ')}`,
  ];
}
