import type { Resources, ServerDates } from '@uma/schema/data';
import type { IconName } from '@uma/schema';
import { RESOURCE_KEYS, isZero } from '@uma/domain/income';
import { Badge, Tooltip } from '@uma/ui';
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
 * 보상을 아이콘 + 숫자로(쥬얼, 육성마 티켓, 서포트 티켓, 무지개 조각). 이름은 툴팁(title).
 * rankBased면 '랭크 기준' 툴팁, reward가 null이면 '보상 미확인'.
 */
export function ResourceBadges({
  reward,
  rankBased = false,
}: {
  reward: Resources | null;
  rankBased?: boolean;
}) {
  if (reward === null) return <Badge tone="warn">{m.reward.unknown}</Badge>;
  if (isZero(reward)) return null;
  const badges = (
    <span class="future-rewards" tabIndex={rankBased ? 0 : undefined}>
      {RESOURCE_KEYS.filter((k) => reward[k] !== 0).map((k) => (
        <Badge key={k} icon={ICON[k]} title={m.res[k]}>
          {m.n(reward[k])}
        </Badge>
      ))}
      {rankBased && <Badge tone="accent">{m.reward.rankBased}</Badge>}
    </span>
  );
  return rankBased ? <Tooltip content={m.reward.rankBased}>{badges}</Tooltip> : badges;
}

/** 보상 칸: 픽업 행은 무료 연차, 일정은 재화 */
export function RewardCell({ r }: { r: Pick<EventRow, 'freePulls' | 'reward' | 'rankBased'> }) {
  if (r.freePulls === null) return <ResourceBadges reward={r.reward} rankBased={r.rankBased} />;
  return r.freePulls > 0 ? <Badge tone="accent">{m.plan.free(r.freePulls)}</Badge> : null;
}

/** '예상' 배지. 툴팁은 예상일의 근거(기본 모델/사용자 보정) */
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
