/**
 * 게임 화면 인식 공통 검토 패널(CAP-07)의 상태(순수 함수).
 *
 * - 인식 사건(RecognitionEvent)을 key로 모아 대상(말·서포트·인자)별 행을 만든다. 같은 key가 다시 오면 갱신.
 * - 선택: 사용자가 건드리지 않은 행은 "높은 일치도 자동 선택" 기준값으로 정한다. 건드린 행은 그대로 둔다.
 * - 사용자가 고친 값(다른 후보·돌파·인자 이름·별)은 이후 사건이 와도 덮어쓰지 않는다.
 * - 인자는 사람마다 묶는다. 본인만 저절로 고르고, 계승 근원과 누구 것인지 모르는 줄은 사용자가 담겠다고 한 것만 고른다.
 * - 같은 id를 가리키는 행이 여럿이면(대안을 바꿔서) 반영할 때 하나로 합친다.
 */
import type {
  CandidateAlternative,
  FactorColor,
  FactorOwner,
  RecognitionEvent,
  RgbaPixels,
} from '@uma/schema/capture';
import type { LimitBreak } from '@uma/schema';
import type { FactorEntryInput } from '@uma/schema/factors';

export type LiveTarget = 'cards' | 'supports' | 'factors';

export interface OwnRow {
  key: string;
  target: 'cards' | 'supports';
  alternatives: CandidateAlternative[];
  /** 사용자가 고른 후보(없으면 대표) */
  chosen?: string;
  /** 인식한 돌파(서포트) */
  limitBreakRead?: LimitBreak;
  /** 사용자가 고친 돌파 */
  limitBreakEdit?: LimitBreak;
  thumb?: RgbaPixels;
  seen: number;
  /** 사용자가 정한 선택(없으면 자동 기준) */
  pick?: boolean;
  at: number;
}

export interface FactorRow {
  key: string;
  name: string | null;
  stars: 1 | 2 | 3 | null;
  color: FactorColor | null;
  conflict: boolean;
  votes: { name: number; stars: number; total: number };
  raw: string[];
  thumb?: RgbaPixels;
  /** 누구의 몇 번째 줄인지(없으면 모두 한 사람으로 본다) */
  owner?: FactorOwner;
  /** 사용자가 고친 값 */
  edit?: { name?: string; stars?: 1 | 2 | 3 };
  pick?: boolean;
  /** 사용자가 이 줄을 직접 고르거나 고친 때의 이름과 별. 지금 값과 같으면 확인한 줄이다 */
  checked?: { name: string | null; stars: 1 | 2 | 3 | null };
  at: number;
}

export interface LiveReview {
  own: Map<string, OwnRow>;
  factors: Map<string, FactorRow>;
  /** 자동 선택 기준(일치도 0~1) */
  threshold: number;
  /** 사용자가 담거나 뺀 사람(FactorOwner.id). 모르는 줄을 담으면 본인의 것으로 본다. 본인은 늘 담는다 */
  people: ReadonlyMap<string, boolean>;
  /** 반영한 인자의 줄과 칸 → 반영한 줄의 key. 같은 것이 다시 오면 받지 않는다: 새 개체로 또 등록된다 */
  applied: ReadonlyMap<string, string>;
}

const DEFAULT_THRESHOLD = 0.5;

export const emptyLive = (threshold = DEFAULT_THRESHOLD): LiveReview => ({
  own: new Map(),
  factors: new Map(),
  threshold,
  people: new Map(),
  applied: new Map(),
});

export const ownId = (r: OwnRow): string => r.chosen ?? r.alternatives[0]?.id ?? '';
export const ownScore = (r: OwnRow): number =>
  r.alternatives.find((a) => a.id === ownId(r))?.score ?? 0;
export const ownLimitBreak = (r: OwnRow): LimitBreak =>
  r.limitBreakEdit !== undefined ? r.limitBreakEdit : (r.limitBreakRead ?? null);

