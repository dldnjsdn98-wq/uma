/** 훈련 메뉴에서 본 얼굴을 모은다(TRN-18, T29). 덱의 근거(`deck-evidence.ts`)와 얼굴 익히기(`face-book.ts`)가 함께 쓴다 */
import type { TrainingPartner } from '@uma/schema/capture';
import type { StatName } from './text.ts';

type FaceType = TrainingPartner['type'];
/** 서포트 카드의 유형 */
export type SupportType = Exclude<FaceType, 'none' | null>;

/** 얼굴의 숫자 서명(`training-menu`의 `face`). 인물마다 하나이고, 어느 카드인지는 모른다 */
export type FaceSign = readonly number[];

/** 훈련 메뉴 한 번(들어와서 나갈 때까지)에 눌러 본 훈련마다의 얼굴 유형. 저장할 수 있는 모양이다 */
export interface MenuFaces {
  turn: number;
  /** 인식 사건 key의 `:` 앞. 턴을 늦게 읽어도 두 턴의 얼굴이 섞이지 않는다 */
  visit: string;
  faces: Partial<Record<StatName, readonly FaceType[]>>;
  /** 얼굴의 서명. `faces`와 같은 자리이고 못 읽었으면 null. 서명이 없는 기록에는 칸이 없다 */
  signs?: Partial<Record<StatName, readonly (FaceSign | null)[]>>;
}

type Partner = Pick<TrainingPartner, 'type'> & { face?: FaceSign | null };

/** 훈련 메뉴에서 읽은 얼굴을 더한다. 같은 메뉴에서 같은 훈련을 다시 읽었으면 나중 것이다. 얼굴 자리를 못 읽었으면 그대로다 */
export function withFaces(
  menus: readonly MenuFaces[],
  turn: number,
  read: { key: string; selected: StatName; partners?: readonly Partner[] },
): readonly MenuFaces[] {
  if (turn <= 0 || !read.partners) return menus;
  const visit = read.key.split(':')[0]!;
  const faces = { [read.selected]: read.partners.map((p) => p.type) };
  const signs = read.partners.some((p) => p.face)
    ? { [read.selected]: read.partners.map((p) => p.face ?? null) }
    : null;
  const at = menus.findIndex((m) => m.visit === visit);
  if (at < 0) return [...menus, { turn, visit, faces, ...(signs && { signs }) }];
  return menus.map((m, k) => {
    if (k !== at) return m;
    // 다시 읽은 훈련의 옛 서명은 남기지 않는다
    const { [read.selected]: _, ...rest } = m.signs ?? {};
    const all = { ...rest, ...signs };
    const { signs: __, ...body } = m;
    return {
      ...body,
      faces: { ...m.faces, ...faces },
      ...(Object.keys(all).length ? { signs: all } : {}),
    };
  });
}
