import { useMemo, useState } from 'preact/hooks';
import { MAX_WANTED, narrowCases, type CaseResult, type DeckCase } from '@uma/domain/deck';
import {
  Badge,
  Button,
  Chip,
  Collapsible,
  EmptyState,
  HelpIcon,
  Segmented,
  Skeleton,
  toast,
} from '@uma/ui';
import { deckState, restoreDeck, save, withChosen } from '../actions.ts';
import { skillName, supportLabel } from '../labels.ts';
import type { Design, DesignContext } from '../model.ts';
import { CaseItem } from './CaseItem.tsx';
import { m } from '../messages.ts';
import { cm } from './messages.ts';
import { applyCase } from './model.ts';
import { SkillBasket } from './SkillBasket.tsx';
import { useCases } from './useCases.ts';
import './cases.css';

type Data = DesignContext['data'];
type Decision = 'keep' | 'drop';
/** 한 번에 보이는 경우 수 */
const PAGE = 10;

/** 경우를 덱에 적용한다. 저장했으면 되돌리기를 띄운다 */
async function apply(c: DeckCase, goalId: string) {
  const { locked, eventChoices, chosen } = deckState.value.value;
  // 고른 덱보다 나중에 한 일이라 이쪽을 쓴다
  const next = { ...applyCase(c), chosen: withChosen(chosen, goalId, null) };
  if (!(await save(next))) return;
  toast.success(cm.applied, {
    duration: 8000,
    action: { label: cm.undo, onClick: () => void restoreDeck({ locked, eventChoices, chosen }) },
  });
}

/** 경우마다 갈리는 스킬을 꼭 챙길지 포기할지 정한다 */
function Narrow({
  data,
  skills,
  decisions,
  onDecide,
}: {
  data: Data;
  skills: readonly string[];
  decisions: ReadonlyMap<string, Decision>;
  onDecide: (id: string, next: Decision | null) => void;
}) {
  return (
    <Collapsible title={cm.narrow(skills.length)}>
      <ul class="deck-lines">
        {skills.map((id) => {
          const name = skillName(data, id);
          const now = decisions.get(id);
          const chip = (d: Decision) => (
            <Chip selected={now === d} onClick={() => onDecide(id, now === d ? null : d)}>
              {d === 'keep' ? cm.keep : cm.drop}
            </Chip>
          );
          return (
            <li key={id} class="deck-line" role="group" aria-label={name}>
              {name}
              <span class="deck-line__end">
                {chip('keep')}
                {chip('drop')}
              </span>
            </li>
          );
        })}
      </ul>
    </Collapsible>
  );
}

