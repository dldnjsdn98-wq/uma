/**
 * 덱(T07)·가계도(T09)에서 불러오기(TRN-01). 두 기능의 공개 selector 값을 육성 덱으로 바꾼다(순수).
 */
import type { PlannedChoice, TrainingDeck } from '@uma/domain/training';
import type { DeckSelection } from '@uma/feature-deck/selectors';
import type { PlannerTraining } from '@uma/feature-planner/selectors';

export type DeckSource = { kind: 'main' } | { kind: 'factor' } | { kind: 'plan'; index: number };

export interface SourceOption {
  value: string;
  source: DeckSource;
  /** 표시 이름 재료(화면이 문구를 만든다) */
  kind: DeckSource['kind'];
  trainee: string | null;
  depth?: number;
  parents?: readonly (string | null)[];
}

const hasAny = (xs: readonly (string | null)[]) => xs.some(Boolean);

/** 불러올 수 있는 것: 본육성 덱·인자작 덱(칸이 하나라도 있으면), 가계도 육성 단계 */
export function sourceOptions(
  deck: DeckSelection | null,
  trainings: readonly PlannerTraining[],
): SourceOption[] {
  const out: SourceOption[] = [];
  if (deck && hasAny(deck.mainDeck))
    out.push({ value: 'main', source: { kind: 'main' }, kind: 'main', trainee: null });
  if (deck && (hasAny(deck.factorDeck) || deck.trainee))
    out.push({
      value: 'factor',
      source: { kind: 'factor' },
      kind: 'factor',
      trainee: deck.trainee,
    });
  for (const t of trainings)
    out.push({
      value: `plan:${t.index}`,
      source: { kind: 'plan', index: t.index },
      kind: 'plan',
      trainee: t.trainee,
      depth: t.depth,
      parents: t.parents,
    });
  return out;
}

/**
 * 고른 출처를 지금 덱에 덮어쓴다. 출처가 정하지 않는 칸은 그대로 둔다:
 * 본육성 덱 = 서포트 6장, 인자작 덱 = 육성마 + 서포트 6장, 가계도 단계 = 육성마 + 부모 2명.
 * 빈 칸은 덮어쓰지 않는다(이미 고른 카드를 지우지 않음).
 */
export function applySource(
  current: TrainingDeck,
  source: DeckSource,
  deck: DeckSelection | null,
  trainings: readonly PlannerTraining[],
): TrainingDeck {
  const next: TrainingDeck = {
    ...current,
    supports: [...current.supports],
    parents: [...current.parents],
  };
  const fill = (target: (string | null)[], from: readonly (string | null)[]) =>
    from.forEach((id, i) => {
      if (id && i < target.length) target[i] = id;
    });
  if (source.kind === 'plan') {
    const t = trainings.find((x) => x.index === source.index);
    if (!t) return current;
    next.trainee = t.trainee;
    fill(next.parents, t.parents);
    return next;
  }
  if (!deck) return current;
  if (source.kind === 'factor' && deck.trainee) next.trainee = deck.trainee;
  fill(next.supports, source.kind === 'main' ? deck.mainDeck : deck.factorDeck);
  return next;
}

/**
 * 그 출처를 불러올 때 세션에 담을 이벤트 선택지(TRN-11). 인자작 덱에서 정한 것만 쓰고, 본육성 덱이면 비운다.
 * 가계도는 서포트를 바꾸지 않으므로 null(그대로 둠)
 */
export function sourceChoices(
  source: DeckSource,
  // eventChoices는 K3(#218)에서 더해진다. 그 전에는 없는 것으로 본다
  deck: (DeckSelection & { eventChoices?: readonly PlannedChoice[] }) | null,
): readonly PlannedChoice[] | null {
  if (source.kind === 'plan') return null;
  return source.kind === 'factor' ? (deck?.eventChoices ?? []) : [];
}

export type ParentLinks = readonly [string | null, string | null];

/** 가계도 단계를 불러올 때 그 부모 칸에 가계도에서 연결해 둔 인자 평가 개체(TRN-09). 다른 출처는 연결 없음 */
export function planParentLinks(
  source: DeckSource,
  trainings: readonly PlannerTraining[],
): ParentLinks {
  if (source.kind !== 'plan') return [null, null];
  return trainings.find((t) => t.index === source.index)?.parentIndividuals ?? [null, null];
}
