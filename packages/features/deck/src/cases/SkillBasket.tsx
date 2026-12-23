import { useMemo, useState } from 'preact/hooks';
import { MAX_WANTED } from '@uma/domain/deck';
import { Button, Chip, Picker, toast, type PickerOption } from '@uma/ui';
import { save } from '../actions.ts';
import { skillName } from '../labels.ts';
import type { Design, DesignContext } from '../model.ts';
import { excludedFor, toggleId } from '../store.ts';
import { cm } from './messages.ts';

/** 접었을 때 보이는 담은 스킬 수 */
const CHIPS = 12;

/** 챙길 스킬 담기: 검색, 목표 핵심·도감 필수 한 번에 담기, 빼기. 덱에서만 쓰는 필수로 저장한다 */
export function SkillBasket({ ctx, design }: { ctx: DesignContext; design: Design }) {
  const { data, state, skillRequired } = ctx;
  const wanted = new Set(state.required);
  const [all, setAll] = useState(false);
  const shown = all ? state.required : state.required.slice(0, CHIPS);
  const options = useMemo<PickerOption[]>(
    () =>
      data.index.all
        .filter((s) => s.localized && (s.hintSupports.length > 0 || s.eventSupports.length > 0))
        .map((s) => ({ value: s.id, label: s.name, keywords: [s.id] })),
    [data],
  );
  const goal = design.coverage.targets.map((t) => t.skillId).filter((id) => !wanted.has(id));
  // 이 목표의 인자작에서 뺀 스킬은 한 번에 담지 않는다. 직접 고르면 담긴다
  const excluded = new Set(excludedFor(state, ctx.profile.goal.id));
  const marked = [...skillRequired].filter((id) => !wanted.has(id) && !excluded.has(id));

  const add = (ids: readonly string[]) => {
    const next = [...new Set([...state.required, ...ids])];
    if (next.length > MAX_WANTED) toast.error(cm.tooMany(MAX_WANTED));
    else void save({ required: next });
  };
  const remove = (id: string) => void save((s) => ({ required: toggleId(s.required, id, false) }));

  return (
    <div class="deck-section">
      <Picker
        label={cm.pick}
        placeholder={cm.pickPlaceholder}
        mode="popover"
        limit={30}
        options={options}
        value={null}
        onChange={(id) => add([id])}
      />
      <div class="deck-row">
        {goal.length > 0 && (
          <Button size="sm" icon="target" onClick={() => add(goal)}>
            {cm.addGoal(goal.length)}
          </Button>
        )}
        {marked.length > 0 && (
          <Button size="sm" icon="star" onClick={() => add(marked)}>
            {cm.addRequired(marked.length)}
          </Button>
        )}
        {wanted.size > 0 && (
          <Button size="sm" variant="ghost" onClick={() => void save({ required: [] })}>
            {cm.clear}
          </Button>
        )}
      </div>
      {wanted.size > 0 && (
        <div class="deck-chips" role="group" aria-label={cm.pick}>
          {shown.map((id) => {
            const name = skillName(data, id);
            return (
              <Chip key={id} icon="close" aria-label={cm.remove(name)} onClick={() => remove(id)}>
                {name}
              </Chip>
            );
          })}
          {state.required.length > CHIPS && (
            <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>
              {all ? cm.fold : cm.more(state.required.length - CHIPS)}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
