import { useEffect, useMemo, useState } from 'preact/hooks';
import { findDeckCases, MAX_WANTED, type CaseResult } from '@uma/domain/deck';
import { loadSupportEvents, type SupportEvents } from '../data.ts';
import type { Design, DesignContext } from '../model.ts';
import { cardsNeedingEvents, caseCards } from './model.ts';

/** 스킬이 많으면 상태를 덜 남긴다. 포기가 가장 적은 경우는 그대로 찾고, 화면이 멈추지 않는다 */
const limitFor = (wanted: number) => (wanted > 20 ? 200 : 400);

/** 카드들의 이벤트를 읽는다. 읽는 중이면 null */
export function useSupportEvents(ids: readonly string[]) {
  const key = ids.join();
  const [state, setState] = useState<{ key: string; events?: SupportEvents; error?: unknown }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadSupportEvents(ids).then(
      (events) => alive && setState({ key, events }),
      (error: unknown) => alive && setState({ key, error }),
    );
    return () => {
      alive = false;
    };
  }, [key, attempt]);
  const now = state?.key === key ? state : undefined;
  const retry = () => {
    setState(undefined);
    setAttempt((n) => n + 1);
  };
  return { events: now?.events ?? null, error: now?.error, retry };
}

/** 고른 스킬을 얻을 수 있는 경우. 이벤트를 읽는 중이거나 스킬이 너무 많으면 result가 null */
export function useCases(
  ctx: DesignContext,
  design: Design,
  wanted: readonly string[],
  opts: { anyCard: boolean; keep: ReadonlySet<string>; drop: ReadonlySet<string> },
) {
  const cards = useMemo(() => caseCards(ctx, design), [ctx, design.trainee]);
  const ids = useMemo(() => cardsNeedingEvents(cards, new Set(wanted)), [cards, wanted]);
  const { events, error, retry } = useSupportEvents(ids);
  const tooMany = wanted.length > MAX_WANTED;
  const find = (focus?: Pick<typeof opts, 'keep' | 'drop'>): CaseResult | null =>
    events && wanted.length > 0 && !tooMany
      ? findDeckCases({
          cards,
          events: events.byCard,
          wanted,
          covered: new Set(design.trainee?.skills.innate),
          anyCard: opts.anyCard,
          ...focus,
          limit: limitFor(wanted.length),
        })
      : null;
  const first = useMemo(() => find(), [cards, events, wanted, opts.anyCard]);
  // 다 찾지 못했으면 정한 스킬에 맞는 경우를 먼저 남겨 다시 찾는다. 다 찾았으면 거르기만 하면 된다
  const { keep, drop } = opts;
  const again = !!first && !first.complete && keep.size + drop.size > 0;
  const focused = useMemo(() => (again ? find({ keep, drop }) : null), [first, again, keep, drop]);
  return {
    result: focused ?? first,
    tooMany,
    attribution: events?.attribution ?? null,
    error,
    retry,
  };
}
