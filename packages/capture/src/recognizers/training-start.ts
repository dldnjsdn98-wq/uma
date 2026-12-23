import type { CandidateAlternative, ScreenLayout } from '@uma/schema/capture';
import type { ScreenRecognizer } from '../registry.ts';
import { alternativesOf } from './ownership.ts';
import { covered, region } from './training-region.ts';

/** 시작 화면에서 그림 대조를 하는 프레임 수(ORB는 비싸다) */
const START_MATCH_FRAMES = 3;

/**
 * 육성 시작 확인 화면(TRN-01): 육성마·서포트 6장·부모 2명 그림을 ORB로 대조한다.
 * 칸 위치는 regions 'trainee'·'support0'~'support5'·'parent0'·'parent1'.
 */
export function trainingStartRecognizer(): ScreenRecognizer {
  let segment = 0;
  let frames = 0;
  let slots = new Map<string, Map<string, number>>();
  const add = (slot: string, hits: { id: string; count: number }[]) => {
    const m = slots.get(slot) ?? new Map<string, number>();
    slots.set(slot, m);
    for (const h of hits) m.set(h.id, (m.get(h.id) ?? 0) + h.count);
  };
  const alts = (slot: string): CandidateAlternative[] => {
    const m = slots.get(slot);
    if (!m || !m.size) return [];
    const best = new Map<string, number>();
    // 프레임 평균 일치 수로 점수를 매긴다
    for (const [id, c] of m) best.set(id, c / Math.max(1, frames));
    return alternativesOf({ hits: best }).slice(0, 3);
  };
  return {
    id: 'training:start',
    kinds: ['training-start'],
    async recognize(frame, ctx) {
      if (frame.kindChanged) {
        segment++;
        frames = 0;
        slots = new Map();
      }
      if (frames >= START_MATCH_FRAMES) return [];
      const layout: ScreenLayout | null = frame.info.layout;
      const names = Object.keys(layout?.regions ?? {});
      const found: [slot: string, hits: { id: string; count: number }[]][] = [];
      const match = async (slot: string, kind: 'cards' | 'supports') => {
        const rect = region(frame, slot);
        if (!rect || covered(frame, rect)) return;
        const groups = await ctx.analyzer.match(frame.info.id, rect, kind);
        // 칸 안에서 가장 많이 맞은 묶음 하나
        const g = groups
          .map((x) => ({ x, top: Math.max(0, ...x.hits.map((h) => h.count)) }))
          .sort((a, b) => b.top - a.top)[0];
        if (g) found.push([slot, g.x.hits]);
      };
      if (names.includes('trainee')) await match('trainee', 'cards');
      for (let i = 0; i < 6; i++)
        if (names.includes(`support${i}`)) await match(`support${i}`, 'supports');
      for (let i = 0; i < 2; i++)
        if (names.includes(`parent${i}`)) await match(`parent${i}`, 'cards');
      // 모든 칸을 대조한 뒤에 센다: 중간에 오류가 나면 이 프레임은 없던 것으로 하고 다음 프레임에서 다시 한다(D68)
      frames++;
      for (const [slot, hits] of found) add(slot, hits);
      const e = {
        type: 'training-start' as const,
        at: frame.at,
        key: `s${segment}`,
        trainee: alts('trainee'),
        supports: [0, 1, 2, 3, 4, 5].map((i) => alts(`support${i}`)),
        parents: [0, 1].map((i) => alts(`parent${i}`)),
      };
      const top = (a: CandidateAlternative[]) =>
        a[0] ? `${a[0].id}:${a[0].score.toFixed(2)}` : 'n';
      ctx.debug?.(
        `UmaCapture start key=${e.key} frame=${frames} trainee=${top(e.trainee)} supports=${e.supports.map(top).join(',')} parents=${e.parents.map(top).join(',')}`,
      );
      return [e];
    },
  };
}
