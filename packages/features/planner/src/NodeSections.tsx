/** 노드 상세의 구획: 실제 개체, 위치 조건·적인자, 시작 보정 표, 계통 복사·교환, 대여, 메모 */
import { useState } from 'preact/hooks';
import { treeAffinity } from '@uma/domain/affinity';
import { APTITUDE_KEYS, type AptitudeKey } from '@uma/domain/grades';
import {
  asFailure,
  copyBranch,
  geneReference,
  slotPath,
  swapBranches,
  type Draft,
  type DraftNode,
  type NodeEvaluation,
  type PositionMode,
} from '@uma/domain/lineage';
import { Badge, Button, Checkbox, Field, HelpIcon, Input, Segmented, Select, toast } from '@uma/ui';
import { editDraft, setSettings } from './actions.ts';
import { characterAt, type PlannerCtx } from './context.ts';
import { apt, grade, m } from './messages.ts';
import { adviceSummary } from './TreeNode.tsx';

interface NodeFieldsProps {
  ctx: PlannerCtx;
  node: DraftNode;
  patch: (p: Partial<DraftNode>) => void;
}

/** 이 칸에 둘 실제 개체(인자 평가). 거르기는 자동 설계의 조건과 같은 설정이고, 지금 둔 개체는 걸러도 남는다 */
export function IndividualField({ ctx, node, patch }: NodeFieldsProps) {
  const shown = new Set(ctx.candidates.map((x) => x.id)).add(node.individualId ?? '');
  const individuals = ctx.individuals.filter(
    (x) => shown.has(x.id) && (!node.cardId || x.cardId === node.cardId),
  );
  return (
    <div class="pln-section">
      <Field label={m.node.individual}>
        {(id) => (
          <Select
            id={id}
            value={node.individualId ?? ''}
            onChange={(v) => {
              const ind = ctx.individual(v);
              patch(
                ind
                  ? { individualId: ind.id, cardId: ind.cardId, factor: ind.own ?? node.factor }
                  : { individualId: undefined },
              );
            }}
            options={[
              { value: '', label: m.node.individualNone },
              ...individuals.map((x) => ({
                value: x.id,
                label: ctx.isInheritOnly(x.id) ? m.node.individualMarked(x.name) : x.name,
              })),
            ]}
          />
        )}
      </Field>
      <Checkbox
        checked={!!ctx.state.settings.inheritOnlyOnly}
        onChange={(v) => void setSettings({ inheritOnlyOnly: v })}
        label={m.advanced.inheritOnly}
      />
    </div>
  );
}

/** 위치 조건과 남길 적인자 */
export function ConditionFields({ ctx, node, patch }: NodeFieldsProps) {
  const modes: PositionMode[] =
    node.index <= 6 ? ['auto', 'exact', 'branch', 'include'] : ['auto', 'exact'];
  const { output } = ctx.inputs;
  return (
    <div class="pln-row">
      <Field label={m.node.mode} help={m.modeHelp}>
        {(id) => (
          <Select
            id={id}
            value={node.mode}
            disabled={!node.cardId}
            onChange={(v) => patch({ mode: v })}
            options={modes.map((v) => ({ value: v, label: m.modes[v] }))}
          />
        )}
      </Field>
      <Field label={m.node.factor}>
        {(id) => (
          <Select
            id={id}
            value={node.factor?.type ?? output}
            onChange={(v) =>
              patch({ factor: { type: v as AptitudeKey, stars: node.factor?.stars ?? 3 } })
            }
            options={APTITUDE_KEYS.map((k) => ({ value: k, label: apt(k) }))}
          />
        )}
      </Field>
      <Segmented
        label={m.node.stars}
        value={String(node.factor?.stars ?? 3)}
        onChange={(v) => patch({ factor: { type: node.factor?.type ?? output, stars: Number(v) } })}
        items={['1', '2', '3'].map((v) => ({ value: v, label: `${v}★` }))}
      />
      <Checkbox
        checked={node.factorLocked}
        onChange={(v) => patch({ factorLocked: v })}
        label={m.node.lock}
      />
    </div>
  );
}

/** 시작 보정(PLN-07)과 이 칸의 경고 */
export function CorrectionInfo({ ctx, ev }: { ctx: PlannerCtx; ev: NodeEvaluation }) {
  const local = treeAffinity(characterAt(ctx, ctx.editDraft), ctx.affinity, ev.index);
  return (
    <div class="pln-section">
      <div class="pln-row">
        <h3 class="pln-h">{m.node.table}</h3>
        <Badge tone="neutral">{m.node.local(local.base, local.complete)}</Badge>
        <HelpIcon>{m.node.geneHelp}</HelpIcon>
      </div>
      <CorrectionTable ev={ev} />
      {ev.preparation && <small>{adviceSummary(ev.preparation)}</small>}
      {(ctx.evaluation.warnings.get(ev.index) ?? []).map((w, k) => (
        <Badge key={k} tone={w.code === 'shortage' ? 'warn' : 'danger'} icon="warning">
          {m.warning(w)}
        </Badge>
      ))}
    </div>
  );
}

