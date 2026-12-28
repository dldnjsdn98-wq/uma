/**
 * 덜 눌러 본 훈련(T25 3단계): 하나 더 눌러 보면 지금 추천이 뒤집힐 수 있을 때, 그 훈련 하나.
 * 무지개 테두리와 `!`는 안 눌러도 보여 따로 말한다(`press`). 눌러야 아는 까닭은 쌓을 서포트의 수, 모자란 스탯을 채우는 양, 건설
 * 계획뿐이다. 여기서 쓰는 값은 뒤집을 수 있는지만 가르는 한계이고, 짐작한 숫자를 밖으로 내지 않는다
 */
import type { StatName } from '../training/index.ts';
import { friendshipOf } from './bond.ts';
import { BOND_LAST_TURN, BOND_MIN, DECK_SIZE, SAFE_FAIL } from './limits.ts';
import { shortfalls } from './rules.ts';
import {
  STAT_KEYS,
  type AdviceGroup,
  type AdviceInput,
  type TrainingFacts,
  type TrainingMenuRead,
  type TurnChoice,
} from './types.ts';

/** 훈련이 약해서 고른 레이스. 더 나은 훈련이 있으면 뒤집힌다 */
const WEAK: ReadonlySet<string> = new Set(['weak', 'light', 'points']);

/** 서포트는 한 턴에 훈련 하나에만 나온다: 눌러 본 훈련에서 본 서포트를 뺀 나머지. 시나리오 인물은 덱의 서포트가 아니다 */
const unseenSupports = (menus: readonly TrainingMenuRead[]) =>
  DECK_SIZE -
  menus.reduce(
    (sum, r) => sum + (r.partners ?? []).filter((p) => p.type != null && p.type !== 'none').length,
    0,
  );

/**
 * @param ahead a가 b보다 앞서면 참(훈련끼리 견주는 순서)
 * @param deadline 평가회 전에 건설 계획을 채울 여유가 없음
 */
export function pressMore(
  i: AdviceInput,
  off: ReadonlySet<AdviceGroup>,
  pick: TurnChoice | null,
  ahead: (a: TrainingFacts, b: TrainingFacts) => boolean,
  deadline: { evalTurns: number } | null,
): StatName | null {
  if (!i.turn || pick?.gimmick) return null;
  const chosen = pick?.kind === 'training' ? pick.facts : null;
  if (!chosen && !(pick?.kind === 'race' && WEAK.has(pick.why))) return null;
  // 같은 훈련을 다시 눌렀으면 나중 값
  const menus = [...new Map((i.menus ?? []).map((r) => [r.selected, r])).values()];
  const pressed = new Set(menus.map((r) => r.selected));
  if (!pressed.size) return null;

  const short = (off.has('stats') ? null : shortfalls(i)) ?? [];
  const bonding = !off.has('bond') && i.turn.turn > 0 && i.turn.turn <= BOND_LAST_TURN;
  const left = bonding ? unseenSupports(menus) : 0;
  const best = (stat: StatName): TrainingFacts => ({
    stat,
    plan: deadline?.evalTurns ?? null,
    friendship: !off.has('bond') && friendshipOf(menus, stat) === true,
    friends: null,
    bond: left >= BOND_MIN ? left : 0,
    bondMore: false,
    hint: null,
    // 가장 모자란 스탯의 훈련만 본다. 덜 모자란 스탯까지 물으면 다섯을 다 누르라는 말이 된다
    fill: short[0]?.stat === stat ? Infinity : 0,
    fills: {},
    skillPt: 0,
    needPt: null,
    failRate: 0,
    safeFail: SAFE_FAIL,
    shown: { friends: null, bond: null, mark: null, gain: null },
    unknown: [],
  });
  const could = (f: TrainingFacts) =>
    (f.plan != null || f.bond > 0 || !!f.fill) && (!chosen || ahead(f, chosen));
  const order = [...short.map((g) => g.stat), ...STAT_KEYS];
  return order.find((s) => !pressed.has(s) && could(best(s))) ?? null;
}
