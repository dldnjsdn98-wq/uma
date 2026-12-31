/** 덱에서 정한 선택지(TRN-11)의 표시용 값. 앱 화면과 오버레이·버블이 같은 값을 쓴다(직렬화 가능) */
import type { MissedSkill, PlannedNow } from '@uma/domain/training';

export interface PlannedView {
  /** '외장 탱크 Lv2'. 빈 목록이면 연속 이벤트를 잇는 선택지 */
  skills: string[];
  /** 결과가 갈리는 선택지 */
  branched: boolean;
}

export interface MissedView {
  name: string;
  /** 못 읽었을 뿐일 수 있으면 false(확인 필요) */
  sure: boolean;
  /** 이 스킬을 주는 남은 이벤트 이름 */
  left: string[];
}

export const plannedView = (p: PlannedNow): PlannedView => ({
  skills: p.skills.map((s) => `${s.name}${s.hintLv ? ` Lv${s.hintLv}` : ''}`),
  branched: p.branched,
});

export const missedView = (list: readonly MissedSkill[]): MissedView[] =>
  list.map((x) => ({
    name: x.name,
    sure: x.sure,
    left: [...new Set(x.left.map((e) => e.nameKo))],
  }));

/** 정한 선택지를 맨 앞으로(나머지는 원래 순서) */
export const plannedFirst = <T>(list: readonly T[], isPlanned: (x: T) => boolean): T[] => [
  ...list.filter(isPlanned),
  ...list.filter((x) => !isPlanned(x)),
];
