import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { MediaId } from '@uma/schema';
import { usePlatform } from '@uma/runtime';
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  HelpIcon,
  IconButton,
  Input,
  PageHeader,
  Panel,
  Segmented,
  Select,
  toast,
} from '@uma/ui';
import {
  addFiles,
  applyPreset,
  commitReceiptNumber,
  moveEntry,
  newWork,
  nextReceiptName,
  openWork,
  removeEntry,
  removedPixels,
  runStitch,
  setCrop,
  setCut,
  setMode,
  setSkip,
  usedEntries,
  type AddResult,
  type RunErrorCode,
} from './actions.ts';
import { imagesFromClipboard } from './image-io.ts';
import { ERROR_MESSAGES, m } from './messages.ts';
import { clampCrop, cropTooSmall, type PresetId } from './presets.ts';
import {
  activeWork,
  canSendToFactors,
  deps,
  ensureWork,
  finishLinked,
  loaded,
  removeWork,
  sendToFactors,
  works,
} from './state.ts';
import type { Crop, Entry, Work, WorkEntry } from './store.ts';
import { useMediaUrl } from './thumbs.ts';
import './receipts.css';

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'];

const KST = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

// ─── 화면 상태(저장하지 않음) ────────────────────────────

const selected = signal<MediaId | null>(null);
const running = signal<AbortController | null>(null);
const failure = signal<{ code: RunErrorCode; entries: MediaId[] } | null>(null);
const confirmDelete = signal(false);

function report(r: AddResult) {
  if (r.added) toast.success(m.added(r.added));
  if (r.rejected) toast.error(m.rejected(r.rejected));
  if (r.tooLarge) toast.error(m.tooLarge(r.tooLarge));
  if (r.duplicate) toast.show(m.duplicate(r.duplicate));
  if (r.full) toast.error(m.full(r.full));
}

async function addToActive(files: readonly Blob[]) {
  if (!files.length) return;
  try {
    const id = activeWork.value?.id ?? (await ensureWork());
    report(await addFiles(deps(), id, files));
  } catch {
    toast.error(m.addFailed);
  }
}

/** 저장 실패는 토스트로만 알린다(입력은 화면에 남아 있다) */
function save<T>(p: Promise<T>): void {
  p.catch(() => toast.error(m.saveError));
}

async function run(workId: string) {
  const ctrl = new AbortController();
  running.value = ctrl;
  failure.value = null;
  try {
    const r = await runStitch(deps(), workId, ctrl.signal);
    if (!r.ok && r.code !== 'aborted') failure.value = { code: r.code, entries: r.entries };
  } catch {
    failure.value = { code: 'failed', entries: [] };
  } finally {
    if (running.value === ctrl) running.value = null;
  }
}

const label = (w: Work, mediaId: MediaId) => {
  const i = w.entries.findIndex((e) => e.mediaId === mediaId);
  return i < 0 ? '?' : String(i + 1);
};

// ─── 작업 막대 ───────────────────────────────────────────

