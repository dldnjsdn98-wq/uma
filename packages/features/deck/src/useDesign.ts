import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { DeckSearch, DeckSearchResult } from '@uma/domain/deck';
import { ownership } from '@uma/feature-collection/selectors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { includeUnreleased, krCalibration } from '@uma/feature-shell/selectors';
import { requiredSkills, skillBookmarks } from '@uma/feature-skills/selectors';
import { todayKst } from '@uma/runtime';
import { createWorkerClient } from '@uma/workers';
import { deckState } from './actions.ts';
import type { DeckData } from './data.ts';
import {
  computeDesign,
  deckChoices,
  eventCards,
  pickCards,
  type Design,
  type DesignContext,
} from './model.ts';
import { useSupportEvents } from './useSupportEvents.ts';

/** 지금 목표·보유·설정. 아직 없는 입력이 있으면 null */
function useContext(data: DeckData | undefined): DesignContext | null {
  const state = deckState.value.value;
  const profile = activeGoalProfile.value;
  // 시그널은 렌더에서 읽어 바뀌면 다시 계산한다
  const owned = ownership.all();
  const ready = ownership.ready.value && deckState.loaded.value;
  const includeUpcoming = includeUnreleased.value;
  const today = todayKst.value;
  const skillRequired = requiredSkills.value;
  const bookmarks = skillBookmarks.value;
  // 출시 판정(krDates)이 읽는다. 화면보다 늦게 읽힐 수 있다(D234)
  const calibration = krCalibration.value;

  return useMemo(
    () =>
      data && profile && ready
        ? {
            data,
            profile,
            state,
            ownership,
            includeUpcoming,
            today,
            skillRequired,
            skillBookmarks: bookmarks,
          }
        : null,
    // 보유 집합: all()은 매번 새 객체라 안의 Set·Map(보유가 바뀔 때만 바뀜)을 의존으로 둔다
    [
      data,
      profile,
      ready,
      state,
      owned.cards,
      owned.ssr,
      includeUpcoming,
      today,
      calibration,
      skillRequired,
      bookmarks,
    ],
  );
}

const worker = createWorkerClient<{ best(search: DeckSearch): DeckSearchResult }>(
  () => new Worker(new URL('./best.worker.ts', import.meta.url), { type: 'module' }),
);

/** 화면에서 다 찾지 못한 덱을 Worker가 끝까지 찾는다. 찾기 전이거나 실패하면 null(화면에서 찾은 덱을 쓴다) */
function useFullSearch(first: Design | null, exact: boolean): DeckSearchResult | null {
  const [state, setState] = useState<{ of: Design; found: DeckSearchResult }>();
  useEffect(() => {
    if (!first || !exact || first.proven) return;
    let alive = true;
    const { candidates, skills, options } = first.search;
    worker.call('best', { candidates, skills, options: { ...options, budget: undefined } }).then(
      (found) => alive && setState({ of: first, found }),
      () => undefined,
    );
    return () => {
      // 계산은 중간에 멈출 수 없다. 낡은 찾기는 Worker째 끝내고 다음에 새로 만든다
      alive = false;
      worker.terminate();
    };
  }, [first, exact]);
  return state && state.of === first ? state.found : null;
}

export interface ShownDesign {
  /** 설계에 쓴 입력(읽은 이벤트 포함) */
  ctx: DesignContext;
  design: Design;
  /** 이벤트 선택지를 못 읽어 선택지가 겹치는지 모르고 설계했으면, 다시 읽기 */
  retryEvents: (() => void) | null;
}

/**
 * 지금 목표·보유·설정으로 설계한 덱. 이벤트 선택지를 먼저 읽어 함께 얻을 수 있는 스킬만 센다.
 * 설정을 바꿔 이벤트를 더 읽는 동안은 앞의 덱을 그대로 준다(열어 둔 상세가 닫히지 않게)
 */
export function useDesign(data: DeckData | undefined): ShownDesign | null {
  const base = useContext(data);
  const near = useSupportEvents(useMemo(() => (base ? eventCards(base) : []), [base]));
  const ctx = useMemo(
    () => (base && (near.events || near.error) ? { ...base, events: near.events?.byCard } : null),
    [base, near.events, near.error],
  );
  const first = useMemo(() => (ctx ? computeDesign(ctx) : null), [ctx]);
  const found = useFullSearch(first, ctx?.state.weighting === 'goal');
  const design = useMemo(
    () => (ctx && found ? computeDesign(ctx, found) : first),
    [ctx, first, found],
  );
  // 겹칠 것이 없는 카드는 덱에 든 뒤에 고를 선택지를 읽는다
  const far = useSupportEvents(
    useMemo(() => (ctx && design ? pickCards(ctx, design) : []), [ctx, design]),
  );
  const shown = useMemo(() => {
    if (!ctx || !design) return null;
    const events = new Map([...(ctx.events ?? []), ...(far.events?.byCard ?? [])]);
    return {
      ctx,
      design: { ...design, choices: deckChoices(ctx, design, events) },
      retryEvents: near.error ? near.retry : null,
    };
  }, [ctx, design, far.events, near.error]);
  const last = useRef<ShownDesign | null>(null);
  if (shown || !base) last.current = shown;
  return last.current;
}
