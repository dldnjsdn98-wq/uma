import { useState } from 'preact/hooks';
import type { Goal } from '@uma/schema/goal';
import { Badge, Button, Checkbox, Dialog } from '@uma/ui';
import { deleteGoals } from './actions.ts';
import { m } from './messages.ts';

/**
 * 삭제 확인. 목표가 둘 이상이면 같은 창에서 더 골라 한 번에 지운다(지금 목표는 골라 둔다).
 * 열릴 때마다 새로 그려 고른 것이 남지 않는다.
 */
export function DeleteDialog({
  goals,
  current,
  onClose,
}: {
  goals: readonly Goal[];
  current: Goal;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set([current.id]));
  const many = goals.length > 1;
  const chosen = goals.filter((g) => picked.has(g.id));
  const toggle = (id: string, on: boolean) =>
    setPicked((cur) => new Set(on ? [...cur, id] : [...cur].filter((x) => x !== id)));

  return (
    <Dialog
      open
      onClose={onClose}
      title={many ? m.removeMany : m.removeConfirm(current.name)}
      size={many ? 'md' : 'sm'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {m.editor.cancel}
          </Button>
          <Button
            variant="danger"
            disabled={chosen.length === 0}
            onClick={() => {
              onClose();
              void deleteGoals(chosen.map((g) => g.id));
            }}
          >
            {chosen.length > 1 ? m.removeCount(chosen.length) : m.remove}
          </Button>
        </>
      }
    >
      {many && (
        <div class="goal-section">
          <Checkbox
            checked={chosen.length === goals.length}
            onChange={(on) => setPicked(new Set(on ? goals.map((g) => g.id) : []))}
            label={m.selectAll}
          />
          <ul class="goal-picks" aria-label={m.list}>
            {goals.map((g) => (
              <li key={g.id} class="goal-row">
                <Checkbox
                  checked={picked.has(g.id)}
                  onChange={(on) => toggle(g.id, on)}
                  label={g.name}
                />
                {g.id === current.id && <Badge>{m.current}</Badge>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  );
}