/** 하는 일이 있는 조작만 보인다: 작업이 하나뿐이고 비었으면 목록·새 작업·삭제·순서를 숨긴다 */
function WorkBar({ work }: { work: WorkEntry }) {
  const list = works.value;
  const busy = !!running.value;
  const empty = work.value.entries.length === 0;
  const many = list.length > 1;
  if (!many && empty && !work.value.link) return null;
  return (
    <div class="receipts-bar">
      {many && (
        <Select
          label={m.works.label}
          value={work.id}
          disabled={busy}
          onChange={(id) => save(openWork(deps(), id))}
          options={list.map((w) => ({
            value: w.id,
            label: m.works.item(
              w.value.entries.length,
              KST.format(new Date(w.value.updatedAt)),
              !!w.value.link,
              w.value.link?.individualName,
            ),
          }))}
        />
      )}
      {work.value.link && (
        <span class="receipts-bar__badge">
          <Badge tone="accent">
            {work.value.link.individualName
              ? m.works.individual(work.value.link.individualName)
              : m.works.linked}
          </Badge>
          <HelpIcon>{m.works.linkedHelp}</HelpIcon>
        </span>
      )}
      {(!empty || many) && (
        <>
          <Button size="sm" icon="plus" disabled={busy} onClick={() => save(newWork(deps()))}>
            {m.works.new}
          </Button>
          <IconButton
            icon="trash"
            size="sm"
            label={m.works.delete}
            disabled={busy}
            onClick={() => (confirmDelete.value = true)}
          />
        </>
      )}
      <span class="receipts-spacer" />
      {!empty && (
        <>
          <Segmented<Work['mode']>
            label={m.mode.label}
            value={work.value.mode}
            onChange={(mode) => save(setMode(deps(), work.id, mode))}
            items={[
              { value: 'auto', label: m.mode.auto, disabled: busy },
              { value: 'manual', label: m.mode.manual, disabled: busy },
            ]}
          />
          <HelpIcon>{m.modeHelp}</HelpIcon>
        </>
      )}
      <Dialog
        open={confirmDelete.value}
        onClose={() => (confirmDelete.value = false)}
        title={m.works.deleteTitle}
        size="sm"
        footer={
          <>
            <Button onClick={() => (confirmDelete.value = false)}>{m.works.keep}</Button>
            <Button
              variant="danger"
              onClick={() => {
                confirmDelete.value = false;
                save(removeWork(work.id).then(() => ensureWork()));
              }}
            >
              {m.works.deleteConfirm}
            </Button>
          </>
        }
      >
        {m.works.deleteBody(work.value.entries.length)}
      </Dialog>
    </div>
  );
}

// ─── 사진 목록 ───────────────────────────────────────────

/** 썸네일 + 잘릴 영역(빨강) */
function CropThumb({ entry, size }: { entry: Entry; size: 'sm' | 'lg' }) {
  const url = useMediaUrl(entry.mediaId, 'thumb');
  const ref = useRef<HTMLCanvasElement>(null);
  const { top, bottom, left, right } = entry.crop;
  useEffect(() => {
    const c = ref.current;
    if (!c || !url) return;
    const img = new Image();
    img.onload = () => {
      const w = size === 'lg' ? Math.min(320, img.width) : 72;
      const h = Math.round((img.height * w) / img.width);
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const danger = getComputedStyle(c).getPropertyValue('--uma-danger').trim();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = danger || 'red'; // uma-style-ok: 캔버스 기본값(토큰이 없을 때만)
      const t = (h * top) / 100;
      const b = (h * bottom) / 100;
      ctx.fillRect(0, 0, w, t);
      ctx.fillRect(0, h - b, w, b);
      ctx.fillRect(0, t, (w * left) / 100, h - t - b);
      ctx.fillRect(w - (w * right) / 100, t, (w * right) / 100, h - t - b);
      ctx.globalAlpha = 1;
    };
    img.src = url;
  }, [url, top, bottom, left, right, size]);
  return (
    <canvas
      ref={ref}
      class={`receipts-thumb receipts-thumb--${size}`}
      role="img"
      aria-label={entry.name || undefined}
    />
  );
}

function SeamControl({ work, index }: { work: WorkEntry; index: number }) {
  const v = work.value;
  const value = v.cuts[index] ?? null;
  const busy = !!running.value;
  const set = (cut: number | null) => save(setCut(deps(), work.id, index, cut));
  const base = value ?? v.result?.cuts[index] ?? 0;
  return (
    <div class="receipts-seam" role="group" aria-label={m.seam.label(index + 1)}>
      <span class="receipts-seam__label">{m.seam.label(index + 1)}</span>
      <IconButton
        icon="minus"
        size="sm"
        label={m.seam.less}
        disabled={busy}
        onClick={() => set(Math.max(0, base - 1))}
      />
      <Input
        type="number"
        min={0}
        step={1}
        value={value === null ? '' : String(value)}
        placeholder={m.seam.auto}
        disabled={busy}
        aria-label={`${m.seam.label(index + 1)} (${m.seam.px})`}
        onChange={(s) => {
          // 빈칸 = 자동, 숫자만 저장(중간에 친 '-'·'e' 같은 글자로 0이 되지 않게)
          const t = s.trim();
          if (t === '') set(null);
          else if (/^\d{1,5}$/.test(t)) set(Number(t));
        }}
      />
      <IconButton
        icon="plus"
        size="sm"
        label={m.seam.more}
        disabled={busy}
        onClick={() => set(base + 1)}
      />
      {value !== null && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => set(null)}>
          {m.seam.autoReset}
        </Button>
      )}
      {index === 0 && <HelpIcon>{m.seam.help}</HelpIcon>}
    </div>
  );
}

