import { useMemo, useState } from 'preact/hooks';
import { slotPath, type DraftNode } from '@uma/domain/lineage';
import { Button, Checkbox, Drawer, Picker, type PickerOption } from '@uma/ui';
import { editDraft } from './actions.ts';
import { cardOption, cardThumb } from './card-options.tsx';
import type { PlannerCtx } from './context.ts';
import { m } from './messages.ts';
import {
  BranchTools,
  ConditionFields,
  CorrectionInfo,
  IndividualField,
  NoteFields,
  RentalInfo,
} from './NodeSections.tsx';

interface Props {
  ctx: PlannerCtx;
  index: number | null;
  onClose: () => void;
  onRecommend: (index: number) => void;
}

/** 노드 상세·고정 설정(PLN-07·10): 캐릭터, 실제 개체, 위치 조건, 적인자, 시작 보정 표, 메모·배지, 계통 복사·교환 */
export function NodeDrawer({ ctx, index, onClose, onRecommend }: Props) {
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [target, setTarget] = useState('');
  const open = index !== null;
  const i = index ?? 0;
  const node = ctx.editDraft.find((n) => n.index === i);
  const card = node?.cardId ? ctx.card(node.cardId) : undefined;
  const ev = ctx.evaluation.nodes.get(i);

  const options = useMemo<PickerOption[]>(
    () =>
      (index === null ? [] : ctx.cards)
        .filter((c) => !ownedOnly || ctx.isOwned(c.id))
        .map((c) => ({
          ...cardOption(c),
          description: ctx.isOwned(c.id) ? m.owned : m.unowned,
          prefix: cardThumb(c),
        })),
    [index === null, ctx.cards, ownedOnly, ctx.isOwned],
  );
  if (!open || !node) return <Drawer open={false} onClose={onClose} title="" />;

  const patch = (p: Partial<DraftNode>) =>
    void editDraft(ctx.inputs.runner?.id, (draft) =>
      draft.map((n) => (n.index === i ? { ...n, ...p } : n)),
    );
  const pick = (cardId: string) =>
    patch({
      cardId,
      instanceId: `individual-${i}-${Date.now().toString(36)}`,
      individualId: undefined,
    });

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={m.node.title(i, card?.display.label ?? m.slotName(i, slotPath(i)))}
      footer={
        <div class="pln-row">
          <Button icon="star" onClick={() => onRecommend(i)}>
            {m.actions.recommend}
          </Button>
          {node.cardId && (
            <Button
              variant="ghost"
              icon="trash"
              onClick={() =>
                patch({ cardId: '', mode: 'auto', factorLocked: false, individualId: undefined })
              }
            >
              {m.actions.empty}
            </Button>
          )}
        </div>
      }
    >
      <div class="pln-stack">
        <div class="pln-section">
          <Checkbox checked={ownedOnly} onChange={setOwnedOnly} label={m.ownedOnly} />
          <Picker
            options={options}
            value={node.cardId || null}
            onChange={pick}
            label={m.actions.pick}
            mode="popover"
          />
        </div>
        {i > 0 && ctx.individuals.length > 0 && (
          <IndividualField ctx={ctx} node={node} patch={patch} />
        )}
        {i > 0 && <ConditionFields ctx={ctx} node={node} patch={patch} />}
        {ev && <CorrectionInfo ctx={ctx} ev={ev} />}
        <RentalInfo ctx={ctx} index={i} />
        <NoteFields
          key={node.instanceId}
          note={node.note ?? ''}
          badge={node.badge ?? ''}
          onSave={(note, badge) => patch({ note: note || undefined, badge: badge || undefined })}
        />
        <BranchTools ctx={ctx} index={i} target={target} onTarget={setTarget} />
      </div>
    </Drawer>
  );
}
