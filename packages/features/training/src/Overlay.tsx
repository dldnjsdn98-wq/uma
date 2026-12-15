import { Badge, Button, Chip, ChipGroup, EmptyState, IconButton } from '@uma/ui';
import { useState } from 'preact/hooks';
import { GimmickCards } from './Gimmicks.tsx';
import { m } from './messages.ts';
import type { OverlayDeckSlot, OverlaySnapshot } from './model.ts';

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
}

/**
 * 오버레이 창 내용(TRN-05): 지금 턴·스탯, 이벤트 선택지 결과(이벤트 화면일 때), 새 힌트, 카드별 남은 이벤트.
 * 앱 창이 보낸 값만 그린다(저장소·캡처 없음). 창을 끄는 버튼과 끌어 옮기는 머리줄만 있다.
 */
export function OverlayView({
  snap,
  clickThrough,
  offHint,
  onClickThrough,
  onClose,
  onSaveEvent,
}: OverlayViewProps) {
  return (
    <div class="training-overlay">
      <header class="training-overlay__head">
        <strong>{m.title}</strong>
        {snap && (
          <Badge tone={snap.live === 'on' ? 'ok' : snap.live === 'paused' ? 'warn' : 'neutral'}>
            {m.live[snap.live]}
          </Badge>
        )}
        <span class="training-spacer" />
        {onClickThrough && (
          <IconButton
            icon="click-through"
            size="sm"
            variant={clickThrough ? 'primary' : 'ghost'}
            label={clickThrough ? m.clickThroughOff : m.clickThroughOn}
            aria-pressed={clickThrough}
            onClick={() => onClickThrough(!clickThrough)}
          />
        )}
        {onClose && <IconButton icon="close" size="sm" label={m.overlayClose} onClick={onClose} />}
      </header>
      {clickThrough && (
        <div class="training-overlay__band" role="status">
          <Badge tone="accent" icon="click-through">
            {m.clickThroughActive}
          </Badge>
          {offHint && <span class="uma-muted">{offHint}</span>}
        </div>
      )}
      {!snap ? (
        <EmptyState icon="activity" title={m.empty} />
      ) : (
        <div class="training-overlay__body">
          {snap.turn ? (
            <section class="training-overlay__turn" aria-label={m.turn}>
              <strong>{snap.turn.label ?? '—'}</strong>
              {snap.turn.mood && <span class="uma-muted">{snap.turn.mood}</span>}
              {snap.turn.skillPt != null && <span class="uma-strong">{snap.turn.skillPt} Pt</span>}
              <span class="training-overlay__stats">
                {snap.turn.stats.map((v, i) => (
                  <span key={i}>
                    <span class="uma-muted">{m.statsShort[i]}</span> {v ?? '—'}
                  </span>
                ))}
              </span>
            </section>
          ) : (
            <p class="uma-muted">{m.noTurn}</p>
          )}
          {snap.unknownEvent && (
            <section aria-label={m.tabs.helper} class="training-overlay__band">
              <span class="uma-muted">
                {m.helper.unmatched}: {snap.unknownEvent.title}
              </span>
              {onSaveEvent && (
                <Button size="sm" variant="primary" onClick={onSaveEvent}>
                  {m.myEvents.saveThis}
                </Button>
              )}
            </section>
          )}
          {snap.event && (
            <section aria-label={m.tabs.helper}>
              <strong>{snap.event.title}</strong>
              {snap.event.mine && <Badge tone="accent">{m.myEvents.mine}</Badge>}
              <ul class="training-rows">
                {snap.event.choices.map((c, i) => (
                  <li key={i} class="training-choice">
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
            </section>
          )}
          {snap.hints.length > 0 && (
            <section aria-label={m.tabs.hints}>
              <ChipGroup label={m.tabs.hints}>
                {snap.hints.map((h) => (
                  <Chip key={h.name} {...(h.important ? { icon: 'star' as const } : {})}>
                    {h.name} Lv{h.lv}
                    {h.uncertain ? ' ?' : ''}
                  </Chip>
                ))}
              </ChipGroup>
            </section>
          )}
          {snap.remaining.length > 0 && (
            <section aria-label={m.tabs.events}>
              <ul class="training-rows">
                {snap.remaining.map((r, i) => (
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
            </section>
          )}
          {snap.gimmicks && <GimmickCards cards={snap.gimmicks} />}
          {snap.deck && snap.deck.length > 0 && <OverlayDeck deck={snap.deck} />}
          {snap.attribution && <p class="uma-muted training-overlay__foot">{snap.attribution}</p>}
          {snap.diag && <p class="uma-muted uma-num training-overlay__foot">{snap.diag}</p>}
        </div>
      )}
    </div>
  );
}

/** 덱 줄(TRN-09): 칸 이름을 누르면 그 칸의 스킬(보기만. 획득 체크는 앱 창에서) */
function OverlayDeck({ deck }: { deck: OverlayDeckSlot[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const cur = open == null ? null : deck[open];
  return (
    <section aria-label={m.deckSkills.row}>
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
    </section>
  );
}
