// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import type { Alternative, PreciseOutcome } from '@uma/domain/lineage-search';
import type { PlannerRequest } from '@uma/workers/planner';

// Worker 대신: 진행 메시지 3번(점수가 오름) 뒤 최종 결과
const progress: ((o: PreciseOutcome) => void)[] = [];
let resolveSearch: (o: PreciseOutcome) => void = () => undefined;
vi.mock('@uma/workers/planner', () => ({
  plannerSearch: (
    _d: unknown,
    _a: unknown,
    opts: { onProgress?: (o: PreciseOutcome) => void; signal?: AbortSignal },
  ) => {
    if (opts.onProgress) progress.push(opts.onProgress);
    return new Promise<PreciseOutcome>((r, reject) => {
      resolveSearch = r;
      opts.signal?.addEventListener('abort', () =>
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
      );
    });
  },
  plannerBatch: vi.fn(),
}));

const { default: planner } = await import('./index.ts');
const { history, plannerState, editDraft } = await import('./actions.ts');
const {
  search,
  preview,
  startSearch,
  watchSignature,
  showAlternative,
  cancelSearch,
  abandonSearch,
  workerInput,
} = await import('./search.ts');
const { buildRequest, targetSkills, autoOutput } = await import('./model.ts');
const { fillDraft } = await import('@uma/domain/lineage');

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
beforeAll(async () => {
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([planner]));
  await plannerState.reload();
});
afterAll(() => stop());

const alt = (base: number, cardId: string): Alternative =>
  ({
    slots: ['100101', cardId],
    score: { base, complete: true, knownTerms: 7, terms: [] },
    objective: null,
    skillPlacements: [],
    rentalStages: [],
    runnerUnowned: false,
    plan: {
      nodes: [
        { index: 0, depth: 0, cardId: '100101', characterId: '1001', factor: null, skills: [] },
        {
          index: 1,
          depth: 1,
          cardId,
          characterId: cardId.slice(0, 4),
          factor: { type: 'middle', stars: 3 },
          skills: [],
        },
      ],
      checks: [],
      output: 'middle',
      race: { surface: 'turf', distance: 2400, pace: '2' },
      selfBranch: 1,
      rentalStages: [],
      stages: [],
      registered: [],
      opaque: [],
      rentalLocks: {},
    },
  }) as Alternative;
const outcome = (alts: Alternative[], phase: PreciseOutcome['phase']): PreciseOutcome => ({
  alternatives: alts,
  interrupted: phase !== 'done',
  error: null,
  phase,
  diagnostics: [],
  preciseScope: {
    completed: phase === 'done',
    stopped: null,
    visited: 0,
    expanded: 0,
    validated: 0,
    rejected: 0,
    scorePruned: 0,
    constraintPruned: 0,
    firstResultMs: 1,
    initialScore: 100,
    elapsedMs: 2,
    optimalWithinScope: phase === 'done',
  },
});

describe('자동 설계와 되돌리기 이력(완료 기준 2)', () => {
  it('탐색 중간 결과는 미리 보기로만 보이고, 끝날 때 한 번만 이력에 남는다', async () => {
    await editDraft(undefined, () => fillDraft([], 'middle'));
    history.clear();
    const request = { runnerId: '100101', output: 'middle' } as PlannerRequest;
    watchSignature(() => 'same');
    const data = { catalog: { cards: [] }, affinityFile: { items: [] }, version: 'v' } as never;
    const done = startSearch(data, request, {
      mode: 'precise',
      budgetMs: 1000,
      worker: { version: 'v', data: () => ({ cards: [], affinity: { items: [] } }) },
    });
    // 시작 서명과 같게
    watchSignature(() => JSON.stringify(request));
    const emit = progress.at(-1)!;
    emit(outcome([alt(100, '100201')], 'initial'));
    emit(outcome([alt(120, '100301')], 'improved'));
    emit(outcome([alt(130, '100401')], 'improved'));
    expect(preview.value?.find((n) => n.index === 1)?.cardId).toBe('100401');
    expect(history.size()).toBe(0);
    expect(plannerState.value.value.draft.find((n) => n.index === 1)?.cardId).toBe('');
    resolveSearch(outcome([alt(130, '100401')], 'done'));
    await done;
    await vi.waitFor(() =>
      expect(plannerState.value.value.draft.find((n) => n.index === 1)?.cardId).toBe('100401'),
    );
    // 이력에는 저장이 끝난 뒤에 남는다(D462)
    await vi.waitFor(() => expect(history.size()).toBe(1));
    expect(preview.value).toBeNull();
    expect(search.value?.end).toBe('completed');
  });
  it('탐색 중 입력이 바뀌면 결과를 버린다', async () => {
    history.clear();
    const request = { runnerId: '100101', output: 'middle' } as PlannerRequest;
    watchSignature(() => JSON.stringify(request));
    const done = startSearch(
      { catalog: { cards: [] }, affinityFile: { items: [] }, version: 'v' } as never,
      request,
      {
        mode: 'precise',
        budgetMs: 1000,
        worker: { version: 'v', data: () => ({ cards: [], affinity: { items: [] } }) },
      },
    );
    watchSignature(() => 'changed');
    progress.at(-1)!(outcome([alt(150, '100501')], 'initial'));
    expect(search.value?.end).toBe('changed');
    resolveSearch(outcome([alt(150, '100501')], 'done'));
    await done;
    expect(history.size()).toBe(0);
  });
});

