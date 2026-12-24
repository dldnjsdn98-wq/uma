/**
 * 기록 하나의 상태를 화면과 같은 재료로 계산한다(D224). 지난 기록은 덱이 달라 그 덱의 이벤트 대조표를 따로 읽는다.
 * 재료가 빠지면 ○/◎·힌트 Lv·'확인 필요'가 화면과 달라지므로, 다 읽지 못하면 값을 주지 않고 던진다
 */
import { raisingInfo, replay, type EventIndex, type TrainingState } from '@uma/domain/training';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import type { FactorRaisingInput } from '@uma/schema/factors';
import {
  loadBase,
  loadTitleLookup,
  readDeckEvents,
  scenarios,
  skills,
  tiers,
  titleLookup,
} from './data.ts';
import { lostTitles, NO_EXTRA, withOwners } from './event-owners.ts';
import { activeId, activeLog, myEventIndex, records } from './state.ts';

/** 덱 밖 주인을 더하며 다시 계산하는 횟수의 상한(보통 한두 번에 끝난다) */
const MAX_ROUNDS = 8;

/** 기록의 내용. 지금 기록은 저장보다 앞서 있을 수 있다 */
export const logOf = (recordId: string) =>
  recordId === activeId.value ? activeLog.value : records.value.find((r) => r.id === recordId)?.log;

/** 기록이 없으면 null. 자료를 못 읽었으면 던진다 */
export async function recordState(recordId: string): Promise<TrainingState | null> {
  const log = logOf(recordId);
  if (!log) return null;
  await loadBase();
  if (!skills.value || !tiers.value || !scenarios.value.length) throw new Error('base');
  const fold = (events: EventIndex | null) =>
    replay(log, {
      events,
      skills: skills.value,
      tiers: tiers.value,
      scenarios: scenarios.value,
      myEvents: myEventIndex.value,
    });
  let extra = NO_EXTRA;
  let s = fold(null);
  for (let i = 0; i < MAX_ROUNDS; i++) {
    const { index, failed } = await readDeckEvents(s.deck, extra);
    if (failed) throw new Error('events');
    s = fold(index);
    if (!lostTitles(s).length) break;
    await loadTitleLookup();
    if (!titleLookup.value) throw new Error('titles');
    const next = withOwners(s, titleLookup.value, extra);
    if (next === extra) break;
    extra = next;
  }
  return s;
}

/** 기록의 상태 → 그 개체의 키운 정보(FAC-12). 아는 것이 없으면 null. individualId = 연결할 개체(부모에서 뺀다) */
export const raisingOf = (s: TrainingState, individualId: string): FactorRaisingInput | null =>
  raisingInfo(s, scenarios.value, (id) => id !== individualId && !!factorIndividuals.byId(id));
