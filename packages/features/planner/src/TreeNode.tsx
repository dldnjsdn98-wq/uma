import { assetUrl } from '@uma/assets';
import type { AptitudeKey } from '@uma/domain/grades';
import { slotPath, type NodeEvaluation } from '@uma/domain/lineage';
import { ASSET_BASE } from '@uma/runtime';
import type { IconName } from '@uma/schema';
import { Badge, Button, Chip, IconButton, ImageCard, type BadgeTone } from '@uma/ui';
import type { PlannerCtx } from './context.ts';
import { factorText } from './image.ts';
import { apt, m } from './messages.ts';
import type { DragHandleProps } from './use-node-drag.ts';

const STATUS_TONE: Record<string, BadgeTone> = {
  blocked: 'danger',
  prepare: 'warn',
  incomplete: 'neutral',
  ok: 'ok',
  registered: 'accent',
};
/** 상태 배지 아이콘(#21): 색과 글자에 더해 모양으로도 구분한다 */
const STATUS_ICON: Record<string, IconName> = {
  blocked: 'error',
  prepare: 'warning',
  incomplete: 'info',
  ok: 'check',
  registered: 'success',
};

interface Props {
  ctx: PlannerCtx;
  index: number;
  /** 이 칸을 옮기는 중 */
  isMoving: boolean;
  /** 옮기는 중인 칸을 여기에 놓을 수 있는지(옮기는 중이 아니면 null) */
  moveTo: 'allowed' | 'blocked' | null;
  /** 끌어온 칸을 여기에 놓을 수 있는지(위에 없으면 null) */
  drop: 'allowed' | 'blocked' | null;
  dragProps: DragHandleProps;
  /** 이동 시작·취소 */
  onMove: () => void;
  onMoveHere: () => void;
  onOpen: (index: number) => void;
}

/** 트리의 칸 하나(PLN-06): 의상, 적인자, 상태, 시작 보정 요약 */
export function TreeNode({
  ctx,
  index: i,
  isMoving,
  moveTo,
  drop,
  dragProps,
  onMove,
  onMoveHere,
  onOpen,
}: Props) {
  const { draft, evaluation, previewing } = ctx;
  if (evaluation.hidden.has(i)) return <span class="pln-clip">{m.tree.hidden}</span>;
  const n = draft.find((x) => x.index === i);
  const card = n?.cardId ? ctx.card(n.cardId) : undefined;
  const ev = evaluation.nodes.get(i);
  const warnings = evaluation.warnings.get(i) ?? [];
  const ind = n?.individualId ? ctx.individual(n.individualId) : undefined;
  const label = m.slotName(i, slotPath(i));
  // 대여 본체는 '대여', 그 위 조상(빌린 개체에 딸린 계통)은 '대여 계통'(#07)
  const inRentalLine =
    ev?.acquisition === 'rental' && !evaluation.rentalStages.some((r) => r.position === i);
  const acquisition = inRentalLine ? 'rental-line' : ev?.acquisition;
  return (
    <div
      class={`pln-node${drop === 'blocked' || moveTo === 'blocked' ? ' pln-node--blocked' : ''}`}
      data-node={i}
    >
      <div class="pln-node__head">
        <span class="pln-clip" title={label}>
          #{i} {label}
        </span>
        {i > 0 && card && !previewing && (
          <IconButton
            icon={isMoving ? 'close' : 'sliders'}
            size="sm"
            variant="ghost"
            label={isMoving ? m.actions.moveCancel : m.actions.move}
            onClick={onMove}
            {...dragProps}
          />
        )}
        {moveTo === 'allowed' && (
          <Button size="sm" variant="secondary" onClick={onMoveHere}>
            {m.actions.moveHere}
          </Button>
        )}
      </div>
      <div class="pln-node__body">
        <ImageCard
          src={card ? assetUrl('cards', card.id, 48, ASSET_BASE) : undefined}
          alt={card?.display.label ?? m.tree.pick}
          size={48}
          owned={!card || ctx.isOwned(card.id) || !!ind}
          selected={drop === 'allowed'}
          onClick={() => !previewing && onOpen(i)}
        />
        <div class="pln-node__meta">
          <span class="pln-clip" title={card?.display.label}>
            {ind ? ind.name : (card?.display.name ?? m.tree.pick)}
          </span>
          {i > 0 && n?.factor && card && (
            <Chip factor="red" icon={n.factorLocked ? 'check' : undefined}>
              {factorText(n)}
            </Chip>
          )}
          {ev && (
            <span class="pln-row">
              <Badge
                tone={STATUS_TONE[ev.status] ?? 'neutral'}
                icon={STATUS_ICON[ev.status]}
                title={warnings.map(m.warning).join(', ')}
              >
                {m.status[ev.status]}
              </Badge>
              {ev.acquisition !== 'train' && (
                <Badge tone="neutral">{m.acquisition[acquisition!]}</Badge>
              )}
              {n?.badge && <Badge tone="accent">{n.badge}</Badge>}
            </span>
          )}
          {ev && ev.status !== 'registered' && (
            <small class="pln-clip" title={m.node.correction}>
              {correctionSummary(ev)}
            </small>
          )}
          {ev?.preparation && (
            <small class="pln-clip" title={m.node.seedAdvice}>
              {adviceSummary(ev.preparation)}
            </small>
          )}
        </div>
      </div>
    </div>
  );
}

/** 시작 보정 요약(PLN-07): 목표가 있는 종류 중 보정이 필요한 것 "더트 7/3/4★", 도달 불가, 없으면 "추가 보정 0★" */
export function correctionSummary(ev: NodeEvaluation): string {
  const parts = (
    Object.entries(ev.metrics) as [AptitudeKey, NodeEvaluation['metrics'][AptitudeKey]][]
  )
    .filter(([, x]) => x.target !== undefined && x.needed !== 0)
    .map(([k, x]) =>
      x.needed === null
        ? `${apt(k)} ${m.node.unreachable}`
        : `${apt(k)} ${x.needed}/${x.applied}/${x.shortage ?? 0}★`,
    );
  return parts.length ? `${m.node.correction} ${parts.join(', ')}` : m.node.correctionNone;
}

/** 깊이 3 이상 준비 안내(필수 조건 아님): 클래식 기준 대비 부족한 것만 */
export function adviceSummary(prep: NonNullable<NodeEvaluation['preparation']>): string {
  const short = (Object.entries(prep) as [AptitudeKey, NonNullable<(typeof prep)[AptitudeKey]>][])
    .filter(([, v]) => v.needed === null || (v.shortage ?? 0) > 0)
    .map(([k, v]) =>
      v.needed === null ? `${apt(k)} ${m.node.unreachable}` : `${apt(k)} ${v.shortage}★`,
    );
  return `${m.node.seedAdvice} ${short.length ? short.join(', ') : '0★'}`;
}
