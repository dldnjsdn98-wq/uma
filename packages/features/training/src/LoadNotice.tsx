import { Button, Notice } from '@uma/ui';
import { useState } from 'preact/hooks';
import { loadFailed, retryLoad } from './data.ts';
import { m } from './messages.ts';

/** 자료를 못 불러왔을 때: 무엇을 못 읽었는지와 [다시 시도]. 읽은 자료로 되는 기능은 그대로 쓴다 */
export function LoadNotice() {
  const { base, events } = loadFailed.value;
  const [busy, setBusy] = useState(false);
  if (!base && !events) return null;
  return (
    <div class="training-bar" role="status">
      <Notice tone="warn">{base ? m.load.base : m.load.events}</Notice>
      <Button
        size="sm"
        loading={busy}
        onClick={() => {
          setBusy(true);
          void retryLoad().finally(() => setBusy(false));
        }}
      >
        {m.load.retry}
      </Button>
    </div>
  );
}
