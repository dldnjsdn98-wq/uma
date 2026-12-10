/**
 * 첫 프레임 점검(완료 기준 1): 게임이 캡처를 막으면(FLAG_SECURE) MediaProjection 프레임이 검게 온다.
 * 작은 RGBA(예: 32×32로 줄인 그림)의 밝기 평균·표준편차로 판정한다.
 */
export interface FrameCheck {
  mean: number;
  std: number;
  /** 거의 단색 검정 → 캡처가 막혔을 가능성 */
  black: boolean;
}

export function checkFrame(p: { data: ArrayLike<number> }): FrameCheck {
  const n = Math.floor(p.data.length / 4);
  if (n === 0) return { mean: 0, std: 0, black: true };
  let s = 0;
  let s2 = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const y = p.data[o]! * 0.299 + p.data[o + 1]! * 0.587 + p.data[o + 2]! * 0.114;
    s += y;
    s2 += y * y;
  }
  const mean = s / n;
  const std = Math.sqrt(Math.max(0, s2 / n - mean * mean));
  return { mean, std, black: mean < 10 && std < 4 };
}
