/**
 * 목록 영역 프리셋(RCP-02, 1080×2340 화면 기준)과 원본 화면 자동 감지. 순수 함수.
 */
import type { Crop } from './store.ts';

const BASE_W = 1080;
const BASE_H = 2340;
const pct = (px: number, of: number) => (px / of) * 100;

export type PresetId = 'factors' | 'skills';

/** 프리셋 값(%). 현행과 같은 픽셀 경계 */
export const PRESETS: Record<PresetId, Crop> = {
  /** 원본 계승 인자 목록 영역: 위 1080 · 아래 465 · 왼쪽 195 · 오른쪽 65 */
  factors: {
    top: pct(1080, BASE_H),
    bottom: pct(465, BASE_H),
    left: pct(195, BASE_W),
    right: pct(65, BASE_W),
  },
  /** 상세 스킬 목록 영역: 위 1140 · 아래 422(2340−1918) · 왼쪽 30 · 오른쪽 45 */
  skills: {
    top: pct(1140, BASE_H),
    bottom: pct(BASE_H - 1918, BASE_H),
    left: pct(30, BASE_W),
    right: pct(45, BASE_W),
  },
};

const NO_CROP: Crop = { top: 0, bottom: 0, left: 0, right: 0 };

/** 자동 감지에서 볼 픽셀 위치(폭·높이 비율) */
export const PROBE_POINT = { x: 0.5, y: 0.14 } as const;

/**
 * 1080×2340 비율이고 (0.5w, 0.14h)가 초록 헤더면 상세 화면으로 보고 스킬 목록 프리셋을 준다(현행 규칙).
 * 아니면 자르지 않는다.
 */
export function detectCrop(width: number, height: number, rgb: readonly number[] | null): Crop {
  if (!rgb || width <= 0) return { ...NO_CROP };
  const [r = 0, g = 0, b = 0] = rgb;
  const ratioOk = Math.abs(height / width - BASE_H / BASE_W) < 0.01;
  return ratioOk && g > r * 1.15 && g > b * 1.5 ? { ...PRESETS.skills } : { ...NO_CROP };
}

/** 입력칸 값 → 0~90 사이 소수 둘째 자리 */
export function clampCrop(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(90, Math.max(0, Math.round(v * 100) / 100));
}

/** 영역을 정한 사진인지(자동 감지·프리셋·직접 입력) */
export const isCropped = ({ crop: c }: { crop: Crop }) =>
  c.top > 0 || c.bottom > 0 || c.left > 0 || c.right > 0;

/** 남는 영역이 너무 작은지(위+아래 또는 좌+우가 95% 이상) */
export function cropTooSmall(c: Crop): boolean {
  return c.top + c.bottom >= 95 || c.left + c.right >= 95;
}
