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

/** 스킬 하나로 정해지지 않은 이름의 짧은 설명: 분류이거나, 스킬 데이터에 없는 이름 */
function RefNote({ skill }: { skill: GuideSkillRef }) {
  if (!skill.category && skill.id != null) return null;
  return (
    <span class="uma-muted">
      {' '}
      ({skill.category ? m.targets.categoryShort : m.targets.unresolvedShort})
    </span>
  );
}

function SkillRow({
  skill,
  basis,
  ordered,
}: {
  skill: GuideSkillRef;
  basis: SkillBasis;
  ordered: boolean;
}) {
  const conflict = conflictOf(basis, skill.id);
  const reason =
    skill.id == null
      ? null
      : skillReason({
          // 번호가 붙은 목록에서는 순위를 다시 말하지 않는다
          rank: ordered ? null : (basis.ranks.get(skill.id) ?? null),
          valuation: valuationOf(basis, skill.id),
          course: basis.profile?.course,
        });
  return (
    <li>
      <span>
        {skill.name}
        <RefNote skill={skill} />
      </span>
      {conflict && (
        <>
          {' '}
          <Badge tone="warn" icon="warning">
            {m.skills.conflict[conflict]}
          </Badge>
        </>
      )}
      {reason && <p class="guides-reason uma-muted">{reason}</p>}
    </li>
  );
}

/** 공략의 스킬 목록: 이름, 이유 한 줄, 앱 계산과 어긋나면 알림. 앞 5개만 펼치고 나머지는 접는다 */
export function SkillList({
  label,
  list,
  basis,
  ordered = false,
  testId,
}: {
  label: string;
  list: readonly GuideSkillRef[];
  basis: SkillBasis;
  /** 순서가 우선순위인 목록(번호를 붙인다) */
  ordered?: boolean;
  testId?: string;
}) {
  if (!list.length) return null;
  // 하나만 접히면 접는 줄이 더 길다
  const head = list.length > HEAD + 1 ? list.slice(0, HEAD) : list;
  const rest = list.slice(head.length);
  const rows = (skills: readonly GuideSkillRef[], start: number): ComponentChildren => {
    const items = skills.map((s, i) => (
      <SkillRow key={`${start + i}-${s.name}`} skill={s} basis={basis} ordered={ordered} />
    ));
    return ordered ? (
      <ol class="guides-list guides-skills" start={start} data-testid={testId}>
        {items}
      </ol>
    ) : (
      <ul class="guides-skills guides-skills--plain">{items}</ul>
    );
  };
  return (
    <section aria-label={label}>
      <h3>{label}</h3>
      {rows(head, 1)}
      {rest.length > 0 && (
        <Collapsible
          title={m.skills.rest(rest.length, rest.filter((s) => conflictOf(basis, s.id)).length)}
        >
          {rows(rest, head.length + 1)}
        </Collapsible>
      )}
    </section>
  );
}
