import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import {
  videoFileSource,
  type CaptureSourceInfo,
  type FrameSource,
  type NormRect,
  type RgbaPixels,
} from '@uma/capture';
import type { LimitBreak } from '@uma/schema';
import { ASSET_BASE, intents, usePlatform } from '@uma/runtime';
import {
  Badge,
  Button,
  Checkbox,
  Chip,
  Dialog,
  EmptyState,
  HelpIcon,
  IconButton,
  ImageCard,
  Input,
  LimitBreakMarks,
  Panel,
  Popover,
  Select,
  Tabs,
  toast,
} from '@uma/ui';
import { appSettings } from '@uma/feature-shell/selectors';
import { catalog } from './catalog.ts';
import { diagText } from '@uma/capture';
import type { AndroidGameArea } from '@uma/capture/android';
import {
  chooseCandidate,
  editFactor,
  editLimitBreak,
  factorConfident,
  factorName,
  factorRows,
  factorStars,
  isNewRow,
  isPicked,
  ownId,
  ownLimitBreak,
  ownScore,
  pickAll,
  rowsOf,
  togglePick,
  type FactorRow,
  type LiveTarget,
  type OwnRow,
} from './live-review.ts';
import {
  applyLive,
  changeThreshold,
  dismissIndividualChange,
  ended,
  frames,
  lastMs,
  lastFrame,
  live,
  manualArea,
  pauseLive,
  paused,
  preview,
  removePending,
  resetLive,
  screenKind,
  sendPending,
  session,
  settings,
  startLive,
  stopLive,
  summary,
  changes,
  diagEnabled,
  newCounts,
  ownedNow,
} from './live-state.ts';
import { m } from './messages.ts';

/** RGBA 썸네일(메모리) */
function Thumb({ img, label }: { img?: RgbaPixels | undefined; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !img) return;
    c.width = img.width;
    c.height = img.height;
    c.getContext('2d')!.putImageData(
      new ImageData(new Uint8ClampedArray(img.data), img.width, img.height),
      0,
      0,
    );
  }, [img]);
  return img ? (
    <canvas ref={ref} class="import-live__thumb" role="img" aria-label={label} />
  ) : (
    <span class="import-live__thumb" />
  );
}

function Preview() {
  const ref = useRef<HTMLCanvasElement>(null);
  const bmp = preview.value;
  useEffect(() => {
    const c = ref.current;
    if (!c || !bmp) return;
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0);
  }, [bmp]);
  return (
    <canvas ref={ref} class="import-live__preview" role="img" aria-label={m.live.previewAlt} />
  );
}

function SourcePicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const platform = usePlatform();
  const [list, setList] = useState<CaptureSourceInfo[] | null>(null);
  useEffect(() => {
    if (!open || !platform.capture) return;
    setList(null);
    void platform.capture.listSources().then(setList, () => setList([]));
  }, [open]);
  const pick = async (s: CaptureSourceInfo) => {
    onClose();
    await connect(() => platform.capture!.start(s.id, { label: s.name }));
  };
  return (
    <Dialog open={open} onClose={onClose} title={m.live.pickTitle} size="lg">
      {list && !list.length && <EmptyState icon="activity" title={m.live.pickEmpty} />}
      <div class="import-live__sources" role="list">
        {(list ?? []).map((s) => (
          <button
            key={s.id}
            type="button"
            role="listitem"
            class="import-live__source uma-panel"
            onClick={() => void pick(s)}
          >
            {s.thumbnail ? (
              <img src={s.thumbnail} alt="" />
            ) : (
              <span class="import-live__source-blank" />
            )}
            <span class="import-live__source-name">{s.name}</span>
            {s.remembered && <Badge tone="accent">{m.live.remembered}</Badge>}
          </button>
        ))}
      </div>
    </Dialog>
  );
}

async function connect(start: () => Promise<FrameSource | null>) {
  try {
    const src = await start();
    if (src) await startLive(src);
    return !!src;
  } catch {
    toast.error(m.live.failed);
    return false;
  }
}

