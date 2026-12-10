/** CSV 내보내기(FUT-08, 시트에 붙여 넣기용). 엑셀에서 한글이 깨지지 않게 BOM을 붙인다. */
import type { BannerProjection, PlanBanner, BannerPlan } from '@uma/domain/future-plan';
import { m } from './messages.ts';

export function csvCell(v: string | number | boolean | null): string {
  if (v === null) return '';
  const s = String(v);
  // 수식으로 해석되는 값(=,+,-,@로 시작하는 문자열)은 앞에 '를 붙인다(CSV 주입 방지)
  const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function planCsv(
  banners: readonly PlanBanner[],
  projections: readonly BannerProjection[],
  plans: Readonly<Record<string, BannerPlan>>,
): string {
  const rows: (string | number | boolean | null)[][] = [[...m.csv.header]];
  for (const p of projections) {
    const b = banners.find((x) => x.id === p.bannerId);
    if (!b) continue;
    const short = Object.entries(p.shortfall)
      .map(([k, v]) => `${m.resShort[k as keyof typeof m.resShort]} ${v}`)
      .join(' ');
    rows.push([
      b.name,
      b.start,
      b.end,
      b.estimated ? m.badge.estimated : '',
      plans[b.id]?.pull ? 'Y' : '',
      p.spend.jewels,
      p.after.jewels,
      p.after.charTickets,
      p.after.supportTickets,
      p.after.shards,
      short,
    ]);
  }
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
