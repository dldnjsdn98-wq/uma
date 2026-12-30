import { useEffect, useState } from 'preact/hooks';
import { treeAffinity, type AffinityBreakdown } from '@uma/domain/affinity';
import type { AptitudeKey } from '@uma/domain/grades';
import { asFailure, depthOf, moveNode, nodeAt, parentsOf } from '@uma/domain/lineage';
import {
  ActionRow,
  Badge,
  Button,
  Collapsible,
  HelpIcon,
  Icon,
  IconButton,
  LinkList,
  PedigreeLines,
  Segmented,
  Switch,
  toast,
  Tooltip,
  type PedigreeNode,
} from '@uma/ui';
import {
  clearTree,
  hasOriginal,
  history,
  redo,
  resetToOriginal,
  editDraft,
  undo,
} from './actions.ts';
import { characterAt, type PlannerCtx } from './context.ts';
import { LineageList } from './LineageList.tsx';
import { AFFINITY_FORMULA_URL, m } from './messages.ts';
import { TreeNode } from './TreeNode.tsx';
import { TreeZoom } from './TreeZoom.tsx';
import { useNodeDrag } from './use-node-drag.ts';
import { usePhone } from './use-phone.ts';

interface Props {
  ctx: PlannerCtx;
  onOpen: (index: number) => void;
  onImage: () => void;
  onSlots: () => void;
}

/**
 * 트리 워크스페이스(PLN-06): 혈통서 괄호선으로 7칸(또는 31칸)을 잇는다. 왼쪽 육성 대상, 오른쪽 계승원.
 * 폰에서는 부모별 세로 목록이 기본이고, 트리로 바꿔 볼 수 있다
 */
