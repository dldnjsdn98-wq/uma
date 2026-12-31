import { useEffect, useMemo, useRef } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { ASSET_BASE, usePlatform } from '@uma/runtime';
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  HelpIcon,
  IconButton,
  ImageCard,
  Input,
  Panel,
  Picker,
  ProgressBar,
  Segmented,
  Select,
  Switch,
  toast,
  type PickerOption,
} from '@uma/ui';
import { imagesFromClipboard } from '@uma/workers/image-io';
import { catalog, type ImportKind } from './catalog.ts';
import { clampCrop, type PhotoCrop } from './image-io.ts';
import { m } from './messages.ts';
import { pendingMedia } from './pending.ts';
import {
  addManual,
  chooseAlternative,
  limitBreakOf,
  photosOf,
  selectAll,
  toggle,
  visibleRows,
} from './review.ts';
import {
  activePhoto,
  addFiles,
  addFromMedia,
  apply,
  cancel,
  kind,
  photoIndex,
  photos,
  progress,
  removePhoto,
  review,
  run,
  running,
  selectedCount,
  setCrop,
  setKind,
  showDetail,
  stalePhotos,
  status,
  type Photo,
} from './state.ts';

/** 자르기 미리보기: 제외 영역을 회색으로 덮는다 */
function CropPreview({ photo }: { photo: Photo }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { top, bottom } = photo.crop;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const w = 300;
    const h = Math.round((photo.source.height * w) / photo.source.width);
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(photo.source, 0, 0, w, h);
    const shade = getComputedStyle(c).getPropertyValue('--uma-overlay').trim();
    ctx.fillStyle = shade || 'rgba(0,0,0,.55)'; // uma-style-ok: 캔버스 기본값(토큰 없을 때만)
    ctx.fillRect(0, 0, w, (h * top) / 100);
    ctx.fillRect(0, h - (h * bottom) / 100, w, (h * bottom) / 100);
  }, [photo.source, top, bottom]);
  return <canvas ref={ref} class="import-crop__canvas" aria-label={photo.name} role="img" />;
}

/** 후보 위치의 스크린샷 조각 */
function CropThumb({ bitmap, x, y }: { bitmap: ImageBitmap; x: number; y: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    // 현행과 같은 110×130 조각
    c.width = 110;
    c.height = 130;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 110, 130);
    ctx.drawImage(bitmap, x - 55, y - 65, 110, 130, 0, 0, 110, 130);
  }, [bitmap, x, y]);
  return <canvas ref={ref} class="import-thumb" role="img" aria-label={m.review.thumbAlt} />;
}

function CropControls({ photo }: { photo: Photo }) {
  const set = (patch: Partial<PhotoCrop>) => setCrop(photo.id, { ...photo.crop, ...patch });
  return (
    <div class="import-crop__controls">
      {(['top', 'bottom'] as const).map((side) => (
        <label class="import-crop__field" key={side}>
          <span>{side === 'top' ? m.photo.cropTop : m.photo.cropBottom}</span>
          <Input
            type="number"
            min={0}
            max={95}
            step={1}
            value={String(photo.crop[side])}
            disabled={running.value}
            onChange={(v) => set({ [side]: clampCrop(Number(v)) })}
            aria-label={side === 'top' ? m.photo.cropTop : m.photo.cropBottom}
          />
          <span>%</span>
        </label>
      ))}
      <HelpIcon>{m.photo.cropHelp}</HelpIcon>
    </div>
  );
}

