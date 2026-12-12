import { useMemo, useState } from 'preact/hooks';
import { matchText } from '@uma/core';
import type { AcquireRoute } from '@uma/domain/deck';
import {
  Badge,
  Checkbox,
  EmptyState,
  HelpIcon,
  SearchInput,
  Segmented,
  Table,
  type Column,
} from '@uma/ui';
import { save } from './actions.ts';
import { m } from './messages.ts';
import {
  COMPARE_SCOPES,
  compareRows,
  type CompareRow,
  type CompareScope,
  type Design,
  type DesignContext,
} from './model.ts';
import { toggleId } from './store.ts';

/** 체크박스 칸 */
function Mark({
  checked,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Checkbox
      checked={checked}
      disabled={disabled}
      onChange={onChange}
      label={<span class="uma-visually-hidden">{label}</span>}
    />
  );
}

/** 인자 비교(DECK-10): 무엇을 인자로 남기면 이득인가 */
export function CompareTab({ ctx, design }: { ctx: DesignContext; design: Design }) {
  const [scope, setScope] = useState<CompareScope>('priority');
  const [query, setQuery] = useState('');
  const { index, catalog } = ctx.data;
  const name = (id: string) => index.byId(id)?.name ?? id;
  const rows = useMemo(() => compareRows(ctx, design, scope), [ctx, design, scope]);
  const visible = query ? rows.filter((r) => matchText(query, [name(r.skillId), r.skillId])) : rows;

  const routeText = (routes: readonly AcquireRoute[]) =>
    routes
      .map((r) => {
        const s = r.kind === 'hint' || r.kind === 'event' ? catalog.support(r.source) : null;
        return s ? `${s.display.name} ${m.route[r.kind]}` : m.route[r.kind];
      })
      .join(', ');

  const columns: Column<CompareRow>[] = [
    {
      key: 'required',
      header: m.compare.col.required,
      width: '3rem',
      cell: (r) => (
        <Mark
          checked={r.required}
          disabled={ctx.skillRequired.has(r.skillId)}
          label={`${name(r.skillId)} ${m.compare.col.required}`}
          onChange={(on) => void save((s) => ({ required: toggleId(s.required, r.skillId, on) }))}
        />
      ),
    },
    {
      key: 'bookmark',
      header: '★',
      width: '2.5rem',
      cell: (r) => (
        <Mark
          checked={r.bookmarked}
          disabled={ctx.skillBookmarks.has(r.skillId)}
          label={`${name(r.skillId)} ${m.compare.col.bookmark}`}
          onChange={(on) =>
            void save((s) => ({ bookmarked: toggleId(s.bookmarked, r.skillId, on) }))
          }
        />
      ),
    },
    {
      key: 'name',
      header: m.compare.col.name,
      cell: (r) => name(r.skillId),
      sortValue: (r) => name(r.skillId),
    },
    {
      key: 'grade',
      header: m.compare.col.grade,
      cell: (r) => (
        <Badge tone={r.grade === 'required' ? 'accent' : 'neutral'}>{m.grades[r.grade]}</Badge>
      ),
    },
    {
      key: 'benefit',
      header: m.compare.col.benefit,
      cell: (r) =>
        r.conflict ? (
          <Badge
            tone={r.conflict === 'banned' ? 'danger' : 'warn'}
            icon={r.conflict === 'banned' ? 'error' : 'warning'}
            title={m.required.help[r.conflict]}
          >
            {m.required.state[r.conflict]}
          </Badge>
        ) : (
          <Badge
            tone={r.benefit === 'priority' ? 'ok' : 'neutral'}
            icon={r.benefit === 'priority' ? 'success' : undefined}
          >
            {m.benefit[r.benefit]}
          </Badge>
        ),
    },
    {
      key: 'factor',
      header: m.compare.col.factor,
      cell: (r) => <span class="deck-clip">{routeText(r.factor)}</span>,
    },
    {
      key: 'main',
      header: m.compare.col.main,
      cell: (r) => (
        <span class="deck-clip">
          {[routeText(r.main), r.scenario ? m.compare.scenario : ''].filter(Boolean).join(', ')}
        </span>
      ),
    },
  ];

  return (
    <div class="deck-stack">
      <div class="deck-row">
        <Segmented
          label={m.compare.scope}
          items={COMPARE_SCOPES.map((value) => ({ value, label: m.compare.scopes[value] }))}
          value={scope}
          onChange={setScope}
        />
        <HelpIcon label={m.compare.scope}>{m.compare.scopeHelp[scope]}</HelpIcon>
        <div class="deck-grow">
          <SearchInput
            value={query}
            onChange={setQuery}
            label={m.compare.search}
            placeholder={m.compare.search}
          />
        </div>
      </div>
      <Table
        caption={m.tabs.compare}
        columns={columns}
        rows={visible}
        rowKey={(r) => r.skillId}
        maxHeight="36rem"
        virtual
        empty={<EmptyState title={m.compare.empty} />}
      />
    </div>
  );
}
