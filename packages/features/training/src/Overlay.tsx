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
} from '@uma/ui';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { AdviceCard } from './advice/AdviceCard.tsx';
import { AskAi } from './ask/AskAi.tsx';
import { InheritCard } from './inherit/InheritCard.tsx';
import { GimmickCards } from './Gimmicks.tsx';
import { m } from './messages.ts';
import { MissingHints } from './MissingHints.tsx';
import { isLater } from './missing-view.ts';
import { fmtNum as num } from './model.ts';
import { MissedList, NoChoice, PlannedSkills } from './PlannedMarks.tsx';
import { Offers } from './Offers.tsx';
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

/** 구역: 1px 레일선 + 짧은 제목(UI 점검 #10). 좁은 패널에서 접을 수 있다(기본 펼침) */
function Section({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section aria-label={title}>
      <Collapsible title={title} defaultOpen>
        {children}
      </Collapsible>
    </section>
  );
}

/** 접힌 채 시작하는 구역. 지금 고를 것이 아니라서 좁은 패널의 자리를 내준다 */
type Folded = 'missed' | 'missing' | 'remaining' | 'deck';

/**
 * 접힌 채 시작하는 구역: 제목에 건수를 보인다. 펼친 것은 오버레이가 들고 있어(`useFolds`) 값이 바뀌거나 잠깐 없어졌다
 * 다시 나와도 그대로다
 */
function Fold({
  title,
  count,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  count: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ComponentChildren;
}) {
  return (
    <section aria-label={title}>
      <Collapsible title={`${title} ${count}`} open={open} onOpenChange={onOpenChange}>
        {children}
      </Collapsible>
    </section>
  );
}

function useFolds() {
  const [opened, setOpened] = useState<Partial<Record<Folded, boolean>>>({});
  return (k: Folded) => ({
    open: !!opened[k],
    onOpenChange: (open: boolean) => setOpened((o) => ({ ...o, [k]: open })),
  });
}

/**
 * 오버레이 창 내용(TRN-05): 이벤트 선택지 결과(이벤트 화면일 때. 낮은 패널에서도 보이게 맨 위, T24), 추천, 지금 턴·스탯, 기믹, 새 힌트, 못 받은 힌트, 카드별 남은 이벤트, 덱.
 * 앱 창이 보낸 값만 그린다(저장소·캡처 없음). 구역은 레일선과 짧은 제목으로 나눈다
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
  const fold = useFolds();
  const body = useRef<HTMLDivElement>(null);
  const eventTitle = snap?.event?.title ?? snap?.unknownEvent?.title;
  const onEvent = eventTitle != null;
  // 아래를 보던 중에 이벤트가 뜨면 맨 위의 선택지로 돌아온다
  useLayoutEffect(() => {
    if (onEvent && body.current) body.current.scrollTop = 0;
  }, [eventTitle]);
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
      {/* 이벤트 때는 선택지 아래에 둔다(T24) */}
      {!onEvent && <CoverBand snap={snap} />}
      {snap?.trouble && (
        <div class="training-overlay__band" role="status">
          <Badge
            tone={snap.trouble === 'away' ? 'neutral' : 'warn'}
            icon={snap.trouble === 'away' ? 'info' : 'warning'}
          >
            {m.trouble[snap.trouble]}
          </Badge>
          {/* 다시 연결하려면 화면 공유를 다시 허락해야 한다 */}
          {snap.trouble !== 'away' && onOpenApp && (
            <Button size="sm" icon="external" onClick={onOpenApp}>
              {m.openApp}
            </Button>
          )}
        </div>
      )}
      {snap?.live === 'paused' && onResume && (
        <div class="training-overlay__band">
          <Button size="sm" variant="primary" onClick={onResume}>
            {m.resume}
          </Button>
        </div>
      )}
      {!snap ? (
        <EmptyState
          icon="activity"
          title={m.empty}
          {...(onOpenApp
            ? {
                action: (
                  <Button size="sm" variant="primary" icon="external" onClick={onOpenApp}>
                    {m.openApp}
                  </Button>
                ),
              }
            : {})}
        />
      ) : (
        <div class="training-overlay__body" ref={body}>
          {snap.unknownEvent && (
            <UnknownEventSection title={snap.unknownEvent.title} onSaveEvent={onSaveEvent} />
          )}
          {snap.event && <EventSection event={snap.event} />}
          {onEvent && <CoverBand snap={snap} />}
          {snap.inherit && (
            <Section title={m.inherit.title}>
              <InheritCard view={snap.inherit} />
            </Section>
          )}
          {(snap.compare || snap.scenario || !!snap.advice?.length || snap.ask) && (
            <Section title={m.advice.title}>
              <AdviceCard
                items={snap.advice ?? []}
                compare={snap.compare}
                scenario={snap.scenario}
              />
              {snap.ask && <AskAi view={snap.ask} onAsk={onAskAi} />}
            </Section>
          )}
          {snap.turn ? (
            <TurnSection turn={snap.turn} />
          ) : (
            !snap.trouble && <p class="uma-muted">{m.noTurn}</p>
          )}
          {onAction && <Offers snap={snap} onAction={onAction} onOpenApp={onOpenApp} />}
          {!!snap.missed?.length && (
            <Fold title={missedTitle(snap.missed)} count={snap.missed.length} {...fold('missed')}>
              <MissedList missed={snap.missed} />
            </Fold>
          )}
          {snap.gimmicks && snap.gimmicks.length > 0 && (
            <Section title={m.gimmick.title}>
              <GimmickCards cards={snap.gimmicks} />
            </Section>
          )}
          {snap.hints.length > 0 && <HintsSection hints={snap.hints} />}
          {!!snap.missing?.length && (
            <Fold
              title={m.missing.title}
              count={snap.missing.filter((x) => !isLater(x)).length}
              {...fold('missing')}
            >
              <MissingHints rows={snap.missing} unchecked={!!snap.unchecked} />
            </Fold>
          )}
          {snap.remaining.length > 0 && (
            <Fold
              title={m.tabs.events}
              count={snap.remaining.reduce((n, r) => n + r.remaining, 0)}
              {...fold('remaining')}
            >
              <RemainingList rows={snap.remaining} />
            </Fold>
          )}
          {snap.deck && snap.deck.length > 0 && (
            <Fold title={m.deckSkills.row} count={snap.deck.length} {...fold('deck')}>
              <OverlayDeck deck={snap.deck} />
            </Fold>
          )}
          {snap.attribution && <p class="uma-muted training-overlay__foot">{snap.attribution}</p>}
          {snap.diag && <p class="uma-muted uma-num training-overlay__foot">{snap.diag}</p>}
        </div>
      )}
    </div>
  );
}

