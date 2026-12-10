export interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  /** 여러 줄 글자 자리 */
  lines?: number;
  /** 'sm' 4 / 'md' 8(이미지) / 'full' 원 */
  radius?: 'sm' | 'md' | 'full';
}

const px = (v: string | number | undefined) => (typeof v === 'number' ? `${v}px` : v);

/** 불러오는 동안의 자리 표시. 스크린리더에는 숨긴다(부모에 aria-busy를 둔다). */
export function Skeleton({ width = '100%', height = 14, lines, radius = 'sm' }: SkeletonProps) {
  const style = (w: string | number) => ({
    width: px(w),
    height: px(height),
    borderRadius: `var(--uma-radius-${radius})`,
  });
  if (lines && lines > 1) {
    return (
      <span style={{ display: 'grid', gap: '8px' }} aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => (
          <span key={i} class="uma-skeleton" style={style(i === lines - 1 ? '60%' : width)} />
        ))}
      </span>
    );
  }
  return <span class="uma-skeleton" style={style(width)} aria-hidden="true" />;
}
