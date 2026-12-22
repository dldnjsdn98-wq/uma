import { krBasis, krDates } from '@uma/feature-shell/selectors';
import { releaseStatus } from '@uma/domain/kr-release';
import { todayKst } from '@uma/runtime';
import type { ServerDates } from '@uma/schema/data';
import { Badge } from '@uma/ui';
import { m } from './messages.ts';

/** 한국 날짜 없이 예상일이 7일 이상 지난 항목: "출시(추정)" 배지(예상일·근거는 툴팁). 일정 보정 반영 */
export function releaseBadge(raw: ServerDates) {
  const dates = krDates(raw);
  if (releaseStatus(dates, todayKst.value) !== 'released-estimated') return undefined;
  return (
    <span class="collection-badge">
      <Badge title={m.release.estimatedTip(dates.krEstimated!, krBasis(raw) === 'user')}>
        {m.release.estimated}
      </Badge>
    </span>
  );
}
