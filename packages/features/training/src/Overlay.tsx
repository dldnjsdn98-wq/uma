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
import { useState } from 'preact/hooks';
import { AdviceCard } from './advice/AdviceCard.tsx';
import { AskCard } from './ask/AskCard.tsx';
import { InheritCard } from './inherit/InheritCard.tsx';
import { GimmickCards } from './Gimmicks.tsx';
import { m } from './messages.ts';
import { MissingHints } from './MissingHints.tsx';
import { fmtNum as num } from './model.ts';
import { ChoiceMark, MissedSkills, PlannedMark } from './PlannedMarks.tsx';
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

/**
 * 오버레이 창 내용(TRN-05): 지금 턴·스탯, 이벤트 선택지 결과(이벤트 화면일 때), 기믹, 새 힌트, 못 받은 힌트, 카드별 남은 이벤트, 덱.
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
  onOpenApp,
}: OverlayViewProps) {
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
      {snap?.cover && (
        <div class="training-overlay__band" role="status">
          <Badge tone="warn" icon="warning">
            {m.live.cover[snap.cover]}
          </Badge>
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
        <div class="training-overlay__body">
          {snap.inherit && (
            <Section title={m.inherit.title}>
              <InheritCard view={snap.inherit} />
            </Section>
          )}
          {(snap.compare || snap.scenario || snap.ask || !!snap.advice?.length) && (
            <Section title={m.advice.title}>
              <AdviceCard
                items={snap.advice ?? []}
                compare={snap.compare}
                scenario={snap.scenario}
                ask={snap.ask && <AskCard view={snap.ask} onAsk={onAskAi} />}
              />
            </Section>
          )}
          {snap.turn ? <TurnSection turn={snap.turn} /> : <p class="uma-muted">{m.noTurn}</p>}
          {snap.unknownEvent && (
            <UnknownEventSection title={snap.unknownEvent.title} onSaveEvent={onSaveEvent} />
          )}
          {snap.event && <EventSection event={snap.event} />}
          {snap.missed && <MissedSkills missed={snap.missed} />}
          {snap.gimmicks && snap.gimmicks.length > 0 && (
            <Section title={m.gimmick.title}>
              <GimmickCards cards={snap.gimmicks} />
            </Section>
          )}
          {snap.hints.length > 0 && <HintsSection hints={snap.hints} />}
          {!!snap.missing?.length && <MissingHints rows={snap.missing} />}
          {snap.remaining.length > 0 && <RemainingSection rows={snap.remaining} />}
          {snap.deck && snap.deck.length > 0 && (
            <Section title={m.deckSkills.row}>
              <OverlayDeck deck={snap.deck} />
            </Section>
          )}
          {snap.attribution && <p class="uma-muted training-overlay__foot">{snap.attribution}</p>}
          {snap.diag && <p class="uma-muted uma-num training-overlay__foot">{snap.diag}</p>}
        </div>
      )}
    </div>
  );
}

type Snap = OverlaySnapshot;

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

function TurnSection({ turn }: { turn: NonNullable<Snap['turn']> }) {
  return (
    <section class="training-overlay__turn" aria-label={m.turn}>
      <div class="training-overlay__turnhead">
        <strong>{turn.label ?? '—'}</strong>
        {turn.mood && <span class="uma-muted">{turn.mood}</span>}
        {turn.skillPt != null && <span class="uma-strong uma-num">{num(turn.skillPt)} Pt</span>}
      </div>
      {/* 5스탯 한 줄 격자: 이름 위·값 아래(좁은 폭에서도 한 줄) */}
      <dl class="training-overlay__stats">
        {turn.stats.map((v, i) => (
          <div key={i}>
            <dt class="uma-muted">{m.statsShort[i]}</dt>
            <dd class="uma-num">{num(v)}</dd>
          </div>
        ))}
      </dl>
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
    <Section title={m.tabs.helper}>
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
    </Section>
  );
}

function EventSection({ event }: { event: NonNullable<Snap['event']> }) {
  return (
    <Section title={m.tabs.helper}>
      <div class="training-bar">
        <strong>{event.title}</strong>
        {event.mine && <Badge tone="accent">{m.myEvents.mine}</Badge>}
        {event.varies && (
          <Badge tone="warn" icon="warning">
            {m.events.varies}
          </Badge>
        )}
      </div>
      <ul class="training-rows">
        {event.choices.map((c, i) => (
          <li key={i} class="training-choice">
            {c.planned && <PlannedMark planned={c.planned} />}
            {c.advice && <ChoiceMark reason={c.advice} />}
            <span class="training-choice__label">
              {c.important && (
                <Badge tone="accent" icon="star">
                  {m.events.important}
                </Badge>
              )}
              <span class="uma-strong">{c.label}</span>
            </span>
            <span class="uma-muted">{c.effects.join(', ') || '—'}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function HintsSection({ hints }: { hints: Snap['hints'] }) {
  return (
    <Section title={m.tabs.hints}>
      <ChipGroup label={m.tabs.hints}>
        {hints.map((h) => (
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
      {/* 패널에서는 고칠 수 없다: 무엇을 하면 되는지 알린다(D198) */}
      {hints.some((h) => h.uncertain) && (
        <HelpIcon label={m.hints.check}>{m.hints.checkHelp}</HelpIcon>
      )}
    </Section>
  );
}

function RemainingSection({ rows }: { rows: Snap['remaining'] }) {
  return (
    <Section title={m.tabs.events}>
      <ul class="training-rows">
        {rows.map((r, i) => (
          <li key={i} class="training-row">
            <span class="training-row__main">{r.label}</span>
            {r.important > 0 && (
              <Badge tone="accent" icon="star">
                {r.important}
              </Badge>
            )}
            <span class="uma-muted">{m.events.remaining(r.remaining, r.total)}</span>
          </li>
        ))}
      </ul>
    </Section>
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
