/**
 * 이번 턴에 할 수 있는 행동의 목록(TRN-17). 무엇이 나은지는 정하지 않는다. 할 수 없는 행동(휴식이 없는 시나리오의 휴식, 나갈 수
 * 없는 턴의 레이스)과 사용자가 추천에서 끈 종류의 행동은 뺀다
 */
import type { Race } from '@uma/schema/data';
import type { StatName } from '../training/index.ts';
import { inCampMonths, within } from './limits.ts';
import { openRaces, raceEntry } from './race.ts';
import { freeTurn, infirmaryLit } from './rules.ts';
import { specialReady, styleOf } from './scenario.ts';
import { STAT_KEYS, type AdviceGroup, type AdviceInput, type TurnChoice } from './types.ts';

export type TurnAction =
  /** pressed = 이번 턴에 눌러 봐서 값을 앎 */
  | { kind: 'training'; stat: StatName; pressed: boolean }
  | { kind: 'rest' }
  /** refill = 휴식이 없는 시나리오에서 체력을 채우는 외출 */
  | { kind: 'outing'; refill: boolean }
  /** race = 레이스 자료를 못 불러왔으면 null(출주표에만). entry = 사용자가 출주표에 넣음 */
  | { kind: 'race'; race: Race | null; entry: boolean }
  | { kind: 'special' }
  /** [양호실]이 켜져 있을 때만 */
  | { kind: 'infirmary' };

/** 등급 순으로 앞의 것만. 많으면 고를 것이 흐려진다 */
const MAX_RACES = 4;

/** 고를 수 있는 턴이 아니면 빈 목록 */
export function turnActions(i: AdviceInput, off: ReadonlySet<AdviceGroup>): TurnAction[] {
  const t = freeTurn(i);
  if (!t) return [];
  const pressed = new Set((i.menus ?? []).map((r) => r.selected));
  const refill = styleOf(i.scenarioId)?.refill;
  const rests: TurnAction[] = off.has('condition')
    ? []
    : refill
      ? within(refill, t.turn)
        ? [{ kind: 'outing', refill: true }]
        : []
      : [
          { kind: 'rest' },
          // 7~8월에는 외출이 없을 수 있다(합숙)
          ...(inCampMonths(t.turn) ? [] : [{ kind: 'outing', refill: false } as const]),
        ];
  const entry = off.has('race') ? null : raceEntry(i);
  const entered = i.races?.find((r) => r.id === entry?.raceId) ?? null;
  const races = off.has('race') ? [] : openRaces(i).filter((r) => r !== entered);
  return [
    ...STAT_KEYS.map((stat) => ({ kind: 'training', stat, pressed: pressed.has(stat) }) as const),
    ...(!off.has('scenario') && specialReady(i) ? [{ kind: 'special' } as const] : []),
    ...rests,
    ...(!off.has('condition') && infirmaryLit(i) ? [{ kind: 'infirmary' } as const] : []),
    ...(entry ? [{ kind: 'race', race: entered, entry: true } as const] : []),
    ...races.slice(0, MAX_RACES).map((race) => ({ kind: 'race', race, entry: false }) as const),
  ];
}

/** 앱의 추천이 이 행동인지. 여럿을 말한 추천(눌러 보기, 맞는 레이스 여럿)은 그 가운데 하나면 같다 */
export function isAction(c: TurnChoice, a: TurnAction): boolean {
  if (a.kind === 'training')
    return c.kind === 'training'
      ? c.facts.stat === a.stat
      : c.kind === 'press' && c.stats.includes(a.stat);
  if (a.kind !== 'race' || c.kind !== 'race') return a.kind === c.kind;
  if (c.why === 'entry') return a.entry;
  return !!a.race && c.names.includes(a.race.nameKo);
}