/** 이름 칸에 보일 글자. 쓰는 동안은 띄어쓰기와 빈 칸도 그대로 둔다(D275) */
export const typedName = (r: FactorRow): string => r.edit?.name ?? r.name ?? '';
/** 판정하고 보낼 이름. 비었으면 null */
export const factorName = (r: FactorRow): string | null => typedName(r).trim() || null;
export const factorStars = (r: FactorRow): 1 | 2 | 3 | null => r.edit?.stars ?? r.stars;
/** 고쳐서 확정했거나, 충돌 없이 이름·별이 정해졌으면 믿을 만함 */
export const factorConfident = (r: FactorRow): boolean =>
  !!factorName(r) && !!factorStars(r) && (!!r.edit || (!r.conflict && r.votes.name >= 2));

/**
 * 사용자가 보고 맞다고 한 줄인지: 이 줄을 직접 고르거나 고쳤고, 그 뒤 읽은 값이 바뀌지 않았다.
 * 저절로 골라진 줄과, 전체 선택·[따로 담기]·[본인 것]으로 한꺼번에 고른 줄은 아니다.
 */
export const factorChecked = (r: FactorRow): boolean =>
  !!r.checked && r.checked.name === factorName(r) && r.checked.stars === factorStars(r);

/** 직접 고르거나 고친 줄에 지금 값을 적는다 */
const check = (r: FactorRow): FactorRow => ({
  ...r,
  pick: true,
  checked: { name: factorName(r), stars: factorStars(r) },
});
/** 고른 표시만 바꾼다. 끄면 확인도 거둔다 */
const setPick = ({ checked, ...r }: FactorRow, on: boolean): FactorRow => ({
  ...r,
  pick: on,
  ...(on && checked && { checked }),
});

export function isPicked(s: LiveReview, r: OwnRow | FactorRow): boolean {
  // 접혀 보이지 않는 줄은 전에 골랐어도 보내지 않는다(고른 뒤에 계승 근원의 줄로 밝혀진 것)
  if (!('target' in r) && r.owner && !isShown(s, r.owner)) return false;
  if (r.pick !== undefined) return r.pick;
  if ('target' in r) return ownScore(r) >= s.threshold;
  return isIncluded(s, r.owner) && factorConfident(r);
}

/** 이 사람의 줄을 담는지 */
export const isIncluded = (s: LiveReview, owner: FactorOwner | undefined): boolean =>
  !owner || owner.role === 'self' || s.people.get(owner.id) === true;

/** 줄을 펴 보이는지. 모르는 줄은 답할 때까지 보인다: 줄을 보고 정한다 */
export const isShown = (s: LiveReview, owner: FactorOwner | undefined): boolean =>
  isIncluded(s, owner) || (owner!.role === 'unknown' && !s.people.has(owner!.id));

/** 계승 근원이나 모르는 줄을 담거나 뺀다. 따로 고르고 뺀 줄은 처음으로 돌린다 */
export function includePerson(s: LiveReview, id: string, on: boolean): LiveReview {
  const factors = new Map(
    [...s.factors].map(([k, r]) => {
      if (r.owner?.id !== id) return [k, r];
      const { pick: _, checked, ...rest } = r;
      return [k, r.edit && checked ? { ...rest, checked } : rest];
    }),
  );
  return { ...s, factors, people: new Map(s.people).set(id, on) };
}

/** 누구의 몇 번째 칸인지 */
const cellOf = (o: FactorOwner): string => `${o.id}/${o.row}/${o.column}`;

/** 줄과 그 칸. 모르는 줄의 칸은 위로 더 보면 번호가 밀려 쓰지 않는다 */
const marksOf = (r: Pick<FactorRow, 'key' | 'owner'>): string[] => [
  r.key,
  ...(r.owner && r.owner.role !== 'unknown' ? [cellOf(r.owner)] : []),
];

/**
 * 반영한 줄이 다시 왔다. 모르던 줄이 누구의 몇 번째 칸인지 그사이 밝혀졌으면 그 칸도 반영한 것으로 적고,
 * 같은 칸을 새로 읽어 둔 줄은 뺀다(사용자가 고치거나 고른 줄은 남긴다)
 */
