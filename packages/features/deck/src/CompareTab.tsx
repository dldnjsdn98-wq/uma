import { useMemo, useState } from 'preact/hooks';
import { matchText } from '@uma/core';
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
import { routesText, skillName } from './labels.ts';
import { Legend, type LegendItem } from './Legend.tsx';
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

type Conflict = NonNullable<CompareRow['conflict']>;
const conflictLook = (c: Conflict) =>
  c === 'banned'
    ? ({ tone: 'danger', icon: 'error' } as const)
    : ({ tone: 'warn', icon: 'warning' } as const);

/** 지금 보이는 줄에 있는 충돌의 이유(한 번씩) */
function conflictNotes(rows: readonly CompareRow[]): LegendItem[] {
  const found = new Set(rows.flatMap((r) => (r.conflict ? [r.conflict] : [])));
  return [...found].flatMap((c) => {
    const help = m.required.help[c];
    return help ? [{ label: m.required.state[c], help, ...conflictLook(c) }] : [];
  });
}

/** 표의 열. 필수·북마크 칸은 덱 덮어쓰기로 저장하고, 스킬 도감에서 정한 것은 여기서 못 바꾼다 */
function compareColumns({
  data,
  skillRequired,
  skillBookmarks,
}: DesignContext): Column<CompareRow>[] {
  const name = (r: CompareRow) => skillName(data, r.skillId);
  return [
    {
      key: 'required',
      header: m.compare.col.required,
      width: '3rem',
      cell: (r) => (
        <Mark
          checked={r.required}
          disabled={skillRequired.has(r.skillId)}
          label={`${name(r)} ${m.compare.col.required}`}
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
          disabled={skillBookmarks.has(r.skillId)}
          label={`${name(r)} ${m.compare.col.bookmark}`}
          onChange={(on) =>
            void save((s) => ({ bookmarked: toggleId(s.bookmarked, r.skillId, on) }))
          }
        />
      ),
    },
    {
      key: 'name',
      header: m.compare.col.name,
      cell: name,
      sortValue: name,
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
          <Badge {...conflictLook(r.conflict)}>{m.required.state[r.conflict]}</Badge>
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
      cell: (r) => <span class="deck-clip">{routesText(data, r.factor)}</span>,
    },
    {
      key: 'main',
      header: m.compare.col.main,
      cell: (r) => (
        <span class="deck-clip">
          {[routesText(data, r.main), r.scenario ? m.compare.scenario : '']
            .filter(Boolean)
            .join(', ')}
        </span>
      ),
    },
  ];
}

/** 인자 비교(DECK-10): 무엇을 인자로 남기면 이득인가 */
export function CompareTab({ ctx, design }: { ctx: DesignContext; design: Design }) {
  const [scope, setScope] = useState<CompareScope>('priority');
  const [query, setQuery] = useState('');
  const rows = useMemo(() => compareRows(ctx, design, scope), [ctx, design, scope]);
  const visible = query
    ? rows.filter((r) => matchText(query, [skillName(ctx.data, r.skillId), r.skillId]))
    : rows;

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
      <Legend items={conflictNotes(visible)} />
      <Table
        caption={m.tabs.compare}
        columns={compareColumns(ctx)}
        rows={visible}
        rowKey={(r) => r.skillId}
        maxHeight="36rem"
        virtual
        empty={<EmptyState title={m.compare.empty} />}
      />
    </div>
  );
}
