import { Badge, Checkbox, Chip, type Column } from '@uma/ui';
import { m } from './messages.ts';
import type { SkillRow } from './model.ts';
import { VerdictBadge } from './VerdictBadge.tsx';

/** 체크박스 칸: 행 클릭(상세 열기)으로 번지지 않게 한다 */
function Mark({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (v: boolean) => void;
}) {
  const stop = (e: Event) => e.stopPropagation();
  // Enter·Space만 막는다(ESC는 상세 패널을 닫도록 통과시킨다)
  const stopKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
  };
  return (
    <span onClick={stop} onKeyDown={stopKey}>
      <Checkbox
        checked={checked}
        onChange={onChange}
        label={<span class="uma-visually-hidden">{label}</span>}
      />
    </span>
  );
}

/** 북마크 별 토글: 눌림 상태 칩(강조색), 행 클릭(상세 열기)으로 번지지 않게 한다 */
function StarToggle({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (v: boolean) => void;
}) {
  const stop = (e: Event) => e.stopPropagation();
  return (
    <span onClick={stop} onKeyDown={stop}>
      <Chip selected={on} icon="star" title={label} onClick={() => onChange(!on)}>
        <span class="uma-visually-hidden">{label}</span>
      </Chip>
    </span>
  );
}

export interface SkillColumnActions {
  onBookmark: (id: string, on: boolean) => void;
  onRequired: (id: string, on: boolean) => void;
}

const costText = (r: SkillRow) => (r.cost != null ? r.cost.toLocaleString('ko-KR') : m.none);

/** 스킬 목록의 열 */
export const skillColumns = ({
  onBookmark,
  onRequired,
}: SkillColumnActions): Column<SkillRow>[] => [
  {
    key: 'bookmark',
    header: m.col.bookmark,
    width: '4.5rem',
    // 별 토글(UIUX #11): 체크박스 2열이 붙어 있던 것을 다른 모양의 큰 대상으로 나눈다
    cell: (r) => (
      <StarToggle
        on={r.bookmarked}
        label={m.bookmark(r.name)}
        onChange={(on) => onBookmark(r.id, on)}
      />
    ),
  },
  {
    key: 'required',
    header: m.col.required,
    // 폰에서도 별 옆에 둔다. 별 아래로 접으면 누르는 자리 둘이 쌓여 한 줄이 100px이 넘는다(T30)
    width: '3rem',
    cell: (r) => (
      <Mark
        checked={r.required}
        label={m.required(r.name)}
        onChange={(on) => onRequired(r.id, on)}
      />
    ),
  },
  {
    key: 'name',
    header: m.col.name,
    cell: (r) => (
      <span class="skills-name">
        {r.name}
        {r.entry.harm === 'debuff' && <Badge tone="warn">{m.badge.debuff}</Badge>}
        {r.entry.eventOnly && <Badge>{m.badge.eventOnly}</Badge>}
        {r.guide && <Badge tone="accent">{m.badge.guide}</Badge>}
        {!r.localized && <Badge>{m.badge.unlocalized}</Badge>}
      </span>
    ),
  },
  {
    key: 'kind',
    header: m.col.kind,
    width: '5rem',
    // 폰: 분류와 Pt는 판정 줄 끝에 함께 적는다
    phone: 'hide',
    cell: (r) => m.kinds[r.kind],
  },
  {
    key: 'fit',
    header: m.col.fit,
    // 남은 조건("최종 코너 이후 발동")이 한 줄에 들어가는 폭
    width: '11rem',
    // 폰: 이름 아래 한 줄('종반 발동  레어, Pt 170')로 접는다. 이름이 남은 폭을 다 쓴다
    phone: { under: 'name' },
    cell: (r) => (
      <span class="skills-fit">
        <VerdictBadge row={r} />
        <span class="skills-phone">{m.kindAndCost(m.kinds[r.kind], costText(r))}</span>
      </span>
    ),
  },
  {
    key: 'cost',
    header: m.col.cost,
    numeric: true,
    width: '4rem',
    phone: 'hide',
    cell: costText,
  },
];
