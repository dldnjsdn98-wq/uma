import type { FrameInfo } from '@uma/vision';
import { ownerRect } from './factor-owner.ts';
import { panelsOver } from './training-cover.ts';
import { coveredBy } from './training-region.ts';

/** 목록이 이만큼 덮이면 내려도 새 줄이 보일 자리가 모자란다 */
const LIST_COVER = 0.6;

/**
 * 우리 패널 때문에 인자 상세의 줄을 읽지 못하는가(D369). 패널을 접거나 옮기라고 알릴 때 쓴다.
 * - 인자 상세인데 목록을 거의 다 덮었다
 * - 화면을 가르는 자리를 덮어 인자 상세인지 정하지 못했다. 서포트 상세일 수도 있다
 */
export function factorCovered(info: FrameInfo): boolean {
  if (info.kind === 'other') return info.blocked?.includes('factor-detail') ?? false;
  const { list } = info;
  if (info.kind !== 'factor-detail' || !list) return false;
  let hidden = 0;
  for (const o of panelsOver(info)) {
    const w = Math.min(list.x + list.width, o.x + o.width) - Math.max(list.x, o.x);
    const h = Math.min(list.y + list.height, o.y + o.height) - Math.max(list.y, o.y);
    if (w > 0 && h > 0) hidden += w * h;
  }
  return hidden >= list.width * list.height * LIST_COVER;
}

/** 인자 상세의 위쪽 초상이 우리 창에 가려, 누구를 열었는지 볼 수 없는가(D492) */
export const ownerCovered = ({ kind, list, occlusions }: FrameInfo): boolean =>
  kind === 'factor-detail' && !!list && coveredBy(occlusions, ownerRect(list));
