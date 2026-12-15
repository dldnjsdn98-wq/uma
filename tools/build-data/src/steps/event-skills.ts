import type { Support, TrainingEventsFile } from '@uma/schema/data';
import { uniqSorted } from '../util';

/** 서포트 카드 한국 이벤트(인벤)의 선택지 보상에 나오는 스킬 id(힌트·직접 획득, id 있는 것만) */
export function eventRewardSkills(file: TrainingEventsFile): string[] {
  const ids: string[] = [];
  for (const e of file.items)
    for (const c of e.choices)
      for (const o of c.outcomes)
        for (const r of o.rewards)
          if ((r.type === 'skillHint' || r.type === 'skill') && r.skillId) ids.push(r.skillId);
  return uniqSorted(ids);
}

export interface EventSkillMerge {
  supportId: string;
  added: string[];
}

/**
 * 한국 이벤트 데이터에 나오는데 카드의 hintSkills·eventSkills 어디에도 없는 스킬을 eventSkills에 합친다.
 * 일본 DB의 hint/event 목록은 새 카드(한국 신규·일본 DB 갱신 전)나 일부 카드에서 빠지는 경우가 있다(T07).
 * 스킬 인덱스에 없는 id는 합치지 않는다. supports를 직접 고치고, 보충한 항목을 돌려준다(출처 표시용).
 */
export function mergeEventSkills(
  supports: Support[],
  events: Map<string, TrainingEventsFile>,
  skillIds: Set<string>,
): EventSkillMerge[] {
  const merged: EventSkillMerge[] = [];
  for (const s of supports) {
    const file = events.get(s.id);
    if (!file) continue;
    const have = new Set([...s.hintSkills, ...s.eventSkills]);
    const added = eventRewardSkills(file).filter((id) => skillIds.has(id) && !have.has(id));
    if (!added.length) continue;
    s.eventSkills = uniqSorted([...s.eventSkills, ...added]);
    merged.push({ supportId: s.id, added });
  }
  return merged;
}

/** check:data 규칙: 이벤트 스킬(스킬 인덱스에 있는 것)이 카드의 hint/event 목록에 모두 들어 있어야 한다 */
export function missingEventSkills(
  supports: Support[],
  events: Map<string, TrainingEventsFile>,
  skillIds: Set<string>,
): string[] {
  const out: string[] = [];
  for (const s of supports) {
    const file = events.get(s.id);
    if (!file) continue;
    const have = new Set([...s.hintSkills, ...s.eventSkills]);
    const miss = eventRewardSkills(file).filter((id) => skillIds.has(id) && !have.has(id));
    if (miss.length) out.push(`${s.id}(${miss.join('·')})`);
  }
  return out;
}