function markApplied(s: LiveReview, marks: string[], key: string): LiveReview {
  if (marks.every((x) => s.applied.has(x))) return s;
  const again = (r: FactorRow) =>
    !r.edit && r.pick === undefined && marksOf(r).some((x) => marks.includes(x));
  return {
    ...s,
    applied: new Map([...s.applied, ...marks.map((x) => [x, s.applied.get(x) ?? key] as const)]),
    factors: new Map([...s.factors].filter(([, r]) => !again(r))),
  };
}

/**
 * 이름을 못 읽은 줄이 반영한 칸에 왔다. 받지 않되 반영한 줄로 적지도 않는다: 뒤에 이름이 읽히며 다른 사람의 줄로 밝혀지면
 * 그때 받아야 한다(D494)
 */
function dropUnread(s: LiveReview, key: string): LiveReview {
  const row = s.factors.get(key);
  if (!row || row.edit || row.pick !== undefined) return s;
  const factors = new Map(s.factors);
  factors.delete(key);
  return { ...s, factors };
}

export function applyEvent(s: LiveReview, e: RecognitionEvent): LiveReview {
  if (e.type === 'candidate') {
    const own = new Map(s.own);
    const prev = own.get(e.key);
    const row: OwnRow = {
      ...(prev ?? {}),
      key: e.key,
      target: e.target,
      alternatives: e.alternatives,
      seen: e.seen,
      at: prev?.at ?? e.at,
      ...(e.thumb ? { thumb: e.thumb } : prev?.thumb ? { thumb: prev.thumb } : {}),
      ...(e.target === 'supports' ? { limitBreakRead: e.limitBreak ?? null } : {}),
    };
    // 고른 후보가 대안에서 사라지면 대표로 돌아간다
    if (row.chosen && !row.alternatives.some((a) => a.id === row.chosen)) delete row.chosen;
    own.set(e.key, row);
    return { ...s, own };
  }
  if (e.type === 'factor') {
    const done = marksOf(e).find((x) => s.applied.has(x));
    if (done && !e.name && !s.applied.has(e.key)) return dropUnread(s, e.key);
    if (done) return markApplied(s, marksOf(e), s.applied.get(done)!);
    const factors = new Map(s.factors);
    const prev = factors.get(e.key);
    factors.set(e.key, {
      ...(prev ?? {}),
      key: e.key,
      name: e.name,
      stars: e.stars,
      color: e.color,
      conflict: e.conflict,
      votes: e.votes,
      raw: e.raw,
      at: prev?.at ?? e.at,
      ...(e.owner ? { owner: e.owner } : {}),
      ...(e.thumb ? { thumb: e.thumb } : prev?.thumb ? { thumb: prev.thumb } : {}),
    });
    return { ...s, factors };
  }
  return s;
}

const patchOwn = (s: LiveReview, key: string, patch: Partial<OwnRow>): LiveReview => {
  const row = s.own.get(key);
  if (!row) return s;
  const own = new Map(s.own);
  own.set(key, { ...row, ...patch });
  return { ...s, own };
};
const patchFactor = (
  s: LiveReview,
  key: string,
  patch: (r: FactorRow) => FactorRow,
): LiveReview => {
  const row = s.factors.get(key);
  if (!row) return s;
  const factors = new Map(s.factors);
  factors.set(key, patch(row));
  return { ...s, factors };
};

export function togglePick(s: LiveReview, key: string, on: boolean): LiveReview {
  return s.own.has(key)
    ? patchOwn(s, key, { pick: on })
    : patchFactor(s, key, (r) => (on ? check(r) : setPick(r, false)));
}
export const chooseCandidate = (s: LiveReview, key: string, id: string): LiveReview =>
  patchOwn(s, key, { chosen: id, pick: true });
export const editLimitBreak = (s: LiveReview, key: string, lb: LimitBreak): LiveReview =>
  patchOwn(s, key, { limitBreakEdit: lb });
