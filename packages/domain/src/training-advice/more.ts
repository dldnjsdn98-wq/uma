/**
 * 덜 눌러 본 훈련(T25 3단계): 하나 더 눌러 보면 지금 추천이 뒤집힐 수 있을 때, 그 훈련 하나.
 * 무지개 테두리와 `!`는 안 눌러도 보여 따로 말한다(`press`). 눌러야 아는 까닭은 쌓을 서포트의 수, 모자란 스탯을 채우는 양, 건설
 * 계획뿐이다. 여기서 쓰는 값은 뒤집을 수 있는지만 가르는 한계이고, 짐작한 숫자를 밖으로 내지 않는다
 */
import type { StatName } from '../training/index.ts';
import { friendshipOf } from './bond.ts';
import {
  BOND_LAST_TURN,
  BOND_MIN,
  BUILD_MAX,
  DECK_SIZE,
  FAIL_ENERGY,
  SAFE_FAIL,
} from './limits.ts';
import { shortfalls } from './rules.ts';
import {
  STAT_KEYS,
  type AdviceGroup,
  type AdviceInput,
  type TrainingFacts,
  type TrainingMenuRead,
  type TurnChoice,
} from './types.ts';

/** 훈련이 약해서 고른 레이스. 더 나은 훈련이 있으면 뒤집힌다. 추천의 fans도 그때만 나온다(`lightTurn`) */
const WEAK: ReadonlySet<string> = new Set(['weak', 'light', 'points', 'fans']);

/**
 * 서포트는 한 턴에 훈련 하나에만 나온다: 눌러 본 훈련에서 본 서포트를 뺀 나머지. 시나리오 인물('none')은 덱의 서포트가 아니다.
 * 얼굴을 못 읽은 훈련이 있으면 몇 명이 남았는지 몰라 0으로 두고 말하지 않는다
 */
const unseenSupports = (menus: readonly TrainingMenuRead[]) =>
  menus.some((r) => !r.partners)
    ? 0
    : DECK_SIZE -
      menus.reduce((sum, r) => sum + (r.partners ?? []).filter((p) => p.type !== 'none').length, 0);

/** 훈련 하나로 건설 계획을 채울 수 있을 만큼 남았는지. 모르면 아니다 */
const oneFills = (menus: readonly TrainingMenuRead[]) => {
  const need = menus.flatMap(({ island: x }) =>
    x?.goal === 'plan' && x.gain != null && x.left != null ? [x.gain + x.left] : [],
  );
  return need.length > 0 && Math.max(...need) <= BUILD_MAX;
};

/**
 * 안 눌러 본 훈련의 실패율로 볼 값. 지능 말고는 서로 비슷하므로([실황] 차이가 거의 8 안) 눌러 본 것 가운데 가장 낮은 값이다. 체력이
 * 낮은데 견줄 것이 없으면 모른다. 지능은 더 낮아 0으로 둔다
 */
function likelyFail(i: AdviceInput, menus: readonly TrainingMenuRead[], stat: StatName) {
  if (stat === 'wit') return 0;
  const seen = menus.flatMap((r) => (r.selected === 'wit' ? [] : (r.failRate ?? [])));
  if (seen.length) return Math.min(...seen);
  const energy = i.turn?.energy;
  return energy != null && energy <= FAIL_ENERGY ? null : 0;
}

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
  // 남은 서포트가 안 눌러 본 훈련에 고르게 나뉘어 있다고 볼 때 한 훈련의 수. 한 훈련에 몰렸을 때까지 치면 거의 늘 뒤집힐 수 있어,
  // 턴마다 떴다(실기기 APK 148: 18턴 가운데 9턴. 권한 대로 누른 11번에서 추천이 바뀐 것은 2번)
  const left = bonding
    ? Math.floor(unseenSupports(menus) / Math.max(1, STAT_KEYS.length - pressed.size))
    : 0;
  const fillable = oneFills(menus);
  const best = (stat: StatName): TrainingFacts => ({
    stat,
    plan: deadline && fillable ? deadline.evalTurns : null,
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
    failRate: likelyFail(i, menus, stat),
    safeFail: SAFE_FAIL,
    shown: { friends: null, bond: null, mark: null, gain: null },
    unknown: [],
  });
  const energy = i.turn.energy;
  const tired = !off.has('condition') && energy != null && energy <= FAIL_ENERGY;
  /** 체력이 낮으면 실패하지 않거나, 실패율이 낮고 건설 계획을 채울 훈련만 앞선다(`turn-choice.ts`의 `worthRisk`) */
  const worth = (f: TrainingFacts) =>
    !tired || f.failRate === 0 || (f.plan != null && f.failRate != null && f.failRate <= SAFE_FAIL);
  const could = (f: TrainingFacts) =>
    worth(f) &&
    (f.plan != null || f.bond > 0 || !!f.fill) &&
    (chosen ? ahead(f, chosen) : f.failRate != null && f.failRate <= SAFE_FAIL);
  const order = [...short.map((g) => g.stat), ...STAT_KEYS];
  return order.find((s) => !pressed.has(s) && could(best(s))) ?? null;
}
