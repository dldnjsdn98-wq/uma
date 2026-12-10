import type {
  PerformanceMetricKey,
  SupportPerformanceDetail,
  SupportPerformanceSlim,
} from '@uma/schema/data';
import { byId, cleanText, sid } from '../util';

export interface PerformanceOutput {
  slim: SupportPerformanceSlim[];
  detail: SupportPerformanceDetail[];
  metrics: { key: PerformanceMetricKey; type: number; label: string; unit: string }[];
  notes: string[];
}

/**
 * limitBreak: 등급 → 돌파 0~4 레벨 상한(sources/limit-break.json).
 * 각 카드의 maxLevel이 풀돌 레벨과 다르면 오류(돌파 표가 데이터와 어긋남).
 */
export function buildPerformance(src: any, limitBreak: Map<number, number[]>): PerformanceOutput {
  const slim: SupportPerformanceSlim[] = [];
  const detail: SupportPerformanceDetail[] = [];
  for (const c of src.cards) {
    const id = sid(c.id);
    const levels = limitBreak.get(c.rarity);
    if (!levels) throw new Error(`support-performance ${id}: rarity ${c.rarity}`);
    if (levels[4] !== c.maxLevel)
      throw new Error(
        `support-performance ${id}: 최대 레벨 ${c.maxLevel} ≠ 풀돌 레벨 ${levels[4]}`,
      );
    const values = {} as SupportPerformanceSlim['values'];
    const effects = {} as SupportPerformanceDetail['effects'];
    for (const [key, e] of Object.entries<any>(c.effects)) {
      const k = key as PerformanceMetricKey;
      const full: (number | null)[] = (e.values as (number | null)[]).slice(0, c.maxLevel);
      const missing = e.status === 'missing';
      values[k] = levels.map((lv) => (missing ? null : (full[lv - 1] ?? null)));
      effects[k] = {
        status: e.status,
        activeLevel: e.activeLevel ?? null,
        values: missing ? full.map(() => null) : full,
      };
    }
    slim.push({ id, rarity: c.rarity, maxLevel: c.maxLevel, levels, values });
    detail.push({
      id,
      rarity: c.rarity,
      maxLevel: c.maxLevel,
      effects,
      unique:
        c.unique && typeof c.unique.description === 'string'
          ? {
              description: cleanText(c.unique.description) ?? '',
              effects: (c.unique.effects ?? []).map((u: any) => ({
                conditionText: cleanText(u.conditionText),
                type: u.type,
                text: u.text ?? '',
                value: typeof u.value === 'number' ? u.value : null,
              })),
            }
          : null,
      eventPt: c.eventPt ?? [],
      source: c.provenance?.source ?? null,
    });
  }
  slim.sort(byId);
  detail.sort(byId);
  return { slim, detail, metrics: src.metrics, notes: src.notes ?? [] };
}
