import { useRef } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { DeckRow } from '@uma/domain/deck';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, Chip, ImageCard, PedigreeLines, type PedigreeNode } from '@uma/ui';
import { skillName, supportLabel } from './labels.ts';
import { m } from './messages.ts';
import { isUnsetInDeck, type Design, type DesignContext } from './model.ts';

/** 칩에 보일 얻는 스킬 수(나머지는 "+n") */
const CHIPS = 4;

/** 값이 바뀐 렌더에서만 true(처음 그릴 때는 false) */
function useChanged(value: string): boolean {
  const last = useRef('');
  const changed = last.current !== '' && last.current !== value;
  last.current = value;
  return changed;
}

/** 덱 카드가 주는 목표 스킬 칩 */
function gainNodes(data: DesignContext['data'], row: DeckRow): PedigreeNode[] {
  if (!row.gains.length) return [{ id: `${row.cardId}-none`, content: m.slot.none }];
  const nodes: PedigreeNode[] = row.gains.slice(0, CHIPS).map((g) => ({
    id: `${row.cardId}-${g.skillId}`,
    content: (
      <Chip factor="white" title={m.drawer.route[g.route]} icon={g.must ? 'star' : undefined}>
        {skillName(data, g.skillId)}
      </Chip>
    ),
  }));
  const more = row.gains.length - CHIPS;
  return more > 0 ? [...nodes, { id: `${row.cardId}-more`, content: `+${more}` }] : nodes;
}

/** 추천 덱: 인자작 대상 ← 카드 6칸 ← 얻는 목표 스킬 */
export function DeckTree({
  ctx,
  design,
  selected,
  onPick,
  onPickTrainee,
}: {
  ctx: DesignContext;
  design: Design;
  /** 상세가 열린 카드 */
  selected: string | null;
  onPick: (cardId: string) => void;
  onPickTrainee: () => void;
}) {
  const { data, state } = ctx;
  // 결과가 바뀔 때만 선이 그려지는 장면을 한 번 보여 준다
  const draw = useChanged(design.slots.map((s) => s?.cardId ?? '').join());

  const slotNode = (row: DeckRow | null, i: number): PedigreeNode => {
    if (!row) return { id: `empty-${i}`, content: `${m.slot.label(i)} ${m.slot.empty}` };
    const support = data.catalog.support(row.cardId);
    return {
      id: row.cardId,
      content: (
        <div class="deck-slot">
          <ImageCard
            src={assetUrl('supports', row.cardId, 72, ASSET_BASE)}
            alt={supportLabel(data, row.cardId)}
            title={support?.display.name}
            subtitle={support ? m.types[support.type] : undefined}
            size={72}
            ratio={0.75}
            owned={row.owned || row.rental}
            limitBreak={isUnsetInDeck(ctx, row) ? null : row.step}
            selected={selected === row.cardId}
            onClick={() => onPick(row.cardId)}
            overlay={
              <span class="deck-slot__badges">
                {row.rental && <Badge tone="accent">{m.slot.rental}</Badge>}
                {state.locked.includes(row.cardId) && <Badge icon="check">{m.slot.locked}</Badge>}
              </span>
            }
          />
        </div>
      ),
      parents: gainNodes(data, row),
    };
  };

  const root: PedigreeNode = {
    id: 'trainee',
    content: design.trainee ? (
      <ImageCard
        src={assetUrl('cards', design.trainee.id, 72, ASSET_BASE)}
        alt={design.trainee.display.label}
        title={design.trainee.display.name}
        size={72}
      />
    ) : (
      // 대상이 없어도 목표 기준으로 설계한다. 고르면 그 본체 스킬을 빼고 다시 계산한다
      <Button size="sm" onClick={onPickTrainee}>
        {m.trainee.pick}
      </Button>
    ),
    parents: design.slots.map(slotNode),
  };

  return (
    <div class="deck-scroll">
      <PedigreeLines root={root} draw={draw} label={m.tree.title} />
    </div>
  );
}
