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
import { conditionSignature, requestSignature } from './model.ts';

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
  /** 탐색을 시작한 때의 설계 조건(`conditionSignature`) */
  conditions: string;
}

export const search = signal<SearchView | null>(null);
/** 탐색 중 최고 결과 미리 보기(저장·이력 없음) */
export const preview = signal<DraftNode[] | null>(null);
/** 결과 목록에서 고른 안 */
export const selectedAlt = signal(0);

let controller: AbortController | null = null;
let signature = '';

function update(patch: Partial<SearchView>) {
  if (search.value) search.value = { ...search.value, ...patch };
}

function previewOf(a: Alternative | undefined, output: AptitudeKey) {
  return a ? draftFromPlan(a.plan, plannerState.value.value.draft, output) : null;
}

export async function startSearch(
  data: PlannerData,
  request: PlannerRequest,
  opts: { mode: SearchMode; budgetMs: number; worker: WorkerInput },
) {
  supersede();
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
      conditions: conditionSignature(request),
    };
    selectedAlt.value = 0;
    preview.value = null;
  });
  const workerData = () => opts.worker.data(data);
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
      { dataVersion: opts.worker.version, request, mode: opts.mode, budgetMs: opts.budgetMs },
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
    );
  } catch (e) {
    // 다른 탐색이 시작됐거나, 결과 목록에서 안을 골라 끝냈거나, 입력이 바뀌어 버린 경우: 이 탐색은 손대지 않는다
    if (controller !== ac) return;
    if (isAbort(e)) {
      if (!stillValid()) return discard(ac);
      if (last) accept(last);
      finish('cancelled');
    } else {
      update({ running: false, end: 'error' });
      preview.value = null;
    }
  }
}

/** 지금 입력이 탐색 시작 때와 같은지. 화면이 없으면(null) 언제나 다르다 */
let currentSignature: () => string | null = () => signature;
/** 화면이 지금 입력 서명을 알려 준다. 돌려준 함수로 해제하면 그 뒤 결과는 반영하지 않는다 */
export function watchSignature(fn: () => string): () => void {
  currentSignature = fn;
  return () => {
    if (currentSignature === fn) currentSignature = () => null;
  };
}
const stillValid = () => currentSignature() === signature;

function discard(ac: AbortController) {
  controller = null;
  ac.abort();
  batch(() => {
    update({ running: false, end: 'changed' });
    preview.value = null;
  });
}

function finish(end: SearchEnd) {
  controller = null;
  const best = search.value?.alternatives[0];
  const output = search.value?.output;
  batch(() => {
    update({ running: false, end, elapsedMs: performance.now() - (search.value?.startedAt ?? 0) });
    preview.value = null;
  });
  if (best && output) void applyPlan(best.plan, output);
}

export function cancelSearch() {
  controller?.abort();
}

/** 화면을 떠날 때: 탐색을 멈추고 결과는 반영하지 않는다 */
export function abandonSearch() {
  supersede();
  batch(() => {
    search.value = null;
    preview.value = null;
    selectedAlt.value = 0;
  });
}

/** 새 탐색이 이전 탐색을 끝낼 때: 이전 탐색 결과는 반영하지 않는다 */
function supersede() {
  const ac = controller;
  controller = null;
  ac?.abort();
}

/** 결과 목록의 안을 트리에 반영(탐색 중이면 끝낸다) */
export function showAlternative(i: number) {
  const s = search.value;
  const a = s?.alternatives[i];
  if (!s || !a) return;
  selectedAlt.value = i;
  if (s.running) {
    supersede();
    update({ running: false, end: 'cancelled' });
    preview.value = null;
  }
  void applyPlan(a.plan, s.output);
}

/**
 * Worker로 보낼 데이터: 고를 수 있는 카드(미출시 포함 설정을 따른다) + 상성. version이 바뀌면 다시 보낸다
 */
export interface WorkerInput {
  version: string;
  data: (d: PlannerData) => {
    cards: ReturnType<typeof lineageCard>[];
    affinity: { items: PlannerData['affinityFile']['items'] };
  };
}
export function workerInput(
  cards: readonly { id: string; characterId: string; aptitudes: CardAptitudes }[],
  base: string,
): WorkerInput {
  return {
    version: `${base}:${cards.length}:${idsDigest(cards)}`,
    data: (d) => ({ cards: cards.map(lineageCard), affinity: { items: d.affinityFile.items } }),
  };
}

/** 카드 id 목록 요약(FNV-1a 32비트). 고를 수 있는 카드 구성이 바뀌면 Worker 데이터를 다시 보낸다 */
function idsDigest(cards: readonly { id: string }[]): string {
  let h = 0x811c9dc5;
  for (const c of cards) {
    for (let i = 0; i < c.id.length; i++) h = Math.imul(h ^ c.id.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ 0x2c, 0x01000193); // 구분자
  }
  return (h >>> 0).toString(36);
}

/** Worker로 보낼 카드(가계도 계산에 필요한 값만) */
export const lineageCard = (c: { id: string; characterId: string; aptitudes: CardAptitudes }) => ({
  id: c.id,
  characterId: c.characterId,
  aptitudes: c.aptitudes,
});
