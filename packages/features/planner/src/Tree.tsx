import { useEffect, useRef, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { treeAffinity, type AffinityBreakdown } from '@uma/domain/affinity';
import {
  asFailure,
  moveNode,
  slotPath,
  type DraftNode,
  type NodeEvaluation,
} from '@uma/domain/lineage';
import type { AptitudeKey } from '@uma/domain/grades';
import type { IconName } from '@uma/schema';
import { ASSET_BASE } from '@uma/runtime';
import {
  Badge,
  Button,
  Chip,
  Collapsible,
  HelpIcon,
  Icon,
  IconButton,
  ImageCard,
  PedigreeLines,
  Switch,
  toast,
  Tooltip,
  type BadgeTone,
  type PedigreeNode,
} from '@uma/ui';
import {
  clearTree,
  hasOriginal,
  history,
  redo,
  resetToOriginal,
  setDraft,
  undo,
} from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { factorText } from './image.ts';
import { AFFINITY_FORMULA_URL, apt, m } from './messages.ts';
import { TreeZoom } from './TreeZoom.tsx';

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
/** 상태 배지 아이콘(#21): 색과 글자에 더해 모양으로도 구분한다 */
const STATUS_ICON: Record<string, IconName> = {
  blocked: 'error',
  prepare: 'warning',
  incomplete: 'info',
  ok: 'check',
  registered: 'success',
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
                  <Badge tone="neutral">{m.acquisition[acquisitionOf(ev, i)]}</Badge>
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
  };

  /** 대여 본체는 '대여', 그 위 조상(빌린 개체에 딸린 계통)은 '대여 계통'(#07) */
  const rentalBodies = new Set(evaluation.rentalStages.map((r) => r.position));
  const acquisitionOf = (ev: NodeEvaluation, i: number) =>
    ev.acquisition === 'rental' && !rentalBodies.has(i) ? 'rental-line' : ev.acquisition;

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
        {previewing && (
          <Badge tone="warn" icon="activity">
            {m.search.running}
          </Badge>
        )}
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
          {hasOriginal() && (
            <Tooltip content={m.tree.resetHelp}>
              <Button
                size="sm"
                variant="ghost"
                icon="chevron-left"
                disabled={previewing}
                onClick={() => void resetToOriginal().then(() => toast.success(m.tree.resetDone))}
              >
                {m.tree.reset}
              </Button>
            </Tooltip>
          )}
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
      <AffinityBasis score={score} ctx={ctx} />
      {moving !== null && <p role="status">{m.tree.moveHint(moving)}</p>}
      {errors.length > 0 && (
        <p role="status" class="pln-row">
          <Badge tone="warn" icon="warning">
            {errors.length}
          </Badge>
          <span>{errors.slice(0, 4).join(', ')}</span>
        </p>
      )}
      <TreeZoom>
        <PedigreeLines root={build(0)} label={m.tree.label} draw={previewing} />
      </TreeZoom>
    </section>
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

/** 상성 7항 근거·산식·출처(PLN-14). 기본 접힘 */
function AffinityBasis({ score, ctx }: { score: AffinityBreakdown; ctx: PlannerCtx }) {
  const source = ctx.data.affinityFile.meta.sources[0];
  return (
    <Collapsible title={m.tree.why}>
      <div class="pln-section">
        <ul class="pln-lines">
          {score.terms.map((t) => (
            <li key={t.slots.join()} class="pln-line">
              <span>{m.tree.term(t.slots)}</span>
              <span class="pln-line__end">
                <strong>{t.points ?? m.tree.termNone}</strong>
              </span>
            </li>
          ))}
        </ul>
        <small>{m.tree.formula}</small>
        <span class="pln-row">
          <a href={AFFINITY_FORMULA_URL} target="_blank" rel="noopener noreferrer">
            {m.tree.formulaLink} <Icon name="external" size={14} />
          </a>
          {source && (
            <a href={source.url} target="_blank" rel="noopener noreferrer">
              {m.tree.sourceLink} ({source.checkedAt}) <Icon name="external" size={14} />
            </a>
          )}
        </span>
      </div>
    </Collapsible>
  );
}
