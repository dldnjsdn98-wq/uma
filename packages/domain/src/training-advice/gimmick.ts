/**
 * 이번 턴의 기믹(GDE-04)이 권하는 행동(TRN-13). 어떤 행동인지는 공략의 데이터와 사용자의 편집이 정하고, 여기서는 지금 할 수 있는
 * 행동으로 바꾸기만 한다. 추천과 대안의 어디에 둘지는 `turn-choice.ts`가 정한다
 */
import type { GimmickAction } from '@uma/schema/data';
import { inCampMonths, within } from './limits.ts';
import { raceNow } from './race.ts';
import { freeTurn } from './rules.ts';
import { styleOf } from './scenario.ts';
import type { AdviceGroup, AdviceInput, TrainingFacts, TurnChoice } from './types.ts';

/** 섬 특훈도 훈련이다 */
const ANY_TRAINING: ReadonlySet<TurnChoice['kind']> = new Set(['training', 'press', 'special']);

interface Lined {
  line: readonly TurnChoice[];
  facts: readonly TrainingFacts[];
  /** 눌러 본 훈련 가운데 가장 앞에 설 것. 추천할 이유가 없어도 있다 */
  best: TrainingFacts | undefined;
}

/** 이번 턴의 기믹이 권하는 행동(앞이 먼저). 할 수 없거나 사용자가 끈 종류의 행동은 뺀다 */
export function gimmickChoices(
  i: AdviceInput,
  off: ReadonlySet<AdviceGroup>,
  { line, facts, best }: Lined,
  asTraining: (f: TrainingFacts) => TurnChoice,
): (TurnChoice & { gimmick: string })[] {
  const t = freeTurn(i);
  if (!t) return [];
  const choice = (a: GimmickAction): TurnChoice | null => {
    switch (a.kind) {
      case 'rest':
        if (off.has('condition')) return null;
        return line.find((c) => c.kind === 'rest') ?? { kind: 'rest', why: 'gimmick' };
      case 'outing': {
        // 7~8월에는 외출이 없을 수 있다(합숙, 원정)
        if (off.has('condition') || inCampMonths(t.turn)) return null;
        const known = line.find((c) => c.kind === 'outing');
        if (known) return known;
        // 일반 외출을 하지 않는 시나리오의 체력을 채우는 때면 그 외출이다
        return within(styleOf(i.scenarioId)?.refill ?? [], t.turn)
          ? { kind: 'outing', why: 'refill', energy: t.energy }
          : { kind: 'outing', why: 'gimmick' };
      }
      case 'race':
        if (off.has('race')) return null;
        return line.find((c) => c.kind === 'race') ?? raceNow(i, 'gimmick');
      case 'training': {
        const { stat } = a;
        // 어느 훈련이든이면 지금 가장 나은 훈련이다. 아직 모르면 말하지 않는다
        if (!stat)
          return line.find((c) => ANY_TRAINING.has(c.kind)) ?? (best ? asTraining(best) : null);
        const read = facts.find((f) => f.stat === stat);
        if (read) return asTraining(read);
        const lit = line.find((c) => c.kind === 'press' && c.stats.includes(stat));
        return lit?.kind === 'press'
          ? { ...lit, stats: [stat] }
          : { kind: 'press', why: 'gimmick', stats: [stat], names: [] };
      }
    }
  };
  return (i.gimmicks ?? []).flatMap((g) =>
    (g.actions ?? []).flatMap((a) => {
      const c = choice(a);
      return c ? [{ ...c, gimmick: g.name }] : [];
    }),
  );
}
