/** 훈련 메뉴에서 본 얼굴의 유형을 모은다(TRN-18, T29) */
import type { TrainingPartner } from '@uma/schema/capture';
import type { StatName } from './text.ts';

type FaceType = TrainingPartner['type'];
/** 서포트 카드의 유형 */
export type SupportType = Exclude<FaceType, 'none' | null>;

/** 훈련 메뉴 한 번(들어와서 나갈 때까지)에 눌러 본 훈련마다의 얼굴 유형. 저장할 수 있는 모양이다 */
export interface MenuFaces {
  turn: number;
  /** 인식 사건 key의 `:` 앞. 턴을 늦게 읽어도 두 턴의 얼굴이 섞이지 않는다 */
  visit: string;
  faces: Partial<Record<StatName, readonly FaceType[]>>;
}

/** 인식 사건 `training-menu`에서 쓰는 칸. face = 얼굴의 서명 */
export interface MenuFaceRead {
  key: string;
  selected: StatName;
  partners?: readonly (Pick<TrainingPartner, 'type'> & { face?: string })[];
}

/** 훈련 메뉴에서 읽은 얼굴을 더한다. 같은 메뉴에서 같은 훈련을 다시 읽었으면 나중 것이다. 얼굴 자리를 못 읽었으면 그대로다 */
export function withFaces(
  menus: readonly MenuFaces[],
  turn: number,
  read: MenuFaceRead,
): readonly MenuFaces[] {
  if (turn <= 0 || !read.partners) return menus;
  const visit = read.key.split(':')[0]!;
  const types = read.partners.map((p) => p.type);
  const at = menus.findIndex((m) => m.visit === visit);
  if (at < 0) return [...menus, { turn, visit, faces: { [read.selected]: types } }];
  return menus.map((m, k) =>
    k === at ? { ...m, faces: { ...m.faces, [read.selected]: types } } : m,
  );
}
