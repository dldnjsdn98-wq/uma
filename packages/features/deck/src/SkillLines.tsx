/** 인자작 덱 탭의 목표 스킬 목록: 필수 상태, 못 얻는 스킬, 추가 후보 */
import type { ComponentChildren } from 'preact';
import type {
  RequiredSkillStatus,
  RequiredState,
  TargetSkill,
  TargetStatus,
} from '@uma/domain/deck';
import { kinOf } from '@uma/domain/factors';
import type { IconName } from '@uma/schema';
import { Badge, Button, Chip, Collapsible, HelpIcon, type BadgeTone } from '@uma/ui';
import { save, withFactorExcluded } from './actions.ts';
import { parentCardNames, skillName, supportLabel } from './labels.ts';
import { Legend } from './Legend.tsx';
import { m } from './messages.ts';
import type { Design, DesignContext } from './model.ts';
import { excludedFor } from './store.ts';

interface ListProps {
  data: DesignContext['data'];
  design: Design;
  /** 카드 상세 열기 */
  onPick: (cardId: string) => void;
}
type LineProps = Omit<ListProps, 'design'>;

/** 스킬 한 줄: 이름과 상태(children)가 첫 줄, 이 스킬을 주는 카드 3장과 나머지 수가 그 아래 */
function SkillLine({
  data,
  onPick,
  skillId,
  cards,
  children,
}: LineProps & Pick<TargetSkill, 'skillId' | 'cards'> & { children: ComponentChildren }) {
  return (
    <li class="deck-item">
      <span class="deck-row">
        <span class="uma-strong">{skillName(data, skillId)}</span>
        {children}
      </span>
      {cards.length > 0 && (
        <span class="deck-chips">
          {cards.slice(0, 3).map((c) => (
            <Button key={c.cardId} size="sm" variant="ghost" onClick={() => onPick(c.cardId)}>
              {supportLabel(data, c.cardId)}
            </Button>
          ))}
          {cards.length > 3 && <span class="uma-muted">+{cards.length - 3}</span>}
        </span>
      )}
    </li>
  );
}

const REQUIRED_TONE: Record<RequiredState, { tone: BadgeTone; icon: IconName }> = {
  banned: { tone: 'danger', icon: 'error' },
  mismatch: { tone: 'warn', icon: 'warning' },
  unique: { tone: 'neutral', icon: 'info' },
  parent: { tone: 'neutral', icon: 'tree' },
  upper: { tone: 'neutral', icon: 'info' },
  deck: { tone: 'ok', icon: 'success' },
  body: { tone: 'ok', icon: 'success' },
  choice: { tone: 'neutral', icon: 'info' },
  owned: { tone: 'neutral', icon: 'info' },
  rental: { tone: 'neutral', icon: 'info' },
  inherit: { tone: 'warn', icon: 'warning' },
};

function RequiredLine({
  r,
  ctx,
  onPick,
}: {
  r: RequiredSkillStatus;
  ctx: DesignContext;
  onPick: ListProps['onPick'];
}) {
  const look = REQUIRED_TONE[r.state];
  const parents = r.state === 'parent' ? parentCardNames(ctx, r.skillId) : [];
  const help =
    m.required.help[r.state] &&
    m.required.help[r.state] + (parents.length ? m.required.parentCards(parents.join(', ')) : '');
  return (
    <SkillLine data={ctx.data} onPick={onPick} skillId={r.skillId} cards={r.cards}>
      <Badge tone={look.tone} icon={look.icon}>
        {m.required.state[r.state]}
      </Badge>
      {help && <HelpIcon label={m.required.state[r.state]}>{help}</HelpIcon>}
    </SkillLine>
  );
}

/** 펼친 채로 두는 필수 스킬 수. 더 많으면 접는다 */
const REQUIRED_OPEN = 5;

/** 필수 스킬마다 상태(DECK-07) */
export function RequiredSkills({
  ctx,
  design,
  onPick,
}: Omit<ListProps, 'data'> & { ctx: DesignContext }) {
  const items = design.requiredStatus;
  if (items.length === 0) return null;
  const lines = (
    <ul class="deck-lines" aria-label={m.required.title}>
      {items.map((r) => (
        <RequiredLine key={r.skillId} r={r} ctx={ctx} onPick={onPick} />
      ))}
    </ul>
  );
  if (items.length > REQUIRED_OPEN)
    return (
      <Collapsible look="row" plain title={m.required.title} value={m.count(items.length)}>
        {lines}
      </Collapsible>
    );
  return (
    <section class="deck-section deck-required" aria-labelledby="deck-required">
      <h3 id="deck-required" class="deck-h">
        {m.required.title}
      </h3>
      {lines}
    </section>
  );
}

