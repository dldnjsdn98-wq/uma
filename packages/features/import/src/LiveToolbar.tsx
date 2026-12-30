/** 실시간 인식 도구 막대(CAP-01): 창·영상 연결, 일시정지, 인식 영역, 자동 선택 기준 */
import { useEffect, useState } from 'preact/hooks';
import {
  videoFileSource,
  type CaptureSourceInfo,
  type FrameSource,
  type NormRect,
} from '@uma/capture';
import { usePlatform } from '@uma/runtime';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  HelpIcon,
  IconButton,
  Input,
  Popover,
  toast,
} from '@uma/ui';
import { connecting, connectWith } from './connect.ts';
import {
  changeThreshold,
  live,
  manualArea,
  pauseLive,
  paused,
  saveScreen,
  session,
  stopLive,
} from './live-state.ts';
import { m } from './messages.ts';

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

/** 연결한다. 고르지 않았거나 실패하면 false(실패는 알린다). 이미 연결하는 중이면 아무 일도 하지 않고 true */
async function connect(start: () => Promise<FrameSource | null>): Promise<boolean> {
  try {
    return (await connectWith(start)) !== 'cancelled';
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

/** 지금 화면 한 장을 보관함에 넣는다(누를 때만) */
function SaveScreen() {
  const [saving, setSaving] = useState(false);
  const text = m.live.snapshot;
  const save = async () => {
    setSaving(true);
    const r = await saveScreen();
    setSaving(false);
    if (r.status === 'saved') toast.success(text.saved(Math.round(r.ageMs / 1000), r.exact));
    else if (r.status === 'failed') toast.error(text.failed);
    else toast.show(text[r.status], { tone: 'warning' });
  };
  return (
    <IconButton
      size="sm"
      icon="image"
      label={text.action}
      disabled={saving}
      onClick={() => void save()}
    />
  );
}

export function LiveToolbar() {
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
    if (file) await connect(async () => videoFileSource(file, { fps: 3, label: file.name }));
  };
  const connectMain = async () => {
    // 연결된 직후 화면이 바뀌기 전에 들어온 누름: 같은 공유를 다시 받아 바꾸면 그 공유가 꺼진다
    if (!cap || session.value) return;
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
          {s.source.kind !== 'video' && <SaveScreen />}
          <Button size="sm" variant="ghost" icon="close" onClick={stopLive}>
            {m.live.disconnect}
          </Button>
        </>
      ) : (
        <>
          {cap && (
            <Button
              variant="primary"
              icon="activity"
              loading={connecting.value}
              onClick={() => void connectMain()}
            >
              {cap.picker === 'browser'
                ? m.live.share
                : remembered
                  ? m.live.connectRemembered(remembered)
                  : m.live.connect}
            </Button>
          )}
          {cap?.picker === 'app' && remembered && (
            <Button variant="ghost" disabled={connecting.value} onClick={() => setPicker(true)}>
              {m.live.otherWindow}
            </Button>
          )}
          <Button icon="upload" disabled={connecting.value} onClick={() => void openVideo()}>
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
