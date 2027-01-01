import { Badge, HelpIcon, Icon } from '@uma/ui';
import { m } from './messages.ts';
import type { GimmickCard } from './model.ts';

/** 이사장 우정을 채웠는지. 팬 수는 화면에서 읽지 못해 말하지 않는다 */
const Director = ({ card }: { card: GimmickCard }) =>
  card.director ? <span>{m.director[card.director]}</span> : null;

/**
 * 기믹 시점 공략 카드(TRN-08): 기믹 이름·시점, 추천 선택(앞이 우선), ⓘ 이유, 원문 링크.
 * 기믹 시점에만 보인다(시점이 지나면 목록에서 빠진다). 고르는 것은 사용자가 한다.
 * 마감이 있는 조건(고유 스킬 Lv의 팬 수 등)은 미리 알리므로 이름과 마감만 한 줄로 보인다.
 * 앱 창과 오버레이(버블 패널)가 같이 쓴다(값만 받아 그림).
 */
export function GimmickCards({ cards }: { cards: readonly GimmickCard[] }) {
  if (cards.length === 0) return null;
  return (
    <section class="training-gimmicks" aria-label={m.gimmick.title}>
      {cards.map((g) =>
        g.deadline ? (
          <p key={g.key} class="training-gimmick__head">
            <span class="uma-strong">{g.name}</span>
            <span class="uma-muted uma-num">{g.timing}</span>
            <Director card={g} />
            <HelpIcon label={m.gimmick.reason}>{g.reason}</HelpIcon>
          </p>
        ) : (
          <article key={g.key} class="training-gimmick">
            <div class="training-gimmick__head">
              <Badge tone="accent" icon="map">
                {m.gimmick.title}
              </Badge>
              <strong>{g.name}</strong>
              {g.timing && <span class="uma-muted uma-num">{g.timing}</span>}
              {g.deck && <span class="uma-muted uma-num">{g.deck}</span>}
              <Director card={g} />
              <HelpIcon label={m.gimmick.reason}>{g.reason}</HelpIcon>
            </div>
            <ol class="training-gimmick__choices" aria-label={m.gimmick.choices}>
              {g.choices.map((c, i) => (
                <li key={`${i}-${c}`}>{i === 0 ? <span class="uma-strong">{c}</span> : c}</li>
              ))}
            </ol>
            {g.memo && <p class="uma-muted">{g.memo}</p>}
            {g.source && (
              <a
                class="training-gimmick__link"
                href={g.source}
                target="_blank"
                rel="noopener noreferrer"
              >
                {m.gimmick.source}
                <Icon name="external" size={14} />
              </a>
            )}
          </article>
        ),
      )}
    </section>
  );
}
