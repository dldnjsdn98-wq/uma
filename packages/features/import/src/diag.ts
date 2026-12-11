/**
 * 개발용 인식 진단(안드로이드 + 설정 '개발 중 기능', T19): 마지막 프레임의 화면 판정·프로필·크기를 한 줄로.
 * 프레임 자체는 남기지 않고 숫자·이름만 다룬다. 프로필이 없으면 비율을 보여 줘 폰 프로필 보정에 쓴다.
 */
import type { FrameInfo } from '@uma/vision';

export interface FrameDiag {
  kind: string;
  profileId: string | null;
  width: number;
  height: number;
  area: { width: number; height: number };
}

export const toFrameDiag = (i: FrameInfo): FrameDiag => ({
  kind: i.kind,
  profileId: i.profileId,
  width: i.width,
  height: i.height,
  area: { width: Math.round(i.area.width), height: Math.round(i.area.height) },
});

export function diagText(d: FrameDiag): string {
  const ratio = d.area.height ? (d.area.width / d.area.height).toFixed(4) : '—';
  const profile = d.profileId ?? `프로필 없음(비율 ${ratio})`;
  return `${d.kind} · ${profile} · ${d.width}×${d.height} · 영역 ${d.area.width}×${d.area.height}`;
}
