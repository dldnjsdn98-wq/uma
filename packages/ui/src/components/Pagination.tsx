import { IconButton } from './Button.tsx';

export interface PaginationProps {
  /** 1부터 */
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  /** 현재 쪽 양옆에 보일 쪽 수. 기본 1 */
  siblings?: number;
}

/** 보여 줄 쪽 번호 목록(생략은 'gap'). 순수 함수라 테스트한다. */
export function pageItems(page: number, count: number, siblings = 1): (number | 'gap')[] {
  if (count <= 0) return [];
  const want = new Set<number>([1, count]);
  for (let p = page - siblings; p <= page + siblings; p++) if (p >= 1 && p <= count) want.add(p);
  const sorted = [...want].sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  let prev = 0;
  for (const p of sorted) {
    if (p - prev === 2) out.push(p - 1);
    else if (p - prev > 2) out.push('gap');
    out.push(p);
    prev = p;
  }
  return out;
}

/** 쪽 넘기기. 폰 화면에서는 "3 / 12" 형태로 줄어든다. */
export function Pagination({ page, pageCount, onChange, siblings = 1 }: PaginationProps) {
  if (pageCount <= 1) return null;
  const go = (p: number) => onChange(Math.min(pageCount, Math.max(1, p)));
  return (
    <nav class="uma-pagination" aria-label="쪽 이동">
      <IconButton
        icon="chevron-left"
        label="이전 쪽"
        size="sm"
        disabled={page <= 1}
        onClick={() => go(page - 1)}
      />
      {pageItems(page, pageCount, siblings).map((p, i) =>
        p === 'gap' ? (
          <span key={`gap-${i}`} class="uma-pagination__gap" aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            class="uma-btn uma-btn--secondary uma-btn--sm uma-pagination__page"
            aria-current={p === page ? 'page' : undefined}
            aria-label={`${p}쪽`}
            onClick={() => go(p)}
          >
            {p}
          </button>
        ),
      )}
      <span class="uma-pagination__status" aria-hidden="true">
        {page} / {pageCount}
      </span>
      <IconButton
        icon="chevron-right"
        label="다음 쪽"
        size="sm"
        disabled={page >= pageCount}
        onClick={() => go(page + 1)}
      />
    </nav>
  );
}