export function TreeWorkspace({ ctx, onOpen, onImage, onSlots }: Props) {
  const [full, setFull] = useState(false);
  const phone = usePhone();
  const [phoneView, setPhoneView] = useState<'list' | 'tree'>('list');
  const [moving, setMoving] = useState<number | null>(null);
  const { draft, evaluation, previewing } = ctx;
  const output = ctx.inputs.output;

  const move = async (from: number, to: number) => {
    try {
      const saved = await editDraft(ctx.inputs.runner?.id, (d, { base }) =>
        moveNode(d, from, to, { base, output }),
      );
      if (saved) toast.success(m.tree.moved(from, to));
    } catch (e) {
      toast.error(m.failure(asFailure(e)));
    }
  };
  /** 옮기는 칸(from)을 to에 놓을 수 있는지 */
  const droppable = (from: number | null, to: number) => {
    if (from === null) return null;
    try {
      moveNode(ctx.editDraft, from, to, { base: ctx.state.base, output });
      return 'allowed';
    } catch {
      return 'blocked';
    }
  };
  const drag = useNodeDrag(previewing, (from, to) => void move(from, to));

  useEffect(() => {
    if (moving === null) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMoving(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moving]);

  useHistoryKeys();

  const depth = full ? 4 : 2;
  /** 실제 개체라 윗세대를 그리지 않는 칸 */
  const ended = (i: number) => evaluation.hidden.has(i) || !!nodeAt(draft, i)?.individualId;
  const node = (i: number) => (
    <TreeNode
      ctx={ctx}
      index={i}
      isMoving={moving === i}
      moveTo={moving === i ? null : droppable(moving, i)}
      drop={drag.over === i ? droppable(drag.from(), i) : null}
      dragProps={drag.handleProps(i)}
      onMove={() => setMoving(moving === i ? null : i)}
      onMoveHere={() => (void move(moving!, i), setMoving(null))}
      onOpen={onOpen}
    />
  );
  const build = (i: number): PedigreeNode => ({
    id: String(i),
    content: node(i),
    ...(depthOf(i) < depth && !ended(i) ? { parents: parentsOf(i).map(build) } : {}),
  });

  const slots = ctx.state.slots.length;
  const score = treeAffinity(characterAt(ctx, draft), ctx.affinity);
  const errors = [...evaluation.warnings.entries()].flatMap(([i, ws]) =>
    ws.filter((w) => w.code !== 'shortage').map((w) => `#${i} ${m.warning(w)}`),
  );

  return (
    <section class="pln-section" aria-label={m.tree.label}>
      <div class="pln-row">
        <h2 class="pln-h uma-heading">{m.tree.label}</h2>
        <Badge tone={score.complete ? 'accent' : 'neutral'}>
          {m.tree.score(score.base, score.complete, score.knownTerms)}
        </Badge>
        <HelpIcon>{m.result.affinityOnly}</HelpIcon>
        {previewing && (
          <Badge tone="warn" icon="activity">
            {m.search.running}
          </Badge>
        )}
        <TreeToolbar full={full} onFull={setFull} disabled={previewing} />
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
      {phone && (
        <Segmented
          block
          label={m.tree.view}
          value={phoneView}
          onChange={setPhoneView}
          items={(['list', 'tree'] as const).map((v) => ({ value: v, label: m.tree.views[v] }))}
        />
      )}
      {phone && phoneView === 'list' ? (
        <LineageList depth={depth} ended={ended} node={node} />
      ) : (
        <TreeZoom>
          <PedigreeLines root={build(0)} label={m.tree.label} draw={previewing} />
        </TreeZoom>
      )}
      <TreeReset disabled={previewing} output={output} />
      <div class="pln-tools">
        <div>
          <AffinityBasis score={score} ctx={ctx} />
          <LinkList label={m.tree.tools} plain>
            <ActionRow onClick={onSlots} meta={slots ? m.count(slots) : undefined}>
              {m.slots.title}
            </ActionRow>
            <ActionRow onClick={onImage}>{m.image.title}</ActionRow>
          </LinkList>
        </div>
      </div>
    </section>
  );
}

/** 단축키: Ctrl/⌘+Z 되돌리기, Ctrl/⌘+Shift+Z·Ctrl+Y 다시 실행(입력 칸에서는 무시) */
function useHistoryKeys() {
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
}

/** 트리 도구: 되돌리기·다시 실행, 윗세대 보기 */
function TreeToolbar({
  full,
  onFull,
  disabled,
}: {
  full: boolean;
  onFull: (full: boolean) => void;
  /** 탐색 결과를 미리 보는 동안은 고칠 수 없다 */
  disabled: boolean;
}) {
  return (
    <div class="pln-row pln-row--end">
      <Switch checked={full} onChange={onFull} label={m.actions.full} />
      <IconButton
        icon="chevron-left"
        label={m.actions.undo}
        disabled={!history.canUndo.value || disabled}
        onClick={undo}
      />
      <IconButton
        icon="chevron-right"
        label={m.actions.redo}
        disabled={!history.canRedo.value || disabled}
        onClick={redo}
      />
    </div>
  );
}

/** 트리를 한꺼번에 바꾸는 버튼: 처음으로, 비우기. 둘 다 되돌리기로 다시 온다 */
function TreeReset({ disabled, output }: { disabled: boolean; output: AptitudeKey }) {
  return (
    <div class="pln-row">
      {hasOriginal() && (
        <Tooltip content={m.tree.resetHelp}>
          <Button
            size="sm"
            variant="ghost"
            icon="chevron-left"
            disabled={disabled}
            onClick={() =>
              void resetToOriginal().then((ok) => ok && toast.success(m.tree.resetDone))
            }
          >
            {m.tree.reset}
          </Button>
        </Tooltip>
      )}
      <Button
        size="sm"
        variant="ghost"
        icon="trash"
        disabled={disabled}
        onClick={() => void clearTree(output)}
      >
        {m.actions.clear}
      </Button>
    </div>
  );
}

/** 상성 7항 근거·산식·출처(PLN-14). 기본 접힘 */
function AffinityBasis({ score, ctx }: { score: AffinityBreakdown; ctx: PlannerCtx }) {
  const source = ctx.data.affinityFile.meta.sources[0];
  return (
    <Collapsible look="row" plain title={m.tree.why}>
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
