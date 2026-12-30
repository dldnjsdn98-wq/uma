import { useComputed, useSignal, type Signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { intents, navigate, usePlatform } from '@uma/runtime';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  Dialog,
  EmptyState,
  HelpIcon,
  PageHeader,
  Panel,
  SearchInput,
  Segmented,
  Skeleton,
  toast,
} from '@uma/ui';
import { removeScreens } from './actions.ts';
import { addFiles, usePasteAndDrop } from './add-files.ts';
import { DetailDrawer } from './DetailDrawer.tsx';
import { FolderMenu } from './FolderMenu.tsx';
import { Lightbox } from './Lightbox.tsx';
import { m } from './messages.ts';
import { filterScreens, tagCounts, type ScreenSort } from './query.ts';
import { SendButtons } from './SendButtons.tsx';
import { deps, entries, loadState, retryLoad } from './state.ts';
import type { ScreenEntry } from './store.ts';
import { forgetThumb } from './thumbs.ts';
import { VirtualGrid } from './VirtualGrid.tsx';
import './screens.css';

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'];

/** 검색, 정렬, 여러 장 고르기 */
function Toolbar({
  text,
  sort,
  selecting,
  onSelecting,
}: {
  text: Signal<string>;
  sort: Signal<ScreenSort>;
  selecting: boolean;
  onSelecting: (on: boolean) => void;
}) {
  return (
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
      <span class="screens-toolbar__select">
        <Button
          variant="ghost"
          icon={selecting ? 'check' : undefined}
          onClick={() => onSelecting(!selecting)}
        >
          {selecting ? m.done : m.select}
        </Button>
      </span>
    </div>
  );
}

/** 많이 쓴 태그 20개. 고른 태그를 모두 가진 사진만 보인다. */
function TagFilter({ tags }: { tags: Signal<readonly string[]> }) {
  const tagList = useComputed(() => tagCounts(entries.value));
  if (tagList.value.length === 0) return null;
  const toggle = (t: string) => {
    tags.value = tags.value.includes(t) ? tags.value.filter((x) => x !== t) : [...tags.value, t];
  };
  return (
    <div class="screens-tagfilter">
      <ChipGroup label={m.tagsFilter}>
        {tagList.value.slice(0, 20).map(({ tag, count }) => (
          <Chip
            key={tag}
            selected={tags.value.includes(tag)}
            count={count}
            onClick={() => toggle(tag)}
          >
            {tag}
          </Chip>
        ))}
      </ChipGroup>
    </div>
  );
}

/** 고른 사진 보내기·삭제 */
function SelectBar({
  picked,
  onSelectAll,
  onSent,
  onDelete,
}: {
  picked: readonly ScreenEntry[];
  onSelectAll: () => void;
  onSent: () => void;
  onDelete: () => void;
}) {
  return (
    <Panel class="screens-selectbar">
      <Badge tone="accent">{m.selected(picked.length)}</Badge>
      <Button size="sm" variant="ghost" onClick={onSelectAll}>
        {m.selectAll}
      </Button>
      <div class="screens-selectbar__actions">
        <SendButtons images={picked.map((e) => e.value.mediaId)} onSent={onSent} />
        <Button
          size="sm"
          variant="ghost"
          icon="trash"
          disabled={picked.length === 0}
          onClick={onDelete}
        >
          {m.remove.action}
        </Button>
      </div>
    </Panel>
  );
}

/** 삭제 확인. `ids`가 null이면 닫혀 있다. */
function DeleteDialog({
  ids,
  onClose,
  onConfirm,
}: {
  ids: readonly string[] | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={ids !== null}
      size="sm"
      onClose={onClose}
      title={m.remove.title(ids?.length ?? 1)}
      footer={
        <>
          <Button onClick={onClose}>{m.remove.cancel}</Button>
          <Button variant="danger" icon="trash" onClick={onConfirm}>
            {m.remove.confirm}
          </Button>
        </>
      }
    >
      {m.remove.body}
    </Dialog>
  );
}

export default function ScreensPage() {
  const platform = usePlatform();
  const text = useSignal('');
  const tags = useSignal<readonly string[]>([]);
  const sort = useSignal<ScreenSort>('new');
  const selecting = useSignal(false);
  const selected = useSignal<ReadonlySet<string>>(new Set());
  const openId = useSignal<string | null>(null);
  /** 크게 보는 사진. 순서는 새 사진이 들어오면 밀리므로 id로 기억한다 */
  const zoomId = useSignal<string | null>(null);
  const confirmIds = useSignal<string[] | null>(null);
  const { dragging, handlers } = usePasteAndDrop();

  const all = entries.value;
  const visible = useComputed(() =>
    filterScreens(entries.value, { text: text.value, tags: tags.value, sort: sort.value }),
  );
  const list = visible.value;
  const open = openId.value ? (all.find((e) => e.id === openId.value) ?? null) : null;
  const zoomIndex = zoomId.value ? list.findIndex((e) => e.id === zoomId.value) : -1;
  // 목록에서 빠지면 닫은 것으로 친다(다시 들어왔을 때 저절로 열리지 않게)
  useEffect(() => {
    if (zoomId.value && zoomIndex < 0) zoomId.value = null;
  });
  const picked = list.filter((e) => selected.value.has(e.id));

  const pick = async () => {
    const files = await platform.files.open({
      filters: [{ name: '이미지', extensions: IMAGE_EXTS }],
      multiple: true,
    });
    await addFiles(files, 'file');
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
      toast.error(m.remove.failed);
    }
    if (openId.value && ids.includes(openId.value)) openId.value = null;
    zoomId.value = null;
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
        <Toolbar
          text={text}
          sort={sort}
          selecting={selecting.value}
          onSelecting={(on) => {
            if (!on) return endSelect();
            openId.value = null;
            selecting.value = true;
          }}
        />
      )}
      <TagFilter tags={tags} />

      {selecting.value && (
        <SelectBar
          picked={picked}
          onSelectAll={() => (selected.value = new Set(list.map((e) => e.id)))}
          onSent={endSelect}
          onDelete={() => (confirmIds.value = picked.map((e) => e.id))}
        />
      )}

      {loadState.value === 'failed' ? (
        <EmptyState
          icon="warning"
          title={m.loadFailed}
          action={<Button onClick={retryLoad}>{m.retry}</Button>}
        />
      ) : loadState.value === 'loading' ? (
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
        onZoom={() => (zoomId.value = openId.value)}
        onDelete={() => open && (confirmIds.value = [open.id])}
      />
      <Lightbox
        list={list}
        index={zoomIndex >= 0 ? zoomIndex : null}
        onIndex={(i) => {
          zoomId.value = openId.value = list[i]?.id ?? null;
        }}
        onClose={() => (zoomId.value = null)}
      />
      <DeleteDialog
        ids={confirmIds.value}
        onClose={() => (confirmIds.value = null)}
        onConfirm={doDelete}
      />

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
