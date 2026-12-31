import type { ScreenProfile } from '@uma/schema/capture';
import { normRect, resolveProfile, type FrameInfo } from '@uma/vision';
import { COVER_CELL, COVER_LINE, coveredBy } from './training-region.ts';

/**
 * 전체 화면 공유에서 우리 패널이 읽을 자리를 덮었는지(D85). 덮인 칸은 읽지 않으므로 사용자에게 알려야 한다.
 * - `event`: 이벤트 제목 자리. 덮으면 이벤트 화면인 줄도 모른다(`other`). 그래서 `other`일 때도 본다
 * - `hud`: 육성 화면의 턴·스탯 자리. 화면을 알아보는 자리까지 덮으면 이것도 `other`가 된다(D102)
 */
export type TrainingCover = 'event' | 'hud' | null;

/** 게임 폭의 이만큼은 돼야 패널로 본다. 버블만 떠 있을 때는 알리지 않는다 */
const PANEL_WIDTH = 0.3;
/** 이 프레임에 떠 있는 우리 패널 */
export const panelsOver = ({ occlusions, area }: FrameInfo) =>
  (occlusions ?? []).filter((o) => o.width >= area.width * PANEL_WIDTH);

/**
 * @param from 읽다가 이 프레임까지 온 화면. `other`에서 턴·스탯 자리는 `hud`일 때만 본다: 홈·레이스처럼 육성 화면이
 *   아닌 곳에서 알리지 않게. 제목 자리까지 함께 덮었으면 읽던 화면인 `hud`로 알린다. `event`면 제목은 남고 화면을
 *   알아보는 자리만 덮은 것도 본다(D111)
 */
export function trainingCover(
  info: FrameInfo,
  profiles: readonly ScreenProfile[],
  from: TrainingCover = null,
): TrainingCover {
  const { kind, area } = info;
  const panels = panelsOver(info);
  if (!panels.length) return null;
  type Box = readonly number[];
  type Regions = Record<string, Box> | undefined;
  const hit = (r: Box | undefined, max: number) =>
    !!r && coveredBy(panels, normRect(r as [number, number, number, number], area), max);
  const title = (r: Regions) => (hit(r?.['title'], COVER_LINE) ? 'event' : null);
  // 목표 칸은 없어도 되는 값이라 가려졌다고 알리지 않는다
  const cells = (r: Regions) =>
    Object.entries(r ?? {}).some(([name, x]) => name !== 'goal' && hit(x, COVER_CELL));
  if (kind === 'training-hud') return cells(info.layout?.regions) ? 'hud' : null;
  if (kind === 'training-event') return title(info.layout?.regions);
  if (kind !== 'other') return null;
  const screens = resolveProfile(profiles, area.width, area.height)?.screens ?? [];
  // 화면을 알아보는 자리(탐침)를 덮었을 때만 패널 때문에 못 알아본 것이다
  const probed = (s: (typeof screens)[number]) => s.probes.some((p) => hit(p.at, 0));
  const hud = screens.find((s) => s.kind === 'training-hud');
  if (from === 'hud' && hud && probed(hud) && cells(hud.regions)) return 'hud';
  const events = screens.filter((s) => s.kind === 'training-event');
  // 이벤트를 읽던 중이라도 보이는 탐침이 틀리면 다음 화면으로 넘어간 것이다. 모두 덮여 모르면 잇는다
  const left = !!info.ruledOut?.includes('training-event');
  if (from === 'event' && !left && events.some(probed)) return 'event';
  // 제목 자리가 덮인 것만으로는 이벤트인지 모른다(건설 계획, 메뉴 창). 가리지 않은 탐침이 이벤트와 맞을 때만 알린다(D488)
  return info.partial?.includes('training-event') ? title(events[0]?.regions) : null;
}
