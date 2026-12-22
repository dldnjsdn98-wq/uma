/** 기믹 편집(GDE-04)의 편집값: 시작값 만들기, 순서 바꾸기, 저장할 값 만들기. 화면은 GimmickEditor */
import {
  editFromDefault,
  type GimmickChoiceEdit,
  type GimmickEdit,
  type UserGimmick,
} from '@uma/domain/guides';
import type { ScenarioGimmick } from '@uma/schema/data';

/** 무엇을 고치는지: 기본 기믹(편집이 있으면 그 값에서 시작) 또는 사용자 기믹(null = 새로 추가) */
export type EditTarget =
  | { kind: 'default'; gimmick: ScenarioGimmick; edit: GimmickEdit | null }
  | { kind: 'user'; gimmick: UserGimmick | null; scenarioId: string };

/** 편집 화면에서 고치는 값 */
export interface GimmickDraft {
  name: string;
  from: number;
  to: number;
  choices: GimmickChoiceEdit[];
  reason: string;
  memo: string;
}

/** 편집 시작값: 고친 적이 있으면 그 값, 없으면 기본값(새 기믹은 빈 값) */
export function draftOf(t: EditTarget): GimmickDraft {
  if (t.kind === 'default') {
    const e = t.edit ?? editFromDefault(t.gimmick);
    const tm = t.gimmick.timing;
    return {
      name: t.gimmick.name,
      from: tm.kind === 'turns' ? tm.from : 1,
      to: tm.kind === 'turns' ? tm.to : 1,
      choices: e.choices.map((c) => ({ ...c })),
      reason: e.reason ?? t.gimmick.reason,
      memo: e.memo,
    };
  }
  const g = t.gimmick;
  return g
    ? {
        name: g.name,
        from: g.timing.from,
        to: g.timing.to,
        choices: g.choices.map((c) => ({ ...c })),
        reason: g.reason,
        memo: g.memo,
      }
    : { name: '', from: 1, to: 1, choices: [{ text: '', hidden: false }], reason: '', memo: '' };
}

/** i번째를 한 칸 위(-1)·아래(1)로. 끝이면 그대로 */
export const move = <T>(list: readonly T[], i: number, d: -1 | 1): T[] => {
  const j = i + d;
  if (j < 0 || j >= list.length) return [...list];
  const out = [...list];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
};

/** 저장할 추천 선택: 앞뒤 공백과 빈 칸을 뺀다 */
const cleanChoices = (list: readonly GimmickChoiceEdit[]): GimmickChoiceEdit[] =>
  list.filter((c) => c.text.trim()).map((c) => ({ ...c, text: c.text.trim() }));

/** 기본 기믹의 저장값. 이유가 비었거나 기본과 같으면 null, base는 처음 고칠 때의 기본값을 이어 쓴다 */
export function toEdit(
  draft: GimmickDraft,
  target: Extract<EditTarget, { kind: 'default' }>,
): GimmickEdit {
  const reason = draft.reason.trim();
  return {
    choices: cleanChoices(draft.choices),
    reason: reason && reason !== target.gimmick.reason ? reason : null,
    memo: draft.memo.trim(),
    base: target.edit?.base ?? editFromDefault(target.gimmick).base,
  };
}

/** 사용자 기믹의 저장값(새 기믹이면 id 없음). 시작·끝 턴이 뒤바뀌면 바로잡는다 */
export function toUserGimmick(
  draft: GimmickDraft,
  target: Extract<EditTarget, { kind: 'user' }>,
): Omit<UserGimmick, 'id'> & { id?: string } {
  return {
    id: target.gimmick?.id,
    scenarioId: target.gimmick?.scenarioId ?? target.scenarioId,
    name: draft.name.trim(),
    timing: {
      kind: 'turns',
      from: Math.min(draft.from, draft.to),
      to: Math.max(draft.from, draft.to),
    },
    choices: cleanChoices(draft.choices),
    reason: draft.reason.trim(),
    memo: draft.memo.trim(),
  };
}
