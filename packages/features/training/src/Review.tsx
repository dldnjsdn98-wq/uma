/** 확인 필요(대조 못 한 인식) 목록과, 이벤트·스킬을 직접 고르는 대화상자. 힌트·남은 이벤트·선택지 탭이 같이 쓴다 */
import { remainingEvents } from '@uma/domain/training';
import { Badge, Button, Dialog, Panel, Picker } from '@uma/ui';
import { useMemo, useState } from 'preact/hooks';
import { deckEvents, names, skills } from './data.ts';
import { m } from './messages.ts';
import { ownerLabel } from './model.ts';
import { assignEvent, assignHint, rejectEntry, state } from './state.ts';

export function Unresolved({ kind }: { kind: 'event' | 'hint' }) {
  const list = state.value.unresolved.filter((u) =>
    kind === 'hint' ? u.kind !== 'event' : u.kind === 'event',
  );
  const [target, setTarget] = useState<string | null>(null);
  if (!list.length) return null;
  return (
    <Panel>
      <div class="training-bar">
        <Badge tone="warn" icon="warning">
          {m.review.title}
        </Badge>
      </div>
      <ul class="training-rows">
        {list.map((u) => (
          <li key={u.key} class="training-row">
            <span class="training-row__main">{u.text}</span>
            <Button size="sm" variant="ghost" onClick={() => setTarget(u.key)}>
              {kind === 'event' ? m.review.eventPick : m.review.skillPick}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => rejectEntry(u.key)}>
              {m.review.reject}
            </Button>
          </li>
        ))}
      </ul>
      {kind === 'event' ? (
        <EventPickDialog
          open={!!target}
          onClose={() => setTarget(null)}
          onPick={(id) => {
            if (target) assignEvent(target, id);
            setTarget(null);
          }}
        />
      ) : (
        <SkillPickDialog
          open={!!target}
          onClose={() => setTarget(null)}
          onPick={(id) => {
            if (target) assignHint(target, id);
            setTarget(null);
          }}
        />
      )}
    </Panel>
  );
}

export function EventPickDialog({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const idx = deckEvents.value?.index;
  const options = useMemo(
    () =>
      (idx?.all ?? []).map((e) => ({
        value: e.event.id,
        label: e.event.step ? `${e.event.nameKo} (${e.event.step})` : e.event.nameKo,
        description: ownerLabel(e.owner, names),
      })),
    [idx],
  );
  return (
    <Dialog open={open} onClose={onClose} title={m.review.eventPick} size="md">
      <Picker
        label={m.review.eventPick}
        options={options}
        value={null}
        onChange={onPick}
        mode="inline"
        autoFocus
      />
    </Dialog>
  );
}

export function SkillPickDialog({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const options = useMemo(() => {
    const ids = new Set<string>();
    // 덱 이벤트가 주는 힌트 스킬을 먼저
    for (const o of deckEvents.value ? remainingEvents(state.value, deckEvents.value.index) : [])
      for (const e of o.events) for (const h of e.hints) if (h.skillId) ids.add(h.skillId);
    return [...ids]
      .map((id) => skills.value?.byId(id))
      .filter((s): s is NonNullable<typeof s> => !!s)
      .map((s) => ({ value: s.id, label: s.name }));
  }, [open, deckEvents.value]);
  return (
    <Dialog open={open} onClose={onClose} title={m.review.skillPick} size="md">
      <Picker
        label={m.review.skillPick}
        options={options}
        value={null}
        onChange={onPick}
        mode="inline"
        autoFocus
      />
    </Dialog>
  );
}
