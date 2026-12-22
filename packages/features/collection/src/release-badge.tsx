import { krBasis, krDates } from '@uma/feature-shell/selectors';
import { releaseStatus } from '@uma/domain/kr-release';
import { todayKst } from '@uma/runtime';
import type { ServerDates } from '@uma/schema/data';
import { Badge } from '@uma/ui';
import { m } from './messages.ts';

/**
 * 한국 날짜 없이 예상일이 7일 이상 지난 항목의 예상일과 근거(일정 보정 반영). 다른 항목은 undefined.
 * 배지의 툴팁은 폰에서 읽을 수 없어 상세 서랍에도 글자로 적는다(D63).
 */
export function releaseNote(raw: ServerDates): string | undefined {
  const dates = krDates(raw);
  if (releaseStatus(dates, todayKst.value) !== 'released-estimated') return undefined;
  return m.release.estimatedNote(dates.krEstimated!, krBasis(raw) === 'user');
}

/** 타일 위 "출시(추정)" 배지 */
export function releaseBadge(raw: ServerDates) {
  const note = releaseNote(raw);
  if (!note) return undefined;
  return (
    <span class="collection-badge">
      <Badge title={note}>{m.release.estimated}</Badge>
    </span>
  );
}
