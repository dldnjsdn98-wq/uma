/**
 * 개발용 인식 진단(안드로이드 + 설정 '개발 중 기능', T19): 마지막 프레임의 화면 판정·프로필·크기를 한 줄로.
 * 프레임 자체는 남기지 않고 숫자·이름만 다룬다. 프로필이 없으면 비율을 보여 줘 폰 프로필 보정에 쓴다.
 */
import type { FrameInfo } from '@uma/vision';
import type { AndroidGameArea } from '@uma/capture/android';

export interface FrameDiag {
  kind: string;
  profileId: string | null;
  width: number;
  height: number;
  area: { width: number; height: number };
  /**
   * 판정 실패 진단: 화면 후보별 탐침 맞은 수(T04가 FrameInfo.probeHits로 내면 채운다). 없으면 생략
   */
  hits?: ProbeHit[];
}

export interface ProbeHit {
  kind: string;
  hit: number;
  total: number;
}

/** FrameInfo → 진단 값. `probeHits`는 T04가 더할 필드(아직 없으면 무시) */
export const toFrameDiag = (i: FrameInfo): FrameDiag => {
  const hits = (i as FrameInfo & { probeHits?: ProbeHit[] }).probeHits;
  return {
    kind: i.kind,
    profileId: i.profileId,
    width: i.width,
    height: i.height,
    area: { width: Math.round(i.area.width), height: Math.round(i.area.height) },
    ...(hits?.length
      ? { hits: hits.map((h) => ({ kind: h.kind, hit: h.hit, total: h.total })) }
      : {}),
  };
};

const ratio = (w: number, h: number) => (h ? (w / h).toFixed(4) : '—');

/**
 * 진단 한 줄. game을 주면(안드로이드: 네이티브가 자른 게임 영역) 원본 프레임 크기와 그 안 게임 영역·비율을 앞에 붙인다.
 * 프로필은 파이프라인이 받은 프레임(= 게임 영역)의 비율로 고른다.
 */
export function diagText(d: FrameDiag, game?: AndroidGameArea | null): string {
  const profile = d.profileId ?? `프로필 없음(비율 ${ratio(d.area.width, d.area.height)})`;
  const head = game
    ? `원본 ${game.fullWidth}×${game.fullHeight} → 게임 ${game.x},${game.y} ${game.width}×${game.height}(${ratio(game.width, game.height)})${game.note ? ` [${game.note}]` : ''} · `
    : '';
  const hits = d.hits?.length
    ? ` · 후보 ${[...d.hits]
        .sort((a, b) => b.hit / b.total - a.hit / a.total)
        .slice(0, 3)
        .map((h) => `${h.kind} ${h.hit}/${h.total}`)
        .join(', ')}`
    : '';
  return `${head}${d.kind} · ${profile} · ${d.width}×${d.height} · 영역 ${d.area.width}×${d.area.height}${hits}`;
}
