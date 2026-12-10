/**
 * 자동 설계 실행 상태(메모리). Worker에서 탐색하고 진행 결과는 미리 보기로만 보여 준다.
 * 끝나거나 취소하면 최고 결과를 한 번만 트리에 반영한다(되돌리기 이력 한 칸). 탐색 중 입력이 바뀌면 결과를 버린다.
 */
import { batch, signal } from '@preact/signals';
import { isAbort } from '@uma/workers';
import { plannerSearch, type PlannerRequest, type SearchMode } from '@uma/workers/planner';
import type { AptitudeKey } from '@uma/domain/grades';
import { draftFromPlan, type DraftNode, type LineageFailure } from '@uma/domain/lineage';
import type {
  Alternative,
  PreciseOutcome,
  PreciseScope,
  SearchOutcome,
} from '@uma/domain/lineage-search';
import type { CardAptitudes } from '@uma/schema/data';
import { applyPlan, plannerState } from './actions.ts';
import type { PlannerData } from './data.ts';
import { requestSignature } from './model.ts';

export type SearchEnd =
  'completed' | 'time-limit' | 'cancelled' | 'fast' | 'changed' | 'error' | null;

export interface SearchView {
  mode: SearchMode;
  running: boolean;
  phase: PreciseOutcome['phase'] | null;
  alternatives: Alternative[];
  error: LineageFailure | null;
  diagnostics: PreciseOutcome['diagnostics'];
  scope: PreciseScope | null;
  startedAt: number;
  elapsedMs: number;
  end: SearchEnd;
  output: AptitudeKey;
}

export const search = signal<SearchView | null>(null);
/** 탐색 중 최고 결과 미리 보기(저장·이력 없음) */
export const preview = signal<DraftNode[] | null>(null);
/** 결과 목록에서 고른 안 */
export const selectedAlt = signal(0);

let controller: AbortController | null = null;
let signature = '';

export const isRunning = () => !!search.value?.running;

function update(patch: Partial<SearchView>) {
  if (search.value) search.value = { ...search.value, ...patch };
}

function previewOf(a: Alternative | undefined, output: AptitudeKey) {
  return a ? draftFromPlan(a.plan, plannerState.value.value.draft, output) : null;
}

export async function startSearch(
  data: PlannerData,
  request: PlannerRequest,
  opts: { mode: SearchMode; budgetMs: number },
) {
  cancelSearch();
  const ac = new AbortController();
  controller = ac;
  signature = requestSignature(request);
  const startedAt = performance.now();
  batch(() => {
    search.value = {
      mode: opts.mode,
      running: true,
      phase: null,
      alternatives: [],
      error: null,
      diagnostics: [],
      scope: null,
      startedAt,
      elapsedMs: 0,
      end: null,
      output: request.output,
    };
    selectedAlt.value = 0;
    preview.value = null;
  });
  const workerData = () => ({
    cards: data.catalog.cards.map(lineageCard),
    affinity: { items: data.affinityFile.items },
  });
  let last: SearchOutcome | null = null;
  const accept = (o: SearchOutcome | PreciseOutcome) => {
    last = o;
    const p = 'preciseScope' in o ? o : null;
    batch(() => {
      update({
        alternatives: o.alternatives,
        error: o.alternatives.length ? null : o.error,
        diagnostics: p?.diagnostics ?? [],
        scope: p?.preciseScope ?? null,
        phase: p?.phase ?? null,
        elapsedMs: performance.now() - startedAt,
      });
      preview.value = previewOf(o.alternatives[0], request.output);
    });
  };
  try {
    const out = await plannerSearch(
      workerData,
      { dataVersion: data.version, request, mode: opts.mode, budgetMs: opts.budgetMs },
      {
        signal: ac.signal,
        onProgress: (o) => {
          if (controller !== ac) return;
          if (!stillValid()) return discard(ac);
          if ('alternatives' in o) accept(o);
        },
      },
    );
    if (controller !== ac) return;
    if (!stillValid()) return discard(ac);
    accept(out);
    const p = 'preciseScope' in out ? out.preciseScope : null;
    finish(
      opts.mode === 'fast'
        ? 'fast'
        : p?.completed
          ? 'completed'
          : p?.stopped === 'cancelled'
            ? 'cancelled'
            : 'time-limit',
      request.output,
    );
  } catch (e) {
    if (controller !== ac && !isAbort(e)) return;
    if (isAbort(e)) {
      if (search.value?.end === 'changed') return;
      if (last) accept(last);
      finish('cancelled', request.output);
    } else {
      update({ running: false, end: 'error' });
      preview.value = null;
    }
  }
}

/** 지금 입력이 탐색 시작 때와 같은지 */
let currentSignature: () => string = () => signature;
export const watchSignature = (fn: () => string) => void (currentSignature = fn);
const stillValid = () => currentSignature() === signature;

function discard(ac: AbortController) {
  ac.abort();
  controller = null;
  batch(() => {
    update({ running: false, end: 'changed' });
    preview.value = null;
  });
}

function finish(end: SearchEnd, output: AptitudeKey) {
  controller = null;
  const best = search.value?.alternatives[0];
  batch(() => {
    update({ running: false, end, elapsedMs: performance.now() - (search.value?.startedAt ?? 0) });
    preview.value = null;
  });
  if (best) void applyPlan(best.plan, output);
}

export function cancelSearch() {
  controller?.abort();
}

/** 결과 목록의 안을 트리에 반영(탐색 중이면 끝낸다) */
export function showAlternative(i: number) {
  const s = search.value;
  const a = s?.alternatives[i];
  if (!s || !a) return;
  selectedAlt.value = i;
  if (s.running) {
    const ac = controller;
    controller = null;
    ac?.abort();
    update({ running: false, end: 'cancelled' });
    preview.value = null;
  }
  void applyPlan(a.plan, s.output);
}

/** Worker로 보낼 카드(가계도 계산에 필요한 값만) */
export const lineageCard = (c: { id: string; characterId: string; aptitudes: CardAptitudes }) => ({
  id: c.id,
  characterId: c.characterId,
  aptitudes: c.aptitudes,
});
