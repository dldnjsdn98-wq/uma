/** 오프라인 리플레이 검증(B18): CSV와 UMA ASSIST JSON에서 규칙의 일관성, 결측, 이상한 턴을 찾는다 */
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assistJson, assistSummary, replay, type TrainingEntry } from '@uma/domain/training';
import { compare, readFolder } from './compare.ts';
import { loadGameData } from './names.ts';
import {
  fromResults,
  readAssistRuns,
  replayReport,
  replaySummary,
  type ReplayPlan,
  type ReplayRun,
  type ReplayTurn,
} from './skydive-replay.ts';

const turn = (n: number | null, over: Partial<ReplayTurn> = {}): ReplayTurn => ({
  turn: n,
  turnsLeft: 5,
  energy: 60,
  mood: 'good',
  stats: [300, 200, 250, 150, 220],
  skillPt: 300,
  plans: [],
  ...over,
});
const plan = (over: Partial<ReplayPlan> = {}): ReplayPlan => ({
  pick: { name: 'training:speed', race: false, overFail: false },
  alt: null,
  entry: false,
  ...over,
});
const rest = { name: 'rest', race: false, overFail: false };
const run = (...turns: ReplayTurn[]): ReplayRun => ({ id: 'R', turns });
const texts = (xs: { where: string; text: string }[]) => xs.map((x) => `${x.where}: ${x.text}`);
const rules = (...turns: ReplayTurn[]) => texts(replaySummary([run(...turns)]).rules);
const odd = (...turns: ReplayTurn[]) => texts(replaySummary([run(...turns)]).odd);

describe('규칙의 일관성', () => {
  it('맞는 추천은 알리지 않고, 추천을 본 턴을 센다', () => {
    const s = replaySummary([run(turn(1, { plans: [plan({ alt: rest })] }), turn(2))]);
    expect(s).toMatchObject({ runs: 1, turns: 2, planned: 1, rules: [], odd: [] });
  });

  it('추천 없는 대안, 추천과 같은 대안', () => {
    expect(rules(turn(1, { plans: [plan({ pick: null, alt: rest })] }))).toEqual([
      '1턴: 추천이 없는데 대안이 있음(rest)',
    ]);
    expect(rules(turn(1, { plans: [plan({ pick: rest, alt: rest })] }))).toEqual([
      '1턴: 대안이 추천과 같음(rest)',
    ]);
  });

  it('목표 레이스의 날에는 추천이 없어야 한다', () => {
    expect(rules(turn(1, { turnsLeft: 0, plans: [plan()] }))).toEqual([
      '1턴: 목표 레이스의 날인데 추천이 있음(training:speed)',
    ]);
    expect(rules(turn(1, { turnsLeft: 0, plans: [plan({ pick: null })] }))).toEqual([]);
  });

  it('출주표에 넣은 레이스가 먼저다', () => {
    expect(rules(turn(1, { plans: [plan({ entry: true })] }))).toEqual([
      '1턴: 출주표에 레이스가 있는데 추천이 레이스가 아님(training:speed)',
    ]);
    const race = { name: 'race', race: true, overFail: false };
    expect(rules(turn(1, { plans: [plan({ entry: true, pick: race })] }))).toEqual([]);
  });

  it('실패율이 상한을 넘는 훈련은 권하지 않는다', () => {
    const risky = { name: 'training:wit', race: false, overFail: true };
    expect(rules(turn(1, { plans: [plan({ alt: risky })] }))).toEqual([
      '1턴: 실패율이 상한을 넘는 훈련을 권함(training:wit)',
    ]);
  });
});

