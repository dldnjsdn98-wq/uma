/** 인벤 이벤트 선택지 검색기 목록 페이지 파서(순수 함수). */
import { attrs, textOf } from './html';

export interface InvenListItem {
  code: string;
  /** 표시 이름(예: "[Éclat d'été] 비블로스") */
  name: string;
  icon: string | null;
  /** 서포트 카드 유형(1~5 스피드~지능, 6 친구, 7 그룹). 육성마는 null */
  supportType: number | null;
}

export interface InvenList {
  umamusume: InvenListItem[];
  supportCard: InvenListItem[];
}

/** `dl.umamusume-list`(육성마)와 `dl.support-card-list`(서포트)의 `li[data-code]`를 읽는다. 순서는 페이지 순서. */
export function parseInvenList(html: string): InvenList {
  const section = (cls: string): string => {
    const start = html.search(new RegExp(`<dl[^>]*class="[^"]*\\b${cls}\\b[^"]*"`));
    if (start < 0) throw new Error(`목록 구역 없음: ${cls}(페이지 구조가 바뀌었는지 확인)`);
    const end = html.indexOf('</dl>', start);
    return html.slice(start, end < 0 ? undefined : end);
  };
  const items = (block: string): InvenListItem[] => {
    const out: InvenListItem[] = [];
    const seen = new Set<string>();
    for (const m of block.matchAll(/<li\b([^>]*\bdata-code="[^"]*"[^>]*)>([\s\S]*?)<\/li>/g)) {
      const a = attrs(m[1]!);
      const code = a['data-code']!.trim();
      if (!/^\d+$/.test(code) || seen.has(code)) continue;
      seen.add(code);
      const type = a['data-type'] ? Number(a['data-type']) : null;
      out.push({
        code,
        name: a.title ?? textOf(m[2]!),
        icon: a['data-icon'] || null,
        supportType: Number.isInteger(type) ? type : null,
      });
    }
    return out;
  };
  return {
    umamusume: items(section('umamusume-list')),
    supportCard: items(section('support-card-list')),
  };
}