/** 못 얻는 상태의 표시 모양 */
const missingLook = (status: TargetStatus): { tone: BadgeTone; icon: IconName } =>
  status === 'inherit' ? { tone: 'warn', icon: 'warning' } : { tone: 'neutral', icon: 'info' };

function MissingLine({ t, ...line }: LineProps & { t: TargetSkill }) {
  return (
    <SkillLine {...line} skillId={t.skillId} cards={t.cards}>
      {t.guide && <Badge icon="map">{m.guideSkill}</Badge>}
      <Badge {...missingLook(t.status)}>{m.status[t.status]}</Badge>
    </SkillLine>
  );
}

/** 못 얻는 목표 스킬. 필수 스킬은 '필수 스킬'에서 따로 보여 주고 여기서는 수만 알린다(DECK-07) */
export function missingTargets(design: Design) {
  const all = design.coverage.targets.filter((t) => t.status !== 'deck' && t.status !== 'body');
  const targets = all.filter((t) => !t.must);
  return { targets, required: all.length - targets.length };
}

export function MissingSkills({
  targets,
  required,
  ...line
}: LineProps & ReturnType<typeof missingTargets>) {
  const note = required > 0 && <p class="deck-note uma-muted">{m.missing.required(required)}</p>;
  if (targets.length === 0) return note || <p class="uma-muted">{m.missing.none}</p>;
  const reasons = [...new Set(targets.map((t) => t.status))].flatMap((status) => {
    const help = m.statusHelp[status];
    return help ? [{ label: m.status[status], help, ...missingLook(status) }] : [];
  });
  return (
    <div class="deck-stack">
      {note}
      <Legend items={reasons} />
      <ul class="deck-lines" aria-label={m.missing.title}>
        {targets.map((t) => (
          <MissingLine key={t.skillId} t={t} {...line} />
        ))}
      </ul>
    </div>
  );
}

/** 이 목표의 인자작 덱에서 뺀 스킬(FAC-12). 뺀 것이 없으면 자리도 없다 */
export function ExcludedSkills({ ctx }: { ctx: DesignContext }) {
  const { data, state, profile } = ctx;
  const goalId = profile.goal.id;
  const ids = excludedFor(state, goalId);
  if (ids.length === 0) return null;
  /** 계열로 빠지므로, 같은 계열을 따로 뺀 것이 남으면 돌아오지 않는다. 함께 다시 넣는다 */
  const restore = (picked: readonly string[]) => {
    const back = picked.flatMap((id) => kinOf(id, data.index));
    void save((s) => {
      const keep = (list: readonly string[] = []) => list.filter((id) => !back.includes(id));
      return {
        excluded: keep(s.excluded),
        factorExcluded: withFactorExcluded(
          s.factorExcluded,
          goalId,
          keep(s.factorExcluded[goalId]),
        ),
      };
    });
  };
  return (
    <Collapsible look="row" plain title={m.excluded.title} value={m.count(ids.length)}>
      <div class="deck-section">
        <span class="deck-row">
          <span class="uma-muted">{m.excluded.help}</span>
          {ids.length > 1 && (
            <Button size="sm" variant="ghost" onClick={() => restore(ids)}>
              {m.excluded.restoreAll}
            </Button>
          )}
        </span>
        <ul class="deck-lines">
          {ids.map((id) => {
            const name = skillName(data, id);
            return (
              <li key={id} class="deck-line">
                <span class="uma-strong">{name}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={m.excluded.restoreOne(name)}
                  onClick={() => restore([id])}
                >
                  {m.excluded.restore}
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
    </Collapsible>
  );
}

/** 덱 밖에서 목표 스킬을 더 주는 카드 */
export function ExtraCards({ data, design, onPick }: ListProps) {
  if (design.extra.length === 0) return <p class="uma-muted">{m.extra.none}</p>;
  return (
    <ul class="deck-lines" aria-label={m.extra.title}>
      {design.extra.map((x) => (
        <li key={x.cardId} class="deck-item">
          <span class="deck-row">
            <Button size="sm" variant="ghost" onClick={() => onPick(x.cardId)}>
              {supportLabel(data, x.cardId)}
            </Button>
            {!x.owned && <Badge>{m.slot.unowned}</Badge>}
          </span>
          <span class="deck-chips">
            {x.gains.slice(0, 5).map((g) => (
              <Chip key={g.skillId} factor="white" icon={g.must ? 'star' : undefined}>
                {skillName(data, g.skillId)}
              </Chip>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
