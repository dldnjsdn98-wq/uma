/** 재획득 회차 검토(FAC-11): 회차마다 읽은 줄 수와 다 읽었는지를 보이고, 확인한 회차를 재획득 비교로 보낸다 */
import { useState } from 'preact/hooks';
import { navigate } from '@uma/runtime';
import { Badge, Button, Checkbox, HelpIcon, Icon, Input, Panel, Select, toast } from '@uma/ui';
import type { FactorRerollRow } from '@uma/capture';
import { STAR_OPTIONS, Thumb } from './LiveRows.tsx';
import { m } from './messages.ts';
import {
  chooseRound,
  contentOf,
  editRow,
  freeRounds,
  gapsOf,
  isComplete,
  isPicked,
  isUndecided,
  joinGroup,
  lineRanges,
  pickPage,
  roundOf,
  rowsOfPage,
  targetOf,
  toSend,
  unsureCount,
  type RerollGroup,
  type RerollPage,
} from './reroll-review.ts';
import {
  canSendReroll,
  clearReroll,
  isWaiting,
  reroll,
  sendReroll,
  sendingReroll,
} from './reroll-state.ts';

function Row({ group, page, row }: { group: string; page: string; row: FactorRerollRow }) {
  const edit = (e: { name?: string; stars?: 1 | 2 | 3 }) =>
    (reroll.value = editRow(reroll.value, group, page, row.index, e));
  return (
    <div class="import-row import-reroll__row">
      <span class="uma-num uma-muted">{row.index + 1}</span>
      <Thumb img={row.thumb} label={m.review.thumbAlt} class="import-reroll__thumb" />
      <div class="import-row__body">
        <Input
          value={row.name ?? ''}
          placeholder={m.live.unnamed}
          aria-label={m.live.factorName}
          onChange={(v) => edit({ name: v })}
        />
      </div>
      <div class="import-live__controls">
        {!row.sure && (
          <Badge tone="warn" icon="warning">
            {m.reroll.check}
          </Badge>
        )}
        <Select
          label={m.live.stars}
          value={row.stars ? String(row.stars) : ''}
          options={row.stars ? STAR_OPTIONS : [{ value: '', label: '?' }, ...STAR_OPTIONS]}
          onChange={(v) => v && edit({ stars: Number(v) as 1 | 2 | 3 })}
        />
      </div>
    </div>
  );
}

function PageRow({ group, page }: { group: RerollGroup; page: RerollPage }) {
  const [open, setOpen] = useState(false);
  const round = roundOf(page);
  const name = round === null ? m.reroll.unknown : m.reroll.round(round);
  const unsure = unsureCount(page);
  const { missing, unread } = gapsOf(page);
  const waiting = isWaiting(group.id, page);
  const listId = `reroll-${group.id}-${page.key}`.replace(/:/g, '-');
  return (
    <div class="import-reroll__page">
      <div class="import-results__bar import-reroll__head">
        <div class="import-reroll__title">
          <Checkbox
            checked={isPicked(page)}
            disabled={round === null || isUndecided(reroll.value, group)}
            onChange={(on) => (reroll.value = pickPage(reroll.value, group.id, page.key, on))}
            label={<strong>{name}</strong>}
          />
          {page.round === null && (
            <Select
              label={m.reroll.which}
              value={page.chosen === null ? '' : String(page.chosen)}
              options={[
                { value: '', label: m.reroll.choose },
                ...freeRounds(reroll.value, group, page).map((r) => ({
                  value: String(r),
                  label: m.reroll.round(r),
                })),
              ]}
              onChange={(v) =>
                v && (reroll.value = chooseRound(reroll.value, group.id, page.key, Number(v)))
              }
            />
          )}
          <Badge tone={isComplete(page) ? 'ok' : 'warn'}>
            {isComplete(page)
              ? m.reroll.complete(page.rows.length)
              : m.reroll.partial(page.rows.length, page.total)}
          </Badge>
          {unsure > 0 && (
            <Badge tone="warn" icon="warning">
              {m.reroll.checkN(unsure)}
            </Badge>
          )}
          {page.sent !== null && (
            <Badge>{page.sent === contentOf(page) ? m.reroll.sentBadge : m.reroll.changed}</Badge>
          )}
        </div>
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={m.reroll.rowsOf(name)}
          onClick={() => setOpen(!open)}
        >
          <Icon name={open ? 'chevron-up' : 'chevron-down'} />
        </Button>
      </div>
      {(waiting || missing.length > 0 || unread.length > 0) && (
        <div class="import-results__bar import-reroll__gaps uma-muted uma-num" role="status">
          {waiting && (
            <Badge tone="warn" icon="chevron-up">
              {m.reroll.waiting}
            </Badge>
          )}
          {missing.length > 0 && <span>{m.reroll.missing(lineRanges(missing))}</span>}
          {unread.length > 0 && <span>{m.reroll.unread(lineRanges(unread))}</span>}
        </div>
      )}
      <div id={listId} class="import-results__list" hidden={!open}>
        {open &&
          rowsOfPage(page).map((r) => (
            <Row key={r.index} group={group.id} page={page.key} row={r} />
          ))}
      </div>
    </div>
  );
}

function Group({ group }: { group: RerollGroup }) {
  const target = targetOf(reroll.value, group.id);
  const decide = (join: 'new' | 'same') => (reroll.value = joinGroup(reroll.value, group.id, join));
  return (
    <>
      {group.join === 'ask' && (
        <div class="import-results__bar import-live__notice" role="alert">
          <Badge tone="warn" icon="warning">
            {m.reroll.ask}
          </Badge>
          <Button size="sm" onClick={() => decide('new')}>
            {m.reroll.newSet}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => decide('same')}>
            {m.reroll.sameSet}
          </Button>
        </div>
      )}
      {group.pages.map((p) => (
        <PageRow key={p.key} group={group} page={p} />
      ))}
      {target.id === group.id && group.rerollId && (
        <div class="import-results__bar">
          <span class="import-spacer" />
          <Button
            size="sm"
            iconEnd="chevron-right"
            onClick={() => navigate(`/factors/reroll/${group.rerollId}`)}
          >
            {m.reroll.compare}
          </Button>
        </div>
      )}
    </>
  );
}

export function RerollPanel() {
  const groups = reroll.value;
  if (!groups.length) return null;
  const n = groups.reduce((sum, g) => sum + toSend(groups, g).length, 0);
  const send = async () => {
    const r = await sendReroll();
    if (r.ok) toast.success(r.text);
    else if (r.text) toast.error(r.text);
  };
  return (
    <Panel class="import-results" padded={false}>
      <div class="import-results__bar">
        <strong>{m.reroll.title}</strong>
        <HelpIcon>{m.reroll.help}</HelpIcon>
      </div>
      {groups.map((g) => (
        <Group key={g.id} group={g} />
      ))}
      <div class="import-results__foot">
        <span class="import-spacer" />
        <Button size="sm" variant="ghost" disabled={sendingReroll.value} onClick={clearReroll}>
          {m.live.reset}
        </Button>
        <Button
          variant="primary"
          icon="check"
          loading={sendingReroll.value}
          disabled={!n || !canSendReroll()}
          onClick={() => void send()}
        >
          {m.reroll.send(n)}
        </Button>
      </div>
    </Panel>
  );
}
