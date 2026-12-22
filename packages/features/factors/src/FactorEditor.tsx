import { useEffect, useMemo, useState } from 'preact/hooks';
import { navigate, persisted } from '@uma/runtime';
import { FACTOR_LIMITS, type FactorIndividual } from '@uma/schema/factors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { FACTOR_STATUS_LABELS, describeReason } from '@uma/domain/factors';
import { Badge, Button, Dialog, EmptyState, Input, Skeleton, toast } from '@uma/ui';
import {
  clearDraft,
  newIndividual,
  removeIndividual,
  saveDraft,
  saveIndividual,
} from './actions.ts';
import { ChipEditDialog } from './ChipEditDialog.tsx';
import { useEditorState } from './editor-state.ts';
import { normalizeForSave } from './editor.ts';
import { FactorsPanel } from './FactorsPanel.tsx';
import { m } from './messages.ts';
import { scoreIndividual } from './model.ts';
import { PhotoPanel } from './PhotoPanel.tsx';
import { attachComposite } from './receipts.ts';
import { ScorePanel } from './ScorePanel.tsx';
import { catalog, deps, guideStatsFor } from './state.ts';
import { prefsStore } from './store.ts';
import { usePhotos } from './use-photos.ts';
import { useRecognize } from './use-recognize.ts';
import { STATUS_ICON, STATUS_TONE } from './view.tsx';

const prefs = persisted(prefsStore);

type Loaded =
  | { kind: 'ready'; ind: FactorIndividual; isNew: boolean }
  | { kind: 'loading' }
  | { kind: 'missing' };

async function load(target: string): Promise<Loaded> {
  const d = deps();
  if (target === 'new') return { kind: 'ready', ind: newIndividual(d), isNew: true };
  if (target === 'draft') {
    const draft = (await d.draft.get()).individual;
    if (!draft) return { kind: 'missing' };
    return { kind: 'ready', ind: draft, isNew: !(await d.individuals.get(draft.id)) };
  }
  const ind = await d.individuals.get(target);
  return ind ? { kind: 'ready', ind, isNew: false } : { kind: 'missing' };
}

export function FactorEditor({
  target,
  receiptComposite,
}: {
  target: string;
  receiptComposite?: string | null;
}) {
  const [state, setState] = useState<Loaded>({ kind: 'loading' });
  useEffect(() => {
    let live = true;
    const ready =
      target === 'draft' && receiptComposite
        ? attachComposite(receiptComposite)
            .catch(() => undefined)
            .then(() => navigate('/factors/draft', { replace: true }))
        : Promise.resolve();
    void ready.then(() => load(target)).then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, [target]);
  if (state.kind === 'loading') return <Skeleton lines={6} />;
  if (state.kind === 'missing')
    return (
      <EmptyState
        icon="warning"
        title={m.editor.notFound}
        action={<Button onClick={() => navigate('/factors')}>{m.editor.back}</Button>}
      />
    );
  return <Editor initial={state.ind} isNew={state.isNew} fromDraft={target === 'draft'} />;
}

function Editor({
  initial,
  isNew,
  fromDraft,
}: {
  initial: FactorIndividual;
  isNew: boolean;
  fromDraft: boolean;
}) {
  const editor = useEditorState(initial, fromDraft);
  const { ind, dirty, setInd, setDirty, change } = editor;
  const recognition = useRecognize(editor);
  const photos = usePhotos(editor, {
    takePasted: isNew && !fromDraft,
    isRecognizing: recognition.isRecognizing,
  });
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const cat = catalog.value;
  const profile = activeGoalProfile.value;

  // 공략은 늦게 읽힐 수 있어 렌더에서 읽는다(시그널 구독 → 읽히면 다시 계산)
  const guideStats = guideStatsFor(profile);
  const scored = useMemo(
    () => (cat ? scoreIndividual(ind, cat, profile, prefs.value.value.criteria, guideStats) : null),
    [ind, cat, profile, prefs.value.value.criteria, guideStats],
  );

  const save = async () => {
    try {
      const saved = await saveIndividual(deps(), normalizeForSave(ind, cat));
      if (fromDraft) await clearDraft(deps());
      setInd(saved);
      setDirty(false);
      toast.success(m.editor.saved);
      if (isNew) navigate(`/factors/${saved.id}`, { replace: true });
    } catch {
      toast.error(m.editor.saveFailed);
    }
  };
  const keepDraft = async () => {
    try {
      await saveDraft(deps(), ind);
      setDirty(false);
      toast.success(m.editor.draftSaved);
    } catch {
      toast.error(m.editor.saveFailed);
    }
  };
  const remove = async () => {
    setConfirmRemove(false);
    if (!isNew) await removeIndividual(deps(), ind.id);
    if (fromDraft) await clearDraft(deps());
    toast.success(m.editor.removed);
    navigate('/factors');
  };
  const back = () => {
    if (dirty && !window.confirm(m.editor.leaveConfirm)) return;
    navigate('/factors');
  };

  const ev = scored?.evaluation;
  const editRow =
    ev?.rows.find((r) => r.id === editing) ?? ind.factors.find((f) => f.id === editing);
  const locked = recognition.busy != null;

  return (
    <div class="factors-page">
      <div class="factors-row factors-row--spread">
        <div class="factors-row factors-grow">
          <Button variant="ghost" icon="chevron-left" onClick={back}>
            {m.editor.back}
          </Button>
          <Input
            aria-label={m.editor.name}
            class="factors-name"
            value={ind.name}
            maxLength={FACTOR_LIMITS.name}
            disabled={locked}
            onChange={(name) => change({ ...ind, name })}
          />
          {ev && (
            <Badge
              tone={STATUS_TONE[ev.status]}
              icon={STATUS_ICON[ev.status]}
              title={ev.reasons.map(describeReason).join('\n')}
            >
              {FACTOR_STATUS_LABELS[ev.status]}
            </Badge>
          )}
        </div>
        <div class="factors-row">
          <Button variant="ghost" disabled={locked} onClick={keepDraft}>
            {m.editor.saveDraft}
          </Button>
          <Button variant="primary" icon="check" disabled={locked} onClick={save}>
            {m.editor.save}
          </Button>
        </div>
      </div>

      <div class="factors-editor">
        <div class="factors-stack">
          <PhotoPanel editor={editor} photos={photos} recognition={recognition} />
          <FactorsPanel
            editor={editor}
            evaluation={ev ?? null}
            catalog={cat}
            locked={locked}
            onEdit={setEditing}
          />
        </div>

        <div class="factors-stack">
          <ScorePanel scored={scored} />
          {(!isNew || fromDraft) && (
            <div>
              <Button
                variant="danger"
                size="sm"
                icon="trash"
                disabled={locked}
                onClick={() => setConfirmRemove(true)}
              >
                {m.editor.remove}
              </Button>
            </div>
          )}
        </div>
      </div>

      {editRow && cat && (
        <ChipEditDialog
          row={editRow}
          classified={ev?.rows.find((r) => r.id === editing) ?? null}
          catalog={cat}
          onClose={() => setEditing(null)}
          onChange={(next) => change(next(ind))}
        />
      )}
      <Dialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={m.editor.remove}
        size="sm"
        footer={
          <>
            <Button onClick={() => setConfirmRemove(false)}>{m.photos.cancel}</Button>
            <Button variant="danger" onClick={remove}>
              {m.editor.remove}
            </Button>
          </>
        }
      >
        {m.editor.removeConfirm(ind.name)}
      </Dialog>
    </div>
  );
}