describe('화면을 떠나거나 입력이 바뀐 뒤 끝난 탐색', () => {
  const start = (request: PlannerRequest) =>
    startSearch(
      { catalog: { cards: [] }, affinityFile: { items: [] }, version: 'v' } as never,
      request,
      {
        mode: 'precise',
        budgetMs: 1000,
        worker: { version: 'v', data: () => ({ cards: [], affinity: { items: [] } }) },
      },
    );
  it('화면을 떠나면 탐색을 멈추고 결과를 저장 초안에 반영하지 않는다', async () => {
    await editDraft(undefined, () => fillDraft([], 'middle'));
    history.clear();
    const request = { runnerId: '100101', output: 'middle' } as PlannerRequest;
    const unwatch = watchSignature(() => JSON.stringify(request));
    const done = start(request);
    progress.at(-1)!(outcome([alt(160, '100801')], 'improved'));
    unwatch();
    abandonSearch();
    resolveSearch(outcome([alt(160, '100801')], 'done'));
    await done;
    await new Promise((r) => setTimeout(r, 20));
    expect(search.value).toBeNull();
    expect(preview.value).toBeNull();
    expect(history.size()).toBe(0);
    expect(plannerState.value.value.draft.find((n) => n.index === 1)?.cardId).toBe('');
  });
  it('해제한 뒤 끝난 탐색은 버린다', async () => {
    history.clear();
    const request = { runnerId: '100101', output: 'middle' } as PlannerRequest;
    const unwatch = watchSignature(() => JSON.stringify(request));
    const done = start(request);
    unwatch();
    resolveSearch(outcome([alt(170, '100901')], 'done'));
    await done;
    expect(search.value?.end).toBe('changed');
    expect(history.size()).toBe(0);
  });
  it('취소 직전에 입력이 바뀌었으면 마지막 결과를 반영하지 않는다', async () => {
    history.clear();
    const request = { runnerId: '100101', output: 'middle' } as PlannerRequest;
    let sig = JSON.stringify(request);
    watchSignature(() => sig);
    const done = start(request);
    progress.at(-1)!(outcome([alt(180, '101001')], 'improved'));
    sig = 'changed';
    cancelSearch();
    await done;
    expect(search.value?.end).toBe('changed');
    expect(history.size()).toBe(0);
  });
});

describe('Worker 데이터 버전', () => {
  it('카드 수와 마지막 id가 같아도 구성이 다르면 버전이 바뀐다', () => {
    const c = (id: string) => ({ id, characterId: id.slice(0, 4), aptitudes: {} as never });
    const a = workerInput([c('100101'), c('100201'), c('100301')], 'v');
    const b = workerInput([c('100101'), c('100401'), c('100301')], 'v');
    expect(a.version).not.toBe(b.version);
    expect(workerInput([c('100101'), c('100201'), c('100301')], 'v').version).toBe(a.version);
  });
});

