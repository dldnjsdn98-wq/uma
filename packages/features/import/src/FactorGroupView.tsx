/** 한 사람의 인자(CAP-05): 누구인지, 담을지, 줄 목록 */
import { assetUrl } from '@uma/assets';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, HelpIcon, ImageCard, Switch } from '@uma/ui';
import { catalog } from './catalog.ts';
import { includePerson, isIncluded, type FactorGroup } from './live-review.ts';
import { FactorRowView } from './LiveRows.tsx';
import { live } from './live-state.ts';
import { m } from './messages.ts';

const text = m.live.people;

export function FactorGroupView({ group }: { group: FactorGroup }) {
  const { id, role, cardId, rows } = group;
  const included = isIncluded(live.value, rows[0]!.owner);
  const include = (on: boolean) => (live.value = includePerson(live.value, id, on));
  const card = cardId ? (catalog.value?.byId.cards.get(cardId)?.label ?? cardId) : null;
  // 모르는 줄은 답할 때까지 보인다: 줄을 보고 정한다
  const open = included || (role === 'unknown' && !live.value.people.has(id));
  return (
    <section aria-label={card ?? text[role]}>
      {id && (
        <header class="import-results__bar import-live__person">
          {cardId && (
            <ImageCard src={assetUrl('cards', cardId, 72, ASSET_BASE)} alt="" size={32} ratio={1} />
          )}
          {role === 'unknown' ? (
            <Badge tone="warn" icon="warning">
              {text.unknown}
            </Badge>
          ) : (
            <strong>{card ?? text[role]}</strong>
          )}
          {card && <span class="uma-stat__hint">{text[role]}</span>}
          <span class="uma-stat__hint">{text.count(rows.length)}</span>
          <span class="import-spacer" />
          {role === 'ancestor' && (
            <>
              <Switch checked={included} onChange={include} label={text.include} />
              <HelpIcon label={text.include}>{text.includeHelp}</HelpIcon>
            </>
          )}
          {role === 'unknown' && (
            <>
              <Button size="sm" disabled={included} onClick={() => include(true)}>
                {text.mine}
              </Button>
              <Button size="sm" variant="ghost" disabled={!open} onClick={() => include(false)}>
                {text.drop}
              </Button>
              <HelpIcon label={text.unknown}>{text.unknownHelp}</HelpIcon>
            </>
          )}
        </header>
      )}
      {open && rows.map((r) => <FactorRowView key={r.key} row={r} />)}
    </section>
  );
}
