/**
 * 버블 패널의 "가져오기" 카드(T19): 실시간 보유·인자 인식 중이면 패널 위쪽에 상태를 보인다.
 * 앱이 `overlay.publish('imports', LiveStatus)`로 보낸 숫자·이름만 그린다(프레임·그림 없음).
 */
import { useEffect, useState } from 'preact/hooks';
import { Badge, Button } from '@uma/ui';
import type { LiveStatus } from '@uma/feature-import/selectors';
import { M } from './messages.ts';

export const isLiveStatus = (v: unknown): v is LiveStatus =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as LiveStatus).running === 'boolean' &&
  typeof (v as LiveStatus).screen === 'string' &&
  !!(v as LiveStatus).counts;

export function ImportCard(props: {
  subscribe: (cb: (data: unknown) => void) => () => void;
  onPause: (paused: boolean) => void;
}) {
  const [s, setS] = useState<LiveStatus | null>(null);
  useEffect(() => props.subscribe((d) => setS(isLiveStatus(d) ? d : null)), [props.subscribe]);
  if (!s?.running) return null;
  return (
    <section class="android-import" aria-label={M.title}>
      <div class="android-import__row">
        <strong>{M.title}</strong>
        <Badge tone={s.paused ? 'warn' : 'accent'}>{s.screen}</Badge>
        <span class="android-import__spacer" />
        <Button size="sm" variant="ghost" onClick={() => props.onPause(!s.paused)}>
          {s.paused ? M.resume : M.pause}
        </Button>
      </div>
      <div class="android-import__row uma-num">
        {M.counts(s.counts.cards, s.counts.supports, s.counts.factors)}
      </div>
      {s.reroll && <div class="android-import__row uma-num">{s.reroll}</div>}
      {s.diag && <div class="android-import__diag uma-muted uma-num">{s.diag}</div>}
    </section>
  );
}
