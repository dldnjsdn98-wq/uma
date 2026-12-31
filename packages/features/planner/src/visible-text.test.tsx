// @vitest-environment jsdom
/** 폰에서는 title(마우스를 올리면 나오는 글)을 읽을 수 없다: 필요한 정보는 글자로 보인다(D63) */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { buildAffinityIndex } from '@uma/domain/affinity';
import { evaluateTree, fillDraft } from '@uma/domain/lineage';
import type { Alternative } from '@uma/domain/lineage-search';
import type { PlannerCtx } from './context.ts';
import { CorrectionInfo } from './NodeSections.tsx';
import { planView, type Objective } from './result-model.ts';
import { ResultDetail } from './ResultDetail.tsx';
import { TreeNode } from './TreeNode.tsx';

afterEach(cleanup);

// 더트·장거리가 낮아 기반마 준비 안내에 부족한 별이 나온다
const aptitudes = {
  turf: 7,
  dirt: 1,
  short: 3,
  mile: 6,
  middle: 7,
  long: 3,
  runner: 2,
  leader: 7,
  betweener: 6,
  chaser: 4,
};
const cards = Array.from({ length: 31 }, (_, i) => ({
  id: String(100101 + i * 100),
  characterId: String(1001 + i),
  aptitudes,
  display: { label: `말${i}`, name: `말${i}` },
}));
const card = (id: string) => cards.find((c) => c.id === id);
const draft = fillDraft([], 'middle').map((n) => ({ ...n, cardId: cards[n.index]!.id }));
const evaluation = evaluateTree(draft, {
  card,
  isOwned: () => true,
  race: { surface: 'turf', distance: 2400, pace: '2' },
});
const ctx = {
  inputs: { targets: [], output: 'middle' },
  card,
  isOwned: () => true,
  individual: () => undefined,
  affinity: buildAffinityIndex({ items: [] }),
  evaluation,
  draft,
  editDraft: draft,
  previewing: false,
} as unknown as PlannerCtx;

describe('title 없이 읽히는 설명(D63)', () => {
  it('목표 스킬 칩에 스킬을 주는 칸 번호가 글자로 보인다', () => {
    const alt = {
      slots: [],
      score: { base: 0 },
      objective: null,
      rentalStages: [],
      plan: { nodes: [], registered: [], rentalStages: [] },
    } as unknown as Alternative;
    const objective = {
      coverage: () => [
        { id: '1', name: '가속', value: 5, chance: 0.55, slots: [1, 3] },
        { id: '2', name: '회복', value: 5, chance: 0, slots: [] },
      ],
      scale: { undeliverable: [] },
    } as unknown as Objective;
    const { container } = render(
      <ResultDetail
        ctx={ctx}
        alt={alt}
        view={planView(ctx, objective, alt)}
        objective={objective}
        search={{ scope: null, elapsedMs: 0 }}
      />,
    );
    // 접힌 행에도 몇 개인지 보이고, 누르면 스킬마다 나온다
    fireEvent.click(screen.getByRole('button', { name: '목표 스킬 2개 중 1개' }));
    expect(screen.getByText('가속 55% (#1, #3)')).toBeTruthy();
    expect(screen.getByText('회복 0%')).toBeTruthy();
    expect(container.querySelector('.uma-chip[title]')).toBeNull();
  });

  it('트리 칸의 요약 줄은 앞말만 되풀이하는 title을 달지 않는다', () => {
    const noop = () => undefined;
    const { container } = render(
      <TreeNode
        ctx={ctx}
        index={7}
        isMoving={false}
        moveTo={null}
        drop={null}
        dragProps={{
          onPointerDown: noop,
          onPointerMove: noop,
          onPointerUp: noop,
          onPointerCancel: noop,
        }}
        onMove={noop}
        onMoveHere={noop}
        onOpen={noop}
      />,
    );
    expect(container.querySelectorAll('small')).toHaveLength(2);
    expect(container.querySelector('small[title]')).toBeNull();
  });

  it('칸 상세에 준비 안내 전체가 나온다(부모·조부모 칸에는 없다)', () => {
    const info = (i: number) => <CorrectionInfo ctx={ctx} ev={evaluation.nodes.get(i)!} />;
    const { rerender } = render(info(7));
    expect(screen.getByText(/^준비 안내\(필수 조건 아님\) 더트 \d★, .*장거리 \d★$/)).toBeTruthy();
    rerender(info(3));
    expect(screen.queryByText(/준비 안내/)).toBeNull();
  });
});
