/**
 * 우리 패널이 떠 있는 채 훈련 메뉴를 나왔는지 본다(D147). 사건은 내지 않고 부르는 쪽에 바로 알린다.
 * 메뉴 안인지는 왼쪽 아래 '돌아간다' 단추로, 그 단추가 덮였으면 '결정' 화살표로 안다(D235). 둘 다 덮였으면 알 수 없으므로
 * 아무것도 알리지 않는다
 */
import type { ScreenRecognizer } from '../registry.ts';
import { panelsOver } from './training-cover.ts';
import { menuState } from './training-menu.ts';
import { covered, region } from './training-region.ts';

/** 이만큼 이어져야 나온 것으로 본다(단추가 눌리거나 화면이 바뀌는 순간은 뺀다) */
export const MENU_LEFT_FRAMES = 3;

export interface MenuExitOptions {
  /** 볼 필요가 있을 때만 본다(모은 훈련 값이 없으면 false) */
  active(): boolean;
  /** 메뉴를 나와 있는 동안 프레임마다. date·turns = 육성 화면으로 알아봤고 시기·남은 턴 칸이 가려지지 않았는지 */
  onLeft(seen: { date: boolean; turns: boolean }): void;
}

export function menuExitRecognizer(o: MenuExitOptions): ScreenRecognizer {
  let left = 0;
  return {
    id: 'training:menu-exit',
    // 화면을 알아보는 자리가 덮이면 `other`가 된다(그때는 턴도 읽지 못한다)
    kinds: ['training-hud', 'other'],
    async recognize(frame, ctx) {
      const state =
        o.active() && panelsOver(frame.info).length > 0 ? await menuState(frame, ctx) : null;
      const out = state === 'out' || state === 'gone';
      left = out ? left + 1 : 0;
      if (left < MENU_LEFT_FRAMES) return [];
      const visible = (name: string) => {
        const r = region(frame, name);
        return !!r && !covered(frame, r);
      };
      o.onLeft({ date: visible('date'), turns: visible('turns') });
      return [];
    },
  };
}
