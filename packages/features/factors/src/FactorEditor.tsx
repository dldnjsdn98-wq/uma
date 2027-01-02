import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { navigate, persisted } from '@uma/runtime';
import { FACTOR_LIMITS, type FactorIndividual } from '@uma/schema/factors';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import {
  Button,
  Dialog,
  EmptyState,
  HelpIcon,
  Input,
  PageHeader,
  Skeleton,
  Switch,
  toast,
} from '@uma/ui';
import {
  clearDraft,
  newIndividual,
  removeIndividual,
  saveDraft,
  saveIndividual,
  saveMarkOnly,
} from './actions.ts';
import { ChipEditDialog } from './ChipEditDialog.tsx';
import { useEditorState } from './editor-state.ts';
import {
  confirmWhole,
  isAllConfirmed,
  joinSameNames,
  normalizeForSave,
  sameBody,
  unsettledRows,
} from './editor.ts';
import { FactorsPanel } from './FactorsPanel.tsx';
import { holdOpen } from './in-use.ts';
import { readDraft, readIndividual } from './inherit-only.ts';
import { m } from './messages.ts';
import { hasToConfirm, scoreIndividual, type ScoredIndividual } from './model.ts';
import { OverlapPanel } from './origin/OverlapPanel.tsx';
import { RaisingPanel } from './origin/RaisingPanel.tsx';
import { useOrigins } from './origin/use-origins.ts';
import { PhotoPanel } from './PhotoPanel.tsx';
import { attachComposite } from './receipts.ts';
import { ScorePanel } from './ScorePanel.tsx';
import { catalog, deps, guideStatsFor } from './state.ts';
import { prefsStore } from './store.ts';
import { TraineePicker } from './TraineePicker.tsx';
import { usePhotos } from './use-photos.ts';
import { useRecognize } from './use-recognize.ts';

const prefs = persisted(prefsStore);

type Loaded =
  | {
      kind: 'ready';
      ind: FactorIndividual;
      /** 저장돼 있는 것. 새 개체면 null */
      stored: FactorIndividual | null;
    }
  | { kind: 'loading' }
  | { kind: 'missing' };

async function load(target: string): Promise<Loaded> {
  const d = deps();
  if (target === 'new') return { kind: 'ready', ind: newIndividual(d), stored: null };
  if (target === 'draft') {
    const draft = await readDraft(d);
    if (!draft) return { kind: 'missing' };
    return { kind: 'ready', ind: draft, stored: (await readIndividual(d, draft.id)) ?? null };
  }
  const ind = await readIndividual(d, target);
  return ind ? { kind: 'ready', ind, stored: ind } : { kind: 'missing' };
}

/** 개체의 결과를 한 문장으로(까닭은 바로 아래 점수 근거에 있다). 점수도 판정도 아직 없으면 다음에 할 일을 말한다 */
function Headline({
  scored,
  count,
  confirming,
}: {
  scored: ScoredIndividual | null;
  count: number;
  /** 확인 버튼이 떠 있는지. 이름이 빈 줄은 판정에 없어 까닭만으로는 알 수 없다 */
  confirming: boolean;
}) {
  const goal = goalProfileStatus.value;
  if (!count) return <PageHeader kind="sentence" title={m.editor.headEmpty} />;
  if (!scored || goal === 'loading')
    return <PageHeader kind="sentence" title={m.editor.headBusy} />;
  if (goal === 'none') return <PageHeader kind="sentence" title={m.editor.headNoGoal} />;
  return (
    <PageHeader
      kind="sentence"
      title={m.editor.head(
        scored.score?.score ?? null,
        scored.evaluation.status,
        confirming || hasToConfirm(scored.evaluation),
      )}
    />
  );
}

export function FactorEditor({
  target,
  receiptComposite,
}: {
  target: string;
  receiptComposite?: string | null;
}) {
  const [state, setState] = useState<Loaded>({ kind: 'loading' });
  /** 다시 읽은 횟수. 바뀌면 편집기를 새로 연다 */
  const [version, setVersion] = useState(0);
  const edited = useRef<() => boolean>(() => false);
  // 고치는 중인 개체는 다른 기능의 [되돌리기]가 지우지 않는다. 열어 보기만 했으면 지우거나 바꾸고, 여기서 다시 읽는다(D479)
  useEffect(() => {
    let live = true;
    const reload = () =>
      void load(target).then((s) => {
        if (!live) return;
        setState(s);
        setVersion((v) => v + 1);
      });
    const release = holdOpen(target, { edited: () => edited.current(), reload });
    return () => {
      live = false;
      release();
    };
  }, [target]);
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
  return (
    <Editor
      key={version}
      initial={state.ind}
      saved={state.stored}
      fromDraft={target === 'draft'}
      edited={edited}
    />
  );
}

