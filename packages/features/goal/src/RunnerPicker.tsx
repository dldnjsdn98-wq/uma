import { useEffect, useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { CatalogView } from '@uma/data';
import { runnerOptions } from './model.ts';
import { cardAliases, listedCards, ownership } from '@uma/feature-collection/selectors';
import { includeUnreleased, krCalibration } from '@uma/feature-shell/selectors';
import { ASSET_BASE, todayKst } from '@uma/runtime';
import { GRADE_LABELS } from '@uma/domain/grades';
import { suggestRunners, type RunnerFitTarget } from '@uma/domain/goal';
import {
  Button,
  Chip,
  ChipGroup,
  Field,
  ImageCard,
  Picker,
  Tooltip,
  type PickerOption,
} from '@uma/ui';
import { data } from './data.ts';
import { m } from './messages.ts';

/** 추천 칩 개수 */
const SUGGEST_LIMIT = 5;

export interface RunnerPickerProps {
  value: string | null;
  onChange: (cardId: string | null) => void;
  /** 목표 적성 칸(마장·거리·각질)과 공략 주자. 있으면 보유 카드 중 맞는 순으로 추천한다 */
  fit?: RunnerFitTarget | null;
}

/** 목표의 최종 주자(GOAL-01). 비우면 미정 */
export function RunnerPicker({ value, onChange, fit }: RunnerPickerProps) {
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
  // 목록의 의존: 보유(집합은 보유가 바뀔 때만 바뀐다)·날짜·일정 보정(출시 판정이 읽는다)
  const ownedCards = ownership.all().cards;
  const today = todayKst.value;
  const calibration = krCalibration.value;
  const options = useMemo<PickerOption[]>(
    () =>
      catalog
        ? runnerOptions(
            {
              card: (id) => catalog.card(id),
              // 출시·출시(추정) + 보유한 카드는 항상(DOM-08)
              visibleCards: (o) =>
                listedCards(catalog, {
                  includeUpcoming: o.includeUpcoming,
                  today: o.today ?? today,
                }),
            },
            (id) => ownership.hasCard(id),
            upcoming,
            value,
          ).map((o) => ({
            value: o.id,
            label: o.label,
            keywords: [...o.keywords, ...cardAliases(o.id)],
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
    [catalog, upcoming, value, ownedCards, today, calibration],
  );
  const current = value && catalog ? catalog.card(value) : undefined;
  // 보유 카드 중 목표에 맞는 순(GOAL-01). 보유는 collection selector로만 읽는다
  const suggestions = useMemo(
    () =>
      catalog && fit
        ? suggestRunners(
            catalog.cards.filter((c) => ownership.hasCard(c.id)),
            fit,
            SUGGEST_LIMIT,
          )
        : [],
    [catalog, fit, ownedCards],
  );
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
          {suggestions.length > 0 && (
            <ChipGroup label={m.runner.suggest}>
              {suggestions.map((r) => {
                const card = catalog!.card(r.cardId)!;
                const grades = [r.grades.ground, r.grades.distance, r.grades.style]
                  .map((g) => GRADE_LABELS[g] ?? '?')
                  .join(' ');
                return (
                  <Tooltip
                    key={r.cardId}
                    content={m.runner.suggestHelp({
                      ground: GRADE_LABELS[r.grades.ground] ?? '?',
                      distance: GRADE_LABELS[r.grades.distance] ?? '?',
                      style: GRADE_LABELS[r.grades.style] ?? '?',
                      stars: r.starsNeeded,
                      guide: r.guideRunner,
                    })}
                  >
                    <span data-testid="runner-suggestion">
                      <Chip
                        selected={value === r.cardId}
                        icon={r.guideRunner ? 'map' : undefined}
                        onClick={() => onChange(r.cardId)}
                      >
                        {card.display.label}
                        <span class="uma-muted">{grades}</span>
                      </Chip>
                    </span>
                  </Tooltip>
                );
              })}
            </ChipGroup>
          )}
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
