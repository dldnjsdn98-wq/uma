import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ASSET_BASE, getStorage, intents, navigate, persisted, usePlatform } from '@uma/runtime';
import { mediaOf } from '@uma/storage';
import { FACTOR_LIMITS, type FactorCrop, type FactorIndividual } from '@uma/schema/factors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { FACTOR_STATUS_LABELS, describeReason } from '@uma/domain/factors';
import { ocrEngine } from '@uma/workers/ocr';
import { absoluteAssetBase } from '@uma/workers/vision';
import {
  Badge,
  Button,
  Checkbox,
  Collapsible,
  Dialog,
  EmptyState,
  HelpIcon,
  Input,
  Panel,
  ProgressBar,
  Segmented,
  Skeleton,
  Stat,
  toast,
} from '@uma/ui';
import {
  attachReceiptComposite,
  clearDraft,
  newIndividual,
  removeIndividual,
  saveDraft,
  saveIndividual,
} from './actions.ts';
import { ChipEditDialog, FactorGrid } from './FactorGrid.tsx';
import {
  addBlank,
  addText,
  applyRecognized,
  confirmAll,
  normalizeForSave,
  receiptsIndividualName,
  splitPhoto,
} from './editor.ts';
import { MAX_PIXELS, autoCrop, cropForRecognize, imagesFromClipboard } from './image-io.ts';
import { m } from './messages.ts';
import { scoreIndividual } from './model.ts';
import { RecognizeError, recognizeFactorImages } from './recognize/recognize.ts';
import { pixelsWorker } from './recognize/worker-client.ts';
import {
  catalog,
  deps,
  draftVersion,
  ensureCatalog,
  guideStatsFor,
  takePastedImages,
} from './state.ts';
import { EDIT_OWNER, prefsStore } from './store.ts';
import { STATUS_ICON, STATUS_TONE, ScoreBreakdown } from './view.tsx';
import { Thumb } from './Thumb.tsx';

const prefs = persisted(prefsStore);
const media = () => mediaOf(getStorage());

type Loaded =
  | { kind: 'ready'; ind: FactorIndividual; isNew: boolean }
  | { kind: 'loading' }
  | { kind: 'missing' };

/**
 * 영수증에서 돌아온 합성본을 임시 입력에 붙인다(임시 입력 소유로 retain).
 * 앱을 다시 연 뒤 돌아오면 합성본이 경로 쿼리(`receiptComposite`)로 온다(T11).
 * 임시 입력이 보낸 개체와 다르면 붙이지 않는다(합성본은 영수증 작업에 남는다).
 */
