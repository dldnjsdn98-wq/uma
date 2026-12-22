import type { SkillKind, SkillSort } from '@uma/domain/skills';
import { Chip, ChipGroup, SearchInput, Select } from '@uma/ui';
import { m } from './messages.ts';
import type { RowFilters } from './model.ts';

export interface SkillFiltersProps {
  filters: RowFilters;
  /** 북마크와 필수의 수 */
  savedCount: number;
  /** 필터를 거쳐 보이는 스킬 수 */
  visibleCount: number;
  onChange: (patch: Partial<RowFilters>) => void;
}

/** 스킬 목록의 검색, 분류, 정렬, 필터 칩 */
export function SkillFilters({
  filters: f,
  savedCount,
  visibleCount,
  onChange,
}: SkillFiltersProps) {
  return (
    <>
      <div class="skills-row">
        <div class="skills-grow">
          <SearchInput
            label={m.filter.search}
            placeholder={m.filter.placeholder}
            value={f.query}
            onChange={(query) => onChange({ query })}
          />
        </div>
        <div class="skills-select">
          <Select<SkillKind | 'all'>
            label={m.filter.kind}
            value={f.kind}
            onChange={(kind) => onChange({ kind })}
            options={(['all', 'normal', 'rare', 'unique', 'evolution', 'inherited'] as const).map(
              (k) => ({ value: k, label: m.kinds[k] }),
            )}
          />
        </div>
        <div class="skills-select">
          <Select<SkillSort>
            label={m.filter.sort}
            value={f.sort}
            onChange={(sort) => onChange({ sort })}
            options={(['recommended', 'name', 'rarity', 'cost'] as const).map((k) => ({
              value: k,
              label: m.sorts[k],
            }))}
          />
        </div>
      </div>
      <div class="skills-row skills-row--spread">
        <ChipGroup label={m.filter.group}>
          <Chip
            selected={f.suitableOnly}
            onClick={() => onChange({ suitableOnly: !f.suitableOnly })}
          >
            {m.filter.suitable}
          </Chip>
          <Chip
            selected={f.savedOnly}
            onClick={() => onChange({ savedOnly: !f.savedOnly })}
            count={savedCount}
          >
            {m.filter.saved}
          </Chip>
          <Chip
            selected={f.includeUnlocalized}
            onClick={() => onChange({ includeUnlocalized: !f.includeUnlocalized })}
          >
            {m.filter.unlocalized}
          </Chip>
        </ChipGroup>
        <span data-testid="skill-count" aria-live="polite">
          {m.filter.count(visibleCount)}
        </span>
      </div>
    </>
  );
}