function AreaControl() {
  const area = manualArea.value;
  const pct = area
    ? {
        top: area[1] * 100,
        left: area[0] * 100,
        bottom: (1 - area[1] - area[3]) * 100,
        right: (1 - area[0] - area[2]) * 100,
      }
    : { top: 0, bottom: 0, left: 0, right: 0 };
  const set = (side: keyof typeof pct, v: number) => {
    const n = { ...pct, [side]: Math.min(45, Math.max(0, Number.isFinite(v) ? v : 0)) };
    if (!n.top && !n.bottom && !n.left && !n.right) {
      manualArea.value = null;
      return;
    }
    const r: NormRect = [
      n.left / 100,
      n.top / 100,
      1 - (n.left + n.right) / 100,
      1 - (n.top + n.bottom) / 100,
    ];
    manualArea.value = r;
  };
  return (
    <Popover
      label={m.live.area}
      trigger={
        <Button size="sm" variant="ghost" icon="sliders">
          {m.live.area} ·{' '}
          {area ? `${Math.round(pct.top)}/${Math.round(pct.bottom)}%` : m.live.areaAuto}
        </Button>
      }
    >
      <div class="import-live__area">
        {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
          <label class="import-crop__field" key={side}>
            <span>{m.live.areaSides[side]}</span>
            <Input
              type="number"
              min={0}
              max={45}
              step={1}
              value={String(Math.round(pct[side]))}
              onChange={(v) => set(side, Number(v))}
              aria-label={m.live.areaSides[side]}
            />
            <span>%</span>
          </label>
        ))}
        <HelpIcon>{m.live.areaHelp}</HelpIcon>
      </div>
    </Popover>
  );
}

function Toolbar() {
  const platform = usePlatform();
  const cap = platform.capture;
  const [picker, setPicker] = useState(false);
  const [remembered, setRemembered] = useState<string | null>(null);
  const s = session.value;
  // 다른 창을 고르면 main이 그 이름을 기억한다: 연결이 바뀔 때마다 다시 읽는다
  useEffect(() => {
    void cap?.remembered().then(setRemembered, () => undefined);
  }, [cap, s]);
  const openVideo = async () => {
    const [file] = await platform.files.open({
      filters: [{ name: '영상', extensions: ['mp4', 'webm', 'mov', 'mkv'] }],
    });
    if (file) await startLive(videoFileSource(file, { fps: 3, label: file.name }));
  };
  const connectMain = async () => {
    if (!cap) return;
    if (cap.picker === 'browser') return void connect(() => cap.start());
    if (remembered) {
      const ok = await connect(() => cap.start());
      if (!ok) {
        toast.error(m.live.windowGone);
        setPicker(true);
      }
      return;
    }
    setPicker(true);
  };
  return (
    <div class="import-toolbar">
      {s ? (
        <>
          <Badge
            tone={paused.value ? 'neutral' : 'ok'}
            icon={s.source.kind === 'video' ? 'upload' : 'activity'}
          >
            {s.source.label}
          </Badge>
          <Button size="sm" onClick={() => pauseLive(!paused.value)}>
            {paused.value ? m.live.resume : m.live.pause}
          </Button>
          <Button size="sm" variant="ghost" icon="close" onClick={stopLive}>
            {m.live.disconnect}
          </Button>
        </>
      ) : (
        <>
          {cap && (
            <Button variant="primary" icon="activity" onClick={() => void connectMain()}>
              {cap.picker === 'browser'
                ? m.live.share
                : remembered
                  ? m.live.connectRemembered(remembered)
                  : m.live.connect}
            </Button>
          )}
          {cap?.picker === 'app' && remembered && (
            <Button variant="ghost" onClick={() => setPicker(true)}>
              {m.live.otherWindow}
            </Button>
          )}
          <Button icon="upload" onClick={() => void openVideo()}>
            {m.live.video}
          </Button>
        </>
      )}
      <span class="import-spacer" />
      <AreaControl />
      <label class="import-crop__field">
        <span>{m.live.threshold}</span>
        <Input
          type="number"
          min={0}
          max={100}
          step={5}
          value={String(Math.round(live.value.threshold * 100))}
          onChange={(v) => void changeThreshold(Number(v) / 100)}
          aria-label={m.live.threshold}
        />
        <span>%</span>
        <HelpIcon>{m.live.thresholdHelp}</HelpIcon>
      </label>
      <SourcePicker open={picker} onClose={() => setPicker(false)} />
    </div>
  );
}

