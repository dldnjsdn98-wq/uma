import { Button } from '@uma/ui';
import { m } from '../messages.ts';
import { confirmOne } from '../model.ts';
import type { Runner } from '../store.ts';

/** 사진에서 읽은 값 하나를 맞다고 확인한다. 이미 확인했으면 보이지 않는다 */
export function ConfirmButton({
  runner,
  edit,
  field,
  name,
}: {
  runner: Runner;
  edit: (fn: (r: Runner) => Runner) => void;
  /** `stat:speed` 같은 열쇠(model.ts) */
  field: string;
  name: string;
}) {
  if (!runner.review.includes(field)) return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      icon="warning"
      aria-label={m.editor.confirmOne(name)}
      onClick={() => edit((r) => confirmOne(r, field))}
    >
      {m.editor.pending}
    </Button>
  );
}
