/** 기록의 상태를 화면과 같은 재료로 계산하는지(D224). 실제 데이터를 쓴다 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as DataNs from '@uma/data';
import type { TrainingEntry } from '@uma/domain/training';
import type * as RecordNs from './record-state.ts';
import type * as StateNs from './state.ts';
import type * as TrainingDataNs from './data.ts';

/** 읽기에 실패할 파일(경로의 일부) */
const broken = vi.hoisted(() => new Set<string>());
vi.mock('@uma/data', async (orig) => {
  const real = await orig<typeof DataNs>();
  const { readFromDirectory } = await import('@uma/data/node');
  const read = readFromDirectory();
  const fetchJson = async (path: string) => {
    if ([...broken].some((b) => path.includes(b))) throw new Error(path);
    return read(path);
  };
  return { ...real, createDataClient: () => real.createDataClient({ fetchJson, validate: false }) };
});
vi.mock('@uma/workers/vision', () => ({}));
vi.mock('@uma/workers/ocr', () => ({}));
vi.mock('@uma/feature-skill-budget/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { budgetPlan: signal(null) };
});
vi.mock('@uma/feature-factors/selectors', () => ({
  factorIndividuals: { byId: () => undefined },
}));
vi.mock('@uma/feature-shell/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { appSettings: signal({ skillOutlines: false, showPreview: false }) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null) };
});

let R: typeof RecordNs;
let S: typeof StateNs;
let D: typeof TrainingDataNs;
beforeEach(async () => {
  broken.clear();
  vi.resetModules();
  D = await import('./data.ts');
  S = await import('./state.ts');
  R = await import('./record-state.ts');
});

let seq = 0;
const E = (key: string, body: object) =>
  ({ key, seq: ++seq, at: seq * 1000, ...body }) as unknown as TrainingEntry;
const row = (key: string, name: string, hintLv: number | null, cost: number | null) =>
  E(`c:skill:${key}`, { kind: 'skill-seen', name, hintLv, cost });
const deck = (supports: (string | null)[]) => E('m:deck', { kind: 'deck', deck: { supports } });
/** 지난 기록으로 넣는다 */
const past = (log: TrainingEntry[]) => {
  S.records.value = [{ id: 'r1', log } as unknown as (typeof S.records.value)[number]];
};
const sent = async () => R.raisingOf((await R.recordState('r1'))!, 'x')?.hintSkillIds;
/** 화면이 같은 기록을 열었을 때의 상태 */
async function onScreen(log: TrainingEntry[]) {
  S.activeLog.value = log;
  await D.loadBase();
  let last = '';
  await vi.waitFor(
    () => {
      const now = JSON.stringify([D.deckEvents.value?.key, S.state.value]);
      const same = now === last && !!D.deckEvents.value;
      last = now;
      if (!same) throw new Error('아직');
    },
    { timeout: 4000, interval: 100 },
  );
  return S.state.value;
}

describe('지난 기록의 상태는 화면과 같다(D224)', () => {
  it('비용으로 바로잡은 스킬을 넘긴다: ◎를 ○로, 한 글자를 틀리게 읽은 줄', async () => {
    const log = [
      row('1', '선행 직선○', 3, 98),
      row('2', '비할 바 업는', 1, 180),
      row('3', '선행 직선', 3, null),
    ];
    past(log);
    const s = await R.recordState('r1');
    expect(Object.keys(s!.hints).sort()).toEqual(['201311', '203502']);
    expect(await sent()).toEqual(['201311', '203502']);
    expect((await onScreen(log)).hints).toEqual(s!.hints);
  });

  it('그 기록의 덱에 있는 카드의 이벤트로 확인한다', async () => {
    // 30160 직선 달인(200362): 이벤트가 주는 힌트이면 흐리게 읽어도 확실하다
    const log = [
      deck(['30160', null, null, null, null, null]),
      E('c:event:e1', { kind: 'event', title: '메이와의 인연・『꿈』은 어려워', choices: [] }),
      E('c:hint:e1:1', { kind: 'hint', text: '직선 달민의 힌트 Lv이 3 올랐다' }),
    ];
    past(log);
    // 지금 보는 기록의 덱은 다르다
    S.activeLog.value = [deck(['30241', null, null, null, null, null])];
    const s = await R.recordState('r1');
    expect(s!.hints['200362']).toMatchObject({ hintLv: 3, uncertain: false });
    expect((await onScreen(log)).hints).toEqual(s!.hints);
  });

  it('덱을 몰라도 제목으로 주인을 찾는다', async () => {
    const log = [
      E('c:event:e1', { kind: 'event', title: '전설급 회식!?', choices: [] }),
      E('c:hud:h1', { kind: 'hud', dateText: null, turnsLeft: null, stats: [], skillPt: null }),
    ];
    past(log);
    const s = await R.recordState('r1');
    expect(s!.current!.eventId).toMatch(/^s30241-/);
    expect((await onScreen(log)).seen).toEqual(s!.seen);
  });

  it('자료를 못 읽었으면 값을 주지 않고, 다시 읽히면 준다', async () => {
    past([deck(['30160', null, null, null, null, null]), row('1', '선행 직선○', 3, 98)]);
    for (const file of ['30160', 'scenarios', 'skills/index']) {
      broken.add(file);
      await expect(R.recordState('r1'), file).rejects.toThrow();
      broken.clear();
      await D.retryLoad();
      expect(await sent(), file).toEqual(['201311']);
      vi.resetModules();
      D = await import('./data.ts');
      S = await import('./state.ts');
      R = await import('./record-state.ts');
      past([deck(['30160', null, null, null, null, null]), row('1', '선행 직선○', 3, 98)]);
    }
  });

  it('없는 기록은 null, 지금 기록은 저장 전의 것까지 본다', async () => {
    expect(await R.recordState('없음')).toBeNull();
    S.activeId.value = 'now';
    S.activeLog.value = [row('1', '선행 직선○', 3, 98)];
    expect(Object.keys((await R.recordState('now'))!.hints)).toEqual(['201311']);
  });
});
