import { krBasis, krDates } from '@uma/feature-shell/selectors';
import { releaseStatus } from '@uma/domain/kr-release';
import { todayKst } from '@uma/runtime';
import type { ServerDates } from '@uma/schema/data';
import { Badge } from '@uma/ui';
import { m } from './messages.ts';

/** 배지용 짧은 날짜: 올해면 12/29, 아니면 2027/8/19 */
function shortDate(iso: string, today: string): string {
  const [y, mm, dd] = iso.split('-');
  const md = `${Number(mm)}/${Number(dd)}`;
  return y === today.slice(0, 4) ? md : `${y}/${md}`;
}

/**
 * 출시가 확인되지 않은 항목의 배지 글자와 설명(일정 보정 반영). 출시한 항목은 undefined.
 * 날짜가 확정된 것과 예상한 것을 섞어 말하지 않는다(DOM-08).
 */
function releaseInfo(raw: ServerDates): { label: string; note: string } | undefined {
  const dates = krDates(raw);
  const today = todayKst.value;
  const r = m.release;
  const estimate = () => r.estimatedNote(dates.krEstimated!, krBasis(raw) === 'user');
  switch (releaseStatus(dates, today)) {
    case 'released':
      return undefined;
    case 'scheduled':
      return {
        label: r.scheduled(shortDate(dates.krDate!, today)),
        note: r.scheduledNote(dates.krDate!),
      };
    case 'estimated':
      return { label: r.estimated(shortDate(dates.krEstimated!, today)), note: estimate() };
    case 'released-estimated':
      return { label: r.releasedEstimated, note: estimate() };
    case 'unknown':
      return dates.krUnreleased
        ? { label: r.unreleased, note: r.unreleasedNote }
        : { label: r.unknown, note: r.unknownNote };
  }
}

/** 상세 서랍에 글자로 적는 출시일 설명. 배지의 툴팁은 폰에서 읽을 수 없다(D63). */
export function releaseNote(raw: ServerDates): string | undefined {
  return releaseInfo(raw)?.note;
}

/** 타일 위 출시 배지. 직접 보유로 등록한 카드는 이미 나온 것이라 달지 않는다. */
export function releaseBadge(raw: ServerDates, registered: boolean) {
  const info = registered ? undefined : releaseInfo(raw);
  if (!info) return undefined;
  return (
    <span class="collection-badge">
      <Badge title={info.note}>{info.label}</Badge>
    </span>
  );
}