function PhotoStrip() {
  const platform = usePlatform();
  const pick = async () => {
    const files = await platform.files.open({
      multiple: true,
      filters: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    await addFiles(files);
  };
  const list = photos.value;
  const active = list.find((p) => p.id === activePhoto.value) ?? list[0];
  if (!list.length)
    return (
      <Panel>
        <EmptyState
          icon="image"
          title={m.photo.empty}
          action={
            <Button variant="primary" icon="plus" onClick={pick}>
              {m.photo.add}
            </Button>
          }
        />
        <p class="uma-stat__hint">{m.photo.emptyHelp}</p>
      </Panel>
    );
  return (
    <Panel class="import-photos">
      <div class="import-photos__list" role="listbox" aria-label={m.photo.title}>
        {list.map((p, i) => (
          <div
            key={p.id}
            role="option"
            aria-selected={p.id === active?.id}
            tabIndex={0}
            class={`import-photos__item${p.id === active?.id ? ' is-active' : ''}`}
            onClick={() => (activePhoto.value = p.id)}
            onKeyDown={(e) => e.key === 'Enter' && (activePhoto.value = p.id)}
          >
            <Badge tone={p.matchedCrop ? 'ok' : 'neutral'}>{i + 1}</Badge>
            <span class="import-photos__name">{p.name}</span>
            <IconButton
              icon="close"
              label={`${m.photo.remove} ${i + 1}`}
              size="sm"
              disabled={running.value}
              onClick={(e: Event) => {
                e.stopPropagation();
                removePhoto(p.id);
              }}
            />
          </div>
        ))}
        <Button icon="plus" size="sm" variant="ghost" onClick={pick} disabled={running.value}>
          {m.photo.add}
        </Button>
      </div>
      {active && (
        <div class="import-crop">
          <CropPreview photo={active} />
          <CropControls photo={active} />
        </div>
      )}
    </Panel>
  );
}

function ResultRow({ rowKey }: { rowKey: string }) {
  const s = review.value;
  const row = s.rows.find((r) => r.key === rowKey)!;
  const cat = catalog.value;
  const k = kind.value;
  const item = cat?.byId[k].get(row.id);
  const name = item?.label ?? row.id;
  const photo = photos.value.find((p) => p.id === row.photoId);
  const found = photosOf(s, row.id).map((id) => photoIndex(id));
  const options = row.alternatives.map((a) => ({
    value: a.id,
    label:
      (cat?.byId[k].get(a.id)?.label ?? a.id) +
      (showDetail.value ? `, ${m.review.matches(a.count)}` : ''),
  }));
  return (
    <div class="import-row">
      <Checkbox
        checked={s.selected.has(row.id)}
        onChange={(on) => (review.value = toggle(review.value, row.id, on))}
        label={<span class="uma-visually-hidden">{m.review.pick(name)}</span>}
      />
      {photo?.matched && row.at ? (
        <CropThumb bitmap={photo.matched} x={row.at.x} y={row.at.y} />
      ) : (
        <span class="import-thumb" />
      )}
      <ImageCard
        src={assetUrl(k, row.id, 72, ASSET_BASE)}
        alt={name}
        size={48}
        ratio={k === 'supports' ? 0.75 : 1}
        {...(k === 'supports' && row.photoId !== null
          ? { limitBreak: limitBreakOf(s, row.id) }
          : {})}
      />
      <div class="import-row__body">
        <strong>{name}</strong>
        <div class="import-row__meta">
          {row.photoId === null ? (
            <Badge tone="accent">{m.review.manual}</Badge>
          ) : (
            found.map((n) => <Badge key={n}>{m.photo.photoN(n)}</Badge>)
          )}
          {showDetail.value && row.alternatives[0] && (
            <Badge>
              {m.review.matches(row.alternatives.find((a) => a.id === row.id)?.count ?? 0)}
            </Badge>
          )}
        </div>
      </div>
      {options.length > 1 && (
        <Select
          label={m.review.alternative}
          value={row.id}
          options={options}
          onChange={(id) => (review.value = chooseAlternative(review.value, row.key, id))}
        />
      )}
    </div>
  );
}

function Results() {
  const rows = visibleRows(review.value);
  const cat = catalog.value;
  const options: PickerOption[] = useMemo(
    () =>
      (cat?.items[kind.value] ?? []).map((i) => ({
        value: i.id,
        label: i.label,
        keywords: i.keywords,
      })),
    [cat, kind.value],
  );
  const doApply = async () => {
    const r = await apply();
    if (r.ok) toast.success(m.review.applied(r.added));
    else if (r.text) toast.error(r.text);
  };
  return (
    <Panel class="import-results" padded={false}>
      <div class="import-results__bar">
        <strong>
          {m.review.title} {rows.length}
        </strong>
        <HelpIcon>{m.review.help}</HelpIcon>
        <span class="import-spacer" />
        <Switch
          checked={showDetail.value}
          onChange={(v) => (showDetail.value = v)}
          label={m.review.detail}
        />
        <Button
          size="sm"
          variant="ghost"
          onClick={() => (review.value = selectAll(review.value, true))}
        >
          {m.review.selectAll}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => (review.value = selectAll(review.value, false))}
        >
          {m.review.selectNone}
        </Button>
      </div>
      {rows.length ? (
        <div class="import-results__list">
          {rows.map((r) => (
            <ResultRow key={r.key} rowKey={r.key} />
          ))}
        </div>
      ) : (
        <EmptyState icon="search" title={m.review.none} />
      )}
      <div class="import-results__foot">
        <div class="import-results__search">
          <Picker
            label={m.review.search}
            placeholder={m.review.searchPlaceholder}
            mode="popover"
            limit={20}
            options={options}
            value={null}
            onChange={(id) => (review.value = addManual(review.value, id))}
          />
        </div>
        <Button
          variant="primary"
          icon="check"
          disabled={!selectedCount.value || running.value}
          onClick={doApply}
        >
          {selectedCount.value ? m.review.applyN(selectedCount.value) : m.review.apply}
        </Button>
      </div>
    </Panel>
  );
}

export function PhotoImport() {
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = imagesFromClipboard(e);
      if (!files.length || running.value) return;
      e.preventDefault();
      void addFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);
  // 보관함에서 넘어온 사진(imports.openWithImages): 화면이 열려 있는 동안 도착해도 연다
  const pending = pendingMedia.value;
  useEffect(() => {
    if (!pending.length) return;
    pendingMedia.value = [];
    void addFromMedia(pending);
  }, [pending]);
  const stale = stalePhotos.value.length;
  const hasResults = review.value.rows.length > 0;
  return (
    <div class="import-photo">
      <div class="import-toolbar">
        <Segmented<ImportKind>
          label={m.kind.label}
          value={kind.value}
          onChange={setKind}
          items={[
            { value: 'cards', label: m.kind.cards },
            { value: 'supports', label: m.kind.supports },
          ]}
        />
        <span class="import-spacer" />
        {running.value ? (
          <Button icon="close" onClick={cancel}>
            {m.photo.cancel}
          </Button>
        ) : (
          <Button
            variant="primary"
            icon="search"
            disabled={!photos.value.length || !stale}
            onClick={() => void run()}
          >
            {hasResults && stale ? m.photo.rerun : m.photo.run}
          </Button>
        )}
      </div>
      {(status.value || progress.value) && (
        <div class="import-status" role="status">
          {progress.value ? (
            <ProgressBar
              value={progress.value.value}
              max={progress.value.max}
              label={status.value?.text}
            />
          ) : (
            <span class={status.value?.tone === 'error' ? 'uma-field__error' : ''}>
              {status.value?.text}
            </span>
          )}
        </div>
      )}
      <div class="import-photo__grid">
        <PhotoStrip />
        {(hasResults || photos.value.some((p) => p.matchedCrop)) && <Results />}
      </div>
    </div>
  );
}
