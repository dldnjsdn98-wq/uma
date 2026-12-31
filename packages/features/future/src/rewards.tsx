import type { Resources, ServerDates } from '@uma/schema/data';
import type { IconName } from '@uma/schema';
import { RESOURCE_KEYS, isZero } from '@uma/domain/income';
import { Badge } from '@uma/ui';
import type { EventRow } from './event-rows.ts';
import { m } from './messages.ts';
import { estimatedTip } from './model.ts';

const ICON: Record<(typeof RESOURCE_KEYS)[number], IconName> = {
  jewels: 'coins',
  charTickets: 'users',
  supportTickets: 'cards',
  shards: 'star',
};

/**
 * 보상을 아이콘 + 숫자로(쥬얼, 육성마 티켓, 서포트 티켓, 무지개 조각).
 * 목록에서는 이름이 툴팁(title)뿐이라 폰에서 못 읽는다. 상세에서는 `named`로 이름을 글자로 적는다(D63).
 * rankBased면 '랭크 기준' 배지, reward가 null이면 '보상 미확인'.
 */
export function ResourceBadges({
  reward,
  rankBased = false,
  named = false,
}: {
  reward: Resources | null;
  rankBased?: boolean;
  named?: boolean;
}) {
  if (reward === null) return <Badge tone="warn">{m.reward.unknown}</Badge>;
  if (isZero(reward)) return null;
  return (
    <span class="future-rewards">
      {RESOURCE_KEYS.filter((k) => reward[k] !== 0).map((k) => (
        <Badge key={k} icon={ICON[k]} title={named ? undefined : m.res[k]}>
          {named ? `${m.res[k]} ${m.n(reward[k])}` : m.n(reward[k])}
        </Badge>
      ))}
      {rankBased && <Badge tone="accent">{m.reward.rankBased}</Badge>}
    </span>
  );
}

/** 보상 칸에 보일 것이 있는가. 없으면 상세에서 행을 뺀다(D474). 모르는 보상은 '보상 미확인'으로 보인다 */
export const hasReward = (r: Pick<EventRow, 'freePulls' | 'reward'>): boolean =>
  r.freePulls === null ? r.reward === null || !isZero(r.reward) : r.freePulls > 0;

/** 보상 칸: 픽업 행은 무료 연차, 일정은 재화 */
export function RewardCell({
  r,
  named,
}: {
  r: Pick<EventRow, 'freePulls' | 'reward' | 'rankBased'>;
  named?: boolean;
}) {
  if (r.freePulls === null)
    return <ResourceBadges reward={r.reward} rankBased={r.rankBased} named={named} />;
  return r.freePulls > 0 ? <Badge tone="accent">{m.plan.free(r.freePulls)}</Badge> : null;
}

/**
 * 폰 표의 이름 아래 줄(C6): 쥬얼을 뺀 재화를 0이 아닌 것만 한 줄로. 모두 0이면 '없음' 한 번.
 * 넓은 화면에는 재화마다 열이 있어 숨긴다. 쓰는 표의 그 열은 `phone: 'hide'`로 둔다.
 */
export function PhoneResources({ value }: { value: Resources }) {
  const rest = RESOURCE_KEYS.filter((k) => k !== 'jewels' && value[k] !== 0);
  return (
    <small class="future-phone-line">
      {rest.length
        ? rest.map((k) => `${m.resShort[k]}\u00a0${m.n(value[k])}`).join(', ')
        : m.reward.noRest}
    </small>
  );
}

/**
 * '예상' 배지. 툴팁은 예상일의 근거(기본 모델/사용자 보정)라 폰에서 못 읽는다.
 * 줄을 눌러 여는 상세에는 근거를 글자로 적는다(`estimatedTip`, D63).
 */
export function EstimatedBadge({
  dates,
  icon,
}: {
  dates: ServerDates | undefined;
  icon?: IconName;
}) {
  return (
    <Badge tone="warn" icon={icon} title={estimatedTip(dates)}>
      {m.badge.estimated}
    </Badge>
  );
}
