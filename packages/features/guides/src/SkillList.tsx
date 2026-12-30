import type { ComponentChildren } from 'preact';
import { guideRanks, skillConflict, skillReason, type GuideItem } from '@uma/domain/guides';
import type { GuideSkillRef } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import { Badge, Collapsible } from '@uma/ui';
import { m } from './messages.ts';

/** 처음부터 보이는 줄 수. 우선순위는 80개가 넘기도 해서 나머지는 접는다 */
const HEAD = 5;

/** 이유를 만드는 근거: 공략이 정한 순위와, 이 공략의 코스로 계산한 값(읽는 중이거나 못 읽으면 null) */
export interface SkillBasis {
  ranks: ReadonlyMap<string, number>;
  profile: GoalProfile | null;
}

export const skillBasis = (item: GuideItem, profile: GoalProfile | null): SkillBasis => ({
  ranks: guideRanks(item),
  profile,
});

const valuationOf = ({ profile }: SkillBasis, id: string | null) =>
  (id != null && profile?.skills[profile.index[id] ?? -1]) || null;

const conflictOf = (basis: SkillBasis, id: string | null) => {
  const v = valuationOf(basis, id);
  return v && skillConflict(v);
};

/** 이름 아래 한 줄. 스킬 하나로 정해지지 않은 이름(분류, 데이터에 없는 이름)은 그 사정을, 나머지는 이유를 말한다 */
function describe(skill: GuideSkillRef, basis: SkillBasis, ordered: boolean): string | null {
  if (skill.category) return m.targets.categoryShort;
  if (skill.id == null) return m.targets.unresolvedShort;
  return skillReason({
    // 번호가 붙은 목록에서는 순위를 다시 말하지 않는다
    rank: ordered ? null : (basis.ranks.get(skill.id) ?? null),
    valuation: valuationOf(basis, skill.id),
    course: basis.profile?.course,
  });
}

function SkillRow({
  skill,
  basis,
  no,
}: {
  skill: GuideSkillRef;
  basis: SkillBasis;
  /** 순서가 우선순위인 목록의 번호 */
  no: number | null;
}) {
  const conflict = conflictOf(basis, skill.id);
  const line = describe(skill, basis, no != null);
  return (
    <li class="uma-row">
      {no != null && (
        <span class="guides-no uma-muted uma-num" aria-hidden="true">
          {no}
        </span>
      )}
      <span class="uma-row__main">
        <span>{skill.name}</span>
        {line && <span class="uma-row__desc">{line}</span>}
      </span>
      {conflict && (
        <Badge tone="warn" icon="warning">
          {m.skills.conflict[conflict]}
        </Badge>
      )}
    </li>
  );
}

/** 공략의 스킬 목록: 이름, 이유 한 줄, 앱 계산과 어긋나면 알림. 앞 5개만 펼치고 나머지는 접는다 */
export function SkillList({
  label,
  list,
  basis,
  ordered = false,
  folded = false,
  testId,
}: {
  label: string;
  list: readonly GuideSkillRef[];
  basis: SkillBasis;
  /** 순서가 우선순위인 목록(번호를 붙인다) */
  ordered?: boolean;
  /** 덜 보는 목록: 이름과 개수만 한 줄로 두고, 누르면 모두 펼친다 */
  folded?: boolean;
  testId?: string;
}) {
  if (!list.length) return null;
  const rows = (skills: readonly GuideSkillRef[], start: number): ComponentChildren => {
    const items = skills.map((s, i) => (
      <SkillRow
        key={`${start + i}-${s.name}`}
        skill={s}
        basis={basis}
        no={ordered ? start + i : null}
      />
    ));
    return ordered ? (
      <ol class="uma-rows" start={start} data-testid={testId}>
        {items}
      </ol>
    ) : (
      <ul class="uma-rows">{items}</ul>
    );
  };
  /** 접힌 줄. 어긋나는 스킬이 숨지 않게 개수를 적는다 */
  const fold = (title: string, skills: readonly GuideSkillRef[], start: number) => (
    <Collapsible
      look="row"
      title={title}
      value={m.skills.count(skills.length, skills.filter((s) => conflictOf(basis, s.id)).length)}
    >
      {rows(skills, start)}
    </Collapsible>
  );
  if (folded) return <section aria-label={label}>{fold(label, list, 1)}</section>;
  // 하나만 접히면 접는 줄이 더 길다
  const head = list.length > HEAD + 1 ? list.slice(0, HEAD) : list;
  const rest = list.slice(head.length);
  return (
    <section aria-label={label}>
      <h3>{label}</h3>
      {rows(head, 1)}
      {rest.length > 0 && fold(m.skills.rest, rest, head.length + 1)}
    </section>
  );
}