describe('결측과 이상한 턴', () => {
  it('모르는 칸을 칸별로 세고 0은 세지 않는다', () => {
    const s = replaySummary([
      run(
        turn(1, { energy: null, skillPt: 0 }),
        turn(2, { energy: null, mood: null, stats: [300, null, 250, 150, 220] }),
      ),
    ]);
    expect(s.missing).toEqual({
      turn: 0,
      turnsLeft: 0,
      energy: 2,
      mood: 1,
      stats: 1,
      skillPt: 0,
    });
  });

  it('빠진 턴을 센다. 턴을 모르는 줄은 건너뛴다', () => {
    const s = replaySummary([run(turn(1), turn(null), turn(3), turn(7))]);
    expect(s.skipped).toBe(4);
    expect(s.missing.turn).toBe(1);
  });

  it('뒤로 가거나 되풀이된 턴, 범위를 벗어난 값', () => {
    expect(odd(turn(5), turn(4), turn(4))).toEqual([
      '4턴: 앞줄(5턴)보다 뒤가 아님',
      '4턴: 앞줄(4턴)보다 뒤가 아님',
    ]);
    expect(odd(turn(90), turn(91, { energy: 130 }))).toEqual([
      '90턴: 없는 턴임',
      '91턴: 없는 턴임',
      '91턴: 체력이 0~100이 아님(130)',
    ]);
    expect(odd(turn(1, { skillPt: -5, stats: [300, -1, 250, 150, 220] }))).toEqual([
      '1턴: 스태미나가 음수임(-1)',
      '1턴: 스킬 Pt가 음수임(-5)',
    ]);
  });

  it('스탯이 크게 줄거나 뛰면 알리고, 조금 줄거나 못 읽은 칸은 넘긴다', () => {
    const stats = (speed: number | null) => ({ stats: [speed, 200, 250, 150, 220] });
    expect(odd(turn(1, stats(838)), turn(2, stats(83)))).toEqual(['2턴: 스피드가 838 → 83']);
    expect(odd(turn(1, stats(83)), turn(2, stats(838)))).toEqual(['2턴: 스피드가 83 → 838']);
    expect(odd(turn(1, stats(300)), turn(2, stats(null)), turn(3, stats(290)))).toEqual([]);
    // 여러 턴을 건너뛰었으면 많이 오를 수 있다
    expect(odd(turn(1, stats(100)), turn(20, stats(500)))).toEqual([]);
  });
});

describe('UMA ASSIST JSON', () => {
  const state = replay(
    [30, 31].map(
      (n, i) =>
        ({
          kind: 'set-turn',
          turn: n,
          stats: [300 + n, 200, 250, 150, 220],
          skillPt: 100,
          key: `k${i}`,
          at: i,
          seq: i + 1,
        }) as TrainingEntry,
    ),
  );
  const json = assistJson(
    assistSummary({
      state,
      scenario: null,
      factorRun: false,
      supportTypes: [],
      ptSpent: false,
      advice: {
        pick: { kind: 'training', stat: 'wit' },
        alt: { kind: 'race', raceId: '1', races: [] },
      },
      hints: null,
      gimmicks: null,
    }),
  );

  it('앱이 복사한 것 하나나 여러 개의 배열을 읽고, 추천은 마지막 턴에 붙인다', () => {
    const one = readAssistRuns(json);
    expect(one.map((r) => r.turns.map((t) => t.turn))).toEqual([[30, 31]]);
    expect(one[0]!.turns.map((t) => t.plans.length)).toEqual([0, 1]);
    expect(one[0]!.turns[1]!.plans[0]).toEqual({
      pick: { name: 'training:wit', race: false, overFail: false },
      alt: { name: 'race', race: true, overFail: false },
      entry: false,
    });
    expect(one[0]!.turns[0]!.stats[0]).toBe(330);
    expect(readAssistRuns(`[${json},${json}]`).map((r) => r.id)).toEqual(['기록 1', '기록 2']);
  });

  it('숫자가 아닌 칸은 모름이고, 형식이 다르면 까닭을 말한다', () => {
    const broken = json.replace('"skillPt": 100', '"skillPt": "백"');
    expect(readAssistRuns(broken)[0]!.turns[0]!.skillPt).toBeNull();
    expect(() => readAssistRuns('{')).toThrow('JSON이 아님');
    expect(() => readAssistRuns('{"format":"x"}')).toThrow('기록 1: UMA ASSIST JSON이 아님');
    expect(() => readAssistRuns(json.replace('"version": 1', '"version": 2'))).toThrow(
      '기록 1: 모르는 버전(2)',
    );
    expect(() => readAssistRuns('[]')).toThrow('기록이 없음');
  });
});

it('CSV 기록(sample/)을 다시 돌려 요약한다', async () => {
  const source = await readFolder(fileURLToPath(new URL('../sample/', import.meta.url)));
  const { results } = await compare(source, await loadGameData());
  const s = replaySummary(fromResults(results));
  expect(s).toMatchObject({ runs: 2, turns: 11, rules: [] });
  expect(s.planned).toBeGreaterThan(5);
  const report = replayReport(s);
  expect(report).toContain('육성 2개, 턴 11개');
  expect(report).toContain('어긋난 추천: 없음');
  expect(report).toContain('| 체력 |');
  // 경로와 기록한 사람은 적지 않는다
  expect(report).not.toMatch(/[A-Za-z]:[\\/]|지어낸 예/);
});
