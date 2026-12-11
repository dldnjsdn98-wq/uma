/**
 * 가계도 Worker 안쪽 로직(테스트에서 Worker 없이도 돌린다). 제너레이터 탐색을 시간 조각으로 끊어 돌리며
 * 조각 사이에 양보해 취소(cancel) 메시지를 받는다.
 */
import { buildAffinityIndex, type AffinityIndex } from '@uma/domain/affinity';
import type { LineageCard } from '@uma/domain/lineage';
import {
  buildObjective,
  objectivePool,
  candidateBatch,
  preciseSearch,
  searchPlans,
  type SearchInput,
} from '@uma/domain/lineage-search';
import type { CallContext } from './protocol.ts';
import type {
  PlannerBatchArgs,
  PlannerData,
  PlannerRequest,
  PlannerSearchArgs,
  PlannerSearchResult,
} from './planner-api.ts';

interface Loaded {
  version: string;
  cards: readonly LineageCard[];
  byId: Map<string, LineageCard>;
  affinity: AffinityIndex;
}
let loaded: Loaded | null = null;

export class NoDataError extends Error {
  readonly code = 'no-data';
  constructor() {
    super('planner data not loaded');
  }
}

function ensureData(version: string, data?: PlannerData): Loaded {
  if (loaded?.version === version) return loaded;
  if (!data) throw new NoDataError();
  loaded = {
    version,
    cards: data.cards,
    byId: new Map(data.cards.map((c) => [c.id, c])),
    affinity: buildAffinityIndex(data.affinity),
  };
  return loaded;
}

function baseInput(d: Loaded, req: Omit<PlannerRequest, 'runnerId' | 'draft'>) {
  const owned = new Set(req.owned);
  const isOwned = (id: string) => owned.has(id);
  const objectiveFor = (runner: LineageCard) =>
    req.objective
      ? buildObjective({
          weights: req.objective.weights,
          targets: req.objective.targets,
          runner,
          race: req.race,
          output: req.output,
          isOwned,
          affinity: d.affinity,
          pool: objectivePool(d.cards, req.individuals, runner, (id) => d.byId.get(id)),
        })
      : null;
  return {
    cards: d.cards,
    isOwned,
    affinity: d.affinity,
    race: req.race,
    output: req.output,
    required: req.required,
    rental: req.rental,
    individuals: req.individuals,
    ...(req.limits ? { limits: req.limits } : {}),
    objectiveFor,
  };
}

const SLICE_MS = 12;
const now = () => performance.now();
const yieldToLoop = () => new Promise<void>((r) => setTimeout(r, 0));

/** 제너레이터를 조각으로 돌린다. 값(null 제외)은 onValue로 넘긴다 */
async function drive<T, R>(gen: Generator<T | null, R>, onValue: (v: T) => void): Promise<R> {
  let sliceStart = now();
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
    if (r.value !== null) onValue(r.value);
    if (now() - sliceStart >= SLICE_MS) {
      await yieldToLoop();
      sliceStart = now();
    }
  }
}

export async function runSearch(
  args: PlannerSearchArgs,
  ctx: CallContext,
): Promise<PlannerSearchResult> {
  const d = ensureData(args.dataVersion, args.data);
  const runner = d.byId.get(args.request.runnerId);
  if (!runner) return { alternatives: [], interrupted: false, error: { code: 'runner-missing' } };
  const { objectiveFor, ...base } = baseInput(d, args.request);
  const input: SearchInput = {
    ...base,
    runner,
    objective: objectiveFor(runner),
    draft: args.request.draft,
    shouldStop: () => ctx.signal.aborted,
  };
  if (args.mode === 'fast') return searchPlans(input);
  return drive(
    preciseSearch(input, { budgetMs: args.budgetMs, now, cancelled: () => ctx.signal.aborted }),
    (v) => ctx.progress(v),
  );
}

export async function runBatch(args: PlannerBatchArgs, ctx: CallContext) {
  const d = ensureData(args.dataVersion, args.data);
  return drive(
    candidateBatch(
      {
        ...baseInput(d, args.request),
        runnerFor: (draft) => d.byId.get(draft.find((n) => n.index === 0)?.cardId ?? ''),
      },
      args.draft,
      args.index,
      args.cardIds,
      args.editBase,
      {
        budgetMs: args.budgetMs,
        candidateBudgetMs: args.candidateBudgetMs,
        now,
        cancelled: () => ctx.signal.aborted,
      },
    ),
    (v) => ctx.progress(v),
  );
}

/** 테스트용: 캐시 비우기 */
export const resetPlannerData = () => void (loaded = null);