function Status() {
  const s = session.value;
  // 개발용 진단: 안드로이드 + 설정 '개발 중 기능'일 때만(폰 프로필 보정용)
  const showDiag = usePlatform().kind === 'android' && appSettings.value.showPreview;
  // 진단 줄을 보일 때만 판정 진단(후보별 탐침 결과)을 계산한다
  useEffect(() => {
    diagEnabled.value = showDiag;
    return () => {
      diagEnabled.value = false;
    };
  }, [showDiag]);
  const kind = screenKind.value;
  if (!s)
    return (
      <Panel class="import-live__status">
        <EmptyState
          icon="activity"
          title={
            ended.value ? (ended.value === 'error' ? m.live.endedError : m.live.ended) : m.live.idle
          }
          action={<HelpIcon>{m.live.idleHelp}</HelpIcon>}
        />
      </Panel>
    );
  return (
    <Panel class="import-live__status">
      <Preview />
      <div class="import-live__state" role="status">
        <strong>{paused.value ? m.live.paused : kind ? m.live.kinds[kind] : m.live.waiting}</strong>
        <span class="uma-stat__hint">{m.live.frames(frames.value, lastMs.value)}</span>
        {showDiag && lastFrame.value && (
          <span class="uma-stat__hint uma-num">
            {diagText(
              lastFrame.value,
              (s.source as { gameArea?: () => AndroidGameArea | null }).gameArea?.(),
            )}
          </span>
        )}
        {ended.value === 'ended' && s.source.kind === 'video' && (
          <Badge tone="ok">{m.live.videoDone}</Badge>
        )}
      </div>
    </Panel>
  );
}

const LB_OPTIONS = [
  { value: 'null', label: m.live.lbUnknown },
  ...[0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: `${n}돌` })),
];

function OwnRowView({ row, target }: { row: OwnRow; target: 'cards' | 'supports' }) {
  const s = live.value;
  const cat = catalog.value;
  const id = ownId(row);
  const name = cat?.byId[target].get(id)?.label ?? id;
  const lb = ownLimitBreak(row);
  return (
    <div class="import-row import-live__row">
      <Checkbox
        checked={isPicked(s, row)}
        onChange={(on) => (live.value = togglePick(live.value, row.key, on))}
        label={<span class="uma-visually-hidden">{m.review.pick(name)}</span>}
      />
      <Thumb img={row.thumb} label={m.review.thumbAlt} />
      <ImageCard
        src={assetUrl(target, id, 72, ASSET_BASE)}
        alt={name}
        size={48}
        ratio={target === 'supports' ? 0.75 : 1}
      />
      <div class="import-row__body">
        <strong>{name}</strong>
        <div class="import-row__meta">
          <Badge tone={ownScore(row) >= s.threshold ? 'ok' : 'warn'}>
            {m.live.score(Math.round(ownScore(row) * 100))}
          </Badge>
          {ownedNow.value && isNewRow(row, ownedNow.value) && (
            <Badge tone="accent" icon="plus">
              {m.live.newBadge}
            </Badge>
          )}
          {target === 'supports' && <LimitBreakMarks value={lb} />}
        </div>
      </div>
      <div class="import-live__controls">
        {target === 'supports' && (
          <Select
            label={m.live.limitBreak}
            value={String(lb)}
            options={LB_OPTIONS}
            onChange={(v) =>
              (live.value = editLimitBreak(
                live.value,
                row.key,
                (v === 'null' ? null : Number(v)) as LimitBreak,
              ))
            }
          />
        )}
        {row.alternatives.length > 1 && (
          <Select
            label={m.review.alternative}
            value={id}
            options={row.alternatives.map((a) => ({
              value: a.id,
              label: `${cat?.byId[target].get(a.id)?.label ?? a.id} · ${Math.round(a.score * 100)}%`,
            }))}
            onChange={(v) => (live.value = chooseCandidate(live.value, row.key, v))}
          />
        )}
      </div>
    </div>
  );
}

