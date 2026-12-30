/** 외출의 다음 턴 특기율(T28 G6). 실제 자료(터커 브라인 두 장)로 본다 */
import { describe, expect, it } from 'vitest';
import type { TrainingEventsFile } from '@uma/schema/data';
import ssr from '../../../../data/generated/events/support/30257.json';
import sr from '../../../../data/generated/events/support/10128.json';
import { buildEventIndex, replay, type TrainingEntry } from '@uma/domain/training';
import { trainingAdvice, type AdviceInput, type AdviceTurn } from '@uma/domain/training-advice';

const files = { 30257: ssr, 10128: sr } as unknown as Record<string, TrainingEventsFile>;
/** seen = 사용자가 본 것으로 체크한 외출의 단계 */
function plan(
  card: string | null,
  seen: number[] = [],
  t: Partial<AdviceTurn> = {},
  before: object[] = [],
) {
  const events = buildEventIndex({
    supports: [card ? { id: card, file: files[card]! } : null],
  });
  const ids = events.all.filter((e) => seen.includes(e.event.step ?? 0)).map((e) => e.event.id);
  const log = [
    { kind: 'deck', deck: { supports: [card] } },
    ...before,
    ...ids.map((eventId) => ({ kind: 'mark-event', eventId, seen: true })),
  ].map((b, i) => ({ key: `m${i}`, at: i, seq: i + 1, ...b }) as unknown as TrainingEntry);
  const input: AdviceInput = {
    state: replay(log, { events }),
    turn: { turn: 28, turnsLeft: 5, stats: [], skillPt: 500, mood: 'best', energy: 40, ...t },
    scenarioId: 'mujinto',
    trainee: 't',
    runnerCardId: null,
    targetStats: null,
    gradeOf: () => null,
    skills: null,
    tiers: null,
    events,
    menus: [],
  };
  return trainingAdvice(input).pick;
}

describe('터커와의 외출', () => {
  it('남은 외출마다 값이 달라 몇 번째인지 모르면 수를 주지 않는다', () => {
    for (const card of ['30257', '10128'])
      expect(plan(card)).toMatchObject({ kind: 'outing', why: 'energy', specialty: true });
    expect(plan('30257', [1, 2])).toMatchObject({ specialty: true });
  });
  it('마지막 외출만 남았으면 그 값이고, 모두 지나갔으면 말하지 않는다', () => {
    expect(plan('30257', [1, 2, 3, 4])).toMatchObject({ specialty: 120 });
    expect(plan('10128', [4])).toMatchObject({ specialty: 50 });
    expect(plan('30257', [5])).not.toHaveProperty('specialty');
  });
  it('이어받은 육성이면 외출이 남았는지 몰라 말하지 않는다(T29)', () => {
    const april = {
      kind: 'hud',
      dateText: '클래식급 2월 후반',
      turnsLeft: 5,
      stats: [300, 300, 300, 300, 300],
      skillPt: 100,
      moodText: null,
      energy: 40,
    };
    expect(plan('30257', [], {}, [april])).toMatchObject({ kind: 'outing' });
    expect(plan('30257', [], {}, [april])).not.toHaveProperty('specialty');
    const start = { kind: 'deck-seen', deck: {} };
    expect(plan('30257', [], {}, [start, april])).toMatchObject({ specialty: true });
  });
  it('그런 카드가 덱에 없으면 말하지 않는다', () => {
    expect(plan(null)).toMatchObject({ kind: 'outing' });
    expect(plan(null)).not.toHaveProperty('specialty');
  });
  it('의욕 때문인 외출에도 붙고, 순서는 바꾸지 않는다', () => {
    expect(plan('30257', [], { energy: 90, mood: 'bad' })).toMatchObject({
      why: 'low',
      specialty: true,
    });
    expect(plan('30257', [], { energy: 90 })).toBeNull();
  });
});
