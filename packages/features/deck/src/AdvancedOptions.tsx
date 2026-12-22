import { Button, Field, Input, Segmented, Switch } from '@uma/ui';
import { save } from './actions.ts';
import { m } from './messages.ts';
import { EMPTY_SLOTS, type DeckState } from './store.ts';

const WEIGHT_KEYS = ['skill', 'hint', 'pt', 'training'] as const;

/** 고급: 가중치 방식, 후보 범위, 점수 비중, 고정·덮어쓰기 해제 */
export function AdvancedOptions({ state }: { state: DeckState }) {
  const lockedCount = state.locked.filter(Boolean).length;
  const overrides = state.required.length + state.bookmarked.length + state.excluded.length;
  return (
    <div class="deck-stack">
      <Segmented
        label={m.advanced.weighting}
        items={[
          { value: 'goal', label: m.advanced.goal },
          { value: 'fixed', label: m.advanced.fixed },
        ]}
        value={state.weighting}
        onChange={(weighting) => void save({ weighting })}
      />
      <Switch
        checked={state.includeLowerRarity}
        onChange={(includeLowerRarity) => void save({ includeLowerRarity })}
        label={m.advanced.lower}
      />
      <div class="deck-weights" role="group" aria-label={m.advanced.weights}>
        {WEIGHT_KEYS.map((k) => (
          <Field key={k} label={m.advanced[k]}>
            {(fid) => (
              <Input
                id={fid}
                type="number"
                min={0}
                max={100}
                step={5}
                value={String(state.weights[k])}
                onChange={(v) => {
                  const n = Math.min(100, Math.max(0, Number(v) || 0));
                  void save((s) => ({ weights: { ...s.weights, [k]: n } }));
                }}
              />
            )}
          </Field>
        ))}
      </div>
      <div class="deck-row">
        <Button
          size="sm"
          disabled={!lockedCount}
          onClick={() => void save({ locked: [...EMPTY_SLOTS] })}
        >
          {m.actions.reset}
        </Button>
        <Button
          size="sm"
          disabled={!overrides}
          onClick={() => void save({ required: [], bookmarked: [], excluded: [] })}
        >
          {m.actions.clearOverrides}
        </Button>
        {overrides > 0 && <span class="uma-muted">{m.overridden(overrides)}</span>}
      </div>
    </div>
  );
}
