import { normalizeText } from '@uma/core';
import {
  INVEN_KINDS,
  type FactorRow,
  type FriendRecord,
  type InvenKind,
  type Portrait,
} from './types.ts';

/**
 * 인벤 친구 목록(uma.inven.co.kr/dataninfo/friends/) DOM → FriendRecord.
 * 닉네임·친구코드·본문은 읽지 않는다.
 */

export const SECTION_SELECTOR = 'section[data-article-idx]';

const PORTRAIT_HOST = 'static.inven.co.kr';
const PORTRAIT_PATH = '/uma/charaicon/';

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

function intOrNull(raw: string | null | undefined, max: number): number | null {
  const m = raw?.match(/\d+/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

/** 인벤 초상화 주소만 통과시킨다(https, static.inven.co.kr, charaicon 경로). */
export function safePortraitSrc(raw: string | null | undefined, base?: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, base);
    if (url.protocol !== 'https:' || url.hostname !== PORTRAIT_HOST) return null;
    if (!url.pathname.includes(PORTRAIT_PATH)) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** "2026-12-10 17:21:41" → "2026-12-10". 달력에 없는 날짜는 null. */
export function parseDisplayDate(raw: string): string | null {
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+\d{2}:\d{2}(?::\d{2})?)?$/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

function portrait(box: Element | null, winsSelector: string, base?: string): Portrait {
  const img = box?.querySelector('img');
  return {
    name: img?.getAttribute('alt')?.trim() || null,
    src: safePortraitSrc(img?.getAttribute('src'), base),
    g1Wins: intOrNull(text(box?.querySelector(winsSelector)), 999),
  };
}

function kindOf(li: Element): InvenKind | null {
  return INVEN_KINDS.find((k) => li.classList.contains(k)) ?? null;
}

function parseFactors(section: Element): FactorRow[] {
  const rows: FactorRow[] = [];
  const seen = new Set<string>();
  for (const li of section.querySelectorAll('li.total-view')) {
    const name = text(li.querySelector('.factor-name-text'));
    const kind = kindOf(li);
    if (!name || !kind) continue;
    const key = normalizeText(name);
    if (seen.has(key)) continue;
    seen.add(key);
    const mainLabel = li
      .querySelector('.factor-stars[aria-label^="대표"]')
      ?.getAttribute('aria-label');
    rows.push({
      name,
      key,
      kind,
      main: intOrNull(mainLabel, 3),
      total: intOrNull(text(li.querySelector('.factor-count')), 9),
    });
  }
  return rows;
}

/** 게시물 하나. 인자가 하나도 없으면 null(형식 미확인). */
export function parseFriendSection(section: Element, base?: string): FriendRecord | null {
  const id = section.getAttribute('data-article-idx');
  if (!id || !/^\d+$/.test(id)) return null;
  const factors = parseFactors(section);
  if (!factors.length) return null;
  return {
    id,
    date: parseDisplayDate(text(section.querySelector('.date'))),
    main: portrait(section.querySelector('.char'), '.g1-win strong', base),
    parents: [
      portrait(section.querySelector('.fchar'), '.parent-g1-record em', base),
      portrait(section.querySelector('.mchar'), '.parent-g1-record em', base),
    ],
    supports: [...section.querySelectorAll('.supp img')]
      .map((img) => img.getAttribute('alt')?.trim() ?? '')
      .filter(Boolean),
    factors,
  };
}

export interface ParsedList {
  items: { record: FriendRecord; node: Element }[];
  /** 게시물 모양이지만 읽지 못한 수 */
  failed: number;
}

/** 페이지(또는 일부)의 게시물 전체. 같은 번호는 뒤의 것으로 바꾼다. */
export function parseFriendList(root: ParentNode, base?: string): ParsedList {
  const byId = new Map<string, { record: FriendRecord; node: Element }>();
  let failed = 0;
  for (const node of root.querySelectorAll(SECTION_SELECTOR)) {
    const record = parseFriendSection(node, base);
    if (record) byId.set(record.id, { record, node });
    else failed++;
  }
  return { items: [...byId.values()], failed };
}