async function attachComposite(composite: string, sourceCount?: number): Promise<void> {
  const r = await attachReceiptComposite(deps(), composite, sourceCount);
  if (r === 'mismatch') toast.show(m.photos.receiptsMismatch);
}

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
  const platform = usePlatform();
  const [ind, setIndState] = useState(initial);
  /** 마지막으로 반영한 값. 사진 추가·인식처럼 기다린 뒤 바꾸는 곳은 이 값 위에 고친다(그 사이 변경 보존) */
  const latest = useRef(initial);
  const setInd = (next: FactorIndividual) => {
    latest.current = next;
    setIndState(next);
  };
  const [dirty, setDirty] = useState(fromDraft);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [text, setText] = useState('');
  const abort = useRef<AbortController | null>(null);
  /** 이 화면에서 새로 넣은 사진(EDIT_OWNER로 잡음) */
  const added = useRef(new Set<string>());
  const cat = catalog.value;
  const profile = activeGoalProfile.value;

  const change = (next: FactorIndividual) => {
    setInd(next);
    setDirty(true);
  };

  // 떠날 때 임시 소유를 놓는다(저장했으면 개체가, 임시 저장했으면 draft가 잡고 있다)
  useEffect(
    () => () => {
      abort.current?.abort();
      for (const id of added.current) void media().release(id, EDIT_OWNER);
    },
    [],
  );

  // 공략은 늦게 읽힐 수 있어 렌더에서 읽는다(시그널 구독 → 읽히면 다시 계산)
  const guideStats = guideStatsFor(profile);
  const scored = useMemo(
    () => (cat ? scoreIndividual(ind, cat, profile, prefs.value.value.criteria, guideStats) : null),
    [ind, cat, profile, prefs.value.value.criteria, guideStats],
  );

  // ── 사진 ─────────────────────────────────────────
  // 사진 넣기는 차례로 한다(연달아 붙여도 앞의 사진이 빠지지 않게)
  const adding = useRef<Promise<void>>(Promise.resolve());
  const addFiles = (files: readonly Blob[]) =>
    (adding.current = adding.current.then(() => addFilesNow(files)).catch(() => undefined));
  const addFilesNow = async (files: readonly Blob[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (images.length < files.length) toast.error(m.photos.notImage);
    if (latest.current.images.length + images.length > FACTOR_LIMITS.imagesPerIndividual) {
      toast.error(m.photos.max);
      return;
    }
    for (const file of images) {
      let bmp: ImageBitmap;
      try {
        bmp = await createImageBitmap(file);
      } catch {
        toast.error(m.photos.notImage);
        continue;
      }
      if (bmp.width * bmp.height > MAX_PIXELS) {
        bmp.close();
        toast.error(m.photos.tooBig);
        continue;
      }
      let info: { id: string };
      try {
        info = await media().put(file, { owner: EDIT_OWNER });
      } catch {
        bmp.close();
        toast.error(m.photos.notImage);
        continue;
      }
      added.current.add(info.id);
      const next = latest.current;
      const first = next.images.length === 0;
      const zero = Object.values(next.imageSettings.crop).every((v) => v === 0);
      const crop = first && zero ? autoCrop(bmp) : null;
      bmp.close();
      change({
        ...next,
        images: [...next.images, info.id],
        composite: null,
        complete: false,
        ...(crop ? { imageSettings: { ...next.imageSettings, crop } } : {}),
      });
      if (crop) toast.success(m.photos.cropAuto);
    }
  };

  // 목록에서 붙여넣어 열었으면 그 사진을 넣는다(APP-07)
  useEffect(() => {
    if (!isNew || fromDraft) return;
    const files = takePastedImages();
    if (files.length) void addFiles(files);
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = imagesFromClipboard(e);
      if (!files.length) return;
      e.preventDefault();
      // 인식 중에는 사진을 바꾸지 않는다(버튼과 같은 규칙)
      if (abort.current) return toast.show(m.photos.busy);
      void addFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const pick = async () => {
    const files = await platform.files.open({
      multiple: true,
      filters: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    await addFiles(files);
  };

  const removePhoto = (id: string) =>
    change({
      ...ind,
      images: ind.images.filter((x) => x !== id),
      composite: null,
      complete: false,
    });

  const split = async (id: string) => {
    const { current, split: other } = splitPhoto(ind, id, (init) => newIndividual(deps(), init));
    try {
      await saveIndividual(deps(), other);
      change(current);
      toast.success(m.photos.splitDone);
    } catch {
      toast.error(m.editor.saveFailed);
    }
  };

  const setCrop = (patch: Partial<FactorCrop>) => {
    const crop = { ...ind.imageSettings.crop, ...patch };
    if (crop.top + crop.bottom >= 100 || crop.left + crop.right >= 100) return;
    change({ ...ind, imageSettings: { ...ind.imageSettings, crop } });
  };

  const recognize = async () => {
    const c = cat ?? (await ensureCatalog());
    if (!c) return toast.error(m.loadFailed);
    const sources = ind.composite ? [ind.composite.mediaId] : ind.images;
    if (!sources.length) return toast.error(m.photos.noPhotos);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ done: 0, total: 0 });
    try {
      const imgs = [];
      for (const id of sources) {
        const blob = await media().get(id);
        if (!blob) continue;
        const bmp = await createImageBitmap(blob);
        // 합성본은 영수증에서 이미 잘랐다
        imgs.push(
          cropForRecognize(
            bmp,
            ind.composite ? { top: 0, bottom: 0, left: 0, right: 0 } : ind.imageSettings.crop,
          ),
        );
        bmp.close();
      }
      const res = await recognizeFactorImages(imgs, {
        columns: ind.imageSettings.columns,
        ocr: ocrEngine(absoluteAssetBase(ASSET_BASE)),
        signal: ctrl.signal,
        // 별 줄·이진화·금색 성분은 Worker에서(메인 스레드를 막지 않게)
        pixels: pixelsWorker(ctrl.signal),
        onProgress: (done, total) => setBusy({ done, total }),
      });
      // 인식하는 동안 고친 내용(행 편집·자르기 등) 위에 더한다
      const r = applyRecognized(latest.current, res.rows, c);
      change(r.individual);
      toast.success(m.photos.recognized(r.added, r.duplicates));
    } catch (e) {
      if (ctrl.signal.aborted || (e instanceof RecognizeError && e.code === 'aborted'))
        toast.show(m.photos.canceled);
      else if (e instanceof RecognizeError && e.code === 'no-stars') toast.error(m.photos.noStars);
      else toast.error(m.photos.failed);
    } finally {
      abort.current = null;
      setBusy(null);
    }
  };

  const toReceipts = async () => {
    await saveDraft(deps(), ind, { receipts: true });
    const images = ind.images;
    void intents
      .send('receipts.openWithImages', {
        images,
        returnTo: '/factors/draft',
        individualName: receiptsIndividualName(ind),
      })
      .then(async (r) => {
        if (r?.composite) await attachComposite(r.composite, images.length);
        draftVersion.value++;
        navigate('/factors/draft');
      })
      .catch(() => toast.error(m.photos.failed));
  };

  // ── 저장 ─────────────────────────────────────────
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

  const addRows = () => {
    if (!cat) return;
    const r = addText(ind, text, cat);
    if (r.added) {
      change(r.individual);
      setText('');
      toast.success(m.factors.textAdded(r.added));
    }
  };

  const ev = scored?.evaluation;
  const editRow =
    ev?.rows.find((r) => r.id === editing) ?? ind.factors.find((f) => f.id === editing);
  const canReceipts = intents.has('receipts.openWithImages');
  const locked = busy != null;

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
          {/* 사진 */}
          <Panel>
            <div class="factors-stack">
              <div class="factors-row factors-row--spread">
                <strong>{m.photos.title}</strong>
                <div class="factors-row">
                  {canReceipts && ind.images.length > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="receipt"
                      disabled={locked}
                      onClick={toReceipts}
                    >
                      {m.photos.receipts}
                    </Button>
                  )}
                  <Button size="sm" icon="image" disabled={locked} onClick={pick}>
                    {m.photos.add}
                  </Button>
                </div>
              </div>
              {ind.images.length === 0 && !ind.composite ? (
                <p class="uma-muted">{m.photos.noPhotos}</p>
              ) : (
                <div class="factors-thumbs">
                  {ind.composite && (
                    <div class="factors-thumb">
                      <Thumb id={ind.composite.mediaId} label={m.photos.composite} />
                      <div class="factors-row">
                        <Badge tone="accent">{m.photos.composite}</Badge>
                        <HelpIcon>{m.photos.compositeHelp}</HelpIcon>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={locked}
                          onClick={() => change({ ...ind, composite: null })}
                        >
                          {m.photos.useOriginals}
                        </Button>
                      </div>
                    </div>
                  )}
                  {ind.images.map((id, i) => (
                    <div class="factors-thumb" key={id}>
                      <Thumb id={id} label={`사진 ${i + 1}`} />
                      <div class="factors-row">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={locked}
                          onClick={() => removePhoto(id)}
                        >
                          {m.photos.remove}
                        </Button>
                        {ind.images.length > 1 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={locked}
                            onClick={() => split(id)}
                          >
                            {m.photos.split}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div class="factors-row">
                <Segmented<'1' | '2'>
                  label={m.photos.columns}
                  value={String(ind.imageSettings.columns) as '1' | '2'}
                  onChange={(v) =>
                    change({
                      ...ind,
                      imageSettings: { ...ind.imageSettings, columns: v === '1' ? 1 : 2 },
                    })
                  }
                  items={[
                    { value: '1', label: '1열' },
                    { value: '2', label: '2열' },
                  ]}
                />
                {busy ? (
                  <>
                    <div class="factors-grow">
                      <ProgressBar
                        value={busy.total ? busy.done : undefined}
                        max={busy.total || 1}
                        valueText={
                          busy.total ? m.photos.recognizing(busy.done, busy.total) : undefined
                        }
                      />
                    </div>
                    <Button size="sm" onClick={() => abort.current?.abort()}>
                      {m.photos.cancel}
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!ind.images.length && !ind.composite}
                    onClick={recognize}
                  >
                    {m.photos.recognize}
                  </Button>
                )}
              </div>
              {!ind.composite && ind.images.length > 0 && (
                <Collapsible title={m.photos.crop}>
                  <div class="factors-row">
                    {(['top', 'bottom', 'left', 'right'] as const).map((k) => (
                      <label class="factors-crop" key={k}>
                        <span class="uma-muted">{m.photos[k]}</span>
                        <Input
                          type="number"
                          min={0}
                          max={90}
                          step={0.5}
                          value={String(Math.round(ind.imageSettings.crop[k] * 10) / 10)}
                          disabled={locked}
                          onChange={(v) =>
                            setCrop({ [k]: Math.min(90, Math.max(0, Number(v) || 0)) })
                          }
                        />
                      </label>
                    ))}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setCrop({ top: 0, bottom: 0, left: 0, right: 0 })}
                    >
                      {m.photos.cropReset}
                    </Button>
                  </div>
                </Collapsible>
              )}
            </div>
          </Panel>

          {/* 인자 */}
          <Panel>
            <div class="factors-stack">
              {ev ? (
                <FactorGrid
                  rows={ev.rows}
                  disabled={locked}
                  onEdit={setEditing}
                  onAdd={() => {
                    const r = addBlank(ind);
                    change(r.individual);
                    setEditing(r.id);
                  }}
                />
              ) : (
                <Skeleton lines={4} />
              )}
              <Collapsible title={m.factors.text}>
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
                    <Button size="sm" disabled={!text.trim() || !cat} onClick={addRows}>
                      {m.factors.textAdd}
                    </Button>
                  </div>
                </div>
              </Collapsible>
              <div class="factors-row factors-row--spread">
                <div class="factors-row">
                  <Checkbox
                    checked={ind.complete}
                    onChange={(complete) => change({ ...ind, complete })}
                    label={m.editor.complete}
                    disabled={locked}
                  />
                  <HelpIcon>{m.editor.completeHelp}</HelpIcon>
                </div>
                <Button
                  size="sm"
                  disabled={locked}
                  onClick={() => {
                    const r = confirmAll(ind);
                    if (r.count) change(r.individual);
                    toast.success(m.editor.confirmedAll(r.count));
                  }}
                >
                  {m.editor.confirmAll}
                </Button>
              </div>
            </div>
          </Panel>
        </div>

        {/* 점수·판정 */}
        <div class="factors-stack">
          <Panel>
            <div class="factors-stack">
              {scored?.score ? (
                <>
                  <Stat
                    label={m.col.score}
                    value={scored.score.score}
                    unit={m.scoreUnit}
                    accent
                    help={m.scoreHelp}
                  />
                  <ScoreBreakdown score={scored.score} />
                </>
              ) : (
                <div class="factors-stack">
                  <span class="uma-muted">{m.noGoal}</span>
                  <Button size="sm" variant="ghost" onClick={() => navigate('/goal')}>
                    {m.setGoal}
                  </Button>
                </div>
              )}
              {ev && (
                <ul class="factors-reasons">
                  {ev.reasons.map((r, i) => (
                    <li key={i}>{describeReason(r)}</li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>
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
