/**
 * 버블 패널의 "가져오기" 카드(T19): 실시간 보유·인자 인식 중이면 패널 위쪽에 상태를 보인다.
 * 앱이 `overlay.publish('imports', LiveStatus)`로 보낸 숫자·이름만 그린다(프레임·그림 없음).
 */
import { useEffect, useState } from 'preact/hooks';
import { Badge, Button, IconButton } from '@uma/ui';
import type { LiveStatus } from '@uma/feature-import/selectors';
import { eventOnScreen } from '../event-on-screen.ts';
import { M } from './messages.ts';
import type { AppliedOwn } from './protocol.ts';

type ImportData = LiveStatus & { applied?: AppliedOwn | null };

export const isLiveStatus = (v: unknown): v is ImportData =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as LiveStatus).running === 'boolean' &&
  typeof (v as LiveStatus).screen === 'string' &&
  !!(v as LiveStatus).counts;

type Subscribe = (cb: (data: unknown) => void) => () => void;

export function ImportCard(props: {
  subscribe: Subscribe;
  /** 육성 오버레이 값: 이벤트 화면이면 저장 제안을 접어 선택지를 밀어내지 않는다 */
  subscribeTraining: Subscribe;
  onPause: (paused: boolean) => void;
  onApply: () => void;
}) {
  const [s, setS] = useState<ImportData | null>(null);
  const [event, setEvent] = useState(false);
  useEffect(() => props.subscribe((d) => setS(isLiveStatus(d) ? d : null)), [props.subscribe]);
  useEffect(
    () => props.subscribeTraining((d) => setEvent(eventOnScreen(d) === true)),
    [props.subscribeTraining],
  );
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
      {!event && (
        <OwnFactors own={s.own ?? null} applied={s.applied ?? null} onApply={props.onApply} />
      )}
      {s.diag && <div class="android-import__diag uma-muted uma-num">{s.diag}</div>}
    </section>
  );
}

type Own = NonNullable<LiveStatus['own']>;
/** 누른 뒤 답이 오지 않으면 단추를 다시 쓸 수 있게 하는 시간(ms) */
const ANSWER_MS = 10_000;

/**
 * 본인 인자 저장 제안과 결과(T19b). 저장은 누를 때만 한다. 닫으면 값이 바뀔 때까지 나오지 않는다.
 * 결과는 저장할 것이 다시 생기면(다음 개체를 읽으면) 제안으로 바뀐다. 실패하거나 일부만 저장했으면 함께 보인다.
 */
function OwnFactors(props: { own: Own | null; applied: AppliedOwn | null; onApply: () => void }) {
  const { own, applied, onApply } = props;
  const ready = own?.ready ?? 0;
  const key = [applied?.id, own?.name, ready, own?.check].join();
  const [closed, setClosed] = useState<string | null>(null);
  /** 누를 때의 결과 번호. 번호가 바뀌면 답이 온 것이다 */
  const [asked, setAsked] = useState<number | null>(null);
  const last = applied?.id ?? 0;
  const busy = asked === last;
  useEffect(() => {
    if (!busy) return undefined;
    const t = setTimeout(() => setAsked(null), ANSWER_MS);
    return () => clearTimeout(t);
  }, [busy]);
  const result = applied && (!ready || applied.partial || applied.saved === null) ? applied : null;
  if (closed === key || (!ready && !result)) return null;
  const skipped = ready ? (own?.check ?? 0) : (result?.skipped ?? 0);
  return (
    <div class="android-import__own" role="group" aria-label={M.own}>
      <div class="android-import__head">
        <div class="android-import__row">
          {result && (
            <span role="status">
              <Badge tone={result.saved === null || result.partial ? 'warn' : 'ok'}>
                {result.saved === null
                  ? M.applyFailed
                  : result.partial
                    ? M.appliedPartly(result.saved)
                    : M.applied(result.saved)}
              </Badge>
            </span>
          )}
          {ready > 0 && (
            <>
              <span class="android-import__name">{own?.name ?? M.own}</span>
              <span class="uma-num">{M.lines(ready)}</span>
            </>
          )}
        </div>
        <IconButton size="sm" icon="close" label={M.close} onClick={() => setClosed(key)} />
      </div>
      {skipped > 0 && (
        <div class="uma-muted uma-num">{ready ? M.willSkip(skipped) : M.didSkip(skipped)}</div>
      )}
      {ready > 0 && (
        <Button
          size="sm"
          variant="primary"
          block
          loading={busy}
          onClick={() => {
            if (busy) return; // 두 번 저장하지 않는다
            setAsked(last);
            onApply();
          }}
        >
          {M.apply}
        </Button>
      )}
    </div>
  );
}
