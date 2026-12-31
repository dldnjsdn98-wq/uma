import type { ComponentChildren } from 'preact';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  Collapsible,
  EmptyState,
  HelpIcon,
  IconButton,
  Notice,
} from '@uma/ui';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CompareTable } from './advice/CompareTable.tsx';
import { ScenarioLine } from './advice/AdviceCard.tsx';
import { AdviceNote, Choice } from './advice/PanelAdvice.tsx';
import { Headline } from './Headline.tsx';
import { AskAi } from './ask/AskAi.tsx';
import { InheritDiff } from './inherit/InheritCard.tsx';
import { GimmickCards } from './Gimmicks.tsx';
import { m } from './messages.ts';
import { MissingHints } from './MissingHints.tsx';
import { isLater } from './missing-view.ts';
import { fmtNum as num } from './model.ts';
import { MissedList, NoChoice, PlannedSkills } from './PlannedMarks.tsx';
import { JoinOfferCard, OtherOffers, useOffers } from './Offers.tsx';
import type { OverlayDeckSlot, OverlaySnapshot } from './overlay-model.ts';

export interface OverlayViewProps {
  snap: OverlaySnapshot | null;
  clickThrough: boolean;
  /** 클릭 통과 중에 보이는 짧은 끄는 방법(플랫폼마다 다르다, m.clickThroughOffHint) */
  offHint?: string;
  onClickThrough?: (on: boolean) => void;
  onClose?: () => void;
  /**
   * 못 찾은 이벤트 [이 이벤트 저장](TRN-10). 주면 단추를 보인다(누르면 앱 창이 저장 대화상자를 연다).
   * 오버레이에서 앱으로 보내는 길이 있는 곳만 넘긴다
   */
  onSaveEvent?: () => void;
  /** 일시 정지 중 [다시 시작](UI 점검 #10). 앱으로 보내는 길이 있는 곳만 넘긴다 */
  onResume?: () => void;
  /** [AI에게 물어보기](TRN-17). 앱으로 보내는 길이 있는 곳만 넘긴다 */
  onAskAi?: () => void;
  /** 제안의 단추(T19b). 앱으로 보내는 길이 있는 곳만 넘긴다: 없으면 제안을 보이지 않는다 */
  onAction?: (type: string) => void;
  /** 빈 상태 [앱 열기](UI 점검 #10). 앱 창을 띄우는 길이 있는 곳만 넘긴다(안드로이드 패널) */
  onOpenApp?: () => void;
}

/** 접힌 채 시작하는 행. 지금 고를 것이 아니라서 좁은 패널의 자리를 내준다 */
type Folded = 'compare' | 'skills' | 'missing' | 'hints' | 'missed' | 'remaining' | 'deck';

/** 펼친 행은 오버레이가 들고 있어 값이 바뀌거나 잠깐 없어졌다 다시 나와도 그대로다 */
function useFolds() {
  const [opened, setOpened] = useState<Partial<Record<Folded, boolean>>>({});
  return (k: Folded) => ({
    open: !!opened[k],
    onOpenChange: (open: boolean) => setOpened((o) => ({ ...o, [k]: open })),
  });
}

/**
 * 오버레이 창 내용(TRN-05, T30). 맨 위에는 급한 것 하나만 큰 제목으로 둔다: 화면을 못 읽는 까닭 → 이벤트 선택지 → 계승 →
 * 어느 덱인지 묻기 → 이번 턴의 추천. 그 아래는 스탯, 대안, AI, 기믹, 그 밖의 제안, 펼쳐 보는 행이다.
 * 앱 창이 보낸 값만 그린다(저장소·캡처 없음)
 */
