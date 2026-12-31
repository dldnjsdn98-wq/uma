/**
 * 버블 패널의 "가져오기" 카드(T19): 실시간 보유·인자 인식 중이면 패널 위쪽에 상태를 보인다. 육성 화면을 읽는 중에 편 패널에서는
 * 추천을 밀어내지 않게 맨 아래에 한 줄로 접어 둔다(T28 G4).
 * 앱이 `overlay.publish('imports', LiveStatus)`로 보낸 숫자·이름만 그린다(프레임·그림 없음).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { Badge, Button, Collapsible, Icon, IconButton } from '@uma/ui';
import type { LiveStatus } from '@uma/feature-import/selectors';
import { eventOnScreen } from '../event-on-screen.ts';
import { M } from './messages.ts';
import type { OwnOutcome } from './protocol.ts';

/** training: 육성 화면을 읽는 중(배지와 같은 판단) */
type ImportData = LiveStatus & { outcome?: OwnOutcome | null; training?: boolean };

export const isLiveStatus = (v: unknown): v is ImportData =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as LiveStatus).running === 'boolean' &&
  typeof (v as LiveStatus).screen === 'string' &&
  !!(v as LiveStatus).counts;

/** 가렸다는 신호가 이만큼(ms) 이어져야 알리고, 이만큼 없어야 거둔다: 스크롤하는 동안 잠깐씩 바뀌어도 깜박이지 않는다 */
const COVERED_ON_MS = 700;
const COVERED_OFF_MS = 1500;

/** 값이 정한 시간 동안 그대로일 때만 따라간다 */
function useSteady(on: boolean): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (on === shown) return undefined;
    const t = setTimeout(() => setShown(on), on ? COVERED_ON_MS : COVERED_OFF_MS);
    return () => clearTimeout(t);
  }, [on, shown]);
  return shown;
}

type Subscribe = (cb: (data: unknown) => void) => () => void;

export function ImportCard(props: {
  subscribe: Subscribe;
  /** 육성 오버레이 값: 이벤트 화면이면 저장 제안을 접어 선택지를 밀어내지 않는다 */
  subscribeTraining: Subscribe;
  /** 패널을 펴고 접을 때 */
  subscribeExpanded: (cb: (on: boolean) => void) => () => void;
  onPause: (paused: boolean) => void;
  onApply: () => void;
  onUndo: () => void;
  onOpenApp: () => void;
}) {
  const [s, setS] = useState<ImportData | null>(null);
  const [event, setEvent] = useState(false);
  useEffect(() => props.subscribe((d) => setS(isLiveStatus(d) ? d : null)), [props.subscribe]);
  useEffect(
    () => props.subscribeTraining((d) => setEvent(eventOnScreen(d) === true)),
    [props.subscribeTraining],
  );
  const [expanded, setExpanded] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  useEffect(
    () =>
      props.subscribeExpanded((on) => {
        setExpanded(on);
        if (!on) setUnfolded(false);
      }),
    [props.subscribeExpanded],
  );
  /** 아래에 둘지. 펴 있는 동안에는 바꾸지 않는다: 누르려던 것이 움직이지 않게. null = 아직 받은 값이 없다 */
  const kept = useRef<boolean | null>(null);
  if (!s?.running) kept.current = null;
  else if (!expanded || kept.current === null) kept.current = s.training === true;
  const low = kept.current === true;
  useEffect(() => {
    document.body.classList.toggle('imports-low', low);
    return () => document.body.classList.remove('imports-low');
  }, [low]);
  const covered = useSteady(s?.covered === 'factor') && !s?.paused;
  const lost = useSteady(s?.ownerHidden === true) && !s?.paused;
  if (!s?.running) return null;
  const folded = low && !unfolded;
  const total = s.counts.cards + s.counts.supports + s.counts.factors;
  const waiting = s.rerollPick ? M.pick : s.own?.ready ? M.own : null;
  // 목록을 가렸으면 그 알림이 먼저다: 패널을 옮기는 것은 같다
  const ownerNote = lost && !covered && (
    <div class="android-import__covered" role="status">
      {M.ownerHidden}
    </div>
  );
  return (
    <section class="android-import" aria-label={M.title}>
      {low && (
        <button
          type="button"
          class="android-import__fold"
          aria-expanded={unfolded}
          onClick={() => setUnfolded(!unfolded)}
        >
          <Icon name={unfolded ? 'chevron-down' : 'chevron-up'} />
          <strong>{M.title}</strong>
          {folded && total > 0 && <span class="uma-muted uma-num">{M.total(total)}</span>}
          {folded && waiting && <Badge tone="accent">{waiting}</Badge>}
        </button>
      )}
      {/* 아래에 접혀 있어도 보인다 */}
      {folded && ownerNote}
      <div class="android-import__body" hidden={folded}>
        <div class="android-import__row">
          {!low && <strong>{M.title}</strong>}
          {/* 가렸을 때의 화면 이름은 '인식할 화면 대기 중'이라 알림과 어긋난다 */}
          {!covered && <Badge tone={s.paused ? 'warn' : 'accent'}>{s.screen}</Badge>}
          <span class="android-import__spacer" />
          <Button size="sm" variant="ghost" onClick={() => props.onPause(!s.paused)}>
            {s.paused ? M.resume : M.pause}
          </Button>
        </div>
        {covered && (
          <div class="android-import__covered" role="status">
            {M.covered}
          </div>
        )}
        {!folded && ownerNote}
        <div class="android-import__row uma-num">
          {M.counts(s.counts.cards, s.counts.supports, s.counts.factors)}
        </div>
        {s.reroll && <div class="android-import__row uma-num">{s.reroll}</div>}
        {s.rerollPick && (
          <div class="android-import__pick uma-num" role="group" aria-label={M.pick}>
            <strong>{s.rerollPick.title}</strong>
            <span>{s.rerollPick.text}</span>
            {s.rerollPick.more && <span class="uma-muted">{s.rerollPick.more}</span>}
            {s.rerollPick.note && <span class="uma-muted">{s.rerollPick.note}</span>}
          </div>
        )}
        <OwnFactors
          own={s.own ?? null}
          outcome={s.outcome ?? null}
          screen={s.screen}
          hidden={event}
          onApply={props.onApply}
          onUndo={props.onUndo}
          onOpenApp={props.onOpenApp}
        />
        {s.diag && (
          <Collapsible title={M.diag}>
            <div class="android-import__diag uma-muted uma-num">{s.diag}</div>
          </Collapsible>
        )}
      </div>
    </section>
  );
}