function PhotoRow({ work, entry, index }: { work: WorkEntry; entry: Entry; index: number }) {
  const v = work.value;
  const busy = !!running.value;
  const active = selected.value === entry.mediaId;
  const failed = failure.value?.entries.includes(entry.mediaId);
  const name = entry.name || m.photo(index + 1);
  return (
    <div
      class={`receipts-row${active ? ' is-active' : ''}${entry.skip ? ' is-skipped' : ''}`}
      role="option"
      aria-selected={active}
      tabIndex={0}
      onClick={() => (selected.value = entry.mediaId)}
      onKeyDown={(e) => e.key === 'Enter' && (selected.value = entry.mediaId)}
    >
      <Badge tone={failed ? 'danger' : 'neutral'}>{index + 1}</Badge>
      <CropThumb entry={entry} size="sm" />
      <span class="receipts-row__name">{name}</span>
      {v.mode === 'manual' && (
        <span onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={entry.skip}
            disabled={busy}
            label={m.skip}
            onChange={(on) => save(setSkip(deps(), work.id, entry.mediaId, on))}
          />
        </span>
      )}
      <IconButton
        icon="chevron-up"
        size="sm"
        label={`${m.up} ${index + 1}`}
        disabled={busy || index === 0}
        onClick={(e: Event) => {
          e.stopPropagation();
          save(moveEntry(deps(), work.id, entry.mediaId, -1));
        }}
      />
      <IconButton
        icon="chevron-down"
        size="sm"
        label={`${m.down} ${index + 1}`}
        disabled={busy || index === v.entries.length - 1}
        onClick={(e: Event) => {
          e.stopPropagation();
          save(moveEntry(deps(), work.id, entry.mediaId, 1));
        }}
      />
      <IconButton
        icon="close"
        size="sm"
        label={`${m.remove} ${index + 1}`}
        disabled={busy}
        onClick={(e: Event) => {
          e.stopPropagation();
          if (selected.value === entry.mediaId) selected.value = null;
          save(removeEntry(deps(), work.id, entry.mediaId));
        }}
      />
    </div>
  );
}

