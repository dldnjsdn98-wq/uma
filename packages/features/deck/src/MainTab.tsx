import { useMemo } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { mainDeckWarnings } from '@uma/domain/deck';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, HelpIcon, ImageCard, Picker, type PickerOption } from '@uma/ui';
import { save } from './actions.ts';
import { m } from './messages.ts';
import { mainRoutes, type DesignContext } from './model.ts';
import { setSlot } from './store.ts';

/** 본육성 덱(DECK-05): 1~5번 보유, 6번 대여. 여기서 얻는 스킬은 인자작 추천에서 낮춘다 */
export function MainTab({ ctx }: { ctx: DesignContext }) {
  const { data, state, profile } = ctx;
  const runnerId = profile.goal.runnerCardId;
  const runner = runnerId ? data.catalog.card(runnerId) : undefined;

  const { owned, all } = useMemo(() => {
    const list = data.catalog.visibleSupports({
      includeUpcoming: ctx.includeUpcoming,
      today: ctx.today,
    });
    const opt = (s: (typeof list)[number]): PickerOption => ({
      value: s.id,
      label: s.display.label,
      keywords: [s.nameJa, s.id, m.types[s.type]],
      description: `${['R', 'SR', 'SSR'][s.rarity - 1]} ${m.types[s.type]}`,
    });
    return {
      owned: list.filter((s) => ctx.ownership.hasSupport(s.id)).map(opt),
      all: list.map(opt),
    };
  }, [data, ctx.includeUpcoming, ctx.today, ctx.ownership]);

  const warnings = mainDeckWarnings(state.mainDeck, {
    owned: (id) => ctx.ownership.hasSupport(id),
    characterOf: (id) => data.catalog.support(id)?.characterId ?? null,
    runnerCharacterId: runner?.characterId ?? null,
  }).filter((w) => w.code !== 'empty');
  const obtainable = mainRoutes(ctx).size;

  return (
    <div class="deck-stack">
      <div class="deck-row">
        {runner ? (
          <ImageCard
            src={assetUrl('cards', runner.id, 48, ASSET_BASE)}
            alt={runner.display.label}
            title={runner.display.label}
            subtitle={m.main.runner}
            size={48}
          />
        ) : (
          <span class="uma-muted">{m.main.noRunner}</span>
        )}
        <Badge>{m.main.obtainable(obtainable)}</Badge>
        <HelpIcon>{m.main.help}</HelpIcon>
      </div>
      <div class="deck-main">
        {state.mainDeck.map((id, i) => (
          <div key={i} class="deck-main__slot">
            <span class="uma-muted">{m.main.slot(i)}</span>
            {id ? (
              <ImageCard
                src={assetUrl('supports', id, 72, ASSET_BASE)}
                alt={data.catalog.support(id)?.display.label ?? id}
                title={data.catalog.support(id)?.display.name}
                subtitle={m.main.slot(i)}
                size={72}
                owned={i === 5 || ctx.ownership.hasSupport(id)}
              />
            ) : null}
            <Picker
              label={m.main.slot(i)}
              placeholder={m.drawer.replacePlaceholder}
              mode="popover"
              limit={30}
              options={i === 5 ? all : owned}
              value={id}
              onChange={(v) => void save((s) => ({ mainDeck: setSlot(s.mainDeck, i, v) }))}
            />
            {id && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void save((s) => ({ mainDeck: setSlot(s.mainDeck, i, null) }))}
              >
                {m.main.clear}
              </Button>
            )}
          </div>
        ))}
      </div>
      {warnings.length > 0 && (
        <ul class="deck-lines" aria-live="polite">
          {warnings.map((w) => (
            <li key={`${w.code}-${w.slot}`} class="deck-line">
              <Badge tone="warn" icon="warning">
                {m.warningText(w)}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
