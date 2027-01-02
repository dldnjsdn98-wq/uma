/** 목록 표의 열: 고르기·개체·판정·점수, 보기(요약/분류별)에 따른 열, 마장 판정 */
import { FACTOR_CATEGORIES, FACTOR_TONE, type FactorCategory } from '@uma/schema/factors';
import {
  FACTOR_CATEGORY_LABELS,
  FACTOR_STATUS_LABELS,
  describeReason,
  type FactorEvaluation,
} from '@uma/domain/factors';
import { Badge, Checkbox, Chip, Tooltip, type Column } from '@uma/ui';
import { m } from './messages.ts';
import { categoryCell, courseCounts, type ScoredIndividual } from './model.ts';
import { STATUS_ICON, STATUS_TONE, ScoreBreakdown } from './view.tsx';

export type ListView = 'summary' | 'categories';

export function listColumns(
  view: ListView,
  selected: ReadonlySet<string>,
  toggle: (id: string) => void,
  setInheritOnly: (id: string, on: boolean) => void,
): Column<ScoredIndividual>[] {
  return [
    {
      key: 'pick',
      header: <span class="uma-visually-hidden">{m.compare}</span>,
      width: '2.5rem',
      cell: (r) => (
        <span onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={selected.has(r.individual.id)}
            onChange={() => toggle(r.individual.id)}
            label={<span class="uma-visually-hidden">{`${r.individual.name} ${m.compare}`}</span>}
          />
        </span>
      ),
    },
    {
      key: 'name',
      header: m.col.name,
      sortValue: (r) => r.individual.name,
      cell: ({ individual: { id, name, inheritOnly } }) => (
        <span class="factors-row">
          <span class="uma-strong">{name}</span>
          <Chip
            selected={!!inheritOnly}
            icon={inheritOnly ? 'check' : undefined}
            aria-label={m.inheritOnly.of(name)}
            onClick={() => setInheritOnly(id, !inheritOnly)}
          >
            {m.inheritOnly.label}
          </Chip>
        </span>
      ),
    },
    // 판정은 이름 바로 뒤(폰에서 오른쪽이 잘려도 보이게, UI 점검 #05)
    {
      key: 'status',
      header: m.col.status,
      sortValue: (r) => r.evaluation.status,
      cell: (r) => (
        <Badge
          tone={STATUS_TONE[r.evaluation.status]}
          icon={STATUS_ICON[r.evaluation.status]}
          title={r.evaluation.reasons.map(describeReason).join('\n')}
        >
          {FACTOR_STATUS_LABELS[r.evaluation.status]}
        </Badge>
      ),
    },
    {
      key: 'score',
      header: m.col.score,
      numeric: true,
      sortValue: (r) => r.score?.score ?? -1,
      cell: (r) =>
        r.score ? (
          <Tooltip content={<ScoreBreakdown score={r.score} compact />}>
            <span class="uma-strong">{m.score(r.score.score)}</span>
          </Tooltip>
        ) : (
          <span class="uma-muted">—</span>
        ),
    },
    ...(view === 'categories' ? CATEGORY_COLUMNS : SUMMARY_COLUMNS),
    {
      key: 'course',
      // 뜻은 표 아래 범례에 있다(머리글은 정렬 버튼이고, 폰에서는 줄마다 되풀이된다)
      header: m.col.course,
      // 폰에서는 개체 이름 아래 둘째 줄로 접는다
      phone: { under: 'name', label: true },
      sortValue: (r) => r.evaluation.counts.valid,
      cell: (r) => {
        const c = courseCounts(r.evaluation);
        return <span class="factors-nowrap">{m.courseCounts(c.valid, c.excluded, c.check)}</span>;
      },
    },
  ];
}

/** 분류 칸: "N종 S★"(+ 별 미확인 수), 없으면 — */
function categoryText(e: FactorEvaluation, cat: FactorCategory) {
  const c = categoryCell(e.summary[cat]);
  if (!c) return <span class="uma-muted">—</span>;
  return (
    <span class="factors-nowrap">
      {c.text}
      {c.unknown > 0 && <span class="uma-muted"> ({m.unknownStars(c.unknown)})</span>}
    </span>
  );
}

function starsOf(e: FactorEvaluation, cat: 'stat' | 'aptitude' | 'unique') {
  const s = e.summary[cat];
  return s.types ? `${s.stars}★` : <span class="uma-muted">—</span>;
}
const WHITE = (Object.keys(FACTOR_TONE) as (keyof typeof FACTOR_TONE)[]).filter(
  (c) => FACTOR_TONE[c] === 'skill',
);
const whiteTypes = (e: FactorEvaluation) => WHITE.reduce((n, c) => n + e.summary[c].types, 0);
function whiteText(e: FactorEvaluation) {
  const types = whiteTypes(e);
  const stars = WHITE.reduce((n, c) => n + e.summary[c].stars, 0);
  return types ? m.types(types, stars) : <span class="uma-muted">—</span>;
}

const SUMMARY_COLUMNS: Column<ScoredIndividual>[] = [
  ...(['stat', 'aptitude', 'unique'] as const).map((c): Column<ScoredIndividual> => ({
    key: c,
    phone: 'hide',
    header: m.col[c],
    numeric: true,
    cell: (r) => starsOf(r.evaluation, c),
  })),
  {
    key: 'white',
    phone: 'hide',
    header: m.col.white,
    numeric: true,
    sortValue: (r) => whiteTypes(r.evaluation),
    cell: (r) => whiteText(r.evaluation),
  },
  {
    key: 'hidden',
    narrow: 'hide',
    header: m.col.hidden,
    numeric: true,
    sortValue: (r) => r.evaluation.summary.hidden.types,
    cell: (r) => categoryText(r.evaluation, 'hidden'),
  },
];

const CATEGORY_COLUMNS = FACTOR_CATEGORIES.map((c): Column<ScoredIndividual> => ({
  key: `cat-${c}`,
  header: FACTOR_CATEGORY_LABELS[c],
  numeric: true,
  sortValue: (r) => r.evaluation.summary[c].types,
  cell: (r) => categoryText(r.evaluation, c),
  // 폰은 개체·판정·점수만(분류별 값은 편집기에서), UI 점검 #05
  phone: 'hide',
}));
