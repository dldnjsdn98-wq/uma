import { useEffect, useMemo, useState } from 'preact/hooks';
import { normalizeText } from '@uma/core';
import type { SkillIndex } from '@uma/domain/skills';
import type { FactorDetail } from '@uma/schema/data';
import {
  Badge,
  Chip,
  ChipGroup,
  Drawer,
  EmptyState,
  SearchInput,
  Select,
  Skeleton,
  Table,
  ThemeProvider,
  type Column,
} from '@uma/ui';
import { loadFactors } from './data.ts';
import { m } from './messages.ts';
import { factorColor, factorEffectLines } from './model.ts';

interface FactorRow extends FactorDetail {
  key: string;
  searchKey: string;
}

/** 인자 도감(SKL-05): 검색, 분류, 한국어 미제공 포함 → 상세 패널 */
export function FactorsTab({ index }: { index: SkillIndex }) {
  const [factors, setFactors] = useState<FactorRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [unlocalized, setUnlocalized] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const skillName = (id: string) => index.byId(id)?.name;

  useEffect(() => {
    loadFactors().then(
      (f) =>
        setFactors(
          f.items.map((x, i) => ({
            ...x,
            key: `${x.id ?? 'n'}-${i}`,
            searchKey: normalizeText(
              [
                x.name,
                x.hintSkillName ?? '',
                ...x.hintSkillIds.map((id) => skillName(id) ?? ''),
              ].join(' '),
            ),
          })),
        ),
      () => setFailed(true),
    );
  }, []);

  const categories = useMemo(() => [...new Set(factors?.map((f) => f.category) ?? [])], [factors]);
  const visible = useMemo(() => {
    const q = normalizeText(query);
    return (factors ?? []).filter(
      (f) =>
        (unlocalized || f.localized) &&
        (category === 'all' || f.category === category) &&
        (!q || f.searchKey.includes(q)),
    );
  }, [factors, query, category, unlocalized]);

  if (failed) return <EmptyState icon="error" title={m.loadFailed} />;
  if (!factors)
    return (
      <div aria-busy="true">
        <Skeleton lines={8} />
      </div>
    );
  const sel = selected ? factors.find((f) => f.key === selected) : undefined;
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
      {sel && (
        <Drawer
          open
          onClose={() => setSelected(null)}
          title={sel.name}
          titleExtra={<Badge>{sel.category}</Badge>}
        >
          <div class="skills-detail">
            <section>
              <h3>{m.factor.effects}</h3>
              <ul class="skills-list">
                {factorEffectLines(sel.rawEffects, skillName).map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </section>
            {sel.hintSkillIds.length > 0 && (
              <section>
                <h3>{m.factor.hintSkills}</h3>
                <ChipGroup>
                  {sel.hintSkillIds.map((id) => (
                    <Chip key={id} factor="white">
                      {skillName(id) ?? id}
                    </Chip>
                  ))}
                </ChipGroup>
              </section>
            )}
            {sel.conditionHint && (
              <section>
                <h3>{m.factor.condition}</h3>
                <p>{sel.conditionHint}</p>
              </section>
            )}
            {sel.note && (
              <section>
                <h3>{m.factor.note}</h3>
                <p>{sel.note}</p>
              </section>
            )}
          </div>
        </Drawer>
      )}
    </div>
  );
}