export function editFactor(
  s: LiveReview,
  key: string,
  edit: { name?: string; stars?: 1 | 2 | 3 },
): LiveReview {
  return patchFactor(s, key, (r) => check({ ...r, edit: { ...r.edit, ...edit } }));
}
export const setThreshold = (s: LiveReview, t: number): LiveReview => ({
  ...s,
  threshold: Math.min(1, Math.max(0, t)),
});
/** 대상 하나의 선택을 모두 켜거나 끈다. 담지 않은 사람의 인자는 켜지 않는다 */
export function pickAll(s: LiveReview, target: LiveTarget, on: boolean): LiveReview {
  if (target === 'factors') {
    const factors = new Map(s.factors);
    for (const g of factorGroups(s))
      for (const r of g.rows) if (!on || isIncluded(s, r.owner)) factors.set(r.key, setPick(r, on));
    return { ...s, factors };
  }
  const own = new Map(
    [...s.own].map(([k, r]) => [k, r.target === target ? { ...r, pick: on } : r]),
  );
  return { ...s, own };
}

/** 화면 순서(처음 본 순서) */
export function rowsOf(s: LiveReview, target: 'cards' | 'supports'): OwnRow[] {
  return [...s.own.values()].filter((r) => r.target === target).sort((a, b) => a.at - b.at);
}
export const factorRows = (s: LiveReview): FactorRow[] =>
  [...s.factors.values()].sort((a, b) => a.at - b.at);

/** 한 사람의 인자 */
export interface FactorGroup {
  /** 사람을 나누지 못하는 화면에서 읽었으면 '' */
  id: string;
  role: FactorOwner['role'];
  cardId: string | null;
  /** cardId를 모를 때, 비슷해 보이는 카드(`FactorOwner.guessId`) */
  guessId?: string;
  /** 게임 화면의 줄 순서 */
  rows: FactorRow[];
  /** rows와 같은 칸을 다시 읽은 줄(스크롤이 끊겼다 이어짐). 보이지 않고, 반영하면 함께 지운다 */
  repeats: FactorRow[];
}

const ROLES: FactorOwner['role'][] = ['self', 'ancestor', 'unknown'];
/** 같은 칸을 두 번 읽었을 때 쓸 줄: 사용자가 고친 것, 고르거나 뺀 것, 믿을 만한 것, 표가 많은 것 */
const weight = (r: FactorRow) =>
  (r.edit ? 10_000 : 0) +
  (r.pick !== undefined ? 1000 : 0) +
  (factorConfident(r) ? 100 : 0) +
  r.votes.name;

/** 인자를 사람마다 묶는다: 본인, 계승 근원, 모르는 줄 순서 */
export function factorGroups(s: LiveReview): FactorGroup[] {
  const groups = new Map<string, FactorGroup>();
  for (const r of factorRows(s)) {
    const { id = '', role = 'self', cardId = null } = r.owner ?? {};
    const g = groups.get(id) ?? { id, role, cardId, rows: [], repeats: [] };
    groups.set(id, g);
    g.cardId ??= cardId;
    if (r.owner?.guessId) g.guessId ??= r.owner.guessId;
    const same = g.rows.findIndex(
      (x) => r.owner && x.owner?.row === r.owner.row && x.owner.column === r.owner.column,
    );
    if (same < 0) g.rows.push(r);
    else if (weight(r) > weight(g.rows[same]!)) g.repeats.push(...g.rows.splice(same, 1, r));
    else g.repeats.push(r);
  }
  const place = (r: FactorRow) => (r.owner ? r.owner.row * 2 + r.owner.column : 0);
  for (const g of groups.values()) g.rows.sort((a, b) => place(a) - place(b));
  return [...groups.values()].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
}

/**
 * 화면 인식이 모은 인자(임시 보관 store와 같은 모양, 색은 캡처 분류 blue·red·green·white, 일치도 0~1).
 * 인자 평가로 보낼 때는 `toFactorEntryInput`으로 공유 타입(`@uma/schema/factors`의 FactorEntryInput)으로 바꾼다.
 */