function Editor({
  initial,
  saved: initialSaved,
  fromDraft,
  edited,
}: {
  initial: FactorIndividual;
  /** 저장돼 있는 개체. 새 개체면 null */
  saved: FactorIndividual | null;
  fromDraft: boolean;
  /** 고치는 중인지 물을 자리. 여기서 채운다 */
  edited: { current: () => boolean };
}) {
  const isNew = !initialSaved;
  const editor = useEditorState(initial, initialSaved, fromDraft);
  const { ind, latest, dirty, change, markTouched, markSaved, inTurn } = editor;
  const recognition = useRecognize(editor);
  const photos = usePhotos(editor, {
    takePasted: isNew && !fromDraft,
    recognition,
  });
  const [editing, setEditing] = useState<string | null>(null);
  const [raisingOpen, setRaisingOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  edited.current = () =>
    dirty ||
    latest.current !== ind ||
    editing !== null ||
    raisingOpen ||
    confirmRemove ||
    recognition.locked ||
    recognition.asks.length > 0 ||
    photos.isAdding() ||
    editor.isWriting();
  const cat = catalog.value;
  const profile = activeGoalProfile.value;

  // 공략은 늦게 읽힐 수 있어 렌더에서 읽는다(시그널 구독 → 읽히면 다시 계산)
  const guideStats = guideStatsFor(profile);
  const scored = useMemo(
    () => (cat ? scoreIndividual(ind, cat, profile, prefs.value.value.criteria, guideStats) : null),
    [ind, cat, profile, prefs.value.value.criteria, guideStats],
  );

  // 키운 정보는 저장된 개체에만 붙는다(FAC-12)
  const origins = useOrigins(isNew ? null : ind.id, scored?.evaluation.rows ?? null, cat, profile);

  /** 이 화면을 떠났으면 저장이 끝나도 주소를 옮기지 않는다 */
  const open = useRef(true);
  useEffect(() => () => void (open.current = false), []);
  /** 저장된 것으로 아는 모습. 이것과 내용이 같으면 개체를 다시 쓰지 않는다. 한 번도 저장하지 않았으면 null */
  const stored = useRef(initialSaved);
  const save = () =>
    inTurn(async () => {
      let touched = false;
      try {
        await photos.settled();
        // 넣자마자 읽기 시작한 사진이 있으면 끝까지 읽고 저장한다(저장하면 화면이 바뀌어 읽던 것이 사라진다)
        const reading = recognition.finished();
        if (reading) await reading;
        const snapshot = latest.current;
        // 저장하는 사이 누른 것은 다음 저장의 것이다
        touched = markTouched.current;
        markTouched.current = false;
        const saved =
          stored.current && sameBody(snapshot, stored.current)
            ? await saveMarkOnly(deps(), ind.id, touched ? !!snapshot.inheritOnly : undefined)
            : await saveIndividual(deps(), normalizeForSave(snapshot, cat), { keepMark: !touched });
        if (!saved) {
          markTouched.current ||= touched;
          toast.error(m.editor.gone);
          return;
        }
        stored.current = snapshot;
        await photos.settled();
        const edited = latest.current !== snapshot;
        // 그 사이 고친 것은 임시 입력에 남긴다(다시 열어도 이어지게)
        if (fromDraft)
          await (edited
            ? saveDraft(deps(), latest.current, { keepMark: !touched && !markTouched.current })
            : clearDraft(deps()));
        const current = markSaved(snapshot, saved);
        if (current) stored.current = saved;
        toast.success(m.editor.saved);
        // 주소를 옮기면 편집기를 새로 연다: 그 사이 고친 것이 있으면 옮기지 않는다
        if (isNew && current && open.current) navigate(`/factors/${saved.id}`, { replace: true });
      } catch {
        markTouched.current ||= touched;
        toast.error(m.editor.saveFailed);
      }
    });
  /** [모두 맞아요, 저장]. 확인할 수 없는 줄이나 답하지 않은 사진이 있으면 저장하지 않고 그 자리로 데려간다 */
  const confirmSave = () => {
    if (!cat) return;
    const now = joinSameNames(latest.current, cat);
    const [first] = unsettledRows(now);
    if (first) {
      if (now.factors.length !== latest.current.factors.length) change(now);
      return setEditing(first.id);
    }
    if (recognition.asks.length) {
      // 포커스를 옮기면 그 자리로 스크롤된다
      return document.querySelector<HTMLElement>('.factors-ask .uma-btn')?.focus();
    }
    const whole = confirmWhole(now);
    if (!whole) return;
    change(whole);
    void save();
  };
  const keepDraft = () =>
    inTurn(async () => {
      try {
        await photos.settled();
        const reading = recognition.finished();
        if (reading) await reading;
        const snapshot = latest.current;
        await saveDraft(deps(), snapshot, { keepMark: !markTouched.current });
        markSaved(snapshot);
        toast.success(m.editor.draftSaved);
      } catch {
        toast.error(m.editor.saveFailed);
      }
    });
  const remove = () => {
    setConfirmRemove(false);
    return inTurn(async () => {
      if (stored.current) await removeIndividual(deps(), ind.id);
      if (fromDraft) await clearDraft(deps());
      toast.success(m.editor.removed);
      if (open.current) navigate('/factors');
    });
  };
  const leaveTo = (path: string) => {
    if (dirty && !window.confirm(m.editor.leaveConfirm)) return;
    navigate(path);
  };

  const ev = scored?.evaluation;
  const classified = ev?.rows.find((r) => r.id === editing) ?? null;
  // 분류가 붙은 줄이 아니라 저장된 줄을 고친다(자동 분류가 '고른 분류'로 저장되지 않게)
  const editRow = ind.factors.find((f) => f.id === editing);
  const { locked } = recognition;
  const unsettled = cat ? unsettledRows(joinSameNames(ind, cat)).length : 0;
  const asked = recognition.asks.length;
  const confirming =
    cat && ind.factors.length > 0 && (asked > 0 || !isAllConfirmed(ind))
      ? {
          ready: !unsettled && !asked,
          label: unsettled
            ? m.editor.toSettle(unsettled)
            : asked
              ? m.editor.toAnswer(asked)
              : m.editor.confirmSave,
          run: confirmSave,
        }
      : null;

  return (
    <div class="factors-page">
      <div class="factors-row factors-row--spread">
        <Button variant="ghost" icon="chevron-left" onClick={() => leaveTo('/factors')}>
          {m.editor.back}
        </Button>
        <div class="factors-row">
          <Button variant="ghost" disabled={locked} onClick={keepDraft}>
            {m.editor.saveDraft}
          </Button>
          <Button
            // 큰 버튼은 화면에 하나: 비었으면 [사진 추가], 확인이 남았으면 [모두 맞아요, 저장]
            variant={confirming || !ind.factors.length ? 'secondary' : 'primary'}
            icon="check"
            disabled={locked}
            onClick={save}
          >
            {m.editor.save}
          </Button>
        </div>
      </div>

      <Headline scored={scored} count={ind.factors.length} confirming={!!confirming} />

      <div class="factors-row">
        <Input
          aria-label={m.editor.name}
          class="factors-name"
          value={ind.name}
          maxLength={FACTOR_LIMITS.name}
          onChange={(name) => change({ ...latest.current, name })}
        />
        <TraineePicker
          cardId={ind.cardId}
          known={origins.raising?.trainee ?? null}
          onChange={(cardId) => change({ ...latest.current, cardId })}
        />
        <span class="factors-row">
          <Switch
            checked={!!ind.inheritOnly}
            onChange={editor.setMark}
            label={m.inheritOnly.label}
          />
          <HelpIcon label={`${m.inheritOnly.label} 도움말`}>{m.inheritOnly.help}</HelpIcon>
        </span>
      </div>

      <div class="factors-editor">
        <ScorePanel scored={scored} empty={!ind.factors.length} />

        <div class="factors-parts factors-editor__main">
          <PhotoPanel editor={editor} photos={photos} recognition={recognition} />
          <FactorsPanel
            editor={editor}
            evaluation={ev ?? null}
            origins={origins.byRow}
            catalog={cat}
            locked={locked}
            onEdit={setEditing}
            onConfirmSave={confirming}
          />
          {!isNew && (
            <OverlapPanel
              origins={origins}
              goalId={profile?.goal.id}
              onFill={(part) =>
                part === 'grandparents'
                  ? setRaisingOpen(true)
                  : leaveTo(part === 'deck' ? '/deck' : '/goal')
              }
            />
          )}
        </div>

        <div class="factors-parts">
          {!isNew && (
            <RaisingPanel
              individual={ind}
              origins={origins}
              editing={raisingOpen}
              setEditing={setRaisingOpen}
            />
          )}
          {(!isNew || fromDraft) && (
            <div>
              <Button
                variant="ghost"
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
          classified={classified}
          catalog={cat}
          origin={origins.describe(editRow.id)}
          onClose={() => setEditing(null)}
          onChange={(next) => change(joinSameNames(next(ind), cat))}
        />
      )}
      <Dialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={m.editor.remove}
        size="sm"
        footer={
          <>
            <Button onClick={() => setConfirmRemove(false)}>{m.close}</Button>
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
