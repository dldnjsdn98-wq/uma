/**
 * 우정(TRN-13 3단계): 우정 훈련은 훈련 단추와 얼굴의 무지개 테두리로 안다. 그룹 카드는 게이지가 파랑이어도, 유형이 달라도
 * 켜지므로 테두리가 색보다 맞다. 테두리를 읽지 않은 옛 기록에서만 색으로 판단한다. 게이지의 길이는 몇쯤 어긋날 수 있어
 * 쓰지 않는다. 모르는 것은 우정 훈련이라고도, 쌓을 서포트라고도 하지 않는다
 */
import type { TrainingPartner } from '@uma/schema/capture';
import type { StatName } from '../training/index.ts';
import {
  BOND_ERROR,
  BOND_LAST_TURN,
  FRIEND_TYPE,
  FRIENDSHIP_BANDS,
  FRIENDSHIP_BOND,
  SPECIAL_BOND,
} from './limits.ts';
import { STAT_KEYS, type TrainingMenuRead } from './types.ts';

/** 유형 표시가 없는 얼굴은 덱에 없는 시나리오 인물이다 */
const mine = (read: TrainingMenuRead) => read.partners?.filter((p) => p.type !== 'none');

/** 이 얼굴이 우정 훈련을 켜는지. 모르면 null. 테두리를 읽는 인식이 모른다고 한 것(null)은 색으로 짐작하지 않는다 */
function lights(p: TrainingPartner, { selected: training, friendshipButtons }: TrainingMenuRead) {
  if (p.friendship !== undefined) return p.friendship;
  if (friendshipButtons) return null;
  if (p.type != null && p.type !== training) return false;
  if (p.band == null) return p.bond === 0 ? false : null;
  if (!FRIENDSHIP_BANDS.includes(p.band)) return false;
  return p.type == null ? null : true;
}

/** 우정 훈련을 켜는 서포트 수. 얼굴을 못 읽었으면 null */
export function friendshipCount(read: TrainingMenuRead): number | null {
  const on = mine(read)?.map((p) => lights(p, read));
  if (!on) return null;
  return on.filter((x) => x).length || (on.includes(null) ? null : 0);
}

/** 켜는지 모르는 얼굴이 있어 `friendshipCount`보다 많을 수 있음 */
export const friendshipMore = (read: TrainingMenuRead) =>
  !!mine(read)?.some((p) => lights(p, read) == null);

/**
 * 우정 훈련인지. 테두리는 숨 쉬듯 옅어져 있는데도 '없음'으로 읽힐 때가 있다(D201). 그래서 이번 턴에 단추나 얼굴에서 한 번이라도
 * 보았으면 우정 훈련이다. 본 적이 없으면 단추, 단추를 모르면 눌러 본 훈련의 얼굴로 안다. 모르면 null
 */
export function friendshipOf(menus: readonly TrainingMenuRead[], stat: StatName): boolean | null {
  const k = STAT_KEYS.indexOf(stat);
  const buttons = menus.map((r) => r.friendshipButtons?.[k]);
  const read = menus.findLast((r) => r.selected === stat);
  const count = read ? friendshipCount(read) : null;
  if (buttons.includes(true) || count) return true;
  return buttons.includes(false) || count === 0 ? false : null;
}

export interface BondCount {
  bond: number;
  /** 못 읽은 얼굴이 있어 bond보다 많을 수 있음 */
  more: boolean;
}

/** 확실히 더 쌓을 서포트. 빈 게이지는 색이 없지만 주황이 아닌 것은 확실하고, 이미 우정이 켜졌으면 쌓을 것이 아니다 */
const low = (p: TrainingPartner) =>
  p.type != null &&
  p.friendship !== true &&
  (p.bond === 0 || p.band === 'blue' || (p.band === 'green' && p.type !== FRIEND_TYPE));
const unread = (p: TrainingPartner) => p.type == null || (p.band == null && p.bond !== 0);

/**
 * 우정을 쌓을 서포트. 얼굴을 못 읽었으면 null
 * @param turn 쌓는 시기가 지났거나 시기를 모르면(0) 세지 않는다
 */
export function bondCount(read: TrainingMenuRead, turn: number): BondCount | null {
  if (turn <= 0 || turn > BOND_LAST_TURN) return { bond: 0, more: false };
  const faces = mine(read);
  return faces ? { bond: faces.filter(low).length, more: faces.some(unread) } : null;
}

/**
 * 섬 특훈으로 우정 훈련을 새로 켤 수 있게 될 서포트가 눌러 본 훈련의 얼굴에 있는지. 게이지는 어긋날 수 있어 그만큼 빼고도 넘을 때만이다.
 * 친구 카드는 우정 훈련이 없고, 그룹 카드는 게이지가 아닌 것으로 켜져 넣지 않는다
 */
export const opensFriendship = (menus: readonly TrainingMenuRead[]): boolean =>
  menus.some((r) =>
    mine(r)?.some(
      (p) =>
        STAT_KEYS.some((s) => s === p.type) &&
        p.friendship !== true &&
        p.band === 'green' &&
        p.bond != null &&
        p.bond - BOND_ERROR + SPECIAL_BOND >= FRIENDSHIP_BOND,
    ),
  );