export interface FactorEntryOut {
  name: string;
  stars: 1 | 2 | 3;
  /** 버튼 색 분류 후보(청·적·녹·흰) */
  colorCategory?: FactorColor;
  /** 인식 원문(최다 순, ' / '로 연결) */
  raw?: string;
  /** 이름 표 비율(0~1). 사용자가 고쳤으면 1 */
  confidence?: number;
  /** 사용자가 보고 맞다고 한 줄(`factorChecked`). 임시 보관에는 남기지 않는다 */
  confirmed?: true;
}

/** 캡처 색 → 인자 분류 후보(흰색은 분류 후보가 아니라 뺀다) */
const COLOR_TO_FACTOR: Partial<
  Record<FactorColor, NonNullable<FactorEntryInput['colorCategory']>>
> = {
  blue: 'stat',
  red: 'aptitude',
  green: 'unique',
};

export const colorCategoryOf = (c: FactorColor) => COLOR_TO_FACTOR[c];

/** `factors.addIndividual` 입력으로 바꾼다(일치도 0~1 → 0~100) */
export function toFactorEntryInput(f: FactorEntryOut): FactorEntryInput {
  const color = f.colorCategory ? colorCategoryOf(f.colorCategory) : undefined;
  return {
    name: f.name,
    stars: f.stars,
    ...(color ? { colorCategory: color } : {}),
    ...(f.raw ? { raw: f.raw } : {}),
    ...(f.confidence != null
      ? { confidence: Math.round(Math.min(1, Math.max(0, f.confidence)) * 100) }
      : {}),
    ...(f.confirmed && { confirmed: true }),
  };
}

export interface LivePayload {
  cards: string[];
  supports: { id: string; limitBreak: LimitBreak }[];
  /** 사람마다 따로 등록할 인자 */
  individuals: FactorIndividual[];
  /** 대상별로 이 반영에 들어간 행 key(반영 뒤 이 행만 지운다) */
  keys: Record<'cards' | 'supports', string[]>;
}

export interface FactorIndividual {
  /** 본인 것(본인 것이라고 한 모르는 줄 포함). 계승 근원이면 false */
  own: boolean;
  /** 누구인지(FactorOwner.id). 사람을 나누지 못했으면 null: 앞에 저장한 것과 합치지 않는다 */
  person: string | null;
  /** 등록할 때 적는 카드. 확실히 알 때만 */
  cardId: string | null;
  /** cardId를 모를 때, 비슷해 보이는 카드. 이름을 보일 때만 쓰고 등록하지 않는다 */
  guessId?: string;
  factors: FactorEntryOut[];
  keys: string[];
}

/** 저장 형식 상한(live-store)과 맞춘다 */
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n) : t);

/** 반영할 값: 선택한 행만, id 중복은 합친다(돌파는 큰 값, 모르면 아는 값) */
export function payloadOf(s: LiveReview): LivePayload {
  const cards = new Set<string>();
  const supports = new Map<string, LimitBreak>();
  const keys: LivePayload['keys'] = { cards: [], supports: [] };
  for (const r of s.own.values()) {
    if (!isPicked(s, r)) continue;
    const id = ownId(r);
    if (!id) continue;
    keys[r.target].push(r.key);
    if (r.target === 'cards') cards.add(id);
    else {
      const lb = ownLimitBreak(r);
      const prev = supports.get(id);
      supports.set(
        id,
        prev === undefined || prev === null
          ? lb
          : lb === null
            ? prev
            : (Math.max(prev, lb) as LimitBreak),
      );
    }
  }
  return {
    cards: [...cards],
    supports: [...supports].map(([id, limitBreak]) => ({ id, limitBreak })),
    individuals: individualsOf(s),
    keys,
  };
}

/** 등록할 개체들. 본인 것이라고 한 모르는 줄은 그때 열려 있던 본인의 것이다. 어느 본인인지 모르면 따로 등록한다 */
function individualsOf(s: LiveReview): FactorIndividual[] {
  const out = new Map<string, FactorIndividual>();
  for (const g of factorGroups(s)) {
    const self = g.role === 'unknown' ? g.rows[0]!.owner?.self : undefined;
    const person = self ?? g.id;
    const to = out.get(person) ?? {
      own: g.role !== 'ancestor',
      person: person || null,
      cardId: g.cardId,
      ...(g.guessId && { guessId: g.guessId }),
      factors: [],
      keys: [],
    };
    out.set(person, to);
    addFactors(s, g, to);
  }
  return [...out.values()].filter((x) => x.factors.length);
}

