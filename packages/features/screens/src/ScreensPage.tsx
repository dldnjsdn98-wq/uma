import { useComputed, useSignal } from '@preact/signals';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { IntentName, MediaId } from '@uma/schema';
import { intents, navigate, persisted, usePlatform } from '@uma/runtime';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  Dialog,
  Drawer,
  EmptyState,
  Field,
  HelpIcon,
  IconButton,
  ImageCard,
  Input,
  PageHeader,
  Panel,
  Popover,
  SearchInput,
  Segmented,
  Skeleton,
  Switch,
  toast,
} from '@uma/ui';
import {
  addScreens,
  isImageFile,
  removeScreens,
  updateScreen,
  type ScreenPatch,
} from './actions.ts';
import { m } from './messages.ts';
import {
  addTags,
  columnsFor,
  filterScreens,
  gridWindow,
  tagCounts,
  type ScreenSort,
} from './query.ts';
import { deps, entries, loaded } from './state.ts';
import {
  folderImportStore,
  MEMO_MAX,
  NAME_MAX,
  type ScreenEntry,
  type ScreenSource,
} from './store.ts';
import { forgetThumb, useOriginal, useThumb } from './thumbs.ts';
import './screens.css';

/** 격자 칸: ImageCard 112, 비율 3:4(세로 스크린샷이 많다) */
const CELL = 112;
const RATIO = 0.75;
const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'];

