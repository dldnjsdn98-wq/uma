import { useEffect, useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { CatalogView } from '@uma/data';
import { runnerOptions } from './model.ts';
import { ownership } from '@uma/feature-collection/selectors';
import { includeUnreleased } from '@uma/feature-shell/selectors';
import { ASSET_BASE } from '@uma/runtime';
import { Button, Field, ImageCard, Picker, type PickerOption } from '@uma/ui';
import { data } from './data.ts';
import { m } from './messages.ts';

export interface RunnerPickerProps {
  value: string | null;
  onChange: (cardId: string | null) => void;
}

/** 목표의 최종 주자(GOAL-01). 비우면 미정 */
export function RunnerPicker({ value, onChange }: RunnerPickerProps) {
  const [catalog, setCatalog] = useState<CatalogView | null>(null);
  useEffect(() => {
    let alive = true;
    data()
      .catalog()
      .then((c) => alive && setCatalog(c))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const upcoming = includeUnreleased.value;
  const options = useMemo<PickerOption[]>(
    () =>
      catalog
        ? runnerOptions(catalog, (id) => ownership.hasCard(id), upcoming, value).map((o) => ({
            value: o.id,
            label: o.label,
            keywords: o.keywords,
            description: o.owned ? m.runner.owned : m.runner.notOwned,
            prefix: (
              <ImageCard
                alt=""
                src={assetUrl('cards', o.id, 32, ASSET_BASE)}
                size={32}
                owned={o.owned}
              />
            ),
          }))
        : [],
    // 보유가 바뀌면 다시 만든다(ownership은 시그널을 읽는다)
    [catalog, upcoming, value, ownership.ready.value],
  );
  const current = value && catalog ? catalog.card(value) : undefined;
  return (
    <Field label={m.runner.label} help={m.runner.help}>
      {() => (
        <div class="goal-stack" data-testid="runner-picker">
          <div class="goal-row goal-row--spread">
            <span class={current ? 'uma-strong' : 'uma-muted'}>
              {current ? current.display.label : m.runner.none}
            </span>
            {value && (
              <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
                {m.runner.clear}
              </Button>
            )}
          </div>
          <Picker
            label={m.runner.search}
            placeholder={m.runner.placeholder}
            options={options}
            value={value}
            onChange={(id) => onChange(id)}
            mode="popover"
            limit={60}
            emptyText={m.runner.empty}
          />
        </div>
      )}
    </Field>
  );
}