function addFactors(s: LiveReview, g: FactorGroup, to: FactorIndividual): void {
  // 자리를 모르고 읽은 같은 인자는 합친다(같은 이름·별)
  const seen = new Map(to.factors.map((f) => [`${f.name}|${f.stars}`, f]));
  const before = to.keys.length;
  for (const r of g.rows) {
    if (!isPicked(s, r)) continue;
    const name = factorName(r);
    const stars = factorStars(r);
    if (!name || !stars) continue;
    to.keys.push(r.key);
    const k = `${name}|${stars}`;
    const same = seen.get(k);
    if (same) {
      if (factorChecked(r)) same.confirmed = true;
      continue;
    }
    const raw = clip(r.raw.slice(0, 3).join(' / '), 200);
    const out: FactorEntryOut = {
      name: clip(name, 80),
      stars,
      ...(r.color ? { colorCategory: r.color } : {}),
      ...(raw ? { raw } : {}),
      confidence: r.edit?.name ? 1 : r.votes.total ? r.votes.name / r.votes.total : 0,
      ...(factorChecked(r) && { confirmed: true }),
    };
    seen.set(k, out);
    to.factors.push(out);
  }
  if (to.keys.length > before) to.keys.push(...g.repeats.map((r) => r.key));
}

/** 앞에 저장한 인자에 새로 읽은 것을 더한다(같은 이름·별은 하나로) */
export function joinFactors(
  before: readonly FactorEntryOut[],
  more: readonly FactorEntryOut[],
): FactorEntryOut[] {
  const out = new Map<string, FactorEntryOut>();
  for (const f of [...before, ...more]) {
    const k = `${f.name}|${f.stars}`;
    const same = out.get(k);
    out.set(k, same ? { ...same, ...(f.confirmed && { confirmed: true }) } : f);
  }
  return [...out.values()];
}

export interface OwnFactors {
  /** 저장하면 들어갈 본인 개체들(처음 본 순서). 저장할 것이 없으면 읽은 본인들. 카드를 모르면 null */
  people: Pick<FactorIndividual, 'person' | 'cardId' | 'guessId'>[];
  /** 지금 저장하면 보낼 인자 수 */
  ready: number;
  /** 본인 것이거나 누구 것인지 모르는 줄 가운데, 읽은 값이 확실하지 않아 저장에 들어가지 않는 줄. 사용자가 뺀 줄은 세지 않는다 */
  check: number;
}

const whoOf = (
  person: string | null,
  { cardId, guessId }: Pick<FactorIndividual, 'cardId' | 'guessId'>,
) => ({ person, cardId, ...(guessId && { guessId }) });

/** 누구의 것인지도 이름도 모르는 줄: 패널에 이름이 가려 별만 보였다. 통째로 가린 줄처럼 세지 않는다(D494) */
const isBlank = (r: FactorRow): boolean => r.owner?.role === 'unknown' && !factorName(r);

/** 본인 인자를 저장하면 어떻게 되는지. 읽은 본인 인자가 없으면 null */
export function ownFactors(s: LiveReview): OwnFactors | null {
  const mine = individualsOf(s).filter((x) => x.own);
  const sent = new Set(mine.flatMap((x) => x.keys));
  const groups = factorGroups(s).filter(
    (g) => g.role !== 'ancestor' && isShown(s, g.rows[0]!.owner) && !g.rows.every(isBlank),
  );
  if (!groups.length) return null;
  return {
    people: mine.length
      ? mine.map((x) => whoOf(x.person, x))
      : groups.filter((g) => g.role === 'self').map((g) => whoOf(g.id, g)),
    ready: mine.reduce((n, x) => n + x.factors.length, 0),
    check: groups
      .flatMap((g) => g.rows)
      .filter((r) => !sent.has(r.key) && r.pick !== false && !isBlank(r)).length,
  };
}

