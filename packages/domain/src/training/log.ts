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

type Hud = Extract<TrainingEntry, { kind: 'hud' }>;

/**
 * 같은 화면(key)의 HUD를 다시 읽음. agree 0인 칸은 이번에 읽은 값이 아니므로(확인을 기다림, 패널에 가려짐), 앞에서 이 화면에서
 * 읽은 값이 있으면 그것을 남긴다. 확인 전의 HUD가 확인된 기록을 밀어내지 않게 한다(D134)
 */
function mergeHud(before: Hud, now: Hud): Hud {
  if (!before.agree || !now.agree) return now;
  const was = before.agree;
  const keep = now.agree.stats.map((a, i) => a === 0 && (was.stats[i] ?? 0) > 0);
  const keepPt = now.agree.skillPt === 0 && was.skillPt > 0;
  if (!keepPt && !keep.some(Boolean)) return now;
  return {
    ...now,
    stats: now.stats.map((v, i) => (keep[i] ? (before.stats[i] ?? null) : v)),
    skillPt: keepPt ? before.skillPt : now.skillPt,
    agree: {
      stats: now.agree.stats.map((a, i) => (keep[i] ? was.stats[i]! : a)),
      skillPt: keepPt ? was.skillPt : now.agree.skillPt,
    },
  };
}

/** 같은 key 자동 기록은 처음 자리에 최신 내용으로(갱신), 사용자 기록은 그대로 */
export function compactLog(entries: readonly TrainingEntry[]): TrainingEntry[] {
  const pos = new Map<string, number>();
  const out: TrainingEntry[] = [];
  for (const e of [...entries].sort((a, b) => a.seq - b.seq)) {
    if (isAuto(e)) {
      const i = pos.get(e.key);
      if (i !== undefined) {
        const before = out[i]!;
        const next = e.kind === 'hud' && before.kind === 'hud' ? mergeHud(before, e) : e;
        out[i] = { ...next, seq: before.seq };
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
