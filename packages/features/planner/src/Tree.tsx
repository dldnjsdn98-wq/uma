import { useEffect, useRef, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { treeAffinity } from '@uma/domain/affinity';
import { APTITUDE_NAMES } from '@uma/domain/grades';
import { asFailure, moveNode, slotPath, type DraftNode } from '@uma/domain/lineage';
import { ASSET_BASE } from '@uma/runtime';
import {
  Badge,
  Button,
  Chip,
  HelpIcon,
  IconButton,
  ImageCard,
  PedigreeLines,
  Switch,
  toast,
  type BadgeTone,
  type PedigreeNode,
} from '@uma/ui';
import { clearTree, history, redo, setDraft, undo } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { m } from './messages.ts';

interface Props {
  ctx: PlannerCtx;
  onOpen: (index: number) => void;
  onImage: () => void;
  onSlots: () => void;
}

const STATUS_TONE: Record<string, BadgeTone> = {
  blocked: 'danger',
  prepare: 'warn',
  incomplete: 'neutral',
  ok: 'ok',
  registered: 'accent',
};

/** 트리 워크스페이스(PLN-06): 혈통서 괄호선으로 7칸(또는 31칸)을 잇는다. 왼쪽 육성 대상, 오른쪽 계승원 */
export function TreeWorkspace({ ctx, onOpen, onImage, onSlots }: Props) {
  const [full, setFull] = useState(false);
  const [moving, setMoving] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const drag = useRef<{ from: number; x: number; y: number; active: boolean } | null>(null);
  const { draft, evaluation, previewing } = ctx;
  const depth = full ? 4 : 2;
  const output = ctx.inputs.output;

  const tryMove = (from: number, to: number, apply: boolean) => {
    try {
      const next = moveNode(ctx.editDraft, from, to, { base: ctx.state.base, output });
      if (apply) {
        void setDraft(next);
        toast.success(m.tree.moved(from, to));
      }
      return null;
    } catch (e) {
      const f = asFailure(e);
      if (apply) toast.error(m.failure(f));
      return f;
    }
  };

  useEffect(() => {
    if (moving === null) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMoving(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moving]);

  // 단축키: Ctrl/⌘+Z 되돌리기, Ctrl/⌘+Shift+Z·Ctrl+Y 다시 실행(입력 칸에서는 무시)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const nodeAtPoint = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest('[data-node]');
    return el ? Number(el.getAttribute('data-node')) : null;
  };

  const handleProps = (i: number) => ({
    onPointerDown: (e: PointerEvent) => {
      if (previewing) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      drag.current = { from: i, x: e.clientX, y: e.clientY, active: false };
    },
    onPointerMove: (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (!d.active && Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 5) d.active = true;
      if (d.active) setDragOver(nodeAtPoint(e.clientX, e.clientY));
    },
    onPointerUp: (e: PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      setDragOver(null);
      if (!d?.active) return;
      const to = nodeAtPoint(e.clientX, e.clientY);
      if (to !== null && to !== d.from) tryMove(d.from, to, true);
    },
    onPointerCancel: () => {
      drag.current = null;
      setDragOver(null);
    },
  });

  const nodeContent = (n: DraftNode | undefined, i: number) => {
    if (evaluation.hidden.has(i)) return <span class="pln-clip">{m.tree.hidden}</span>;
    const card = n?.cardId ? ctx.card(n.cardId) : undefined;
    const ev = evaluation.nodes.get(i);
    const warnings = evaluation.warnings.get(i) ?? [];
    const ind = n?.individualId ? ctx.individual(n.individualId) : undefined;
    const label = m.slotName(i, slotPath(i));
    const isTarget = moving !== null && moving !== i;
    const blocked =
      (isTarget || dragOver === i) && moving !== null ? tryMove(moving, i, false) : null;
    const dropBlocked =
      dragOver === i && drag.current ? tryMove(drag.current.from, i, false) : null;
    return (
      <div class={`pln-node${blocked || dropBlocked ? ' pln-node--blocked' : ''}`} data-node={i}>
        <div class="pln-node__head">
          <span class="pln-clip" title={label}>
            #{i} {label}
          </span>
          {i > 0 && card && !previewing && (
            <IconButton
              icon={moving === i ? 'close' : 'sliders'}
              size="sm"
              variant="ghost"
              label={moving === i ? m.actions.moveCancel : m.actions.move}
              onClick={() => setMoving(moving === i ? null : i)}
              {...handleProps(i)}
            />
          )}
          {isTarget && !blocked && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => (tryMove(moving!, i, true), setMoving(null))}
            >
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
            selected={dragOver === i && !dropBlocked}
            onClick={() => !previewing && onOpen(i)}
          />
          <div class="pln-node__meta">
            <span class="pln-clip" title={card?.display.label}>
              {ind ? ind.name : (card?.display.name ?? m.tree.pick)}
            </span>
            {i > 0 && n?.factor && card && (
              <Chip factor="red" icon={n.factorLocked ? 'check' : undefined}>
                {APTITUDE_NAMES[n.factor.type]} {n.factor.stars}★
              </Chip>
            )}
            {ev && (
              <span class="pln-row">
                <Badge
                  tone={STATUS_TONE[ev.status] ?? 'neutral'}
                  title={warnings.map(m.warning).join(', ')}
                >
                  {m.status[ev.status]}
                </Badge>
                {ev.acquisition !== 'train' && (
                  <Badge tone="neutral">{m.acquisition[ev.acquisition]}</Badge>
                )}
                {n?.badge && <Badge tone="accent">{n.badge}</Badge>}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  const build = (i: number): PedigreeNode => {
    const n = draft.find((x) => x.index === i);
    const d = Math.floor(Math.log2(i + 1));
    const hidden = evaluation.hidden.has(i);
    return {
      id: String(i),
      content: nodeContent(n, i),
      ...(d < depth && !hidden && !draft.find((x) => x.index === i)?.individualId
        ? { parents: [build(i * 2 + 1), build(i * 2 + 2)] }
        : {}),
    };
  };

  const score = treeAffinity((i) => {
    const n = draft.find((x) => x.index === i);
    return n?.cardId ? (ctx.card(n.cardId)?.characterId ?? null) : null;
  }, ctx.affinity);
  const errors = [...evaluation.warnings.entries()].flatMap(([i, ws]) =>
    ws.filter((w) => w.code !== 'shortage').map((w) => `#${i} ${m.warning(w)}`),
  );

  return (
    <section class="pln-section" aria-label={m.tree.label}>
      <div class="pln-row">
        <h2 class="pln-h">{m.tree.label}</h2>
        <Badge tone={score.complete ? 'accent' : 'neutral'}>
          {m.tree.score(score.base, score.complete, score.knownTerms)}
        </Badge>
        <HelpIcon>{m.result.affinityOnly}</HelpIcon>
        {previewing && <Badge tone="warn">{m.search.running}</Badge>}
        <div class="pln-row pln-row--end">
          <IconButton
            icon="chevron-left"
            label={m.actions.undo}
            disabled={!history.canUndo.value || previewing}
            onClick={undo}
          />
          <IconButton
            icon="chevron-right"
            label={m.actions.redo}
            disabled={!history.canRedo.value || previewing}
            onClick={redo}
          />
          <Switch checked={full} onChange={setFull} label={m.actions.full} />
          <Button
            size="sm"
            variant="ghost"
            icon="trash"
            disabled={previewing}
            onClick={() => void clearTree(output)}
          >
            {m.actions.clear}
          </Button>
          <Button size="sm" variant="ghost" icon="archive" onClick={onSlots}>
            {m.actions.slots}
          </Button>
          <Button size="sm" variant="ghost" icon="download" onClick={onImage}>
            {m.actions.image}
          </Button>
        </div>
      </div>
      {moving !== null && <p role="status">{m.tree.moveHint(moving)}</p>}
      {errors.length > 0 && (
        <p role="status" class="pln-row">
          <Badge tone="warn" icon="warning">
            {errors.length}
          </Badge>
          <span>{errors.slice(0, 4).join(', ')}</span>
        </p>
      )}
      <div class="pln-scroll">
        <PedigreeLines root={build(0)} label={m.tree.label} draw={previewing} />
      </div>
    </section>
  );
}
