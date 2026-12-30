import type { GoalProfile, SkillValuation } from '@uma/schema/goal';
import { Badge, EmptyState, Icon, Table, ThemeProvider, Tooltip, type Column } from '@uma/ui';
import { m } from './messages.ts';
import { GRADE_TONE, zoneText, type SkillRow } from './view.ts';

/** 등급 근거 출처: 공략 우선순위 / 수집 마신차 / 추정(아이콘 + 툴팁) */
function BasisIcon({ v }: { v: SkillValuation }) {
  const kind =
    v.guideRank != null
      ? 'guide'
      : v.confidence === 'measured'
        ? 'measured'
        : v.confidence === 'estimated'
          ? 'estimated'
          : null;
  if (!kind) return null;
  const icon = kind === 'guide' ? 'map' : kind === 'measured' ? 'check' : 'flask';
  return (
    <Tooltip content={m.basis[kind]}>
      <span tabIndex={0} aria-label={m.basis[kind]} data-basis={kind}>
        <Icon name={icon} />
      </span>
    </Tooltip>
  );
}

const skillColumns = (
  profile: GoalProfile,
  displayRank: ReadonlyMap<string, number>,
): Column<SkillRow>[] => [
  {
    key: 'rank',
    header: m.skills.col.rank,
    numeric: true,
    width: '3.5rem',
    cell: (r) => displayRank.get(r.v.skillId) ?? '',
  },
  {
    key: 'name',
    header: m.skills.col.name,
    cell: (r) => (
      <span class="goal-name">
        {r.name}
        <span class="uma-muted">{m.categories[r.v.category]}</span>
      </span>
    ),
  },
  {
    key: 'grade',
    header: m.skills.col.grade,
    width: '7rem',
    // 폰: 이름 아래 둘째 줄로 접는다(핵심 표에서는 모두 '핵심'이라 열을 따로 둘 필요가 없다)
    phone: { under: 'name' },
    cell: (r) => <Badge tone={GRADE_TONE[r.v.grade]}>{m.grades[r.v.grade]}</Badge>,
  },
  {
    key: 'value',
    header: m.skills.col.value,
    numeric: true,
    width: '5rem',
    cell: (r) => (r.v.suitable ? r.v.score.toFixed(2) : ''),
  },
  {
    key: 'basis',
    header: <span class="uma-visually-hidden">{m.basis.label}</span>,
    width: '2.5rem',
    // 근거 아이콘은 행을 누르면 여는 '왜 이 등급인가'에도 나온다
    phone: 'hide',
    cell: (r) => <BasisIcon v={r.v} />,
  },
  {
    key: 'zone',
    header: m.skills.col.zone,
    width: '9rem',
    phone: { under: 'name', label: true },
    cell: (r) => (
      <span class="uma-muted">
        {/* 구간 하나(1672–2000m)는 두 줄로 갈라지지 않는다 */}
        {zoneText(r.v.zones, profile.course.distance)
          .split(' ')
          .map((zone, i) => [i > 0 && ' ', <span class="goal-nowrap">{zone}</span>])}
      </span>
    ),
  },
];

/** 스킬 표(핵심 스킬·모든 스킬 공통) */
export function SkillTable({
  rows,
  profile,
  selected,
  onSelect,
  caption,
  virtual,
  displayRank,
}: {
  rows: readonly SkillRow[];
  profile: GoalProfile;
  selected: string | null;
  onSelect: (id: string) => void;
  caption: string;
  virtual?: boolean;
  /** 화면에 보이는 순위(한국 미출시를 뺀 순서). 없으면 빈칸 */
  displayRank: ReadonlyMap<string, number>;
}) {
  return (
    <ThemeProvider density="compact">
      <Table
        caption={caption}
        columns={skillColumns(profile, displayRank)}
        rows={rows}
        rowKey={(r) => r.v.skillId}
        selectedKey={selected}
        onRowClick={(r) => onSelect(r.v.skillId)}
        maxHeight={virtual ? '60vh' : undefined}
        virtual={virtual}
        empty={<EmptyState icon="search" title={m.skills.empty} />}
      />
    </ThemeProvider>
  );
}
