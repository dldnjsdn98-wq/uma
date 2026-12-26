import { useEffect, useMemo, useState } from 'preact/hooks';
import type { DeckSearch, DeckSearchResult, OtherDeck } from '@uma/domain/deck';
import { ownership } from '@uma/feature-collection/selectors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { includeUnreleased, krCalibration } from '@uma/feature-shell/selectors';
import { requiredSkills, skillBookmarks } from '@uma/feature-skills/selectors';
import { todayKst } from '@uma/runtime';
import { createWorkerClient } from '@uma/workers';
import { deckState } from './actions.ts';
import type { DeckData } from './data.ts';
import {
  chosenDesign,
  computeDesign,
  designOf,
  deckChoices,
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

type DeckApi = {
  best(search: DeckSearch): DeckSearchResult;
  others(input: { search: DeckSearch; first: DeckSearchResult }): OtherDeck[];
};
const makeWorker = () =>
  createWorkerClient<DeckApi>(
    () => new Worker(new URL('./best.worker.ts', import.meta.url), { type: 'module' }),
  );
const worker = makeWorker();
const othersWorker = makeWorker();

/** `of`에 대해 Worker가 찾은 답. 찾기 전이거나 실패하면 null. `ask`가 없으면 찾지 않는다 */
function useWorker<T>(
  client: typeof worker,
  of: Design | null,
  ask: ((of: Design) => Promise<T>) | null,
): T | null {
  const [state, setState] = useState<{ of: Design; found: T }>();
  const wanted = !!ask;
  useEffect(() => {
    if (!of || !ask) return;
    let alive = true;
    ask(of).then(
      (found) => alive && setState({ of, found }),
      () => undefined,
    );
    return () => {
      // 계산은 중간에 멈출 수 없다. 낡은 찾기는 Worker째 끝내고 다음에 새로 만든다
      alive = false;
      client.terminate();
    };
  }, [of, wanted]);
  return state && state.of === of ? state.found : null;
}

/** 화면에서 다 찾지 못한 덱을 끝까지 찾는다 */
const askBest = ({ search }: Design) =>
  worker.call('best', { ...search, options: { ...search.options, budget: undefined } });
/** 추천과 다른 덱들. 덱을 찾는 데 쓰지 않는 값은 넘기지 않는다 */
const askOthers = ({ search, ...d }: Design) =>
  othersWorker.call('others', {
    search,
    first: {
      slots: d.slots,
      covered: d.covered,
      required: d.required,
      requiredCovered: d.requiredCovered,
      missingRequired: d.missingRequired,
      total: d.total,
      proven: d.proven,
    },
  });

export interface ShownDesign {
  ctx: DesignContext;
  /** 지금 쓰는 덱: 고른 덱이 있으면 그 덱, 없으면 추천 */
  design: Design;
  /** 추천 덱 */
  best: Design;
  /** 추천과 챙기는 스킬이 다른 덱(찾는 중이거나 없으면 빈 목록) */
  others: readonly Design[];
  /** 고른 덱이면 쓸 수 없게 된 카드들. 추천을 쓰는 중이면 null */
  lost: readonly string[] | null;
  /** 추천 덱의 이벤트 선택지를 못 읽었으면, 다시 읽기 */
  retryEvents: (() => void) | null;
}

/** 지금 목표·보유·설정으로 설계한 덱. 고를 이벤트 선택지는 덱에 든 카드의 이벤트를 읽은 뒤에 붙는다 */
export function useDesign(data: DeckData | undefined): ShownDesign | null {
  const ctx = useContext(data);
  const first = useMemo(() => (ctx ? computeDesign(ctx) : null), [ctx]);
  // 고정 가중치에는 핵심 대상이 없어 더 찾을 것도, 다른 덱도 없다
  const goalMode = ctx?.state.weighting === 'goal';
  const found = useWorker(worker, first, goalMode && !first?.proven ? askBest : null);
  const deck = useMemo(
    () => (ctx && found ? computeDesign(ctx, found) : first),
    [ctx, first, found],
  );
  const full = ctx?.state.locked.every(Boolean);
  const raw = useWorker(othersWorker, deck, goalMode && !full ? askOthers : null);
  const others = useMemo(
    () =>
      ctx && raw
        ? raw.map(({ slots }) =>
            designOf(ctx, {
              slots: slots.map((s) => s?.cardId ?? null),
              skills: new Map(slots.flatMap((s) => (s ? [[s.cardId, s.skills]] : []))),
            }),
          )
        : [],
    [ctx, raw],
  );
  const { events, error, retry } = useSupportEvents(
    useMemo(() => (ctx && deck ? pickCards(ctx, deck) : []), [ctx, deck]),
  );
  return useMemo(() => {
    if (!ctx || !deck) return null;
    const best = events ? { ...deck, choices: deckChoices(ctx, deck, events.byCard) } : deck;
    const chosen = chosenDesign(ctx, best);
    return {
      ctx,
      design: chosen?.design ?? best,
      best,
      others,
      lost: chosen?.lost ?? null,
      retryEvents: error ? retry : null,
    };
  }, [ctx, deck, others, events, error]);
}