function PhotoList({ work, onAdd }: { work: WorkEntry; onAdd: () => void }) {
  const v = work.value;
  const used = usedEntries(v);
  const seamAfter = new Map(used.slice(0, -1).map((e, k) => [e.mediaId, k]));
  return (
    <Panel class="receipts-photos">
      <div class="receipts-photos__head">
        <strong>{m.list}</strong>
        <Badge>{v.entries.length}</Badge>
        <span class="receipts-spacer" />
        <Button size="sm" variant="ghost" icon="plus" disabled={!!running.value} onClick={onAdd}>
          {m.add}
        </Button>
      </div>
      <div class="receipts-photos__list" role="listbox" aria-label={m.list}>
        {v.entries.map((e, i) => {
          const k = v.mode === 'manual' ? seamAfter.get(e.mediaId) : undefined;
          return (
            <div key={e.mediaId}>
              <PhotoRow work={work} entry={e} index={i} />
              {k !== undefined && <SeamControl work={work} index={k} />}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

// ─── 영역 편집 ───────────────────────────────────────────

const SIDES = ['top', 'bottom', 'left', 'right'] as const;
const NUMBER_DRAFT = /^\d{1,2}(\.\d{0,2})?$/;

/** 입력 중인 문자열은 화면에만 두고("12." 같은 중간 값), 숫자가 되면 저장한다 */
function CropField(props: {
  side: (typeof SIDES)[number];
  value: number;
  disabled: boolean;
  onCommit: (v: number) => void;
}) {
  const shown = String(Math.round(props.value * 100) / 100);
  const [draft, setDraft] = useState(shown);
  const editing = useRef(false);
  useEffect(() => {
    // 프리셋·다른 창 등으로 바뀐 값은 반영한다. 입력 중에는 늦게 도착한 저장 결과로 덮지 않는다
    if (!editing.current) setDraft(shown);
  }, [shown]);
  return (
    <label class="receipts-crop__field">
      <span>{m.crop[props.side]}</span>
      <Input
        type="text"
        inputMode="decimal"
        value={draft}
        disabled={props.disabled}
        aria-label={`${m.crop[props.side]} (%)`}
        onChange={(s) => {
          const t = s.trim();
          setDraft(t);
          if (t === '') props.onCommit(0);
          else if (NUMBER_DRAFT.test(t)) props.onCommit(clampCrop(Number(t)));
        }}
        onFocus={() => (editing.current = true)}
        onBlur={() => {
          editing.current = false;
          setDraft(shown);
        }}
      />
      <span>%</span>
    </label>
  );
}

function CropEditor({ work, entry }: { work: WorkEntry; entry: Entry }) {
  const busy = !!running.value;
  const set = (patch: Partial<Crop>) => save(setCrop(deps(), work.id, entry.mediaId, patch));
  const preset = (id: PresetId) => save(applyPreset(deps(), work.id, id));
  const index = work.value.entries.findIndex((e) => e.mediaId === entry.mediaId);
  return (
    <Panel class="receipts-crop">
      <div class="receipts-photos__head">
        <strong>{m.crop.title}</strong>
        <Badge>{entry.name || m.photo(index + 1)}</Badge>
        <HelpIcon>{m.crop.help}</HelpIcon>
      </div>
      <div class="receipts-crop__body">
        <CropThumb entry={entry} size="lg" />
        <div class="receipts-crop__controls">
          {SIDES.map((side) => (
            <CropField
              key={`${entry.mediaId}-${side}`}
              side={side}
              value={entry.crop[side]}
              disabled={busy}
              onCommit={(v) => set({ [side]: v })}
            />
          ))}
          {cropTooSmall(entry.crop) && <span class="uma-field__error">{m.crop.tooSmall}</span>}
        </div>
      </div>
      <div class="receipts-crop__presets">
        <span>{m.crop.presets}</span>
        <Button size="sm" disabled={busy} onClick={() => preset('factors')}>
          {m.crop.factors}
        </Button>
        <Button size="sm" disabled={busy} onClick={() => preset('skills')}>
          {m.crop.skills}
        </Button>
        <HelpIcon>{m.crop.presetHelp}</HelpIcon>
      </div>
    </Panel>
  );
}

// ─── 결과 ───────────────────────────────────────────────

function ResultView({ work }: { work: WorkEntry }) {
  const platform = usePlatform();
  const v = work.value;
  const r = v.result;
  const url = useMediaUrl(r?.mediaId ?? null, 'original');
  const f = failure.value;
  const busy = !!running.value;

  const savePng = async () => {
    if (!r) return;
    try {
      const blob = await deps().media.get(r.mediaId);
      if (!blob) throw new Error('missing');
      const name = await nextReceiptName(deps());
      const out = await platform.files.save({
        suggestedName: name,
        data: blob,
        filters: [{ name: 'PNG', extensions: ['png'] }],
      });
      if (out.saved) {
        await commitReceiptNumber(deps());
        toast.success(m.result.saved(name));
      }
    } catch {
      toast.error(m.result.saveFailed);
    }
  };
  const toFactors = async () => {
    if (!r) return;
    try {
      await sendToFactors(r.mediaId);
      toast.success(m.result.sentFactors);
    } catch {
      toast.error(m.result.sendFailed);
    }
  };
  const factorsReady = canSendToFactors();

  return (
    <Panel class="receipts-result">
      <div class="receipts-photos__head">
        <strong>{m.result.title}</strong>
        <span class="receipts-spacer" />
        {r && (
          <Button size="sm" icon="download" onClick={() => void savePng()}>
            {m.result.save}
          </Button>
        )}
        {v.link ? (
          <>
            <Button size="sm" onClick={() => finishLinked(work.id, v.link!.returnTo)}>
              {m.result.back}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!r || busy}
              onClick={() => r && finishLinked(work.id, v.link!.returnTo, r.mediaId)}
            >
              {m.result.send}
            </Button>
          </>
        ) : (
          r && (
            <Button
              size="sm"
              disabled={!factorsReady || busy}
              title={factorsReady ? undefined : m.result.unavailable}
              onClick={() => void toFactors()}
            >
              {m.result.toFactors}
            </Button>
          )
        )}
      </div>
      <div class="receipts-status" role="status">
        {busy ? (
          <span>{m.running}</span>
        ) : f ? (
          <span class="uma-field__error">
            {ERROR_MESSAGES[f.code]}
            {f.entries.length > 0 &&
              ` ${m.failedAt(f.entries.map((id) => label(v, id)).join(' → '))}`}
          </span>
        ) : r ? (
          <span class="receipts-summary">
            <span>
              {m.result.order(
                r.order.map((id) => label(v, id)).join(' → '),
                r.manual.some(Boolean),
              )}
            </span>
            <Badge>{m.result.removed(removedPixels(r))}</Badge>
            {r.duplicates.length > 0 && (
              <Badge tone="warn">{m.result.duplicates(r.duplicates.length)}</Badge>
            )}
            <Badge>{m.result.size(r.width, r.height)}</Badge>
            <HelpIcon>{m.result.check}</HelpIcon>
          </span>
        ) : (
          <span class="uma-stat__hint">{v.entries.length >= 2 ? m.stale : m.result.none}</span>
        )}
      </div>
      {r && url && (
        <div class="receipts-output">
          <img src={url} alt={m.result.alt} width={r.width} height={r.height} />
        </div>
      )}
    </Panel>
  );
}

// ─── 화면 ───────────────────────────────────────────────

export default function ReceiptsPage() {
  const platform = usePlatform();
  const work = activeWork.value;

  useEffect(() => {
    if (loaded.value && !work) void ensureWork().catch(() => toast.error(m.saveError));
  }, [loaded.value, work]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = imagesFromClipboard(e);
      if (!files.length || running.value) return;
      e.preventDefault();
      void addToActive(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // 입력이 바뀌면 지난 실패 표시를 지운다
  const key = work
    ? JSON.stringify([work.id, work.value.entries, work.value.cuts, work.value.mode])
    : '';
  useEffect(() => {
    if (!running.value) failure.value = null;
  }, [key]);

  const pick = async () => {
    try {
      const files = await platform.files.open({
        multiple: true,
        filters: [{ name: '이미지', extensions: IMAGE_EXTS }],
      });
      await addToActive(files);
    } catch {
      toast.error(m.addFailed);
    }
  };

  const entries = work?.value.entries ?? [];
  const current = entries.find((e) => e.mediaId === selected.value) ?? entries[0];
  const busy = running.value;
  const used = work ? usedEntries(work.value) : [];

  return (
    <div class="receipts-page">
      <PageHeader
        title={m.title}
        extra={<HelpIcon>{m.captureHelp}</HelpIcon>}
        actions={
          // 빈 작업에서는 본문 빈 상태의 [사진 추가] 하나만 둔다(머리 중복 없음)
          entries.length === 0 && !busy ? undefined : busy ? (
            <Button icon="close" onClick={() => busy.abort()}>
              {m.cancel}
            </Button>
          ) : (
            <>
              <Button icon="plus" onClick={() => void pick()} disabled={!work}>
                {m.add}
              </Button>
              <Button
                variant="primary"
                icon="receipt"
                disabled={!work || used.length < 2 || used.some((e) => cropTooSmall(e.crop))}
                onClick={() => work && void run(work.id)}
              >
                {work?.value.result ? m.rerun : m.run}
              </Button>
            </>
          )
        }
      />
      {work && <WorkBar work={work} />}
      {work && entries.length === 0 ? (
        <Panel>
          <EmptyState
            icon="receipt"
            title={m.empty}
            action={
              <Button variant="primary" icon="plus" onClick={() => void pick()}>
                {m.add}
              </Button>
            }
          />
        </Panel>
      ) : (
        work &&
        current && (
          <div class="receipts-grid">
            <div class="receipts-side">
              <PhotoList work={work} onAdd={() => void pick()} />
              <CropEditor work={work} entry={current} />
            </div>
            <ResultView work={work} />
          </div>
        )
      )}
    </div>
  );
}
