import { Badge, Button, Checkbox, HelpIcon, IconButton, Input, Panel } from '@uma/ui';
import { moveEntry, nudgeCut, removeEntry, setCut, setSkip } from './actions.ts';
import { CropThumb } from './CropThumb.tsx';
import { m } from './messages.ts';
import { deps } from './state.ts';
import type { Entry, WorkEntry } from './store.ts';
import { failureOf, running, save, selected } from './view-state.ts';
import { usedEntries } from './work-store.ts';

function SeamControl({ work, index }: { work: WorkEntry; index: number }) {
  const value = work.value.cuts[index] ?? null;
  const busy = !!running.value;
  const set = (cut: number | null) => save(setCut(deps(), work.id, index, cut));
  const nudge = (delta: number) => save(nudgeCut(deps(), work, index, delta));
  return (
    <div class="receipts-seam" role="group" aria-label={m.seam.label(index + 1)}>
      <span class="receipts-seam__label">{m.seam.label(index + 1)}</span>
      <IconButton
        icon="minus"
        size="sm"
        label={m.seam.less}
        disabled={busy}
        onClick={() => nudge(-1)}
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
        onClick={() => nudge(1)}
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

function PhotoRow(props: { work: WorkEntry; entry: Entry; index: number; failed: boolean }) {
  const { work, entry, index, failed } = props;
  const v = work.value;
  const busy = !!running.value;
  const active = selected.value === entry.mediaId;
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

export function PhotoList({ work, onAdd }: { work: WorkEntry; onAdd: () => void }) {
  const v = work.value;
  const failed = failureOf(work)?.entries;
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
              <PhotoRow work={work} entry={e} index={i} failed={!!failed?.includes(e.mediaId)} />
              {k !== undefined && <SeamControl work={work} index={k} />}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