type Own = NonNullable<LiveStatus['own']>;
/** 누른 뒤 답이 오지 않으면 단추를 다시 쓸 수 있게 하는 시간(ms) */
const ANSWER_MS = 10_000;
/** 누른 단추는 답이 곧 와도 이만큼(ms) 그 자리에 둔다: 이어서 한 번 더 누른 것이 새로 온 단추에 닿지 않게(D368) */
const HOLD_MS = 700;
/** 결과를 본 화면을 떠난 뒤 이만큼(ms) 지나면 결과를 접는다(D374) */
const FOLD_MS = 60_000;

/** 결과 한 줄. 짧은 말은 배지로, 할 일이 있는 말은 문장으로 */
function outcomeText(o: OwnOutcome): { badge?: string; tone: 'ok' | 'warn'; note?: string } {
  if (o.did === 'undo') {
    if (!o.ok) return { badge: M.undoFailed, tone: 'warn' };
    if (o.kept > 0) return { tone: 'warn', note: M.kept };
    return { badge: M.undone(o.count), tone: 'ok' };
  }
  if (!o.ok) return { badge: M.applyFailed, tone: 'warn' };
  const note = o.edited ? M.edited : undefined;
  if (o.partial) return { badge: M.appliedPartly(o.count), tone: 'warn', note };
  // 고쳐서 못 더한 것뿐이면 "저장할 인자가 없어요"라고 하지 않는다
  if (o.edited && !o.count) return { tone: 'warn', note };
  return { badge: M.applied(o.count), tone: 'ok', note };
}

/**
 * 본인 인자 저장 제안과 결과(T19b). 저장과 되돌리기는 누를 때만 한다. 닫은 제안은 값이 바뀔 때까지, 닫은 결과는 새로
 * 저장하거나 되돌릴 때까지 나오지 않는다. 닫은 것을 잊지 않도록 가릴 때(hidden)도 없애지 않는다(D374).
 * [되돌리기]는 [본인 인자 저장]이 있던 자리에 두지 않는다: 두 번 누르면 저장이 취소된다(D368).
 * 잘된 결과는 저장할 것이 다시 생기면(이어서 읽으면) 제안으로 바뀌고, 사용자가 알아야 할 결과는 함께 보인다.
 */