export function OverlayView({
  snap,
  clickThrough,
  offHint,
  onClickThrough,
  onClose,
  onSaveEvent,
  onResume,
  onAskAi,
  onAction,
  onOpenApp,
}: OverlayViewProps) {
  const hold = useOffers(snap, onAction);
  const join = onAction && hold.shown?.joinOffer?.kind;
  const body = useRef<HTMLDivElement>(null);
  const eventTitle = snap?.event?.title ?? snap?.unknownEvent?.title;
  const status = snap && statusOf(snap);
  const action = snap ? statusAction(snap, onResume, onOpenApp) : undefined;
  // 아래를 보던 중에 이벤트가 뜨거나 화면을 못 읽게 되면 맨 위로 돌아온다
  useLayoutEffect(() => {
    if ((eventTitle != null || status) && body.current) body.current.scrollTop = 0;
  }, [eventTitle, status]);
  return (
    <div class="training-overlay">
      <OverlayHead
        snap={snap}
        clickThrough={clickThrough}
        onClickThrough={onClickThrough}
        onClose={onClose}
      />
      {clickThrough && (
        <div class="training-overlay__band" role="status">
          <Badge tone="accent" icon="click-through">
            {m.clickThroughActive}
          </Badge>
          {offHint && <span class="uma-muted">{offHint}</span>}
        </div>
      )}
      {!snap ? (
        <EmptyState
          icon="activity"
          title={m.empty}
          {...(onOpenApp
            ? {
                action: (
                  <Button variant="primary" onClick={onOpenApp}>
                    {m.openApp}
                  </Button>
                ),
              }
            : {})}
        />
      ) : (
        <div class="training-overlay__body" ref={body}>
          {/* 이벤트 때는 둘 다 선택지 아래에 둔다(T24) */}
          {eventTitle == null && (
            <>
              {status && <Status text={status} lead action={action} />}
              <CoverNote snap={snap} />
            </>
          )}
          {snap.unknownEvent && (
            <UnknownEventSection title={snap.unknownEvent.title} onSaveEvent={onSaveEvent} />
          )}
          {snap.event && <EventSection event={snap.event} />}
          {eventTitle != null && (
            <>
              {status && <Status text={status} action={action} />}
              <CoverNote snap={snap} />
            </>
          )}
          {snap.inherit && (
            <section class="training-overlay__chunk" aria-label={m.inherit.title}>
              <Choice
                item={{ ...snap.inherit, say: { title: inheritTitle(snap.inherit) } }}
                lead={!status && eventTitle == null}
              />
              <InheritDiff rows={snap.inherit.rows} />
            </section>
          )}
          {join === 'ask' && (
            <JoinOfferCard hold={hold} lead={!busy(snap, status)} onOpenApp={onOpenApp} />
          )}
          <TurnSection snap={snap} lead={!busy(snap, status) && join !== 'ask'} onAskAi={onAskAi} />
          {!!snap.gimmicks?.length && <GimmickCards cards={snap.gimmicks} />}
          {join === 'linked' && <JoinOfferCard hold={hold} onOpenApp={onOpenApp} />}
          {onAction && <OtherOffers snap={snap} hold={hold} />}
          <Rows snap={snap} />
          {snap.attribution && <p class="uma-muted training-overlay__foot">{snap.attribution}</p>}
          {snap.diag && <p class="uma-muted uma-num training-overlay__foot">{snap.diag}</p>}
        </div>
      )}
    </div>
  );
}

type Snap = OverlaySnapshot;

/** 이번 턴의 추천보다 먼저 볼 것이 있음 */
const busy = (snap: Snap, status: string | null) =>
  !!status || !!snap.event || !!snap.unknownEvent || !!snap.inherit;

/** 권하는 후보. 없으면 까닭이 바로 아래에 있다 */
const inheritTitle = ({ pick, title }: NonNullable<Snap['inherit']>) =>
  pick != null
    ? m.advice.say.pick(title)
    : title === m.inherit.same
      ? m.inherit.sameLine
      : m.inherit.unsureLine;

/** 화면을 읽지 못하는 까닭. 읽는 중이면 말하지 않는다 */
const statusOf = (snap: Snap): string | null =>
  snap.trouble
    ? m.trouble[snap.trouble]
    : snap.live === 'paused'
      ? m.panel.paused
      : snap.live === 'off' && !snap.idle
        ? m.panel.off
        : null;

/** 다시 읽게 하는 단추. 육성 화면을 여는 것은 게임에서 할 일이라 단추가 없다 */
function statusAction(
  snap: Snap,
  onResume: (() => void) | undefined,
  onOpenApp: (() => void) | undefined,
) {
  if (snap.live === 'paused') return onResume && { label: m.resume, onClick: onResume };
  return snap.trouble === 'away'
    ? undefined
    : onOpenApp && { label: m.openApp, onClick: onOpenApp };
}

