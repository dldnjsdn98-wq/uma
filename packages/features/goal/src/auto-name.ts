/**
 * 목표의 자동 이름: "대상 각질"(예: "마일 챔피언십 선행").
 * 저장값에는 이름만 있고 누가 지었는지는 없어서, 이 형식과 똑같으면 앱이 붙인 이름으로 본다(D94).
 */
import type { GoalPace, GoalTarget } from '@uma/schema/goal';
import { raceOf, trackName, type BaseData } from './data.ts';
import { m } from './messages.ts';

type NameData = Pick<BaseData, 'competitions' | 'courses' | 'races'>;

/** 대상의 기본 이름: 대회명, 레이스명 또는 "한신 2200m" */
export function nameOfTarget(b: NameData, target: GoalTarget): string {
  if (target.kind === 'competition')
    return b.competitions.find((c) => c.id === target.competitionId)?.name ?? '대회';
  if (target.kind === 'race') {
    const race = raceOf(b, target);
    if (race) return race.nameKo;
    const c = b.courses.items.find((x) => x.courseKey === target.courseKey);
    return c ? `${trackName(b, c.trackId) ?? ''} ${c.length}m`.trim() : '레이스';
  }
  return `${trackName(b, target.trackId || null) ?? m.editor.kinds.custom} ${target.distance}m`;
}

export const defaultGoalName = (b: NameData, target: GoalTarget, pace: GoalPace): string =>
  m.editor.defaultName(nameOfTarget(b, target), m.paces[pace]);

/** 예상 대회가 확정되면 이름에서 빠지는 말. 확정 전에 만든 목표도 알아보게 떼고 견준다 */
const settled = (name: string) => name.replace(' (예상)', '');

/**
 * 앱이 붙인 이름인지. 지금 대상의 이름이 아니라 데이터의 모든 대상과 견준다:
 * 예전 판에서 대상만 바꿔 옛 이름이 남은 목표도 다음에 고칠 때 바로잡힌다.
 */
export function isAutoName(b: NameData, name: string): boolean {
  const pace = Object.values(m.paces).find((p) => name.endsWith(` ${p}`));
  if (!pace) return false;
  const target = settled(name.slice(0, -pace.length - 1));
  if (b.competitions.some((c) => settled(c.name) === target)) return true;
  if (b.races.some((r) => r.nameKo === target)) return true;
  const course = /^(.+) \d+m$/.exec(target)?.[1];
  return (
    course != null &&
    (course === m.editor.kinds.custom || b.courses.tracks.some((t) => t.name === course))
  );
}
