/**
 * 한 칸 추천(PLN-11 '다른 칸 유지'): 모든 후보를 그 칸에 넣어 본 7항 상성 순으로 정렬한다.
 * ▶ 개선: 조건 위반은 '그 후보 때문에 새로 생긴 경고'만 센다. 다른 칸에 원래 있던 경고 때문에
 *   모든 후보가 위반이 되던 현행 버그를 고친다(기준 = 그 칸을 비운 트리).
 * 별 부족(추가 준비 필요)은 위반으로 보지 않는다.
 * ▶ 개선: '보정 불가'는 목표가 있는 종류만 본다(깊이 3 이상의 준비 안내는 필수 조건이 아니다).
 */
import { treeAffinity, type AffinityBreakdown, type AffinityIndex } from '../affinity/index.ts';
import { matchConstraints, nodeKey, normalizeConstraints } from './constraints.ts';
import type { Draft } from './draft.ts';
import { evaluateTree, warningKey, type EvaluateContext, type TreeWarning } from './evaluate.ts';
import { childOf, type LineageCard } from './tree.ts';

export type RecommendReason =
  | { code: 'warning'; index: number; warning: TreeWarning }
  | { code: 'constraint-conflict' }
  | { code: 'slot-locked' };

export interface SlotCandidate {
  cardId: string;
  owned: boolean;
  score: AffinityBreakdown;
  /** 현재 대비 */
  delta: number;
  /** #7 이상이면 그 칸을 쓰는 중간 육성 기준 7칸 상성 */
  local: { root: number; score: AffinityBreakdown } | null;
  correctionImpossible: boolean;
  valid: boolean;
  reasons: RecommendReason[];
}

export function recommendSlot(
  draft: Draft,
  index: number,
  candidates: readonly LineageCard[],
  ctx: EvaluateContext & { affinity: AffinityIndex },
): SlotCandidate[] {
  const slot = draft.find((n) => n.index === index);
  if (!slot) return [];
  const charAt = (d: Draft) => (i: number) => {
    const n = d.find((x) => x.index === i);
    return n?.cardId ? (ctx.card(n.cardId)?.characterId ?? null) : null;
  };
  const current = treeAffinity(charAt(draft), ctx.affinity);
  const emptied = draft.map((n) =>
    n.index === index ? { ...n, cardId: '', individualId: undefined } : n,
  );
  const baseline = new Set<string>();
  for (const [i, ws] of evaluateTree(emptied, ctx).warnings)
    for (const w of ws) baseline.add(warningKey(i, w));
  const localRoot = index > 6 ? childOf(index) : null;
  return candidates
    .map((card): SlotCandidate => {
      const next = draft.map((n) =>
        n.index === index ? { ...n, cardId: card.id, individualId: undefined } : n,
      );
      const ev = evaluateTree(next, ctx);
      const reasons: RecommendReason[] = [];
      for (const [i, ws] of ev.warnings)
        for (const w of ws)
          if (w.code !== 'shortage' && !baseline.has(warningKey(i, w)))
            reasons.push({ code: 'warning', index: i, warning: w });
      const keys = Array.from({ length: 7 }, (_, i) => {
        const n = next.find((x) => x.index === i);
        return n?.cardId ? nodeKey(n) : undefined;
      });
      try {
        if (
          !matchConstraints(
            keys,
            normalizeConstraints(next, (id) => !!ctx.card(id)),
            keys.every(Boolean),
          )
        )
          reasons.push({ code: 'constraint-conflict' });
      } catch {
        reasons.push({ code: 'constraint-conflict' });
      }
      if (slot.mode !== 'auto' && slot.cardId !== card.id) reasons.push({ code: 'slot-locked' });
      const score = treeAffinity(charAt(next), ctx.affinity);
      const metrics = ev.nodes.get(index)?.metrics;
      return {
        cardId: card.id,
        owned: ctx.isOwned(card.id),
        score,
        delta: score.base - current.base,
        local:
          localRoot !== null
            ? { root: localRoot, score: treeAffinity(charAt(next), ctx.affinity, localRoot) }
            : null,
        correctionImpossible:
          !!metrics &&
          Object.values(metrics).some((m) => m.target !== undefined && m.needed === null),
        valid: reasons.length === 0,
        reasons,
      };
    })
    .sort(
      (a, b) =>
        b.score.base - a.score.base ||
        (b.local?.score.base ?? 0) - (a.local?.score.base ?? 0) ||
        a.cardId.localeCompare(b.cardId),
    );
}
