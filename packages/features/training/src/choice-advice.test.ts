/** 선택지 추천의 이유 문구(TRN-15): 한 문장, 40자까지. 실제 이름 가운데 긴 것까지 넣어 본다 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BAD_STATUSES, type ChoiceAdvice, type ChoiceReason } from '@uma/domain/training';
import type { EventReward, TrainingEvent } from '@uma/schema/data';
import { m } from './messages.ts';
import { choiceAdviceView, REASON_MAX } from './choice-advice-view.ts';

const ROOT = join(import.meta.dirname, '../../../data/generated/events');
const rewards = ['support', 'chara']
  .flatMap((d) => readdirSync(join(ROOT, d)).map((f) => join(ROOT, d, f)))
  .concat(join(ROOT, 'common.json'))
  .flatMap((f) => (JSON.parse(readFileSync(f, 'utf8')) as { items: TrainingEvent[] }).items)
  .flatMap((e) => e.choices.flatMap((c) => c.outcomes.flatMap((o) => o.rewards as EventReward[])));

const none: ChoiceAdvice['harm'] = { chainEnds: null, statuses: [] };
const say = (reason: ChoiceReason, over: Partial<ChoiceAdvice> = {}) =>
  choiceAdviceView({ choiceIndex: 0, reason, branched: false, harm: none, ...over }).reason;

describe('선택지 추천의 이유', () => {
  const core = (...names: string[]): Extract<ChoiceReason, { kind: 'hint' }> => ({
    kind: 'hint',
    grade: 'core',
    names,
  });

  it('종류마다 한 문장', () => {
    expect(say(core('발판'))).toBe("못 받은 핵심 '발판' 힌트를 주는 선택지예요");
    expect(say({ ...core('발판', '원 찬스'), grade: 'required' })).toBe(
      "못 받은 필수 '발판' 외 1개 힌트를 주는 선택지예요",
    );
    expect(say(core('발판'), { branched: true })).toBe(
      "핵심 '발판' 힌트를 줄 수 있어요. 결과가 갈려요",
    );
    expect(say(core('발판'), { harm: { chainEnds: 'sure', statuses: [] } })).toBe(
      "핵심 '발판' 힌트를 주지만 연속 이벤트가 끊겨요",
    );
    expect(say(core('발판'), { harm: { chainEnds: null, statuses: ['살찜 주의'] } })).toBe(
      "핵심 '발판' 힌트를 주지만 '살찜 주의' 위험이 있어요",
    );
    expect(say(core('발판'), { branched: true, harm: { chainEnds: 'sure', statuses: [] } })).toBe(
      "핵심 '발판' 힌트를 줄 수 있지만 연속 이벤트가 끊겨요",
    );
    expect(
      say({ kind: 'guide', name: '공략' }, { harm: { chainEnds: 'sure', statuses: [] } }),
    ).toBe('시나리오 공략이 권하지만 연속 이벤트가 끊겨요');
    expect(say({ kind: 'chain', grade: 'required', names: ['발판'] })).toBe(
      "연속 이벤트가 이어져 필수 '발판' 힌트가 남아요",
    );
    // 인자작: 필수·핵심이 아닌 힌트
    expect(say({ ...core('발판', '원 찬스'), grade: 'any' })).toBe(
      "못 받은 '발판' 외 1개 힌트를 주는 선택지예요",
    );
    expect(say({ kind: 'energy', energy: 42, gain: 10 })).toBe(
      '체력이 42%예요. 체력을 10 회복하는 선택지예요',
    );
    expect(say({ kind: 'skillPt', gain: 20, short: true })).toBe(
      '마지막에 읽은 Pt로는 스킬값이 모자라요. 20 Pt를 받아요',
    );
    expect(say({ kind: 'skillPt', gain: 100, short: true }).length).toBeLessThanOrEqual(REASON_MAX);
    expect(say({ kind: 'skillPt', gain: 20, short: false })).toBe('스킬 Pt를 20 받는 선택지예요');
    expect(say({ kind: 'mood', mood: 'worst' })).toBe(m.choice.mood(m.mood.worst!));
    expect(say({ kind: 'stat', fills: [{ stat: 'wit', gain: 20 }] })).toBe(
      '목표에 모자란 지능을 20 채우는 선택지예요',
    );
  });

  it('의욕 이름의 받침에 맞춘다', () => {
    expect(m.choice.mood('부조')).toBe('의욕이 부조예요. 의욕을 올려 주는 선택지예요');
    expect(m.choice.mood('최악')).toBe('의욕이 최악이에요. 의욕을 올려 주는 선택지예요');
  });

  it('실제 스킬 이름을 모두 넣어도 40자를 넘지 않는다', () => {
    const names = new Set(rewards.flatMap((r) => (r.type === 'skillHint' ? [r.nameKo] : [])));
    expect(names.size).toBeGreaterThan(300);
    const status = [...BAD_STATUSES].sort((a, b) => b.length - a.length)[0]!;
    const cases: Partial<ChoiceAdvice>[] = [
      {},
      { branched: true },
      { harm: { chainEnds: 'maybe', statuses: [] } },
      { harm: { chainEnds: null, statuses: [status] } },
      { branched: true, harm: { chainEnds: 'maybe', statuses: [] } },
      { branched: true, harm: { chainEnds: 'maybe', statuses: [status] } },
    ];
    for (const name of names)
      for (const over of cases)
        for (const reason of [
          core(name, '다른 스킬', '또 다른 스킬'),
          { kind: 'chain', grade: 'core', names: [name, '다른 스킬'] },
          { kind: 'guide', name },
        ] satisfies ChoiceReason[]) {
          const text = say(reason, over);
          expect([...text].length, text).toBeLessThanOrEqual(REASON_MAX);
          expect(text).not.toContain("'…'");
        }
  });

  it('이벤트가 주는 상태는 이로운지 해로운지 모두 정해 두었다. 새 상태가 생기면 여기서 드러난다', () => {
    const good =
      /^(애교○|주목받는 신예|수완가|훈련 능숙[○◎]|행운 체질|정열 존.*|긍정적 사고|휴식 태세|마이너스 스킬을|(뜨거운|흔들림 없는) 맹세.*)$/;
    const gained = rewards.flatMap((r) => (r.type === 'status' && r.gain ? [r.nameKo] : []));
    const unknown = gained.filter((n) => !BAD_STATUSES.has(n) && !good.test(n.trim()));
    expect([...new Set(unknown)]).toEqual([]);
  });
});