const KST = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const kstLabel = (iso: string) => KST.format(new Date(iso));
const titleOf = (e: ScreenEntry) => e.value.name || kstLabel(e.value.createdAt);
const sizeLabel = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.ceil(bytes / 1024)}KB`;

// ─── 추가(파일·붙여넣기·끌어 놓기) ─────────────────────

async function addFiles(files: readonly Blob[], source: ScreenSource) {
  if (files.length === 0) return;
  try {
    const r = await addScreens(deps(), files, source);
    if (r.added.length) toast.success(m.added(r.added.length));
    if (r.rejected) toast.error(m.rejected(r.rejected));
    if (r.tooLarge) toast.error(m.tooLarge(r.tooLarge));
  } catch {
    toast.error(m.addFailed);
  }
}

function usePasteAndDrop() {
  const dragging = useSignal(false);
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter(isImageFile);
      if (files.length === 0) return; // 글자 붙여넣기는 그대로 둔다
      e.preventDefault();
      void addFiles(files, 'paste');
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  return {
    dragging,
    handlers: {
      onDragOver: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        dragging.value = true;
      },
      onDragLeave: (e: DragEvent) => {
        const to = e.relatedTarget as Node | null;
        if (!to || !(e.currentTarget as Node).contains(to)) dragging.value = false;
      },
      onDrop: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragging.value = false;
        void addFiles([...(e.dataTransfer?.files ?? [])], 'drop');
      },
    },
  };
}

// ─── 가상 격자 ─────────────────────────────────────────

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null; // 창 전체가 스크롤된다
}

interface GridProps {
  items: readonly ScreenEntry[];
  selecting: boolean;
  selected: ReadonlySet<string>;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
}

/** 보이는 줄만 DOM에 둔다(1000장이어도 화면에 있는 수십 칸). */
function VirtualGrid({ items, selecting, selected, onOpen, onToggle }: GridProps) {
  const ref = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({
    width: 800,
    top: 0,
    viewport: 900,
    rowHeight: CELL / RATIO + 12,
    gap: 12,
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    let scroller: HTMLElement | null = null;
    const measure = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const base = scroller ? scroller.getBoundingClientRect().top : 0;
      const viewport = scroller ? scroller.clientHeight : window.innerHeight;
      const rows = rowsRef.current;
      const gap = rows ? parseFloat(getComputedStyle(rows).rowGap) || 0 : 12;
      const tile = rows?.firstElementChild as HTMLElement | null;
      const rowHeight = tile ? tile.offsetHeight + gap : CELL / RATIO + gap;
      setView((v) => {
        const next = { width: rect.width, top: base - rect.top, viewport, rowHeight, gap };
        return Object.keys(next).every(
          (k) => Math.abs(next[k as keyof typeof next] - v[k as keyof typeof v]) < 1,
        )
          ? v
          : next;
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    scroller = scrollParent(el);
    const target: HTMLElement | Window = scroller ?? window;
    target.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    ro?.observe(el);
    measure();
    return () => {
      target.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      ro?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const columns = columnsFor(view.width, CELL, view.gap);
  const win = gridWindow({
    count: items.length,
    columns,
    rowHeight: view.rowHeight,
    scrollTop: view.top,
    viewport: view.viewport,
    overscan: 3,
  });
  const rowsStyle = {
    '--screens-cols': String(columns),
    '--screens-cell': `${CELL}px`,
    transform: `translateY(${win.offset}px)`,
  } as Record<string, string>;

  return (
    <div
      ref={ref}
      class="screens-grid"
      style={{ height: `${win.total}px` }}
      role="list"
      aria-label={m.count(items.length)}
      data-testid="screens-grid"
    >
      <div ref={rowsRef} class="screens-grid__rows" style={rowsStyle}>
        {items.slice(win.start, win.end).map((e) => (
          <Tile
            key={e.id}
            entry={e}
            selected={selecting ? selected.has(e.id) : undefined}
            onClick={() => (selecting ? onToggle(e.id) : onOpen(e.id))}
          />
        ))}
      </div>
    </div>
  );
}

function Tile({
  entry,
  selected,
  onClick,
}: {
  entry: ScreenEntry;
  selected: boolean | undefined;
  onClick: () => void;
}) {
  const src = useThumb(entry.value.mediaId);
  return (
    <div role="listitem" data-testid="screens-tile">
      <ImageCard
        src={src}
        alt={titleOf(entry)}
        size={CELL}
        ratio={RATIO}
        selected={selected}
        onClick={onClick}
        overlay={
          selected ? (
            <span class="screens-check">
              <Badge tone="accent" icon="check">
                {m.select}
              </Badge>
            </span>
          ) : undefined
        }
      />
    </div>
  );
}

// ─── 보내기 ────────────────────────────────────────────

type SendTarget = 'imports' | 'receipts' | 'factors';
const SEND_INTENT: Record<SendTarget, IntentName> = {
  imports: 'imports.openWithImages',
  receipts: 'receipts.openWithImages',
  factors: 'factors.addIndividual',
};

async function send(target: SendTarget, images: MediaId[]): Promise<boolean> {
  try {
    if (target === 'imports') await intents.send('imports.openWithImages', { images });
    else if (target === 'receipts') {
      // 영수증은 사용자가 작업을 마칠 때 결과가 돌아오므로 기다리지 않는다(T11, 총괄 확정)
      intents
        .send('receipts.openWithImages', { images, returnTo: '/screens' })
        .catch(() => toast.error(m.send.failed));
      toast.success(m.send.sentReceipts);
      return true;
    } else await intents.send('factors.addIndividual', { images, source: 'screens' });
    toast.success(m.send.sent);
    return true;
  } catch {
    toast.error(m.send.failed);
    return false;
  }
}

function SendButtons({ images, onSent }: { images: MediaId[]; onSent?: () => void }) {
  const targets: SendTarget[] = ['imports', 'receipts', 'factors'];
  return (
    <>
      {targets.map((t) => {
        const available = intents.has(SEND_INTENT[t]);
        return (
          <Button
            key={t}
            size="sm"
            disabled={!available || images.length === 0}
            title={available ? undefined : m.send.unavailable}
            onClick={async () => {
              if (await send(t, images)) onSent?.();
            }}
          >
            {m.send[t]}
          </Button>
        );
      })}
    </>
  );
}

// ─── 상세(드로어) ───────────────────────────────────────

interface DetailProps {
  entry: ScreenEntry | null;
  onClose: () => void;
  onZoom: () => void;
  onDelete: () => void;
}

/** 사진마다 새로 만들어(key) 초안 상태가 앞 사진에서 넘어오지 않게 한다. */
function DetailDrawer(props: DetailProps) {
  if (!props.entry) return null;
  return <DetailPanel key={props.entry.id} {...props} entry={props.entry} />;
}

function DetailPanel({ entry, onClose, onZoom, onDelete }: DetailProps & { entry: ScreenEntry }) {
  const [name, setName] = useState(entry.value.name);
  const [memo, setMemo] = useState(entry.value.memo);
  const [tagDraft, setTagDraft] = useState('');
  const src = useThumb(entry.value.mediaId);

  const v = entry.value;
  const save = async (patch: ScreenPatch) => {
    try {
      await updateScreen(deps(), entry.id, patch);
    } catch {
      toast.error(m.detail.saveFailed);
    }
  };
  // 입력 직후 Enter가 와도 놓치지 않게 화면 상태 대신 입력칸의 현재 값을 쓴다
  const commitTags = (raw: string) => {
    const next = addTags(v.tags, raw);
    setTagDraft('');
    if (next.length !== v.tags.length) void save({ tags: next });
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title={titleOf(entry)}
      footer={
        <div class="screens-actions">
          <SendButtons images={[v.mediaId]} />
          <span class="screens-actions__spacer" />
          <Button variant="danger" size="sm" icon="trash" onClick={onDelete}>
            {m.remove.action}
          </Button>
        </div>
      }
    >
      <div class="screens-detail">
        <button type="button" class="screens-preview" onClick={onZoom} aria-label={m.detail.open}>
          {src ? <img src={src} alt={titleOf(entry)} /> : <Skeleton height={240} />}
        </button>
        <Field label={m.detail.name}>
          {(fid) => (
            <Input
              id={fid}
              value={name}
              maxLength={NAME_MAX}
              placeholder={kstLabel(v.createdAt)}
              onChange={setName}
              onBlur={(e: FocusEvent) => {
                const next = (e.currentTarget as HTMLInputElement).value.trim();
                if (next !== v.name) void save({ name: next });
              }}
              onKeyDown={(e: KeyboardEvent) =>
                e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()
              }
            />
          )}
        </Field>
        <Field label={m.detail.tags}>
          {(fid) => (
            <div class="screens-detail">
              {v.tags.length > 0 && (
                <div class="screens-tags">
                  {v.tags.map((t) => (
                    <Chip
                      key={t}
                      icon="close"
                      title={m.detail.removeTag(t)}
                      onClick={() => void save({ tags: v.tags.filter((x) => x !== t) })}
                    >
                      {t}
                    </Chip>
                  ))}
                </div>
              )}
              <Input
                id={fid}
                value={tagDraft}
                placeholder={m.detail.tagInput}
                onChange={setTagDraft}
                onBlur={(e: FocusEvent) => {
                  const raw = (e.currentTarget as HTMLInputElement).value;
                  if (raw.trim()) commitTags(raw);
                }}
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key === 'Enter' && !e.isComposing) {
                    e.preventDefault();
                    commitTags((e.currentTarget as HTMLInputElement).value);
                  }
                }}
              />
            </div>
          )}
        </Field>
        <Field label={m.detail.memo}>
          {(fid) => (
            <Input
              id={fid}
              value={memo}
              maxLength={MEMO_MAX}
              onChange={setMemo}
              onBlur={(e: FocusEvent) => {
                const next = (e.currentTarget as HTMLInputElement).value;
                if (next !== v.memo) void save({ memo: next });
              }}
            />
          )}
        </Field>
        <div class="screens-tags" aria-label={m.detail.info}>
          <Badge>{m.detail.size(v.width, v.height)}</Badge>
          <Badge>{sizeLabel(v.size)}</Badge>
          <Badge>{kstLabel(v.createdAt)}</Badge>
        </div>
      </div>
    </Drawer>
  );
}

// ─── 크게 보기(라이트박스) ──────────────────────────────

function Lightbox({
  list,
  index,
  onIndex,
  onClose,
}: {
  list: readonly ScreenEntry[];
  index: number | null;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const entry = index === null ? null : (list[index] ?? null);
  const src = useOriginal(entry?.value.mediaId ?? null);
  const go = useCallback(
    (d: number) => {
      if (index === null || list.length === 0) return;
      onIndex((index + d + list.length) % list.length);
    },
    [index, list.length, onIndex],
  );
  useLayoutEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entry, go]);
  if (!entry || index === null) return null;
  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={titleOf(entry)}
      titleExtra={<Badge>{m.lightbox.position(index + 1, list.length)}</Badge>}
      footer={
        <div class="screens-actions">
          <IconButton icon="chevron-left" label={m.lightbox.prev} onClick={() => go(-1)} />
          <IconButton icon="chevron-right" label={m.lightbox.next} onClick={() => go(1)} />
        </div>
      }
    >
      <div class="screens-lightbox">
        {src ? <img src={src} alt={titleOf(entry)} /> : <Skeleton height={320} />}
      </div>
    </Dialog>
  );
}

// ─── 스크린샷 폴더(데스크톱) ───────────────────────────

const folderSettings = persisted(folderImportStore);

type PlatformFolders = NonNullable<ReturnType<typeof usePlatform>['folders']>;

function FolderMenu({ folders }: { folders: PlatformFolders }) {
  const [dir, setDir] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    folders
      .get()
      .then((f) => alive && setDir(f.screenshots))
      .catch(() => alive && setDir(null));
    return () => {
      alive = false;
    };
  }, [folders]);
  const enabled = folderSettings.value.value.enabled;

  const choose = () =>
    folders
      .choose('screenshots')
      .then((f) => f && setDir(f.screenshots))
      .catch(() => toast.error(m.folder.chooseFailed));
  const setEnabled = (on: boolean) => {
    if (on && !dir) {
      toast.error(m.folder.needFolder);
      return;
    }
    void folderSettings.update((s) => ({ ...s, enabled: on }));
  };

  return (
    <Popover
      align="end"
      label={m.folder.menu}
      trigger={
        <IconButton
          icon="import"
          label={m.folder.menu}
          variant={enabled ? 'secondary' : 'ghost'}
          data-testid="screens-folder-menu"
        />
      }
    >
      <div class="screens-folder">
        <div class="screens-folder__row">
          <Switch checked={enabled} onChange={setEnabled} label={m.folder.auto} />
          <HelpIcon>{m.folder.autoHelp}</HelpIcon>
        </div>
        <Field label={m.folder.menu}>
          {(id) => (
            <Input
              id={id}
              readOnly
              value={dir ?? ''}
              placeholder={m.folder.unset}
              title={dir ?? ''}
              onChange={() => {}}
            />
          )}
        </Field>
        <div class="screens-folder__row">
          {dir && (
            <Button
              size="sm"
              icon="external"
              onClick={() =>
                void folders.open('screenshots').catch(() => toast.error(m.folder.openFailed))
              }
            >
              {m.folder.open}
            </Button>
          )}
          <Button size="sm" onClick={() => void choose()}>
            {dir ? m.folder.change : m.folder.choose}
          </Button>
        </div>
      </div>
    </Popover>
  );
}

// ─── 화면 ──────────────────────────────────────────────

export default function ScreensPage() {
  const platform = usePlatform();
  const text = useSignal('');
  const tags = useSignal<readonly string[]>([]);
  const sort = useSignal<ScreenSort>('new');
  const selecting = useSignal(false);
  const selected = useSignal<ReadonlySet<string>>(new Set());
  const openId = useSignal<string | null>(null);
  const zoom = useSignal<number | null>(null);
  const confirmIds = useSignal<string[] | null>(null);
  const { dragging, handlers } = usePasteAndDrop();

  const all = entries.value;
  const tagList = useComputed(() => tagCounts(entries.value));
  const visible = useComputed(() =>
    filterScreens(entries.value, { text: text.value, tags: tags.value, sort: sort.value }),
  );
  const list = visible.value;
  const open = openId.value ? (all.find((e) => e.id === openId.value) ?? null) : null;
  const selectedIds = list.filter((e) => selected.value.has(e.id));

  const pick = async () => {
    const files = await platform.files.open({
      filters: [{ name: '이미지', extensions: IMAGE_EXTS }],
      multiple: true,
    });
    await addFiles(files, 'file');
  };
  const toggleTag = (t: string) => {
    tags.value = tags.value.includes(t) ? tags.value.filter((x) => x !== t) : [...tags.value, t];
  };
  const toggleSelect = (id: string) => {
    const next = new Set(selected.value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selected.value = next;
  };
  const endSelect = () => {
    selecting.value = false;
    selected.value = new Set();
  };
  const doDelete = async () => {
    const ids = confirmIds.value ?? [];
    confirmIds.value = null;
    const media = ids.map((id) => all.find((e) => e.id === id)?.value.mediaId);
    try {
      const n = await removeScreens(deps(), ids);
      media.forEach((mid) => mid && forgetThumb(mid));
      toast.success(m.remove.done(n));
    } catch {
      toast.error(m.send.failed);
    }
    if (openId.value && ids.includes(openId.value)) openId.value = null;
    zoom.value = null;
    endSelect();
  };

  return (
    <div class="screens-page" {...handlers}>
      <PageHeader
        title={m.title}
        extra={
          <>
            {all.length > 0 && <Badge>{m.count(all.length)}</Badge>}{' '}
            <HelpIcon>{m.pasteHelp}</HelpIcon>
          </>
        }
        actions={
          <>
            {all.length > 0 && (
              <Button
                variant="ghost"
                icon={selecting.value ? 'check' : undefined}
                onClick={() => {
                  if (selecting.value) endSelect();
                  else {
                    openId.value = null;
                    selecting.value = true;
                  }
                }}
              >
                {selecting.value ? m.done : m.select}
              </Button>
            )}
            {platform.has('folderWatch') && platform.folders && (
              <FolderMenu folders={platform.folders} />
            )}
            {intents.has('receipts.openWithImages') && (
              // 영수증 합치기 바로 가기(#14). 사진을 골라 보내려면 [선택] → [영수증]
              <Button icon="receipt" onClick={() => navigate('/receipts')}>
                {m.receipts}
              </Button>
            )}
            {/* 빈 보관함에서는 본문 빈 상태의 [추가] 하나만 둔다(#24) */}
            {all.length > 0 && (
              <Button variant="primary" icon="plus" onClick={pick}>
                {m.add}
              </Button>
            )}
          </>
        }
      />

      {all.length > 0 && (
        <div class="screens-toolbar">
          <div class="screens-toolbar__search">
            <SearchInput
              label={m.search}
              placeholder={m.search}
              value={text.value}
              onChange={(v) => (text.value = v)}
            />
          </div>
          <Segmented
            label={m.sort.label}
            value={sort.value}
            onChange={(v) => (sort.value = v)}
            items={[
              { value: 'new', label: m.sort.new },
              { value: 'old', label: m.sort.old },
            ]}
          />
        </div>
      )}
      {tagList.value.length > 0 && (
        <ChipGroup label={m.tagsFilter}>
          {tagList.value.slice(0, 20).map(({ tag, count }) => (
            <Chip
              key={tag}
              selected={tags.value.includes(tag)}
              count={count}
              onClick={() => toggleTag(tag)}
            >
              {tag}
            </Chip>
          ))}
        </ChipGroup>
      )}

      {selecting.value && (
        <Panel class="screens-selectbar">
          <Badge tone="accent">{m.selected(selectedIds.length)}</Badge>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => (selected.value = new Set(list.map((e) => e.id)))}
          >
            {m.selectAll}
          </Button>
          <span class="screens-selectbar__spacer" />
          <SendButtons images={selectedIds.map((e) => e.value.mediaId)} onSent={endSelect} />
          <Button
            size="sm"
            variant="danger"
            icon="trash"
            disabled={selectedIds.length === 0}
            onClick={() => (confirmIds.value = selectedIds.map((e) => e.id))}
          >
            {m.remove.action}
          </Button>
        </Panel>
      )}

      {!loaded.value ? (
        <Skeleton height={160} />
      ) : all.length === 0 ? (
        <EmptyState
          icon="image"
          title={m.empty}
          action={
            <Button variant="primary" icon="plus" onClick={pick}>
              {m.add}
            </Button>
          }
        />
      ) : list.length === 0 ? (
        <EmptyState
          icon="search"
          title={m.noMatch}
          action={
            <Button
              onClick={() => {
                text.value = '';
                tags.value = [];
              }}
            >
              {m.clearFilter}
            </Button>
          }
        />
      ) : (
        <VirtualGrid
          items={list}
          selecting={selecting.value}
          selected={selected.value}
          onOpen={(id) => (openId.value = id)}
          onToggle={toggleSelect}
        />
      )}

      <DetailDrawer
        entry={open}
        onClose={() => (openId.value = null)}
        onZoom={() => {
          const i = list.findIndex((e) => e.id === openId.value);
          zoom.value = i >= 0 ? i : null;
        }}
        onDelete={() => open && (confirmIds.value = [open.id])}
      />
      <Lightbox
        list={list}
        index={zoom.value}
        onIndex={(i) => {
          zoom.value = i;
          openId.value = list[i]?.id ?? openId.value;
        }}
        onClose={() => (zoom.value = null)}
      />
      <Dialog
        open={confirmIds.value !== null}
        size="sm"
        onClose={() => (confirmIds.value = null)}
        title={m.remove.title(confirmIds.value?.length ?? 1)}
        footer={
          <>
            <Button onClick={() => (confirmIds.value = null)}>{m.remove.cancel}</Button>
            <Button variant="danger" icon="trash" onClick={doDelete}>
              {m.remove.confirm}
            </Button>
          </>
        }
      >
        {m.remove.body}
      </Dialog>

      {dragging.value && (
        <div class="screens-drop" aria-hidden="true">
          <Panel>
            <EmptyState icon="upload" title={m.dropHint} />
          </Panel>
        </div>
      )}
    </div>
  );
}
