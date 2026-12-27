/** 접기와 앱 창 띄우기가 있는 오버레이(데스크톱, T15b). 계약이 `@uma/platform`에 들어오면 이 파일의 모양을 지운다 */
import type { OverlayOpenOptions, OverlayState, PlatformOverlay } from '@uma/platform';

export interface FoldableState extends OverlayState {
  collapsed?: boolean;
}

export type DesktopOverlay = Omit<PlatformOverlay, 'open'> & {
  open(
    page: 'training',
    opts?: OverlayOpenOptions & { collapsed?: boolean; inactive?: boolean },
  ): Promise<boolean>;
  setCollapsed?(on: boolean): Promise<void>;
  showApp?(on: boolean): Promise<void>;
};

export const desktopOverlay = (o: PlatformOverlay | undefined) => o as DesktopOverlay | undefined;
