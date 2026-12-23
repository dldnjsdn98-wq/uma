import type { ScreenProfile } from '@uma/schema/capture';
import { normRect, resolveProfile, type FrameInfo } from '@uma/vision';
import { COVER_CELL, COVER_LINE, coveredBy } from './training-region.ts';

/**
 * 전체 화면 공유에서 우리 패널·버블이 읽을 자리를 덮었는지(D85). 덮인 칸은 읽지 않으므로 사용자에게 알려야 한다.
 * - `event`: 이벤트 제목 자리. 덮으면 이벤트 화면인 줄도 모른다(`other`). 그래서 `other`일 때도 본다
 * - `hud`: 육성 화면의 턴·스탯 자리
 */
export type TrainingCover = 'event' | 'hud' | null;

export function trainingCover(info: FrameInfo, profiles: readonly ScreenProfile[]): TrainingCover {
  const { occlusions, kind, area } = info;
  if (!occlusions?.length) return null;
  type Regions = Record<string, readonly number[]> | undefined;
  const hit = (r: readonly number[] | undefined, max: number) =>
    !!r && coveredBy(occlusions, normRect(r as [number, number, number, number], area), max);
  const title = (r: Regions) => (hit(r?.['title'], COVER_LINE) ? 'event' : null);
  if (kind === 'training-hud')
    return Object.values(info.layout?.regions ?? {}).some((r) => hit(r, COVER_CELL)) ? 'hud' : null;
  if (kind === 'training-event') return title(info.layout?.regions);
  if (kind !== 'other') return null;
  return title(
    resolveProfile(profiles, area.width, area.height)?.screens.find(
      (s) => s.kind === 'training-event',
    )?.regions,
  );
}