/** 보낼 인자 수 */
export const factorCount = (p: LivePayload): number =>
  p.individuals.reduce((n, x) => n + x.factors.length, 0);

export interface LiveSummary {
  cards: number;
  supports: number;
  /** 돌파를 아는 서포트 수 */
  limitBreaks: number;
  factors: number;
}

export function summaryOf(s: LiveReview): LiveSummary {
  const p = payloadOf(s);
  return {
    cards: p.cards.length,
    supports: p.supports.length,
    limitBreaks: p.supports.filter((x) => x.limitBreak !== null).length,
    factors: factorCount(p),
  };
}

/** 등록할 인자를 가르는 값(같은 이름·별은 하나로 보낸다) */
const entryKey = (f: { name: string | null; stars: number | null }) =>
  `${clip(f.name ?? '', 80)}|${f.stars}`;
const rowKey = (r: FactorRow) => entryKey({ name: factorName(r), stars: factorStars(r) });

/** 보낸 뒤 이름이나 별이 바뀐 인자 줄(D452). 같은 칸을 다시 읽어 함께 지우는 줄은 보낸 값이 없어 보지 않는다 */
function changedSince(s: LiveReview, sent: LiveReview, keys: readonly string[]): FactorRow[] {
  const repeats = new Set(factorGroups(sent).flatMap((g) => g.repeats.map((r) => r.key)));
  return keys.flatMap((k) => {
    const [was, now] = [sent.factors.get(k), s.factors.get(k)];
    return was && now && !repeats.has(k) && rowKey(was) !== rowKey(now) ? [was] : [];
  });
}

/**
 * 등록한 인자에서, 그사이 바뀌어 목록에 남은 줄의 보낸 값을 뺀다. 남은 줄을 다시 저장하면 옛 값 대신 고친 값이 들어간다.
 * `before`는 앞에 저장한 인자, sent는 보낼 때의 상태
 */
export function withoutChanged(
  factors: readonly FactorEntryOut[],
  before: readonly FactorEntryOut[],
  s: LiveReview,
  sent: LiveReview,
  keys: readonly string[],
): FactorEntryOut[] {
  const changed = changedSince(s, sent, keys);
  const old = new Set(changed.map(rowKey));
  for (const f of before) old.delete(entryKey(f));
  // 같은 값을 보낸 다른 줄이 있으면 남긴다
  for (const k of keys) {
    const r = sent.factors.get(k);
    if (r && !changed.includes(r)) old.delete(rowKey(r));
  }
  return factors.filter((f) => !old.has(entryKey(f)));
}

/**
 * 반영한 행만 목록에서 뺀다. 같은 화면을 계속 인식하면 보유 행은 다시 들어오고, 인자는 다시 받지 않는다.
 * 반영 중에 새로 들어온 행, 보낸 값(후보·돌파, 인자 이름·별)이 바뀐 행, 이름이 없어 보내지 않은 행은 남긴다.
 * keys는 반영할 때 payloadOf가 돌려준 것, sent는 그때의 상태.
 * 같은 칸이라 함께 지우는 줄 가운데 이름을 못 읽은 줄은 지우기만 하고 반영한 줄로 적지 않는다. 뒤에 다른 사람의 줄로
 * 밝혀지면 받아야 한다. 기다리는 사이 밝혀졌으면 지우지도 않는다(D494)
 */
export function clearApplied(
  s: LiveReview,
  keys: readonly string[],
  sent: LiveReview = s,
): LiveReview {
  // 남긴 줄과 같은 칸의 줄도 남긴다: 그 칸을 반영한 것으로 적으면 남긴 줄이 다음 사건에 지워진다
  const kept = new Set(changedSince(s, sent, keys).flatMap(marksOf));
  const unread = new Map(
    keys.flatMap((k) => {
      const was = sent.factors.get(k);
      return was?.owner && !factorName(was) ? [[k, cellOf(was.owner)] as const] : [];
    }),
  );
  const done = new Set(
    keys.filter((k) => {
      const r = s.factors.get(k);
      if (!r) return true;
      const cell = unread.get(k);
      if (cell && (!r.owner || cellOf(r.owner) !== cell)) return false;
      return !marksOf(r).some((x) => kept.has(x));
    }),
  );
  const sameOwn = (k: string, r: OwnRow) => {
    const was = sent.own.get(k);
    return !was || (ownId(was) === ownId(r) && ownLimitBreak(was) === ownLimitBreak(r));
  };
  const own = new Map([...s.own].filter(([k, r]) => !(done.has(k) && sameOwn(k, r))));
  const factors = new Map([...s.factors].filter(([k]) => !done.has(k)));
  const applied = new Map(s.applied);
  for (const k of done) {
    const r = s.factors.get(k);
    if (r && !unread.has(k)) marksOf(r).forEach((x) => applied.set(x, k));
  }
  return { ...s, own, factors, applied };
}

