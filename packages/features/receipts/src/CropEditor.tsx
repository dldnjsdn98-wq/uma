import { useEffect, useRef, useState } from 'preact/hooks';
import { Button, Collapsible, HelpIcon, Input } from '@uma/ui';
import { applyPreset, setCrop } from './actions.ts';
import { CropThumb } from './CropThumb.tsx';
import { m } from './messages.ts';
import { clampCrop, cropTooSmall, isCropped, type PresetId } from './presets.ts';
import { deps } from './state.ts';
import type { Crop, Entry, WorkEntry } from './store.ts';
import { cropOpen, running, save, setCropOpen } from './view-state.ts';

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

/** 고른 사진의 목록 영역. 정해 줘야 할 때는 펼쳐 두고, 합친 뒤에는 접는다 */
export function CropEditor({ work, entry }: { work: WorkEntry; entry: Entry }) {
  const busy = !!running.value;
  // 고치는 동안에는 저절로 접히지 않게 연 것으로 기억한다
  const edit = (p: Promise<unknown>) => {
    setCropOpen(work.id, true);
    save(p);
  };
  const set = (patch: Partial<Crop>) => edit(setCrop(deps(), work.id, entry.mediaId, patch));
  const preset = (id: PresetId) => edit(applyPreset(deps(), work.id, id));
  const index = work.value.entries.findIndex((e) => e.mediaId === entry.mediaId);
  return (
    <Collapsible
      look="row"
      plain
      title={m.crop.title}
      value={m.crop.value(work.value.entries.filter(isCropped).length, work.value.entries.length)}
      open={cropOpen(work)}
      onOpenChange={(open) => setCropOpen(work.id, open)}
    >
      <div class="receipts-section receipts-crop">
        <div class="receipts-line">
          <strong>{entry.name || m.photo(index + 1)}</strong>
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
        <div class="receipts-line">
          <span>{m.crop.presets}</span>
          <Button disabled={busy} onClick={() => preset('factors')}>
            {m.crop.factors}
          </Button>
          <Button disabled={busy} onClick={() => preset('skills')}>
            {m.crop.skills}
          </Button>
          <HelpIcon>{m.crop.presetHelp}</HelpIcon>
        </div>
      </div>
    </Collapsible>
  );
}
