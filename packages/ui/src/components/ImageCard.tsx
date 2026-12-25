import type { LimitBreak } from '@uma/schema';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { ThumbSize } from '../tokens/index.ts';

export interface LimitBreakMarksProps {
  /** 0~4, null이면 모름("?")*/
  value: LimitBreak;
}

/** 돌파 표시: 썸네일 모서리의 작은 마름모 4개(게임 표기와 같은 모양). */
export function LimitBreakMarks({ value }: LimitBreakMarksProps) {
  const label = value === null ? '돌파 미입력' : `${value}돌파`;
  return (
    <span
      class={`uma-lb${value === null ? ' uma-lb--unknown' : ''}`}
      role="img"
      aria-label={label}
      title={label}
    >
      {value === null ? (
        // 미입력·못 읽음은 0돌(빈 마름모 넷)과 헷갈리지 않게 "?"로
        <b class="uma-lb__q" aria-hidden="true">
          ?
        </b>
      ) : (
        [0, 1, 2, 3].map((i) => (
          <i key={i} class={`uma-lb__d${i < value ? ' uma-lb__d--on' : ''}`} />
        ))
      )}
    </span>
  );
}

export interface ImageCardProps {
  src?: string;
  /** 이미지 대체 글(보통 이름) */
  alt: string;
  title?: string;
  subtitle?: string;
  /** 크기 단계 32/48/72/112(기본 72) */
  size?: ThumbSize;
  /** 비율(가로/세로). 캐릭터 1, 서포트 카드 0.75 */
  ratio?: number;
  /** false면 채도를 낮추고 투명도 60% */
  owned?: boolean;
  /** 서포트 돌파(undefined면 표시 안 함) */
  limitBreak?: LimitBreak;
  /** 선택 상태(황동 테두리). onClick이 있으면 aria-pressed */
  selected?: boolean;
  onClick?: () => void;
  /** 이미지 위에 겹칠 요소(배지 등) */
  overlay?: ComponentChildren;
}

/** 이미지 카드: 카드 형태는 이미지에만 쓴다(docs/05 5.3). 크기·비율이 고정이라 격자가 고르다. */
export function ImageCard({
  src,
  alt,
  title,
  subtitle,
  size = 72,
  ratio = 1,
  owned = true,
  limitBreak,
  selected,
  onClick,
  overlay,
}: ImageCardProps) {
  // 이미지가 없거나, 아직 불러오는 중(lazy)이거나, 못 불러오면 빈칸 대신 이름 첫 글자를 보인다(UI/UX #02).
  // src가 바뀌면 다시 시도
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const showImage = !!src && failed !== src;
  const cls = [
    'uma-image-card',
    !owned && 'uma-image-card--unowned',
    selected && !onClick && 'uma-image-card--selected',
  ]
    .filter(Boolean)
    .join(' ');
  const style = { '--uma-card-size': `${size}px`, '--uma-card-ratio': String(ratio) } as Record<
    string,
    string
  >;
  const inner = (
    <>
      <span class="uma-image-card__frame">
        {showImage && loaded !== src && (
          // 불러오는 동안 이미지 밑에 깔리는 첫 글자(이미지가 덮으면 사라진다)
          <span
            class="uma-image-card__placeholder uma-image-card__placeholder--under"
            aria-hidden="true"
          >
            {alt.slice(0, 1)}
          </span>
        )}
        {showImage ? (
          <img
            src={src}
            alt={alt}
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(src)}
            onError={() => setFailed(src)}
          />
        ) : (
          <span class="uma-image-card__placeholder" aria-label={alt} role="img">
            {alt.slice(0, 1)}
          </span>
        )}
        {limitBreak !== undefined && size >= 48 && <LimitBreakMarks value={limitBreak} />}
        {overlay}
      </span>
      {title && <span class="uma-image-card__title">{title}</span>}
      {subtitle && <span class="uma-image-card__subtitle">{subtitle}</span>}
    </>
  );
  return onClick ? (
    <button
      type="button"
      class={cls}
      style={style}
      aria-pressed={selected ?? undefined}
      onClick={onClick}
    >
      {inner}
    </button>
  ) : (
    <div class={cls} style={style}>
      {inner}
    </div>
  );
}