/** 반영한 줄을 되살린다(되돌리기). 그 줄과 칸을 다시 받는다 */
export function restoreApplied(s: LiveReview, rows: readonly FactorRow[]): LiveReview {
  const keys = new Set(rows.map((r) => r.key));
  return {
    ...s,
    factors: new Map([...rows.map((r) => [r.key, r] as const), ...s.factors]),
    applied: new Map([...s.applied].filter(([, k]) => !keys.has(k))),
  };
}

export interface OwnershipLike {
  cards: ReadonlySet<string>;
  /** 보유 SSR → 돌파(null 미입력) */
  ssr: ReadonlyMap<string, LimitBreak>;
}

export interface ChangeSummary {
  /** 새로 보유에 들어갈 카드·서포트 수 */
  added: number;
  /** 이미 보유한 서포트 중 돌파가 바뀔 수(collection.applyOwnership 병합 규칙: 큰 값·미입력이면 채움) */
  limitBreaks: number;
  factors: number;
}

/** 반영 전 변경 요약(CAP-07): "보유 +12, 돌파 변경 3, 인자 28종" */
export function changeSummary(p: LivePayload, owned: OwnershipLike): ChangeSummary {
  let added = p.cards.filter((id) => !owned.cards.has(id)).length;
  let limitBreaks = 0;
  for (const { id, limitBreak } of p.supports) {
    if (!owned.ssr.has(id)) {
      added++;
      continue;
    }
    const cur = owned.ssr.get(id) ?? null;
    if (limitBreak !== null && (cur === null || limitBreak > cur)) limitBreaks++;
  }
  return { added, limitBreaks, factors: factorCount(p) };
}

/** 보유에 없던 행(CAP-03): 지금 고른(없으면 대표) 후보가 보유에 없다. 선택 여부와 관계없다 */
export function isNewRow(r: OwnRow, owned: OwnershipLike): boolean {
  const id = ownId(r);
  if (!id) return false;
  return r.target === 'cards' ? !owned.cards.has(id) : !owned.ssr.has(id);
}

export interface NewSummary {
  /** 보유에 없던 종류 수(같은 id는 한 번) */
  kinds: number;
  /** 그중 선택해서 반영될 종류 수 */
  picked: number;
  /** 그중 지금 목록에서 숨은(미출시) 종류 수. 보유로 반영하면 항상 보인다(DOM-08, listedCards 기준) */
  hidden: number;
}

/**
 * "보유에 없던 N종" 요약(CAP-03). hidden(id)은 보유가 아닐 때 목록에서 숨는지(isVisible의 반대)를 알려 준다.
 * 숨은 항목도 보유로 반영하면 listedCards·listedSupports가 항상 보여 준다.
 */
export function newSummary(
  s: LiveReview,
  target: 'cards' | 'supports',
  owned: OwnershipLike,
  hidden: (id: string) => boolean = () => false,
): NewSummary {
  const kinds = new Set<string>();
  const picked = new Set<string>();
  for (const r of rowsOf(s, target)) {
    if (!isNewRow(r, owned)) continue;
    const id = ownId(r);
    kinds.add(id);
    if (isPicked(s, r)) picked.add(id);
  }
  return {
    kinds: kinds.size,
    picked: picked.size,
    hidden: [...kinds].filter((id) => hidden(id)).length,
  };
}
