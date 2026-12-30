/** 비교표의 회차 칸(FAC-11): 청·적·녹인자와 유효 스킬 */
import { useState } from 'preact/hooks';
import {
  onlyIn,
  type EffectiveSkill,
  type FactorCatalog,
  type RoundFactor,
  type RoundOverview,
} from '@uma/domain/factors';
import { describeCondition } from '@uma/domain/skills';
import { Badge, Button, Chip } from '@uma/ui';
import { rm } from './messages.ts';

/** 접었을 때 이름을 보일 수 */
const SHOWN = 3;

const names = (list: readonly RoundFactor[]) =>
  list
    .slice(0, SHOWN)
    .map((e) => rm.factor(e.name, e.stars))
    .join(', ') + (list.length > SHOWN ? ` ${rm.more(list.length - SHOWN)}` : '');

/** 청·적은 이름과 별, 녹은 이름이 길어 별만(이름은 올리면 보인다) */
export function ColorCell({ view }: { view: RoundOverview }) {
  return (
    <span class="factors-row">
      {view.stats.map((f) => (
        <Chip key={f.name} factor="blue">
          {rm.factor(f.name, f.stars)}
        </Chip>
      ))}
      {view.aptitudes.map((f) => (
        <Chip key={f.name} factor="red">
          {rm.factor(f.name, f.stars)}
        </Chip>
      ))}
      {view.uniques.map((f) => (
        <Chip key={f.name} factor="green" title={f.name}>
          {rm.factor(rm.unique, f.stars)}
        </Chip>
      ))}
    </span>
  );
}

function conditionOf(e: EffectiveSkill, catalog: FactorCatalog): string {
  const groups = catalog.skill(e.skillId)?.conditionGroups ?? [];
  return groups
    .map((g) => describeCondition(g.condition).join(', '))
    .filter(Boolean)
    .join(' / ');
}

/** 유효 스킬: 수와 대표 이름, 추천 회차에 없는 것. 펴면 모두와 근거 */
export function EffectiveCell({
  view,
  picked,
  catalog,
}: {
  view: RoundOverview;
  /** 추천 회차(이 회차가 추천이면 없음) */
  picked: RoundOverview | undefined;
  catalog: FactorCatalog;
}) {
  const [open, setOpen] = useState(false);
  const { effective } = view;
  const extra = picked ? onlyIn(view, picked) : [];
  const isExtra = new Set(extra);
  return (
    <div class="factors-effective">
      <span>
        <span class="uma-strong">{rm.effective(effective.length)}</span>
        {view.guided > 0 && <span class="uma-muted"> ({rm.guided(view.guided)})</span>}
      </span>
      {!open && effective.length > 0 && <span>{names(effective)}</span>}
      {!open && extra.length > 0 && (
        <span class="uma-muted">
          {extra.length === effective.length ? rm.noneInPick : `${rm.notInPick}: ${names(extra)}`}
        </span>
      )}
      {open && (
        <ul class="factors-effective__list">
          {effective.map((e) => (
            <li key={e.name} class="factors-row">
              <span>{rm.factor(e.name, e.stars)}</span>
              {e.basis !== 'good' && (
                <Badge tone={e.basis === 'conditional' ? 'neutral' : 'accent'}>
                  {rm.basis[e.basis]}
                </Badge>
              )}
              {isExtra.has(e) && <Badge>{rm.notInPick}</Badge>}
              {e.basis === 'conditional' && (
                <span class="uma-muted">{conditionOf(e, catalog)}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {(effective.length > SHOWN || effective.some((e) => e.basis !== 'good')) && (
        <span>
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={open}
            aria-label={rm.toggle(view.round, open)}
            onClick={() => setOpen(!open)}
          >
            {open ? rm.fold : rm.showAll}
          </Button>
        </span>
      )}
    </div>
  );
}
