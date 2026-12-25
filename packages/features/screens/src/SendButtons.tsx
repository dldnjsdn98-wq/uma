import type { IntentName, MediaId } from '@uma/schema';
import { intents } from '@uma/runtime';
import { Button, toast } from '@uma/ui';
import { m } from './messages.ts';

type SendTarget = 'imports' | 'receipts' | 'factors';
const SEND_INTENT: Record<SendTarget, IntentName> = {
  imports: 'imports.openWithImages',
  receipts: 'receipts.openWithImages',
  factors: 'factors.addIndividual',
};
const TARGETS: readonly SendTarget[] = ['imports', 'receipts', 'factors'];

async function send(target: SendTarget, images: MediaId[]): Promise<boolean> {
  try {
    if (target === 'receipts') {
      // 영수증은 사용자가 작업을 마칠 때 결과가 돌아오므로 기다리지 않는다(T11, 총괄 확정)
      intents
        .send('receipts.openWithImages', { images, returnTo: '/screens' })
        .catch(() => toast.error(m.send.failed));
      toast.success(m.send.sentReceipts);
      return true;
    }
    if (target === 'imports') await intents.send('imports.openWithImages', { images });
    else await intents.send('factors.addIndividual', { images, source: 'screens' });
    toast.success(m.send.sent);
    return true;
  } catch {
    toast.error(m.send.failed);
    return false;
  }
}

/** 다른 기능으로 보내기. 받는 기능이 없으면 버튼이 꺼진다. */
export function SendButtons({ images, onSent }: { images: MediaId[]; onSent?: () => void }) {
  return (
    <>
      {TARGETS.map((t) => {
        const available = intents.has(SEND_INTENT[t]);
        return (
          <Button
            key={t}
            size="sm"
            disabled={!available || images.length === 0}
            title={available ? undefined : m.send.unavailable}
            onClick={async () => {
              if (await send(t, images)) onSent?.();
            }}
          >
            {m.send[t]}
          </Button>
        );
      })}
    </>
  );
}