describe('탐색 중 결과 목록에서 안 고르기', () => {
  it('고른 안이 반영되고, 끝난 탐색이 1안으로 덮어쓰지 않는다', async () => {
    history.clear();
    const request = { runnerId: '100101', output: 'middle' } as PlannerRequest;
    watchSignature(() => JSON.stringify(request));
    const done = startSearch(
      { catalog: { cards: [] }, affinityFile: { items: [] }, version: 'v' } as never,
      request,
      {
        mode: 'precise',
        budgetMs: 1000,
        worker: { version: 'v', data: () => ({ cards: [], affinity: { items: [] } }) },
      },
    );
    progress.at(-1)!(outcome([alt(140, '100601'), alt(130, '100701')], 'improved'));
    showAlternative(1);
    await done;
    await vi.waitFor(() =>
      expect(plannerState.value.value.draft.find((n) => n.index === 1)?.cardId).toBe('100701'),
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(plannerState.value.value.draft.find((n) => n.index === 1)?.cardId).toBe('100701');
    expect(history.size()).toBe(1);
  });
});

describe('모델', () => {
  it('남길 적인자 자동: 주자가 A가 아닌 대회 종류', () => {
    const runner = {
      aptitudes: {
        turf: 7,
        dirt: 1,
        short: 1,
        mile: 6,
        middle: 7,
        long: 7,
        runner: 1,
        leader: 7,
        betweener: 5,
        chaser: 3,
      },
    } as never;
    expect(autoOutput(runner, { surface: 'turf', distance: 1600, pace: '2' })).toBe('mile');
    expect(autoOutput(runner, { surface: 'turf', distance: 2200, pace: '2' })).toBe('middle');
  });
  it('목표 스킬: 물려줄 수 있는 필수·핵심·있으면 좋음, 계승 고유기는 의상을 붙인다', () => {
    const profile = {
      skills: [
        { skillId: '900011', grade: 'core', score: 5 },
        { skillId: '200031', grade: 'nice', score: 3 },
        { skillId: '200011', grade: 'none', score: 3 },
        { skillId: '200021', grade: 'required', score: 2 },
        { skillId: '200491', grade: 'core', score: 9 },
      ],
    } as never;
    const t = targetSkills(
      profile,
      [{ id: '900011', originalIds: ['100011'], name: '고유', cards: ['100101'] }],
      { name: (id) => `s${id}`, factorEligible: (id) => id === '200021' || id === '200031' },
    );
    // 인자가 없는 금색(200491)은 빼고, 있으면 좋음(nice)도 점수 순으로 넣는다
    expect(t.map((x) => x.id)).toEqual(['900011', '200031', '200021']);
    expect(t[0]!.cards).toEqual(['100101']);
  });
  it('상성만 프리셋은 목적 함수 없이(현행 탐색), 직접 조정은 상성 가중치 없이 보낸다', () => {
    const inputs = {
      runner: { id: '1' },
      race: { surface: 'turf', distance: 2000, pace: '2' },
      output: 'middle',
      targets: [],
      required: [],
      requiredError: null,
      rental: null,
    } as never;
    const state = {
      ...plannerState.value.value,
      settings: {
        ...plannerState.value.value.settings,
        preset: 'affinity' as const,
      },
    };
    expect(buildRequest(inputs, state, [], [])!.objective).toBeNull();
    const custom = buildRequest(
      inputs,
      {
        ...state,
        settings: {
          ...state.settings,
          preset: 'custom',
          weights: { affinity: 3, skill: 1, red: 0, newTraining: 0 },
        },
      },
      [],
      [],
    )!;
    expect(custom.objective!.weights.affinity).toBe(0);
    expect(
      buildRequest(
        inputs,
        { ...state, settings: { ...state.settings, preset: 'balanced' } },
        [],
        [],
      )!.objective,
    ).not.toBeNull();
  });
});

describe('T18 후속(PLN-06·07)', () => {
  it('처음 입력으로 복귀는 이력 한 칸으로 되돌린다', async () => {
    const { rememberOriginal, forgetOriginal, resetToOriginal } = await import('./actions.ts');
    forgetOriginal();
    await editDraft(undefined, () => fillDraft([], 'middle'));
    rememberOriginal();
    await editDraft(undefined, (draft) =>
      draft.map((n) => (n.index === 1 ? { ...n, cardId: '100901' } : n)),
    );
    history.clear();
    await resetToOriginal();
    expect(plannerState.value.value.draft.find((n) => n.index === 1)?.cardId).toBe('');
    expect(history.size()).toBe(1);
  });
  it('노드 카드 시작 보정·준비 안내 요약', async () => {
    const { correctionSummary, adviceSummary } = await import('./TreeNode.tsx');
    const metric = (target: number | undefined, needed: number | null, applied: number) => ({
      native: 1,
      start: 1,
      target,
      needed,
      applied,
      shortage: needed === null ? null : Math.max(0, needed - applied),
      contributors: [],
    });
    const base = Object.fromEntries(
      [
        'turf',
        'dirt',
        'short',
        'mile',
        'middle',
        'long',
        'runner',
        'leader',
        'betweener',
        'chaser',
      ].map((k) => [k, metric(undefined, null, 0)]),
    );
    const ev = {
      metrics: { ...base, dirt: metric(4, 7, 3), mile: metric(6, 0, 0), long: metric(6, null, 0) },
    } as never;
    expect(correctionSummary(ev)).toBe('시작 보정 더트 7/3/4★, 장거리 도달 불가');
    expect(correctionSummary({ metrics: { ...base, mile: metric(6, 0, 0) } } as never)).toBe(
      '추가 보정 0★',
    );
    expect(
      adviceSummary({
        dirt: { target: 4, needed: 7, applied: 6, shortage: 1 },
        mile: { target: 6, needed: 0, applied: 0, shortage: 0 },
      } as never),
    ).toBe('준비 안내(필수 조건 아님) 더트 1★');
  });
});

describe('트리 배율(#05)', () => {
  it('맞춤: 넓으면 1, 좁으면 줄이되 50% 아래로는 줄이지 않는다', async () => {
    const { fitScale, stepZoom } = await import('./TreeZoom.tsx');
    expect(fitScale(1200, 600)).toBe(1);
    expect(fitScale(328, 517)).toBeCloseTo(328 / 517);
    expect(fitScale(200, 1000)).toBe(0.5);
    expect(fitScale(0, 500)).toBe(1);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(0.63, -1)).toBe(0.6);
    expect(stepZoom(0.63, 1)).toBe(0.75);
    expect(stepZoom(0.5, -1)).toBe(0.5);
    expect(stepZoom(1, 1)).toBe(1);
  });
});
