import type { PerformanceMetricKey, SupportPerformanceDetail, SupportPerformanceSlim } from '@uma/schema/data';
import { byId, cleanText, sid } from '../util';

/** 돌파 0~4 → 레벨(02 문서 4.1.1). R·SR은 계산 때 풀돌 가정이지만 표는 같은 모양으로 둔다. */
export const LIMIT_BREAK_LEVELS: Record<number, number[]> = {
  3: [30, 35, 40, 45, 50],
  2: [25, 30, 35, 40, 45],
  1: [20, 25, 30, 35, 40],
};

export interface PerformanceOutput {
  slim: SupportPerformanceSlim[];
  detail: SupportPerformanceDetail[];
  metrics: { key: PerformanceMetricKey; type: number; label: string; unit: string }[];
  notes: string[];
}

export function buildPerformance(src: any): PerformanceOutput {
  const slim: SupportPerformanceSlim[] = [];
  const detail: SupportPerformanceDetail[] = [];
  for (const c of src.cards) {
    const id = sid(c.id);
    const levels = LIMIT_BREAK_LEVELS[c.rarity];
    if (!levels) throw new Error(`support-performance ${id}: rarity ${c.rarity}`);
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