function Status({
  text,
  lead,
  action,
}: {
  text: string;
  /** 맨 위의 큰 제목. 아니면 짧은 줄 */
  lead?: boolean;
  action: { label: string; onClick: () => void } | undefined;
}) {
  return (
    <div class="training-overlay__group">
      <div role="status">
        {lead ? <Headline>{text}</Headline> : <Notice tone="warn">{text}</Notice>}
      </div>
      {action && (
        <Button
          {...(lead ? ({ variant: 'primary', size: 'lg', block: true } as const) : {})}
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}

/** 패널이 게임의 읽을 자리를 덮음(D85) */
function CoverNote({ snap }: { snap: Snap }) {
  if (!snap.cover || (snap.cover === 'hud' && snap.turn?.carried)) return null;
  return (
    <div role="status">
      <Notice tone="warn">{m.live.cover[snap.cover]}</Notice>
    </div>
  );
}

/** 하나라도 놓친 것이 확실하면 '놓친 스킬', 모두 확실하지 않으면 그렇다고 적는다 */
const missedTitle = (missed: NonNullable<Snap['missed']>) =>
  missed.some((x) => x.sure) ? m.planned.missed : m.planned.maybeMissed;

/** 머리: 지금 턴과 스킬 Pt, 클릭 통과·닫기. 읽는 중이라는 말은 하지 않는다 */
function OverlayHead({
  snap,
  clickThrough,
  onClickThrough,
  onClose,
}: Pick<OverlayViewProps, 'snap' | 'clickThrough' | 'onClickThrough' | 'onClose'>) {
  const turn = snap?.turn;
  const now = turn && [
    ...(turn.label ? [turn.label] : []),
    ...(turn.skillPt != null
      ? [`${cell(turn.skillPt, turn.carried?.skillPt || turn.ptSpent)}\u00a0Pt`]
      : []),
    ...(turn.mood ? [turn.mood] : []),
  ];
  return (
    <header class="training-overlay__head">
      <span class="training-overlay__now uma-muted uma-num">
        {now?.length ? now.join(', ') : m.title}
      </span>
      <span class="training-overlay__tools">
        {/* 터치에서 44px(작은 아이콘 단추는 28px에 머문다): 기본 크기 */}
        {onClickThrough && (
          <IconButton
            icon="click-through"
            variant={clickThrough ? 'primary' : 'ghost'}
            label={clickThrough ? m.clickThroughOff : m.clickThroughOn}
            aria-pressed={clickThrough}
            onClick={() => onClickThrough(!clickThrough)}
          />
        )}
        {onClose && <IconButton icon="close" label={m.panel.close} onClick={onClose} />}
      </span>
    </header>
  );
}

/** 앞 턴에서 이어 온 값은 괄호로 구별한다(D350) */
const cell = (v: number | null, carried?: boolean) => (carried ? `(${num(v)})` : num(v));

/** 이번 턴: 추천 한 문장과 까닭, 스탯, 대안, 턴을 쓰지 않는 알림, AI */
function TurnSection({
  snap,
  lead,
  onAskAi,
}: {
  snap: Snap;
  /** 이 구역의 제목이 패널의 큰 제목 */
  lead: boolean;
  onAskAi: (() => void) | undefined;
}) {
  const items = snap.advice ?? [];
  // 파이널즈의 스킬 구입이 추천보다 먼저다
  const [top, ...below] = items.filter((a) => a.first || a.role === 'pick');
  const others = [...below, ...items.filter((a) => a.role === 'alt')];
  // 살 수 있는 스킬은 행으로 간다
  const notes = items.filter((a) => !a.first && !a.role && a.kind !== 'buy-skills');
  // 다음에 할 일. 더 급한 것이 위에 있으면 말하지 않는다
  const next =
    !lead || snap.idle ? null : !snap.turn ? m.noTurn : snap.wait && m.advice.say.wait[snap.wait];
  const advised = !!snap.advice?.length || !!snap.wait || !!snap.scenario || !!snap.ask;
  if (!advised && !snap.turn && !next) return null;
  return (
    <section class="training-overlay__chunks" aria-label={advised ? m.advice.title : m.turn}>
      {(top || next || snap.turn) && (
        <div class="training-overlay__group">
          {top ? (
            <Choice item={top} lead={lead} compared={!!snap.compare} />
          ) : (
            next && <Headline>{next}</Headline>
          )}
          {snap.turn && <Stats turn={snap.turn} gains={top?.role ? snap.gains : undefined} />}
          {snap.scenario && <ScenarioLine plan={snap.scenario} />}
        </div>
      )}
      {others.map((a) => (
        <Choice
          key={`${a.role ?? ''}:${a.kind}:${a.title}`}
          item={a}
          compared={!!snap.compare || !!top?.say?.seen}
        />
      ))}
      {notes.map((a) => (
        <AdviceNote key={a.kind} item={a} />
      ))}
      {snap.ask && <AskAi view={snap.ask} onAsk={onAskAi} />}
    </section>
  );
}

/** 스탯 다섯 칸: 이름, 지금 값, 추천대로 하면 오르는 양. 오르는 것만 굵게 한다 */
function Stats({ turn, gains }: { turn: NonNullable<Snap['turn']>; gains: Snap['gains'] }) {
  return (
    <>
      <dl class="training-overlay__stats" aria-label={m.turn}>
        {turn.stats.map((v, i) => {
          const gain = gains?.[i];
          return (
            <div key={i}>
              <dt class="uma-caption uma-muted">{m.stats[i]}</dt>
              <dd class="uma-num uma-body">
                <span class={gain ? 'uma-strong' : undefined}>
                  {cell(v, turn.carried?.stats[i])}
                </span>
                {!!gain && <span class="uma-strong uma-ok"> {m.panel.gain(gain)}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
      {turn.carried && (
        <p class="uma-muted" role="status">
          {m.carried.help}
        </p>
      )}
      {turn.ptSpent && (
        <p class="uma-muted" role="status">
          {m.carried.spentHelp}
        </p>
      )}
      {turn.guessed && (
        <p class="uma-muted" role="status">
          {m.guessed}
        </p>
      )}
    </>
  );
}

/** 눌러 본 훈련 수. 섬 특훈은 훈련이 아니라서 세지 않는다 */
const pressed = (c: NonNullable<Snap['compare']>) =>
  c.rows.filter((r) => r.status !== 'unseen').length;

/** 펼쳐 보는 행: 이번 턴에 쓸 것부터, 덱에 관한 것은 뒤에 */
function Rows({ snap }: { snap: Snap }) {
  const fold = useFolds();
  const buy = snap.advice?.find((a) => a.kind === 'buy-skills' && !a.first);
  const left = snap.missing?.filter((x) => !isLater(x)).length ?? 0;
  const unsure = snap.hints.some((h) => h.uncertain);
  const { count } = m.panel;
  const rows: { key: Folded; title: string; value: string; body: ComponentChildren }[] = [];
  const add = (key: Folded, title: string, value: string, body: ComponentChildren) =>
    rows.push({ key, title, value, body });
  if (snap.compare)
    add(
      'compare',
      m.advice.compare.row,
      count(pressed(snap.compare)),
      <CompareTable compare={snap.compare} />,
    );
  if (buy?.say)
    add(
      'skills',
      buy.say.title,
      buy.say.value ?? '',
      <AdviceNote item={buy} bare={buy.title === m.advice.buySkills.title} />,
    );
  if (snap.missing?.length)
    add(
      'missing',
      m.missing.title,
      count(left),
      <MissingHints rows={snap.missing} unchecked={!!snap.unchecked} />,
    );
  if (snap.hints.length)
    add(
      'hints',
      m.now.hints,
      unsure ? m.panel.unsure : count(snap.hints.length),
      <HintList hints={snap.hints} />,
    );
  if (snap.missed?.length)
    add(
      'missed',
      missedTitle(snap.missed),
      count(snap.missed.length),
      <MissedList missed={snap.missed} />,
    );
  if (snap.remaining.length)
    add(
      'remaining',
      m.tabs.events,
      count(snap.remaining.reduce((n, r) => n + r.remaining, 0)),
      <RemainingList rows={snap.remaining} />,
    );
  if (snap.deck?.length)
    add('deck', m.deckSkills.row, count(snap.deck.length), <OverlayDeck deck={snap.deck} />);
  if (!rows.length) return null;
  // 셋 이하면 행 사이의 선을 뺀다(docs/05 5.3). 선은 행의 아래에 있다
  const plain = (i: number) => rows.length <= 3 || i === rows.length - 1;
  return (
    <div>
      {rows.map(({ key, title, value, body }, i) => (
        <section key={key} aria-label={title}>
          <Collapsible look="row" plain={plain(i)} title={title} value={value} {...fold(key)}>
            {body}
          </Collapsible>
        </section>
      ))}
    </div>
  );
}

/** 데이터·내 기록 어디에도 없는 이벤트(TRN-10) */
function UnknownEventSection({
  title,
  onSaveEvent,
}: {
  title: string;
  onSaveEvent: (() => void) | undefined;
}) {
  return (
    <section aria-label={m.tabs.helper}>
      <div class="training-overlay__band">
        <span class="uma-muted">
          {m.helper.unmatched}: {title}
        </span>
        {onSaveEvent && (
          <Button size="sm" variant="primary" onClick={onSaveEvent}>
            {m.myEvents.saveThis}
          </Button>
        )}
      </div>
    </section>
  );
}

function EventSection({ event }: { event: NonNullable<Snap['event']> }) {
  return (
    <section aria-label={m.tabs.helper}>
      <div class="training-overlay__event">
        <h2 class="uma-heading">{event.title}</h2>
        {event.mine && <Badge tone="accent">{m.myEvents.mine}</Badge>}
        {event.varies && (
          <Badge tone="warn" icon="warning">
            {m.events.varies}
          </Badge>
        )}
      </div>
      {event.noAdvice && <NoChoice text={event.noAdvice} />}
      <ul class="training-rows">
        {event.choices.map((c, i) => (
          <li key={i} class="training-choice">
            {/* 배지와 선택지를 한 줄에: 낮은 패널에서 이 줄까지는 스크롤 없이 보인다(T24) */}
            <span>
              {c.planned ? (
                <Badge tone="ok" icon="deck">
                  {m.planned.mark}
                </Badge>
              ) : (
                c.advice && <Badge tone="accent">{m.choice.mark}</Badge>
              )}{' '}
              <span class="uma-strong">{c.label}</span>
            </span>
            {c.advice && <span>{c.advice}</span>}
            {(c.planned || c.important) && (
              <span class="training-planned">
                {c.important && (
                  <Badge tone="accent" icon="star">
                    {m.events.important}
                  </Badge>
                )}
                {c.planned && <PlannedSkills planned={c.planned} />}
              </span>
            )}
            <span class="uma-muted">{c.effects.join(', ') || '—'}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 처음에 보이는 힌트 수 */
const FIRST_HINTS = 6;

function HintList({ hints }: { hints: Snap['hints'] }) {
  const [all, setAll] = useState(false);
  const more = hints.length - FIRST_HINTS;
  const shown = all ? hints : hints.slice(0, FIRST_HINTS);
  const unsure = shown.some((h) => h.uncertain);
  return (
    <>
      <ChipGroup label={m.now.hints}>
        {shown.map((h) => (
          <Chip
            key={h.name}
            {...(h.uncertain
              ? { icon: 'warning' as const, title: m.hints.check }
              : h.important
                ? { icon: 'star' as const }
                : {})}
          >
            {h.name} Lv{h.lv}
            {/* 불확실 힌트: '?' 대신 상태 아이콘 + 읽을 수 있는 글자(UI 점검 #21) */}
            {h.uncertain && <span class="uma-visually-hidden"> {m.hints.check}</span>}
          </Chip>
        ))}
      </ChipGroup>
      {(more > 0 || unsure) && (
        <div class="training-bar">
          {more > 0 && (
            <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? m.missing.less : m.hints.more(more)}
            </Button>
          )}
          {/* 패널에서는 고칠 수 없다: 무엇을 하면 되는지 알린다(D198) */}
          {unsure && <HelpIcon label={m.hints.check}>{m.hints.checkHelp}</HelpIcon>}
        </div>
      )}
    </>
  );
}

function RemainingList({ rows }: { rows: Snap['remaining'] }) {
  return (
    <ul class="training-rows">
      {rows.map((r, i) => (
        <li key={i} class="training-row">
          <span class="training-row__main">{r.label}</span>
          {r.important > 0 && (
            <Badge tone="accent" icon="star">
              {r.important}
            </Badge>
          )}
          <span class="uma-muted">{m.events.remaining(r.remaining, r.total, r.unknown)}</span>
        </li>
      ))}
    </ul>
  );
}

/** 덱 줄(TRN-09): 칸 이름을 누르면 그 칸의 스킬(보기만. 획득 체크는 앱 창에서) */
function OverlayDeck({ deck }: { deck: OverlayDeckSlot[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const cur = open == null ? null : deck[open];
  return (
    <div>
      <ChipGroup label={m.deckSkills.row}>
        {deck.map((d, i) => (
          <Chip key={i} selected={open === i} onClick={() => setOpen(open === i ? null : i)}>
            {d.label}
          </Chip>
        ))}
      </ChipGroup>
      {cur &&
        (cur.skills === null ? (
          <p class="uma-muted">{m.deckSkills.noFactors}</p>
        ) : (
          <ul class="training-rows">
            {cur.skills.map((k) => (
              <li key={k.name} class="training-row">
                <span class="training-row__main">{k.name}</span>
                {k.acquired && (
                  <Badge tone="ok" icon="check">
                    {m.deckSkills.acquired}
                  </Badge>
                )}
                {k.lv > 0 && <Badge tone="accent">Lv{k.lv}</Badge>}
                {k.important && (
                  <Badge tone="accent" icon="star">
                    {m.deckSkills.goal}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
