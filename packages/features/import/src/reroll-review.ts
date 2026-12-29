/**
 * 재획득 회차 검토(FAC-11, 순수 함수): 인식 사건 `factor-reroll`을 묶음(육성 하나)과 회차로 모은다.
 * 회차를 모르거나 다른 육성으로 보이면 저절로 정하지 않고, 사용자가 고를 때까지 보내지 않는다.
 */
import type { FactorRerollRow, RecognitionEvent } from '@uma/capture';
import type { FactorEntryInput } from '@uma/schema/factors';
import { colorCategoryOf } from './live-review.ts';

export type RerollEvent = Extract<RecognitionEvent, { type: 'factor-reroll' }>;
type Stars = FactorRerollRow['stars'];

export interface RerollPage {
  key: string;
  /** 화면에서 읽은 회차. 모르면 null */
  round: number | null;
  /** 사용자가 고른 회차(화면에서 못 읽었을 때) */
  chosen: number | null;
  /** 쪽 자리 / 쪽 수 */
  page: RerollEvent['page'];
  total: number | null;
  rows: readonly FactorRerollRow[];
  /** 돌아온 회차인데 앞서 읽은 줄이 안 보여 기다리는 중 */
  waiting: boolean;
  edits: Readonly<Record<number, { name?: string; stars?: Stars }>>;
  /** 사용자가 고르거나 뺌. null이면 다 읽은 회차만 고른 것으로 본다 */
  pick: boolean | null;
  /** 마지막으로 보낸 내용(그 뒤에 더 읽거나 고쳤는지 안다) */
  sent: string | null;
  /** 그때 다 읽음으로 보냈는지 */
  sentComplete: boolean;
}

export interface RerollGroup {
  id: string;
  pages: readonly RerollPage[];
  /** 앞 묶음과의 관계. ask = 아직 묻는 중(보내지 않는다), same = 앞 묶음에 이어서 */
  join: 'first' | 'ask' | 'new' | 'same';
  /** 재획득 비교에 만든 묶음 */
  rerollId: string | null;
}

export type RerollReview = readonly RerollGroup[];

const mapPage = (
  s: RerollReview,
  group: string,
  key: string,
  change: (p: RerollPage) => RerollPage,
): RerollReview =>
  s.map((g) =>
    g.id === group ? { ...g, pages: g.pages.map((p) => (p.key === key ? change(p) : p)) } : g,
  );

/** 인식 사건을 더한다. run = 몇 번째 연결인지(연결마다 인식기의 묶음 번호가 1부터 다시 시작한다) */
export function applyReroll(s: RerollReview, run: number, e: RerollEvent): RerollReview {
  const id = `${run}:${e.set}`;
  const groups = s.some((g) => g.id === id)
    ? s
    : [...s, { id, pages: [], join: s.length ? 'ask' : 'first', rerollId: null } as RerollGroup];
  const read = { round: e.round, page: e.page, total: e.total, rows: e.rows, waiting: !!e.waiting };
  const next = groups.map((g) => {
    if (g.id !== id) return g;
    if (g.pages.some((p) => p.key === e.key))
      return { ...g, pages: g.pages.map((p) => (p.key === e.key ? { ...p, ...read } : p)) };
    const page: RerollPage = {
      key: e.key,
      ...read,
      chosen: null,
      edits: {},
      pick: null,
      sent: null,
      sentComplete: false,
    };
    return { ...g, pages: [...g.pages, page].sort((a, b) => a.page.index - b.page.index) };
  });
  return dropClashes(next);
}

export const roundOf = (p: RerollPage): number | null => p.round ?? p.chosen;

/** 고친 값을 얹은 줄. 고친 줄은 확인한 것으로 본다 */
export const rowsOfPage = (p: RerollPage): FactorRerollRow[] =>
  p.rows.map((r) => {
    const e = p.edits[r.index];
    if (!e) return r;
    const row = { ...r, ...e };
    return { ...row, sure: !!row.name?.trim() && row.stars !== null };
  });

/** 맨 위부터 끝까지 이름과 별이 모두 있고 같은 인자가 두 번 없다 */
export function isComplete(p: RerollPage): boolean {
  const rows = rowsOfPage(p);
  return (
    p.total !== null &&
    rows.length === p.total &&
    rows.every((r, i) => r.index === i && !!r.name?.trim() && r.stars !== null) &&
    new Set(rows.map((r) => r.name?.trim())).size === rows.length
  );
}

