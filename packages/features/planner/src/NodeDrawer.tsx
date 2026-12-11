import { useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { cardAliases } from '@uma/feature-collection/selectors';
import { treeAffinity } from '@uma/domain/affinity';
import { APTITUDE_KEYS, type AptitudeKey } from '@uma/domain/grades';
import {
  asFailure,
  copyBranch,
  geneReference,
  slotPath,
  swapBranches,
  type DraftNode,
  type PositionMode,
} from '@uma/domain/lineage';
import { ASSET_BASE } from '@uma/runtime';
import {
  Badge,
  Button,
  Checkbox,
  Drawer,
  Field,
  HelpIcon,
  Input,
  Picker,
  Segmented,
  Select,
  toast,
  type PickerOption,
} from '@uma/ui';
import { setDraft } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { apt, grade, m } from './messages.ts';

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
  const output = ctx.inputs.output;

  const options = useMemo<PickerOption[]>(
    () =>
      (index === null ? [] : ctx.cards)
        .filter((c) => !ownedOnly || ctx.isOwned(c.id))
        .map((c) => ({
          value: c.id,
          label: c.display.label,
          keywords: [c.nameJa, c.id, ...cardAliases(c.id)],
          description: ctx.isOwned(c.id) ? m.owned : m.unowned,
          prefix: (
            <img src={assetUrl('cards', c.id, 32, ASSET_BASE)} alt="" width={24} height={24} />
          ),
        })),
    [index === null, ctx.cards, ownedOnly, ctx.isOwned],
  );
  if (!open || !node) return <Drawer open={false} onClose={onClose} title="" />;

  const patch = (p: Partial<DraftNode>) =>
    void setDraft(ctx.editDraft.map((n) => (n.index === i ? { ...n, ...p } : n)));
  const pick = (cardId: string) =>
    patch({
      cardId,
      instanceId: `individual-${i}-${Date.now().toString(36)}`,
      individualId: undefined,
    });
  const individuals = ctx.individuals.filter((x) => !node.cardId || x.cardId === node.cardId);
  const modes: PositionMode[] =
    i === 0 ? ['auto'] : i <= 6 ? ['auto', 'exact', 'branch', 'include'] : ['auto', 'exact'];
  const local = treeAffinity(
    (j) => {
      const n = ctx.editDraft.find((x) => x.index === j);
      return n?.cardId ? (ctx.card(n.cardId)?.characterId ?? null) : null;
    },
    ctx.affinity,
    i,
  );
  const edit = (fn: () => readonly DraftNode[]) => {
    try {
      void setDraft(fn());
    } catch (e) {
      toast.error(m.failure(asFailure(e)));
    }
  };
  const targets = Array.from({ length: 31 }, (_, k) => k)
    .filter((k) => k !== i)
    .map((k) => ({ value: String(k), label: `#${k} ${m.slotName(k, slotPath(k))}` }));
  const t = Number(target || targets[0]!.value);
  const token = () => Date.now().toString(36);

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
                  ...individuals.map((x) => ({ value: x.id, label: x.name })),
                ]}
              />
            )}
          </Field>
        )}
        {i > 0 && (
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
              onChange={(v) =>
                patch({ factor: { type: node.factor?.type ?? output, stars: Number(v) } })
              }
              items={['1', '2', '3'].map((v) => ({ value: v, label: `${v}★` }))}
            />
            <Checkbox
              checked={node.factorLocked}
              onChange={(v) => patch({ factorLocked: v })}
              label={m.node.lock}
            />
          </div>
        )}
        {ev && (
          <div class="pln-section">
            <div class="pln-row">
              <h3 class="pln-h">{m.node.table}</h3>
              <Badge tone="neutral">{m.node.local(local.base, local.complete)}</Badge>
              <HelpIcon>{m.node.geneHelp}</HelpIcon>
            </div>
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
                      <td>
                        {x.target !== undefined ? (x.needed === null ? '—' : `${x.needed}★`) : ''}
                      </td>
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
            {(ctx.evaluation.warnings.get(i) ?? []).map((w, k) => (
              <Badge key={k} tone={w.code === 'shortage' ? 'warn' : 'danger'} icon="warning">
                {m.warning(w)}
              </Badge>
            ))}
          </div>
        )}
        <RentalInfo ctx={ctx} index={i} />
        <NoteFields
          key={node.instanceId}
          note={node.note ?? ''}
          badge={node.badge ?? ''}
          onSave={(note, badge) => patch({ note: note || undefined, badge: badge || undefined })}
        />
        <div class="pln-row">
          <Field label={m.node.target}>
            {(id) => <Select id={id} value={String(t)} onChange={setTarget} options={targets} />}
          </Field>
          <Button
            size="sm"
            onClick={() =>
              edit(() => copyBranch(ctx.editDraft, i, t, { single: true, token: token(), output }))
            }
          >
            {m.actions.copyOne}
          </Button>
          <Button
            size="sm"
            onClick={() => edit(() => copyBranch(ctx.editDraft, i, t, { token: token(), output }))}
          >
            {m.actions.copyBranch}
          </Button>
          <Button
            size="sm"
            onClick={() =>
              edit(() => swapBranches(ctx.editDraft, i, t, { token: token(), output }))
            }
          >
            {m.actions.swap}
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

/** 메모·배지: 입력 중에는 화면 값만 바꾸고 칸을 벗어날 때 한 번 저장한다(되돌리기 한 칸) */
function NoteFields({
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
function RentalInfo({ ctx, index }: { ctx: PlannerCtx; index: number }) {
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
