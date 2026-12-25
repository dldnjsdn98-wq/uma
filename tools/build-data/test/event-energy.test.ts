/** 체력 값 보정(D212): 게임 화면과 다른 값만 고친다 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TrainingEvent, TrainingEventsFile } from '@uma/schema/data';
import { normalizeEvents } from '../src/collect/inven/normalize';
import { applyEnergyOverrides, type EnergyOverride } from '../src/collect/inven/overrides';
import { GENERATED } from '../src/paths';
import { readJson } from '../src/util';

const NAME = '그 시절과 지금을 이어서';
const override: EnergyOverride = {
  kind: 'support',
  ownerId: '30241',
  event: NAME,
  from: { value: 54, max: 58 },
  to: 32,
  source: '게임 화면',
  reason: 'D212',
  checkedAt: '2026-12-24',
};
const event = (name: string, energy: string) =>
  normalizeEvents(
    [
      {
        name,
        content: [
          `<div class="word">A</div><div class="reward"><div>체력${energy}</div><div>컨디션+1</div></div>`,
        ],
      },
    ],
    's',
    '30241',
  );
const energyOf = (e: TrainingEvent) =>
  e.choices.map((c) => c.outcomes.flatMap((o) => o.rewards.filter((r) => r.type === 'energy')));

describe('체력 값 보정', () => {
  it('그 이벤트의 체력만 바꾸고 범위는 없앤다', () => {
    const used = new Set<EnergyOverride>();
    const [out] = applyEnergyOverrides(event(NAME, '+54~58'), 'support', '30241', [override], used);
    expect(out!.choices[0]!.outcomes[0]!.rewards).toEqual([
      { type: 'energy', value: 32 },
      { type: 'mood', value: 1 },
    ]);
    expect(used.has(override)).toBe(true);
  });
  it('인벤 값이 달라졌거나 다른 이벤트면 그대로 두고, 적용하지 않은 것으로 남긴다', () => {
    const used = new Set<EnergyOverride>();
    for (const list of [event(NAME, '+40'), event('옛 배움터', '+54~58')])
      expect(applyEnergyOverrides(list, 'support', '30241', [override], used)).toEqual(list);
    expect(used.size).toBe(0);
  });
  it('생성 데이터: 세 선택지만 +32이고 같은 카드의 다른 외출은 그대로다', () => {
    const { items } = readJson<TrainingEventsFile>(
      path.join(GENERATED, 'events/support/30241.json'),
    );
    const of = (name: string) => energyOf(items.find((e) => e.nameKo === name)!);
    const fixed = [{ type: 'energy', value: 32 }];
    expect(of(NAME)).toEqual([fixed, fixed, fixed]);
    expect(of('전설의 휴일 : 하이세이코')).toEqual([[{ type: 'energy', value: 54, max: 58 }]]);
  });
});