function CorrectionTable({ ev }: { ev: NodeEvaluation }) {
  return (
    <table class="pln-table">
      <thead>
        <tr>
          {Object.values(m.node.cols).map((c) => (
            <th key={c} scope="col">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {APTITUDE_KEYS.filter(
          (k) => ev.metrics[k].target !== undefined || ev.metrics[k].applied > 0,
        ).map((k) => {
          const x = ev.metrics[k];
          const gene = geneReference(x.applied);
          return (
            <tr key={k}>
              <td>{apt(k)}</td>
              <td>{grade(x.native)}</td>
              <td>{grade(x.start)}</td>
              <td>{x.target !== undefined ? (x.needed === null ? '—' : `${x.needed}★`) : ''}</td>
              <td>{x.applied}★</td>
              <td>
                {x.shortage
                  ? `${x.shortage}★`
                  : x.needed === null && x.target !== undefined
                    ? m.recommend.impossible
                    : ''}
              </td>
              <td>{gene !== null ? `${gene}%` : ''}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** 이 칸(또는 계통)을 다른 칸으로 복사·교환(PLN-09) */
export function BranchTools({
  ctx,
  index: i,
  target,
  onTarget,
}: {
  ctx: PlannerCtx;
  index: number;
  /** 고른 대상 칸. 아직 안 골랐으면 '' */
  target: string;
  onTarget: (target: string) => void;
}) {
  const { output } = ctx.inputs;
  const targets = Array.from({ length: 31 }, (_, k) => k)
    .filter((k) => k !== i)
    .map((k) => ({ value: String(k), label: `#${k} ${m.slotName(k, slotPath(k))}` }));
  const t = Number(target || targets[0]!.value);
  const edit = (fn: (draft: Draft, opts: { token: string; output: AptitudeKey }) => Draft) => {
    const token = Date.now().toString(36);
    try {
      void editDraft(ctx.inputs.runner?.id, (draft) => fn(draft, { token, output }));
    } catch (e) {
      toast.error(m.failure(asFailure(e)));
    }
  };
  return (
    <div class="pln-row">
      <Field label={m.node.target}>
        {(id) => <Select id={id} value={String(t)} onChange={onTarget} options={targets} />}
      </Field>
      <Button
        size="sm"
        onClick={() => edit((d, opts) => copyBranch(d, i, t, { single: true, ...opts }))}
      >
        {m.actions.copyOne}
      </Button>
      <Button size="sm" onClick={() => edit((d, opts) => copyBranch(d, i, t, opts))}>
        {m.actions.copyBranch}
      </Button>
      <Button size="sm" onClick={() => edit((d, opts) => swapBranches(d, i, t, opts))}>
        {m.actions.swap}
      </Button>
    </div>
  );
}

/** 메모·배지: 입력 중에는 화면 값만 바꾸고 칸을 벗어날 때 한 번 저장한다(되돌리기 한 칸) */
export function NoteFields({
  note,
  badge,
  onSave,
}: {
  note: string;
  badge: string;
  onSave: (note: string, badge: string) => void;
}) {
  const [n, setN] = useState(note);
  const [b, setB] = useState(badge);
  const flush = () => (n !== note || b !== badge) && onSave(n, b);
  return (
    <div class="pln-row">
      <Field label={m.node.memo}>
        {(id) => <Input id={id} value={n} maxLength={2000} onChange={setN} onBlur={flush} />}
      </Field>
      <Field label={m.node.badge}>
        {(id) => <Input id={id} value={b} maxLength={40} onChange={setB} onBlur={flush} />}
      </Field>
    </div>
  );
}

/** 이 육성의 대여와 등록 대여 원본(PLN-10) */
export function RentalInfo({ ctx, index }: { ctx: PlannerCtx; index: number }) {
  const label = (cardId: string | undefined) =>
    (cardId && ctx.card(cardId)?.display.label) || cardId || '';
  const stages = ctx.evaluation.rentalStages.filter((r) => r.trainingIndex === index);
  const at = (i: number) => ctx.editDraft.find((n) => n.index === i)?.cardId;
  const lock = ctx.state.base?.rentalLocks[String(index)];
  return (
    <dl class="pln-dl">
      <dt>{m.node.rentals}</dt>
      <dd>
        {stages.length
          ? stages.map((r) => `#${r.position} ${label(at(r.position))}`).join(', ')
          : m.node.rentalsNone}
      </dd>
      {lock && (
        <>
          <dt class="pln-row">
            {m.node.rentalSource}
            <HelpIcon>{m.node.rentalSourceHelp}</HelpIcon>
          </dt>
          <dd>
            {label(lock.cardId)}
            {lock.factor ? `, ${apt(lock.factor.type)} ${lock.factor.stars}★` : ''}
          </dd>
        </>
      )}
    </dl>
  );
}
