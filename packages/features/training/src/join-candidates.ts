/** 이어받은 육성의 덱 후보(TRN-18): 저장한 덱(T07)과 지난 육성의 덱. 순수 계산 */
import type { DeckCandidate, PlannedChoice, TrainingPurpose } from '@uma/domain/training';
import type { DeckSelection } from '@uma/feature-deck/selectors';
import { sourceChoices } from './sources.ts';
import type { TrainingSessionRecord } from './store.ts';

export interface JoinCandidate extends DeckCandidate {
  kind: 'main' | 'factor' | 'past';
  trainee: string | null;
  choices: readonly PlannedChoice[];
  purpose: TrainingPurpose | null;
}

/** 지난 육성의 덱은 이만큼까지 */
const PAST_MAX = 3;
const sixKey = (ids: readonly (string | null)[]) =>
  [...ids]
    .map((id) => id ?? '')
    .sort()
    .join();

/**
 * 근거가 없을 때 권할 순서대로: 가장 최근 육성의 덱 → 저장한 덱(본육성, 인자작) → 나머지. 지난 육성의 덱이 저장한 덱과 같은
 * 6장이면 저장한 덱으로 낸다. 비어 있는 덱은 뺀다
 */
export function joinCandidates(
  saved: DeckSelection | null,
  records: readonly Pick<TrainingSessionRecord, 'id' | 'createdAt' | 'summary' | 'log'>[],
): JoinCandidate[] {
  const decks: JoinCandidate[] = (['main', 'factor'] as const).flatMap((kind) => {
    const supports = kind === 'main' ? saved?.mainDeck : saved?.factorDeck;
    if (!supports?.some(Boolean)) return [];
    const choices = sourceChoices({ kind }, saved) ?? [];
    // 본육성 덱에는 육성마가 없다
    const trainee = kind === 'factor' ? (saved?.trainee ?? null) : null;
    return [{ id: kind, kind, supports, trainee, choices, purpose: kind }];
  });
  const past: JoinCandidate[] = [];
  const recent = [...records].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const { id, summary, log } of recent) {
    const { supports, trainee } = summary;
    if (past.length >= PAST_MAX) break;
    if (supports.length < 6 || !supports.every(Boolean)) continue;
    if (past.some((x) => sixKey(x.supports) === sixKey(supports))) continue;
    const same = decks.filter((x) => sixKey(x.supports) === sixKey(supports));
    if (same.length) {
      past.push(...same);
      continue;
    }
    const choices = log.findLast((e) => e.kind === 'plan-choices')?.choices ?? [];
    const was = log.findLast((e) => e.kind === 'set-purpose')?.purpose ?? null;
    past.push({ id: `past:${id}`, kind: 'past', supports, trainee, choices, purpose: was });
  }
  const [first, ...rest] = past;
  const order = [...(first ? [first] : []), ...decks, ...rest];
  return order.filter((x, i) => order.findIndex((y) => y.id === x.id) === i);
}
