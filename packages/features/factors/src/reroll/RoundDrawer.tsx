import { useMemo, useState } from 'preact/hooks';
import { navigate } from '@uma/runtime';
import type {
  FactorEntry,
  FactorIndividual,
  FactorReroll,
  FactorRerollRound,
} from '@uma/schema/factors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import {
  evaluateIndividual,
  factorContextFromProfile,
  mergeFactors,
  type FactorCatalog,
} from '@uma/domain/factors';
import {
  Badge,
  Button,
  Checkbox,
  Collapsible,
  Dialog,
  Drawer,
  HelpIcon,
  ProgressBar,
  Segmented,
  toast,
} from '@uma/ui';
import { newIndividual } from '../actions.ts';
import { ChipEditDialog } from '../ChipEditDialog.tsx';
import { addText, blankEntry, confirmAll } from '../editor.ts';
import { FactorGrid } from '../FactorGrid.tsx';
import { m } from '../messages.ts';
import { deps, individuals } from '../state.ts';
import { registerKept } from './actions.ts';
import { addRecognized, editRound, keepRound, markEdited, withoutRound } from './edit.ts';
import { rm } from './messages.ts';
import { useRoundPhotos } from './use-round-photos.ts';

const NO_CRITERIA = { minSkills: 0, minHidden: 0, required: [] };

