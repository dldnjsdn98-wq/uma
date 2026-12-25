import { useEffect, useMemo, useState } from 'preact/hooks';
import type { DeckSearch, DeckSearchResult } from '@uma/domain/deck';
import { ownership } from '@uma/feature-collection/selectors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { includeUnreleased, krCalibration } from '@uma/feature-shell/selectors';
import { requiredSkills, skillBookmarks } from '@uma/feature-skills/selectors';
import { todayKst } from '@uma/runtime';
import { createWorkerClient } from '@uma/workers';
import { deckState } from './actions.ts';
import type { DeckData } from './data.ts';
import { computeDesign, deckChoices, pickCards, type Design, type DesignContext } from './model.ts';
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
  ctx: DesignContext;
  design: Design;
  /** 덱 카드의 이벤트 선택지를 못 읽었으면, 다시 읽기 */
  retryEvents: (() => void) | null;
}

/** 지금 목표·보유·설정으로 설계한 덱. 고를 이벤트 선택지는 덱에 든 카드의 이벤트를 읽은 뒤에 붙는다 */
export function useDesign(data: DeckData | undefined): ShownDesign | null {
  const ctx = useContext(data);
  const first = useMemo(() => (ctx ? computeDesign(ctx) : null), [ctx]);
  const found = useFullSearch(first, ctx?.state.weighting === 'goal');
  const design = useMemo(
    () => (ctx && found ? computeDesign(ctx, found) : first),
    [ctx, first, found],
  );
  const { events, error, retry } = useSupportEvents(
    useMemo(() => (ctx && design ? pickCards(ctx, design) : []), [ctx, design]),
  );
  return useMemo(
    () =>
      ctx && design
        ? {
            ctx,
            design: events
              ? { ...design, choices: deckChoices(ctx, design, events.byCard) }
              : design,
            retryEvents: error ? retry : null,
          }
        : null,
    [ctx, design, events, error],
  );
}