const STAR_OPTIONS = [1, 2, 3].map((n) => ({ value: String(n), label: '★'.repeat(n) }));

function FactorRowView({ row }: { row: FactorRow }) {
  const s = live.value;
  const name = factorName(row);
  const stars = factorStars(row);
  return (
    <div class="import-row import-live__row">
      <Checkbox
        checked={isPicked(s, row)}
        onChange={(on) => (live.value = togglePick(live.value, row.key, on))}
        label={<span class="uma-visually-hidden">{m.review.pick(name ?? m.live.unnamed)}</span>}
      />
      <Thumb img={row.thumb} label={m.review.thumbAlt} />
      <div class="import-row__body">
        <Input
          value={name ?? ''}
          placeholder={m.live.unnamed}
          aria-label={m.live.factorName}
          onChange={(v) =>
            v.trim() && (live.value = editFactor(live.value, row.key, { name: v.trim() }))
          }
        />
        <div class="import-row__meta">
          {row.conflict && !row.edit ? (
            <Badge tone="warn" icon="warning">
              {m.live.conflict}
            </Badge>
          ) : (
            <Badge tone={factorConfident(row) ? 'ok' : 'neutral'}>
              {m.live.votes(row.votes.name, row.votes.total)}
            </Badge>
          )}
          {row.conflict && !row.edit && <HelpIcon>{m.live.conflictHelp}</HelpIcon>}
          {row.raw[0] && row.raw[0] !== name && <span class="uma-stat__hint">{row.raw[0]}</span>}
        </div>
      </div>
      <div class="import-live__controls">
        <Select
          label={m.live.stars}
          value={stars ? String(stars) : ''}
          options={stars ? STAR_OPTIONS : [{ value: '', label: '?' }, ...STAR_OPTIONS]}
          onChange={(v) =>
            v && (live.value = editFactor(live.value, row.key, { stars: Number(v) as 1 | 2 | 3 }))
          }
        />
      </div>
    </div>
  );
}

