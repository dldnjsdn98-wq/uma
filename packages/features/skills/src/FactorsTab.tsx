import { useMemo, useState } from 'preact/hooks';
import type { SkillIndex } from '@uma/domain/skills';
import { useLoad } from '@uma/runtime';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  EmptyState,
  SearchInput,
  Select,
  Skeleton,
  Table,
  ThemeProvider,
  type Column,
} from '@uma/ui';
import { loadFactors } from './data.ts';
import { factorColor, factorRows, filterFactors, type FactorRow } from './factor-model.ts';
import { FactorDrawer } from './FactorDrawer.tsx';
import { m } from './messages.ts';

const columns: Column<FactorRow>[] = [
  {
    key: 'name',
    header: m.tabs.factors,
    cell: (f) => <Chip factor={factorColor(f)}>{f.name}</Chip>,
    sortValue: (f) => f.name,
  },
  {
    key: 'category',
    header: m.factor.category,
    width: '6rem',
    cell: (f) => f.category,
    sortValue: (f) => f.category,
  },
  {
    key: 'verified',
    // 보이는 제목은 비우고 스크린 리더에만 열 이름을 준다
    header: <span class="uma-visually-hidden">{m.factor.verifiedCol}</span>,
    width: '6rem',
    phone: { under: 'name' },
    cell: (f) => (!f.verified ? <Badge>{m.factor.unverified}</Badge> : null),
  },
];

/** 인자 도감(SKL-05): 검색, 분류, 한국어 미제공 포함 → 상세 패널 */
export function FactorsTab({ index }: { index: SkillIndex }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [unlocalized, setUnlocalized] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const skillName = (id: string) => index.byId(id)?.name;
  const {
    data: factors,
    error,
    retry,
  } = useLoad(async () => factorRows((await loadFactors()).items, skillName));

  const categories = useMemo(() => [...new Set(factors?.map((f) => f.category) ?? [])], [factors]);
  const visible = useMemo(
    () => filterFactors(factors ?? [], { query, category, includeUnlocalized: unlocalized }),
    [factors, query, category, unlocalized],
  );

  if (error)
    return (
      <EmptyState
        icon="error"
        title={m.loadFailed}
        action={<Button onClick={retry}>{m.retry}</Button>}
      />
    );
  if (!factors)
    return (
      <div aria-busy="true">
        <Skeleton lines={8} />
      </div>
    );
  const sel = selected ? factors.find((f) => f.key === selected) : undefined;
  return (
    <div class="skills-stack">
      <div class="skills-row">
        <div class="skills-grow">
          <SearchInput label={m.factor.search} value={query} onChange={setQuery} />
        </div>
        <div class="skills-select">
          <Select
            label={m.factor.category}
            value={category}
            onChange={setCategory}
            options={[
              { value: 'all', label: m.factor.all },
              ...categories.map((c) => ({ value: c, label: c })),
            ]}
          />
        </div>
      </div>
      <div class="skills-row skills-row--spread">
        <ChipGroup label={m.filter.group}>
          <Chip selected={unlocalized} onClick={() => setUnlocalized(!unlocalized)}>
            {m.filter.unlocalized}
          </Chip>
        </ChipGroup>
        <span aria-live="polite">{m.filter.count(visible.length)}</span>
      </div>
      <ThemeProvider density="compact">
        <Table
          caption={m.tabs.factors}
          columns={columns}
          rows={visible}
          rowKey={(f) => f.key}
          selectedKey={selected}
          onRowClick={(f) => setSelected(f.key)}
          maxHeight="70vh"
          virtual
          empty={<EmptyState icon="search" title={m.factor.empty} />}
        />
      </ThemeProvider>
      {sel && <FactorDrawer factor={sel} skillName={skillName} onClose={() => setSelected(null)} />}
    </div>
  );
}
