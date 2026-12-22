/** 서포트 성능: limit-break, support-performance(-detail) */
import * as S from '@uma/schema/data';
import type { FileMeta } from '@uma/schema/data';
import { buildPerformance } from '../steps/performance';
import { UT, legacy, source, type BuildContext } from './context';

export type PerformanceOutput = ReturnType<typeof buildPerformance>;

export function emitPerformance({ emit }: BuildContext): PerformanceOutput {
  const lbSrc = source('limit-break.json');
  const limitBreak: S.LimitBreakFile = {
    schemaVersion: 1,
    meta: {
      sources: lbSrc.evidence.map((e: any) => ({
        name: e.name,
        url: e.url,
        checkedAt: e.checkedAt,
      })),
      notes: [
        'levels[i] = 돌파 i(0~4)의 레벨 상한. 돌파마다 +5. R·SR은 계산 때 풀돌 가정(02 문서 4.1.1)',
      ],
    },
    items: lbSrc.items,
  };
  emit('limit-break.json', S.LimitBreakFile, limitBreak, { pretty: true });
  const perfSrc = legacy('support-performance.json');
  const perf = buildPerformance(
    perfSrc,
    new Map(limitBreak.items.map((r) => [r.rarity, r.levels])),
  );
  const perfMeta: FileMeta = {
    sources: [
      {
        name: `${UT} 서포트 효과표`,
        url: 'https://xn--gck1f423k.xn--1bvt37a.tools',
        checkedAt: perfSrc.checkedAt,
      },
    ],
    notes: [
      'levels[i] = 돌파 i(0~4)의 레벨(limit-break.json). R·SR은 계산 때 풀돌(마지막 값) 가정',
      ...perf.notes,
      `지표: ${perf.metrics.map((m) => `${m.key}=${m.label}(${m.unit})`).join(', ')}`,
    ],
  };
  emit('support-performance.json', S.SupportPerformanceFile, {
    schemaVersion: 1,
    meta: perfMeta,
    items: perf.slim,
  });
  emit('support-performance-detail.json', S.SupportPerformanceDetailFile, {
    schemaVersion: 1,
    meta: perfMeta,
    items: perf.detail,
  });
  return perf;
}
