import { useEffect, useMemo, useState } from 'preact/hooks';
import { MAX_WANTED, type CaseInput, type CaseResult } from '@uma/domain/deck';
import { loadSupportEvents, type SupportEvents } from '../data.ts';
import type { Design, DesignContext } from '../model.ts';
import { cm } from './messages.ts';
import { cardsNeedingEvents, caseCards } from './model.ts';
import { searchCases } from './search.ts';

/** 스킬이 많으면 상태를 덜 남긴다. 포기가 가장 적은 경우는 그대로 찾는다 */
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

/** 경우를 찾는다. 입력이 바뀌면 앞의 찾기는 버린다. 찾는 중이면 result가 null */
function useSearch(input: CaseInput | null) {
  const [state, setState] = useState<{
    input: CaseInput;
    result?: CaseResult;
    error?: unknown;
  }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!input) return;
    const stop = new AbortController();
    const done = (next: { result: CaseResult } | { error: unknown }) => {
      if (!stop.signal.aborted) setState({ input, ...next });
    };
    searchCases(input, stop.signal).then(
      (result) => done({ result }),
      (error: unknown) => done({ error }),
    );
    return () => stop.abort();
  }, [input, attempt]);
  const now = input && state?.input === input ? state : undefined;
  const retry = () => {
    setState(undefined);
    setAttempt((n) => n + 1);
  };
  return { result: now?.result ?? null, error: now?.error, retry };
}

/**
 * 고른 스킬을 얻을 수 있는 경우. 아직 없거나 스킬이 너무 많으면 result가 null.
 * `searching`이면 찾는 중이다(이때 result가 있으면 정한 스킬에 맞게 다시 찾는 중).
 */
export function useCases(
  ctx: DesignContext,
  design: Design,
  wanted: readonly string[],
  opts: { anyCard: boolean; keep: ReadonlySet<string>; drop: ReadonlySet<string> },
) {
  const cards = useMemo(() => caseCards(ctx, design), [ctx, design.trainee]);
  const ids = useMemo(() => cardsNeedingEvents(cards, new Set(wanted)), [cards, wanted]);
  const source = useSupportEvents(ids);
  const { events } = source;
  const tooMany = wanted.length > MAX_WANTED;
  const { anyCard, keep, drop } = opts;
  // 덱을 적용하는 등 답과 상관없는 것이 바뀔 때는 다시 찾지 않는다(펼친 경우와 스크롤이 그대로 남는다)
  const key = JSON.stringify([
    cards.map((c) => [c.id, c.owned, c.blocked]),
    wanted,
    design.trainee?.id,
    anyCard,
  ]);
  const input = useMemo<CaseInput | null>(
    () =>
      events && wanted.length > 0 && !tooMany
        ? {
            cards,
            events: events.byCard,
            wanted,
            covered: new Set(design.trainee?.skills.innate),
            anyCard,
            limit: limitFor(wanted.length),
          }
        : null,
    [ctx.data, events, key],
  );
  const first = useSearch(input);
  // 다 찾지 못했으면 정한 스킬에 맞는 경우를 먼저 남겨 다시 찾는다. 다 찾았으면 거르기만 하면 된다
  const again = !!first.result && !first.result.complete && keep.size + drop.size > 0;
  const focus = useMemo<CaseInput | null>(
    () => (again && input ? { ...input, keep, drop } : null),
    [input, again, [...keep].join(), [...drop].join()],
  );
  const focused = useSearch(focus);
  const search = first.error ? first : focused;
  return {
    result: focused.result ?? first.result,
    searching: !search.error && ((!!input && !first.result) || (!!focus && !focused.result)),
    tooMany,
    attribution: events?.attribution ?? null,
    /** 이벤트를 못 읽었거나 찾다가 실패함 */
    failed: source.error ? cm.failed : search.error ? cm.searchFailed : null,
    retry: source.error ? source.retry : search.retry,
  };
}