/** 회차 하나 보기·고치기: 끝까지 넣음, 인자 칩, 사진·텍스트로 추가, 남긴 회차 표시와 개체 등록 */
export function RoundDrawer({
  reroll,
  round,
  catalog,
  update,
  onClose,
}: {
  reroll: FactorReroll;
  round: FactorRerollRound;
  catalog: FactorCatalog;
  /** 저장하면 true. 실패는 받는 쪽이 알린다 */
  update: (change: (r: FactorReroll) => FactorReroll) => Promise<boolean>;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  /** 새로 넣는 줄. [적용]을 눌러야 회차에 들어간다 */
  const [adding, setAdding] = useState<FactorEntry | null>(null);
  const [text, setText] = useState('');
  const [columns, setColumns] = useState<1 | 2>(2);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const profile = activeGoalProfile.value;
  const rows = useMemo(
    () =>
      evaluateIndividual(
        { id: 'round', name: '', complete: round.complete, factors: round.factors },
        { catalog, ctx: factorContextFromProfile(profile), criteria: NO_CRITERIA },
      ).rows,
    [round, catalog, profile],
  );
  const change = (fn: (r: FactorRerollRound) => FactorRerollRound) =>
    update((r) => editRound(r, round.round, fn));
  /** 편집기의 인자 규칙(editor.ts)을 회차의 인자 목록에 쓴다 */
  const changeFactors = (fn: (ind: FactorIndividual) => FactorIndividual) =>
    change((r) => {
      const { factors } = fn(newIndividual(deps(), { factors: r.factors }));
      // 이름이 빈 줄은 빠지고, 같은 이름은 한 줄이 된다
      return { ...r, factors: mergeFactors(markEdited(r.factors, factors), catalog).factors };
    });
  const photos = useRoundPhotos(async (found) => {
    let duplicates = 0;
    const ok = await change((r) => {
      const added = addRecognized(r, found, catalog);
      duplicates = added.duplicates;
      return added.round;
    });
    if (ok) toast.success(m.photos.recognized(found.length, duplicates));
  });
  const locked = photos.busy !== null;

  const addLines = async () => {
    // 저장하기 전에 읽을 수 있는 줄이 있는지 본다
    const { added } = addText(newIndividual(deps()), text, catalog);
    if (!added || !(await changeFactors((ind) => addText(ind, text, catalog).individual))) return;
    setText('');
    toast.success(m.factors.textAdded(added));
  };
  const confirmRows = async () => {
    const { count } = confirmAll(newIndividual(deps(), { factors: round.factors }));
    if (!count || (await changeFactors((ind) => confirmAll(ind).individual)))
      toast.success(m.editor.confirmedAll(count));
  };

  const isKept = reroll.keptRound === round.round;
  const registered =
    isKept && reroll.individualId !== null
      ? individuals.value.find((i) => i.id === reroll.individualId)
      : undefined;
  const register = async () => {
    try {
      await registerKept(deps(), reroll.id);
      toast.success(rm.registered);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const classified = rows.find((r) => r.id === editing) ?? null;
  // 분류가 붙은 줄(rows)이 아니라 저장된 줄을 고친다(자동 분류가 고른 분류로 저장되지 않게)
  const editRow = adding ?? round.factors.find((f) => f.id === editing) ?? null;
  const closeEdit = () => {
    setEditing(null);
    setAdding(null);
  };

  return (
    <>
      <Drawer
        open
        docked
        onClose={onClose}
        title={rm.round(round.round)}
        titleExtra={
          isKept && (
            <Badge tone="accent" icon="check">
              {rm.kept}
            </Badge>
          )
        }
        footer={
          !isKept ? (
            <Button disabled={locked} onClick={() => update((r) => keepRound(r, round.round))}>
              {rm.keep}
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => update((r) => keepRound(r, null))}>
                {rm.unkeep}
              </Button>
              {registered ? (
                <Button onClick={() => navigate(`/factors/${registered.id}`)}>
                  {rm.openIndividual}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  disabled={locked || !round.factors.length}
                  onClick={register}
                >
                  {rm.register}
                </Button>
              )}
            </>
          )
        }
      >
        <div class="factors-stack">
          <div class="factors-row">
            <Checkbox
              checked={round.complete}
              disabled={locked}
              onChange={(complete) => void change((r) => ({ ...r, complete }))}
              label={rm.complete}
            />
            <HelpIcon>{rm.completeHelp}</HelpIcon>
          </div>
          <div class="factors-row">
            {photos.busy ? (
              <>
                <div class="factors-grow">
                  <ProgressBar
                    value={photos.busy.total ? photos.busy.done : undefined}
                    max={photos.busy.total || 1}
                    valueText={
                      photos.busy.total
                        ? m.photos.recognizing(photos.busy.done, photos.busy.total)
                        : undefined
                    }
                  />
                </div>
                <Button size="sm" onClick={photos.cancel}>
                  {rm.cancel}
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" icon="image" onClick={() => photos.pick(columns)}>
                  {rm.photo}
                </Button>
                <Segmented<'1' | '2'>
                  label={rm.columns}
                  value={columns === 1 ? '1' : '2'}
                  onChange={(v) => setColumns(v === '1' ? 1 : 2)}
                  items={[
                    { value: '1', label: '1열' },
                    { value: '2', label: '2열' },
                  ]}
                />
              </>
            )}
          </div>
          <Collapsible title={m.factors.text} defaultOpen={!round.factors.length}>
            <div class="factors-stack">
              <textarea
                class="uma-input factors-textarea"
                rows={4}
                aria-label={m.factors.text}
                placeholder={m.factors.textPlaceholder}
                value={text}
                onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
              />
              <div>
                <Button size="sm" disabled={!text.trim()} onClick={addLines}>
                  {m.factors.textAdd}
                </Button>
              </div>
            </div>
          </Collapsible>
          <FactorGrid
            rows={rows}
            disabled={locked}
            onEdit={setEditing}
            onAdd={() => setAdding(blankEntry())}
          />
          <div class="factors-row factors-row--spread">
            <Button size="sm" disabled={locked || !rows.length} onClick={confirmRows}>
              {m.editor.confirmAll}
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon="trash"
              disabled={locked}
              onClick={() => setConfirmRemove(true)}
            >
              {rm.removeRound}
            </Button>
          </div>
        </div>
      </Drawer>
      {editRow && (
        <ChipEditDialog
          key={editRow.id}
          row={editRow}
          classified={classified}
          catalog={catalog}
          onClose={closeEdit}
          onChange={(next) =>
            void changeFactors((ind) =>
              next(adding ? { ...ind, factors: [...ind.factors, adding] } : ind),
            )
          }
        />
      )}
      <Dialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={rm.removeRound}
        size="sm"
        footer={
          <>
            <Button onClick={() => setConfirmRemove(false)}>{rm.cancel}</Button>
            <Button
              variant="danger"
              onClick={() => {
                onClose();
                void update((r) => withoutRound(r, round.round));
              }}
            >
              {rm.removeRound}
            </Button>
          </>
        }
      >
        {rm.removeRoundConfirm(round.round)}
      </Dialog>
    </>
  );
}