type Snap = OverlaySnapshot;

/** 패널이 게임의 읽을 자리를 덮음(D85) */
function CoverBand({ snap }: { snap: Snap | null }) {
  if (!snap?.cover || (snap.cover === 'hud' && snap.turn?.carried)) return null;
  return (
    <div class="training-overlay__band" role="status">
      <Badge tone="warn" icon="warning">
        {m.live.cover[snap.cover]}
      </Badge>
    </div>
  );
}

/** 하나라도 놓친 것이 확실하면 '놓친 스킬', 모두 확실하지 않으면 그렇다고 적는다 */
const missedTitle = (missed: NonNullable<Snap['missed']>) =>
  missed.some((x) => x.sure) ? m.planned.missed : m.planned.maybeMissed;

/** 머리: 제목, 인식 상태, 클릭 통과·닫기 */
function OverlayHead({
  snap,
  clickThrough,
  onClickThrough,
  onClose,
}: Pick<OverlayViewProps, 'snap' | 'clickThrough' | 'onClickThrough' | 'onClose'>) {
  return (
    <header class="training-overlay__head">
      <strong>{m.title}</strong>
      {snap && (
        <Badge
          tone={snap.live === 'on' ? 'ok' : snap.live === 'paused' ? 'warn' : 'neutral'}
          icon={snap.live === 'on' ? 'activity' : snap.live === 'paused' ? 'warning' : 'info'}
        >
          {m.live[snap.live]}
        </Badge>
      )}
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
        {onClose && <IconButton icon="close" label={m.overlayClose} onClick={onClose} />}
      </span>
    </header>
  );
}

/** 앞 턴에서 이어 온 값은 괄호로 구별한다(D350) */
const cell = (v: number | null, carried?: boolean) => (carried ? `(${num(v)})` : num(v));

function TurnSection({ turn }: { turn: NonNullable<Snap['turn']> }) {
  return (
    <section class="training-overlay__turn" aria-label={m.turn}>
      <div class="training-overlay__turnhead">
        <strong>{turn.label ?? '—'}</strong>
        {turn.mood && <span class="uma-muted">{turn.mood}</span>}
        {turn.skillPt != null && (
          <span class="uma-strong uma-num">{cell(turn.skillPt, turn.carried?.skillPt)} Pt</span>
        )}
      </div>
      {/* 5스탯 한 줄 격자: 이름 위·값 아래(좁은 폭에서도 한 줄) */}
      <dl class="training-overlay__stats">
        {turn.stats.map((v, i) => (
          <div key={i}>
            <dt class="uma-muted">{m.statsShort[i]}</dt>
            <dd class="uma-num">{cell(v, turn.carried?.stats[i])}</dd>
          </div>
        ))}
      </dl>
      {turn.carried && (
        <span class="uma-muted" role="status">
          {m.carried.help}
        </span>
      )}
      {turn.guessed && (
        <span class="uma-muted" role="status">
          {m.guessed}
        </span>
      )}
    </section>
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
        <strong>{event.title}</strong>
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

function HintsSection({ hints }: { hints: Snap['hints'] }) {
  const [all, setAll] = useState(false);
  const more = hints.length - FIRST_HINTS;
  const shown = all ? hints : hints.slice(0, FIRST_HINTS);
  const unsure = shown.some((h) => h.uncertain);
  return (
    <Section title={m.tabs.hints}>
      <ChipGroup label={m.tabs.hints}>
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
    </Section>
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
