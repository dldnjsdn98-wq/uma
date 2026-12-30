/** 본육성에서 얻을 수 있어 인자작 덱의 대상에서 뺀 스킬: 켜고 끄기, 목록, 다시 넣기 */
import { useMemo } from 'preact/hooks';
import { Button, Collapsible, HelpIcon, Switch } from '@uma/ui';
import { save, setRequired } from './actions.ts';
import { routesText, skillName } from './labels.ts';
import { m } from './messages.ts';
import { mainOverlap, type DesignContext } from './model.ts';
import { deckTab } from './view.ts';

export function MainOverlap({ ctx }: { ctx: DesignContext }) {
  const { data, state } = ctx;
  const items = useMemo(() => mainOverlap(ctx), [ctx]);
  // 고정 가중치는 현행처럼 낮추기만 한다
  if (state.weighting !== 'goal') return null;
  if (!state.mainDeck.some(Boolean))
    return (
      <div class="deck-row">
        <span class="uma-muted">{m.overlap.noDeck}</span>
        <Button size="sm" onClick={() => (deckTab.value = 'main')}>
          {m.overlap.setDeck}
        </Button>
      </div>
    );
  return (
    <div class="deck-section">
      <span class="deck-row">
        <Switch
          checked={state.skipMain}
          onChange={(skipMain) => void save({ skipMain })}
          label={m.overlap.skip}
        />
        <HelpIcon>{m.overlap.help}</HelpIcon>
      </span>
      {items.length > 0 && (
        <Collapsible look="row" plain title={m.overlap.title} value={m.count(items.length)}>
          <ul class="deck-lines">
            {items.map(({ skillId, routes }) => {
              const name = skillName(data, skillId);
              return (
                <li key={skillId} class="deck-line">
                  <span class="uma-strong">{name}</span>
                  <span class="uma-muted">{routesText(data, routes)}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={m.excluded.restoreOne(name)}
                    onClick={() => void setRequired(skillId, true)}
                  >
                    {m.excluded.restore}
                  </Button>
                </li>
              );
            })}
          </ul>
        </Collapsible>
      )}
    </div>
  );
}