/** 아직 채울 줄 번호(1부터): 못 본 줄, 이름이나 별을 못 읽은 줄 */
export function gapsOf(p: RerollPage): { missing: number[]; unread: number[] } {
  const rows = rowsOfPage(p);
  const seen = new Set(rows.map((r) => r.index));
  return {
    missing: Array.from({ length: p.total ?? 0 }, (_, i) => i)
      .filter((i) => !seen.has(i))
      .map((i) => i + 1),
    unread: rows.filter((r) => !r.name?.trim() || r.stars === null).map((r) => r.index + 1),
  };
}

/** 줄 번호를 짧게: 1, 2, 3, 7 → "1~3, 7" */
export function lineRanges(lines: readonly number[]): string {
  const out: [number, number][] = [];
  for (const n of lines) {
    const last = out.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}~${b}`)).join(', ');
}

export const unsureCount = (p: RerollPage): number => rowsOfPage(p).filter((r) => !r.sure).length;

/** 같은 육성으로 모이는 묶음들의 쪽. 자리(index)가 다른 쪽은 다른 회차다 */
const pagesWith = (s: RerollReview, g: RerollGroup): RerollPage[] => {
  const target = targetOf(s, g.id).id;
  return s.filter((x) => targetOf(s, x.id).id === target).flatMap((x) => x.pages);
};

/**
 * 직접 고른 회차가 같은 육성의 다른 쪽과 겹치면 고른 것을 푼다. 화면에서 읽은 회차가 먼저고, 둘 다 고른 것이면 앞의 것이
 * 남는다. 그대로 두면 두 쪽이 한 회차로 섞인다(D272).
 */
function dropClashes(s: RerollReview): RerollReview {
  return s.map((g) => {
    const all = pagesWith(s, g);
    const clash = (p: RerollPage) =>
      p.round === null &&
      p.chosen !== null &&
      all.some(
        (x, i) =>
          x.page.index !== p.page.index &&
          roundOf(x) === p.chosen &&
          (x.round !== null || i < all.indexOf(p)),
      );
    return g.pages.some(clash)
      ? { ...g, pages: g.pages.map((p) => (clash(p) ? { ...p, chosen: null } : p)) }
      : g;
  });
}

/** 같은 육성에서 다른 쪽이 쓰지 않는 회차(회차를 모르는 쪽이 고를 수 있는 것) */
export function freeRounds(s: RerollReview, g: RerollGroup, p: RerollPage): number[] {
  const used = new Set(
    pagesWith(s, g).flatMap((x) => (x.page.index === p.page.index ? [] : [roundOf(x)])),
  );
  return Array.from({ length: p.page.count }, (_, i) => p.page.count - 1 - i).filter(
    (r) => !used.has(r),
  );
}

export const isPicked = (p: RerollPage): boolean =>
  roundOf(p) !== null && p.rows.length > 0 && (p.pick ?? isComplete(p));

/** 보낼 인자. 이름을 못 읽은 줄은 뺀다(받는 쪽이 덜 읽음으로 둔다) */
export function factorsOf(p: RerollPage): FactorEntryInput[] {
  return rowsOfPage(p).flatMap((r) => {
    const name = r.name?.trim();
    if (!name) return [];
    const color = r.color ? colorCategoryOf(r.color) : undefined;
    return [
      {
        name,
        stars: r.stars,
        position: { image: 0, column: 0, row: r.index },
        ...(color ? { colorCategory: color } : {}),
        ...(r.raw.length ? { raw: r.raw.slice(0, 3).join(' / ').slice(0, 400) } : {}),
      },
    ];
  });
}

/** 보낸 뒤 바뀌었는지 견주는 값 */
export const contentOf = (p: RerollPage): string =>
  JSON.stringify([roundOf(p), isComplete(p), rowsOfPage(p).map((r) => [r.index, r.name, r.stars])]);

/** 담을 묶음을 아직 묻는 중인지. 이어서로 골랐어도 앞 묶음을 정하지 않았으면 어디에 담을지 모른다(D274) */
export const isUndecided = (s: RerollReview, g: RerollGroup): boolean =>
  targetOf(s, g.id).join === 'ask';

/** 지금 보낼 쪽: 골랐고, 보낸 뒤로 바뀌었고, 묶음을 물어보는 중이 아니다 */
export const toSend = (s: RerollReview, g: RerollGroup): RerollPage[] =>
  isUndecided(s, g) ? [] : g.pages.filter((p) => isPicked(p) && p.sent !== contentOf(p));

/** 이 묶음을 담을 묶음: '앞 묶음과 같음'이면 앞으로 거슬러 간다 */
export function targetOf(s: RerollReview, id: string): RerollGroup {
  let i = s.findIndex((g) => g.id === id);
  while (i > 0 && s[i]!.join === 'same') i--;
  return s[i]!;
}

export const editRow = (
  s: RerollReview,
  group: string,
  key: string,
  index: number,
  edit: { name?: string; stars?: Stars },
): RerollReview =>
  mapPage(s, group, key, (p) => ({
    ...p,
    edits: { ...p.edits, [index]: { ...p.edits[index], ...edit } },
  }));

export const chooseRound = (s: RerollReview, group: string, key: string, round: number) =>
  mapPage(s, group, key, (p) => ({ ...p, chosen: round }));

export const pickPage = (s: RerollReview, group: string, key: string, on: boolean) =>
  mapPage(s, group, key, (p) => ({ ...p, pick: on }));

export const joinGroup = (s: RerollReview, id: string, join: 'new' | 'same'): RerollReview =>
  dropClashes(s.map((g) => (g.id === id ? { ...g, join } : g)));

/** 보낸 것을 적고, 다 쓴 줄 그림을 비운다. content는 보낼 때의 내용(보내는 사이 더 읽었으면 다시 보낼 수 있게) */
export const markSent = (
  s: RerollReview,
  group: string,
  key: string,
  content: string,
  complete: boolean,
) =>
  mapPage(s, group, key, (p) => ({
    ...p,
    rows: p.rows.map(({ thumb: _thumb, ...r }) => r),
    sent: content,
    sentComplete: complete,
  }));

/** 묶음 id를 적는다. null이면(비교 화면에서 지움) 이 묶음에 보냈던 쪽도 다시 보낼 수 있게 한다 */
export function setRerollId(s: RerollReview, target: string, rerollId: string | null) {
  return s.map((g) => {
    if (targetOf(s, g.id).id !== target) return g;
    return {
      ...g,
      ...(g.id === target ? { rerollId } : {}),
      ...(rerollId === null ? { pages: g.pages.map((p) => ({ ...p, sent: null })) } : {}),
    };
  });
}

export interface PickRound {
  round: number;
  factors: FactorEntryInput[];
  complete: boolean;
}

/**
 * 버블의 추천(FAC-11)에 견줄 회차: 지금 읽는 묶음과, 사용자가 이어서로 정한 앞 묶음의 것만. 다른 육성인지 아직 묻는
 * 묶음은 저 혼자 견준다. 비교 화면에 보낸 그대로인 회차는 저장된 것을 쓰므로(거기서 고쳤을 수 있다) 빼고 묶음 id만 준다.
 * 회차를 모르거나 사용자가 뺀 회차는 견주지 않는다.
 */
export function roundsForPick(
  s: RerollReview,
  id: string,
): { rounds: PickRound[]; rerollId: string | null } {
  const g = s.find((x) => x.id === id);
  if (!g) return { rounds: [], rerollId: null };
  const alone = isUndecided(s, g);
  const target = targetOf(s, id);
  const byRound = new Map<number, RerollPage>();
  for (const p of alone ? g.pages : pagesWith(s, g)) {
    const round = roundOf(p);
    if (round === null || p.pick === false || !p.rows.length) continue;
    const old = byRound.get(round);
    // 같은 회차를 다시 읽었으면 다 읽은 것, 같으면 나중 것
    if (!old || isComplete(p) || !isComplete(old)) byRound.set(round, p);
  }
  const rerollId = alone ? null : target.rerollId;
  return {
    rerollId,
    rounds: [...byRound]
      .filter(([, p]) => !rerollId || p.sent !== contentOf(p))
      .sort(([a], [b]) => a - b)
      .map(([round, p]) => ({ round, factors: factorsOf(p), complete: isComplete(p) })),
  };
}
