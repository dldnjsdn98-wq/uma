/** 인자작 덱 탭의 목표 스킬 목록: 필수 상태, 못 얻는 스킬, 추가 후보 */
import type { ComponentChildren } from 'preact';
import type {
  BlockedCard,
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
  /** 스킬 → 그 스킬을 주지만 덱에 쓸 수 없는 카드(카드 찾기와 같은 판단) */
  blockedFor: (skillId: string) => readonly BlockedCard[];
}
type LineProps = Omit<ListProps, 'design'>;

/** 덱에 쓸 수 없는 카드 3장과 나머지 수. 이유가 하나면 스킬의 상태로 충분하고, 섞였으면 카드마다 적는다 */
function BlockedCards({
  data,
  cards,
}: Pick<LineProps, 'data'> & { cards: readonly BlockedCard[] }) {
  if (cards.length === 0) return null;
  const mixed = cards.some((c) => c.blocked !== cards[0]!.blocked);
  return (
    <span class="deck-row deck-blocked uma-muted uma-caption">
      {cards.slice(0, 3).map((c) => (
        <span key={c.cardId} class="deck-row">
          {supportLabel(data, c.cardId)}
          {mixed && <Badge>{m.blocked[c.blocked]}</Badge>}
        </span>
      ))}
      {cards.length > 3 && <span>+{cards.length - 3}</span>}
    </span>
  );
}

/** 주는 카드를 덱에 쓸 수 없는 스킬의 상태: 막힌 이유, 카드를 못 찾았으면 '경로 미확인' */
const noCardLook = (blocked: readonly BlockedCard[]) =>
  blocked[0]
    ? ({
        tone: 'neutral',
        icon: 'info',
        label: m.blocked[blocked[0].blocked],
        help: m.blockedHelp[blocked[0].blocked],
      } as const)
    : ({
        tone: 'warn',
        icon: 'warning',
        label: m.status.inherit,
        help: m.statusHelp.inherit!,
      } as const);

/** 덱에 넣을 카드가 없는 스킬 한 줄(카드 찾기) */
export function NoCardLine({
  data,
  skillId,
  blocked,
}: Pick<LineProps, 'data'> & { skillId: string; blocked: readonly BlockedCard[] }) {
  const { tone, icon, label, help } = noCardLook(blocked);
  return (
    <SkillLine data={data} skillId={skillId} blocked={blocked}>
      <Badge tone={tone} icon={icon}>
        {label}
      </Badge>
      <HelpIcon label={label}>{help}</HelpIcon>
    </SkillLine>
  );
}

/** 스킬 한 줄: 이름과 상태(children)가 첫 줄, 이 스킬을 주는 카드 3장과 나머지 수가 그 아래 */
function SkillLine({
  data,
  onPick,
  skillId,
  cards = [],
  blocked = [],
  children,
}: Pick<LineProps, 'data'> &
  Partial<Pick<LineProps, 'onPick'> & Pick<TargetSkill, 'cards'>> & {
    skillId: string;
    blocked?: readonly BlockedCard[];
    children: ComponentChildren;
  }) {
  return (
    <li class="deck-item">
      <span class="deck-row">
        <span class="uma-strong">{skillName(data, skillId)}</span>
        {children}
      </span>
      {cards.length > 0 && (
        <span class="deck-chips deck-names">
          {cards.slice(0, 3).map((c) => (
            <Button key={c.cardId} size="sm" variant="ghost" onClick={() => onPick?.(c.cardId)}>
              {supportLabel(data, c.cardId)}
            </Button>
          ))}
          {cards.length > 3 && <span class="uma-muted">+{cards.length - 3}</span>}
        </span>
      )}
      <BlockedCards data={data} cards={blocked} />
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
  blockedFor,
}: {
  r: RequiredSkillStatus;
  ctx: DesignContext;
} & Pick<ListProps, 'onPick' | 'blockedFor'>) {
  if (r.state === 'inherit')
    return <NoCardLine data={ctx.data} skillId={r.skillId} blocked={blockedFor(r.skillId)} />;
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
  blockedFor,
}: Omit<ListProps, 'data'> & { ctx: DesignContext }) {
  const items = design.requiredStatus;
  if (items.length === 0) return null;
  const lines = (
    <ul class="deck-lines" aria-label={m.required.title}>
      {items.map((r) => (
        <RequiredLine key={r.skillId} r={r} ctx={ctx} onPick={onPick} blockedFor={blockedFor} />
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

/** 못 얻는 스킬의 표시와 설명 */
const missingLook = (status: TargetStatus, blocked: readonly BlockedCard[]) =>
  status === 'inherit'
    ? noCardLook(blocked)
    : ({
        tone: 'neutral',
        icon: 'info',
        label: m.status[status],
        help: m.statusHelp[status] ?? '',
      } as const);

function MissingLine({
  t,
  blocked,
  ...line
}: Pick<LineProps, 'data' | 'onPick'> & { t: TargetSkill; blocked: readonly BlockedCard[] }) {
  const { tone, icon, label } = missingLook(t.status, blocked);
  return (
    <SkillLine {...line} skillId={t.skillId} cards={t.cards} blocked={blocked}>
      {t.guide && <Badge icon="map">{m.guideSkill}</Badge>}
      <Badge tone={tone} icon={icon}>
        {label}
      </Badge>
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
  blockedFor,
  ...line
}: LineProps & ReturnType<typeof missingTargets>) {
  const note = required > 0 && <p class="deck-note uma-muted">{m.missing.required(required)}</p>;
  if (targets.length === 0) return note || <p class="uma-muted">{m.missing.none}</p>;
  const lines = targets.map((t) => ({
    t,
    blocked: t.status === 'inherit' ? blockedFor(t.skillId) : [],
  }));
  const looks = lines.map(({ t, blocked }) => missingLook(t.status, blocked));
  return (
    <div class="deck-stack">
      {note}
      <Legend items={[...new Map(looks.map((x) => [x.label, x])).values()]} />
      <ul class="deck-lines" aria-label={m.missing.title}>
        {lines.map((x) => (
          <MissingLine key={x.t.skillId} {...x} {...line} />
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
export function ExtraCards({ data, design, onPick }: Omit<ListProps, 'blockedFor'>) {
  if (design.extra.length === 0) return <p class="uma-muted">{m.extra.none}</p>;
  return (
    <ul class="deck-lines" aria-label={m.extra.title}>
      {design.extra.map((x) => (
        <li key={x.cardId} class="deck-item">
          <span class="deck-row deck-names">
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