function OwnFactors(props: {
  own: Own | null;
  outcome: OwnOutcome | null;
  /** 지금 화면 이름 */
  screen: string;
  hidden: boolean;
  onApply: () => void;
  onUndo: () => void;
  onOpenApp: () => void;
}) {
  const { own, outcome: o } = props;
  const ready = own?.ready ?? 0;
  const canUndo = own?.saved === true;
  const last = o?.id ?? 0;
  const others = own?.others ?? 0;
  // 여럿이면 어느 개체를 보느냐에 따라 앞세우는 이름이 바뀐다: 닫은 제안이 그것만으로 다시 나오지 않게 한다
  const key = [last, others || own?.name, ready, own?.check].join();
  const [closedOffer, setClosedOffer] = useState<string | null>(null);
  const [closedResult, setClosedResult] = useState<number | null>(null);
  /** 누른 단추와 그때의 결과 번호. 번호가 바뀌면 답이 온 것이다 */
  const [asked, setAsked] = useState<{ did: OwnOutcome['did']; last: number } | null>(null);
  const [held, setHeld] = useState(false);
  const busy = asked && (held || asked.last === last) ? asked.did : null;
  useEffect(() => {
    if (!busy) return undefined;
    const t = setTimeout(() => setAsked(null), ANSWER_MS);
    return () => clearTimeout(t);
  }, [busy]);
  useEffect(() => {
    if (!held) return undefined;
    const t = setTimeout(() => setHeld(false), HOLD_MS);
    return () => clearTimeout(t);
  }, [held]);
  /** 결과가 나온 때의 화면 */
  const seen = useRef({ id: last, screen: props.screen });
  if (seen.current.id !== last) seen.current = { id: last, screen: props.screen };
  const left = !ready && props.screen !== seen.current.screen;
  useEffect(() => {
    if (!left) return undefined;
    const t = setTimeout(() => setClosedResult(last), FOLD_MS);
    return () => clearTimeout(t);
  }, [left, last]);
  const needsEye = !!o && (!o.ok || o.partial || o.edited || o.kept > 0);
  const result = o && (!ready || needsEye) ? o : null;
  const closed = ready ? closedOffer === key : closedResult === last;
  if (props.hidden || (!busy && (closed || (!ready && !canUndo && !result)))) return null;
  const text = result && outcomeText(result);
  /** 다시 눌러도 더할 수 없는 줄만 남았다: 앱에서 넣는다 */
  const inApp = result?.edited === true && !result.partial && ready > 0 && ready === result.left;
  const skipped = inApp ? 0 : ready ? (own?.check ?? 0) : (result?.skipped ?? 0);
  const press = (did: OwnOutcome['did'], run: () => void) => () => {
    if (busy) return; // 두 번 하지 않는다
    setAsked({ did, last });
    setHeld(true);
    run();
  };
  const close = () => {
    setClosedOffer(key);
    setClosedResult(last);
  };
  const saving = busy === 'apply';
  return (
    <div class="android-import__own" role="group" aria-label={M.own}>
      <div class="android-import__head">
        <div class="android-import__row">
          {text?.badge && (
            <span role="status">
              <Badge tone={text.tone}>{text.badge}</Badge>
            </span>
          )}
          {(ready > 0 || !text?.badge) && (
            <span class="android-import__name">
              {own?.name ?? (others ? M.people(others + 1) : M.own)}
            </span>
          )}
          {(ready > 0 || !text?.badge) && own?.name && others > 0 && (
            <span class="uma-num">{M.others(others)}</span>
          )}
          {ready > 0 && (
            <span class="uma-num">{own?.name || others ? M.lines(ready) : M.count(ready)}</span>
          )}
        </div>
        <div class="android-import__side">
          {canUndo && !saving && (
            <Button
              size="sm"
              variant="ghost"
              loading={busy === 'undo'}
              onClick={press('undo', props.onUndo)}
            >
              {M.undo}
            </Button>
          )}
          <IconButton size="sm" icon="close" label={M.close} onClick={close} />
        </div>
      </div>
      {text?.note && <div role="status">{text.note}</div>}
      {skipped > 0 && (
        <div class="uma-muted uma-num">{ready ? M.willSkip(skipped) : M.didSkip(skipped)}</div>
      )}
      {(ready > 0 || saving) && (
        <Button
          size="sm"
          variant="primary"
          block
          loading={saving}
          onClick={inApp && !saving ? props.onOpenApp : press('apply', props.onApply)}
        >
          {inApp && !saving ? M.openApp : M.apply}
        </Button>
      )}
    </div>
  );
}
