/** 세션 기록 배열: 자동 기록 갱신(같은 key)과 순번 */
import type { TrainingEntry, TrainingEntryBody } from './session-types.ts';

export const AUTO_KINDS: ReadonlySet<TrainingEntryBody['kind']> = new Set([
  'hud',
  'event',
  'hint',
  'skill-seen',
  'deck-seen',
  'factor',
]);

export const isAuto = (e: Pick<TrainingEntry, 'kind'>): boolean => AUTO_KINDS.has(e.kind);

/** 같은 key 자동 기록은 처음 자리에 최신 내용으로(갱신), 사용자 기록은 그대로 */
export function compactLog(entries: readonly TrainingEntry[]): TrainingEntry[] {
  const pos = new Map<string, number>();
  const out: TrainingEntry[] = [];
  for (const e of [...entries].sort((a, b) => a.seq - b.seq)) {
    if (isAuto(e)) {
      const i = pos.get(e.key);
      if (i !== undefined) {
        out[i] = { ...e, seq: out[i]!.seq };
        continue;
      }
      pos.set(e.key, out.length);
    }
    out.push(e);
  }
  return out;
}

/** 다음 기록 순번 */
export const nextSeq = (log: readonly TrainingEntry[]): number =>
  log.reduce((m, e) => Math.max(m, e.seq), 0) + 1;