function Review() {
  const [tab, setTab] = useState<LiveTarget>('cards');
  const [onlyNew, setOnlyNew] = useState(false);
  const s = live.value;
  const owned = ownedNow.value;
  const fresh = tab === 'factors' ? null : (newCounts.value?.[tab] ?? null);
  const filterNew = onlyNew && !!owned && !!fresh?.kinds;
  const ownRows = (t: 'cards' | 'supports') => {
    const all = rowsOf(s, t);
    return filterNew && owned ? all.filter((r) => isNewRow(r, owned)) : all;
  };
  const cards = rowsOf(s, 'cards');
  const supports = rowsOf(s, 'supports');
  const factors = factorRows(s);
  const sum = summary.value;
  // 새 종류 후보가 처음 들어오면 그 탭을 연다
  const counts = { cards: cards.length, supports: supports.length, factors: factors.length };
  const prev = useRef(counts);
  useEffect(() => {
    const p = prev.current;
    if (!counts[tab]) {
      const first = (['cards', 'supports', 'factors'] as const).find((t) => counts[t] && !p[t]);
      if (first) setTab(first);
    }
    prev.current = counts;
  });
  const total = sum.cards + sum.supports + sum.factors;
  const doApply = async () => {
    const r = await applyLive(['cards', 'supports', 'factors']);
    if (r.ok) toast.success(r.text);
    else if (r.text) toast.error(r.text);
  };
  const shown = tab === 'factors' ? null : ownRows(tab);
  const rows = shown ?? factors;
  return (
    <Panel class="import-results" padded={false}>
      {s.individualChange && (
        <div class="import-results__bar import-live__notice" role="alert">
          <Badge tone="warn" icon="warning">
            {m.live.individual}
          </Badge>
          <IconButton
            icon="close"
            size="sm"
            label={m.live.remove}
            onClick={dismissIndividualChange}
          />
        </div>
      )}
      <div class="import-results__bar">
        <Tabs<LiveTarget>
          label={m.review.title}
          value={tab}
          onChange={setTab}
          items={[
            { value: 'cards', label: `${m.live.tabs.cards} ${cards.length}` },
            { value: 'supports', label: `${m.live.tabs.supports} ${supports.length}` },
            { value: 'factors', label: `${m.live.tabs.factors} ${factors.length}` },
          ]}
        />
        {fresh && fresh.kinds > 0 && (
          <>
            <Chip
              icon="filter"
              selected={filterNew}
              onClick={() => setOnlyNew(!filterNew)}
              title={m.live.newOnly}
            >
              {m.live.newKinds(fresh.kinds, fresh.picked)}
            </Chip>
            <HelpIcon>{m.live.newHelp(fresh.hidden)}</HelpIcon>
          </>
        )}
        <span class="import-spacer" />
        <Button
          size="sm"
          variant="ghost"
          onClick={() => (live.value = pickAll(live.value, tab, true))}
        >
          {m.review.selectAll}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => (live.value = pickAll(live.value, tab, false))}
        >
          {m.review.selectNone}
        </Button>
        <HelpIcon>{tab === 'supports' ? m.live.lbHelp : m.review.help}</HelpIcon>
      </div>
      {rows.length ? (
        <div class="import-results__list">
          {tab === 'factors'
            ? factors.map((r) => <FactorRowView key={r.key} row={r} />)
            : (shown ?? []).map((r) => (
                <OwnRowView key={r.key} row={r} target={tab as 'cards' | 'supports'} />
              ))}
        </div>
      ) : (
        <EmptyState icon="search" title={m.live.empty} />
      )}
      <div class="import-results__foot">
        <span>
          {changes.value && total
            ? m.live.changes(changes.value.added, changes.value.limitBreaks, changes.value.factors)
            : m.live.summary(sum.cards, sum.supports, sum.limitBreaks, sum.factors)}
        </span>
        <span class="import-spacer" />
        <Button
          size="sm"
          variant="ghost"
          onClick={resetLive}
          disabled={!cards.length && !supports.length && !factors.length}
        >
          {m.live.reset}
        </Button>
        <Button variant="primary" icon="check" disabled={!total} onClick={() => void doApply()}>
          {total ? m.live.applyN(total) : m.live.apply}
        </Button>
      </div>
    </Panel>
  );
}

function PendingFactors() {
  const list = settings.value.value.pendingFactors;
  const canSend = useMemo(() => intents.has('factors.addIndividual'), [list]);
  if (!list.length) return null;
  return (
    <Panel class="import-live__pending">
      <div class="import-results__bar">
        <strong>{m.live.pending}</strong>
        <HelpIcon>{m.live.pendingHelp}</HelpIcon>
      </div>
      {list.map((p) => (
        <div class="import-results__bar" key={p.id}>
          <span>
            {m.live.pendingSet(p.factors.length, p.createdAt.slice(0, 16).replace('T', ' '))}
          </span>
          <span class="import-spacer" />
          <Button size="sm" disabled={!canSend} onClick={() => void sendPending(p.id)}>
            {m.live.send}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void removePending(p.id)}>
            {m.live.remove}
          </Button>
        </div>
      ))}
    </Panel>
  );
}

export function LiveImport() {
  return (
    <div class="import-photo">
      <Toolbar />
      <div class="import-photo__grid">
        <div class="import-live__side">
          <Status />
          <PendingFactors />
        </div>
        <Review />
      </div>
    </div>
  );
}