/** 어떤 경우에도 못 얻는 스킬과 이유 */
function Unreachable({ data, items }: { data: Data; items: CaseResult['unreachable'] }) {
  if (items.length === 0) return null;
  return (
    <section class="deck-section" aria-labelledby="deck-unreachable">
      <h3 id="deck-unreachable" class="deck-h">
        {cm.unreachable}
      </h3>
      <ul class="deck-lines">
        {items.map(({ skillId, cards }) => (
          <li key={skillId} class="deck-item">
            <span class="deck-row">
              <span class="uma-strong">{skillName(data, skillId)}</span>
              {cards.length === 0 && (
                <>
                  <Badge tone="warn" icon="warning">
                    {m.status.inherit}
                  </Badge>
                  <HelpIcon label={m.status.inherit}>{m.statusHelp.inherit}</HelpIcon>
                </>
              )}
            </span>
            {cards.slice(0, 3).map((c) => (
              <span key={c.cardId} class="deck-row">
                {supportLabel(data, c.cardId)}
                <Badge>{cm.blocked[c.blocked]}</Badge>
              </span>
            ))}
            {cards.length > 3 && <span class="uma-muted">+{cards.length - 3}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cases({
  goalId,
  data,
  design,
  result,
  searching,
  keep,
  drop,
}: {
  goalId: string;
  data: Data;
  design: Design;
  result: CaseResult;
  /** 정한 스킬에 맞게 다시 찾는 중 */
  searching: boolean;
  keep: ReadonlySet<string>;
  drop: ReadonlySet<string>;
}) {
  const shown = narrowCases(result.cases, keep, drop);
  const [limit, setLimit] = useState(PAGE);
  /** 펼친 경우(포기 스킬로 구분). 처음에는 맨 위를 펼친다 */
  const [open, setOpen] = useState<string | null>(null);
  const keyOf = (c: DeckCase) => c.skills.join();
  const openKey = open ?? (shown[0] ? keyOf(shown[0]) : '');
  return (
    <section class="deck-section" aria-labelledby="deck-cases" aria-busy={searching}>
      <h3 id="deck-cases" class="deck-h deck-row">
        {cm.count(shown.length, result.cases.length)}
        {!result.complete && (
          <>
            <Badge tone="warn" icon="warning">
              {cm.incomplete}
            </Badge>
            <HelpIcon label={cm.incomplete}>{cm.incompleteHelp}</HelpIcon>
          </>
        )}
      </h3>
      {searching && (
        <p class="uma-muted" role="status">
          {cm.searching}
        </p>
      )}
      {!searching && shown.length === 0 && <p class="uma-muted">{cm.none}</p>}
      {shown.slice(0, limit).map((c) => (
        <CaseItem
          key={keyOf(c)}
          data={data}
          design={design}
          item={c}
          partial={result.unreachable.length > 0}
          open={openKey === keyOf(c)}
          onOpenChange={(on) => setOpen(on ? keyOf(c) : '')}
          onApply={() => void apply(c, goalId)}
        />
      ))}
      {shown.length > limit && (
        <Button size="sm" variant="ghost" onClick={() => setLimit((n) => n + PAGE)}>
          {cm.more(Math.min(PAGE, shown.length - limit))}
        </Button>
      )}
    </section>
  );
}

/**
 * 챙길 스킬로 카드 찾기(DECK-14): 고른 스킬을 카드 6장으로 얻을 수 있는 경우를 포기하는 스킬별로 보여 주고,
 * 어떤 것을 포기할지는 사용자가 정한다.
 */
export function CasesPanel({ ctx, design }: { ctx: DesignContext; design: Design }) {
  const { data, state } = ctx;
  const wanted = state.required;
  const [anyCard, setAnyCard] = useState(false);
  const [decisions, setDecisions] = useState<ReadonlyMap<string, Decision>>(new Map());
  const [keep, drop] = useMemo(() => {
    const of = (d: Decision) =>
      new Set([...decisions].flatMap(([id, v]) => (v === d && wanted.includes(id) ? [id] : [])));
    return [of('keep'), of('drop')];
  }, [decisions, wanted]);
  const { result, searching, tooMany, attribution, failed, retry } = useCases(ctx, design, wanted, {
    anyCard,
    keep,
    drop,
  });
  const decide = (id: string, next: Decision | null) =>
    setDecisions((cur) => {
      const copy = new Map(cur);
      if (next) copy.set(id, next);
      else copy.delete(id);
      return copy;
    });
  const contested = result
    ? wanted.filter((id) => decisions.has(id) || result.cases.some((c) => c.givenUp.includes(id)))
    : [];

  return (
    <div class="deck-stack">
      <SkillBasket ctx={ctx} design={design} />
      <span class="deck-row">
        <Segmented
          label={cm.scope.label}
          items={[
            { value: 'mine', label: cm.scope.mine },
            { value: 'any', label: cm.scope.any },
          ]}
          value={anyCard ? 'any' : 'mine'}
          onChange={(v) => setAnyCard(v === 'any')}
        />
        <HelpIcon label={cm.scope.label}>{cm.scopeHelp}</HelpIcon>
      </span>
      {wanted.length === 0 ? (
        <p class="uma-muted">{cm.empty}</p>
      ) : tooMany ? (
        <p role="alert">{cm.tooMany(MAX_WANTED)}</p>
      ) : failed ? (
        <EmptyState
          icon="warning"
          title={failed}
          action={<Button onClick={retry}>{cm.retry}</Button>}
        />
      ) : !result ? (
        <div aria-busy="true" class="deck-stack">
          <p class="uma-muted" role="status">
            {searching ? cm.searching : cm.loading}
          </p>
          <Skeleton lines={3} />
        </div>
      ) : (
        <>
          {contested.length > 0 && (
            <Narrow data={data} skills={contested} decisions={decisions} onDecide={decide} />
          )}
          <Cases
            goalId={ctx.profile.goal.id}
            data={data}
            design={design}
            result={result}
            searching={searching}
            keep={keep}
            drop={drop}
          />
          <Unreachable data={data} items={result.unreachable} />
          {result.already.length > 0 && (
            <p class="uma-muted">
              {cm.already}: {result.already.map((id) => skillName(data, id)).join(', ')}
            </p>
          )}
          {attribution && <p class="uma-muted">{attribution}</p>}
        </>
      )}
    </div>
  );
}
