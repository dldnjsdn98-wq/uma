/**
 * 개체 저장·삭제·사진 참조·intent·백업. 화면과 무관한 부분이라 저장소·media를 주입받는다(테스트 가능).
 * 사진 수명: 개체가 쓰는 사진은 `factors:<개체 id>`, 임시 입력은 `factors:draft`로 retain하고,
 * 개체에서 빠지거나 개체를 지우면 release한다(현행의 "삭제해도 사진 키가 남음" 수정).
 */
import { z } from 'zod';
import { createId, createLogger } from '@uma/core';
import type { BackupPayload, BackupSlice, IntentPayload, IntentResult, MediaId } from '@uma/schema';
import {
  FACTOR_LIMITS,
  FactorColor,
  FactorEntryInput,
  FactorIndividual,
  FactorReroll,
  type FactorEntry,
  type FactorRaising,
} from '@uma/schema/factors';
import type { KeyedStore, MediaStore, SingleStore } from '@uma/storage';
import {
  isValidStars,
  normalizeFactorName,
  suggestFactorName,
  type FactorCatalog,
} from '@uma/domain/factors';
import {
  clearRaising,
  fillCardIds,
  inIndividualOrder,
  listRaisings,
  parseRaisings,
  restoreRaisings,
  type RaisingRecord,
} from './raising.ts';
import { withInheritOnly } from './editor.ts';
import { isIndividualInUse, isOpen, reloadOpen } from './in-use.ts';
import { draftMarkKey, putMark, readDraft, readIndividual } from './inherit-only.ts';
import { inOrder, restoreRerolls } from './reroll/queue.ts';
import {
  DRAFT_ID,
  EDIT_OWNER,
  OWNER_PREFIX,
  factorFilters,
  factorPrefs,
  filtersStore,
  ownerOf,
  type FactorFilters,
  type FactorPrefs,
  type InheritOnlyMark,
} from './store.ts';

const log = createLogger('factors');

export interface FactorDeps {
  individuals: KeyedStore<FactorIndividual>;
  prefs: SingleStore<FactorPrefs>;
  filters: SingleStore<FactorFilters>;
  draft: SingleStore<{ individual: FactorIndividual | null; receiptsFor?: string }>;
  /** 재획득 묶음(FAC-11, 저장은 reroll/actions.ts) */
  rerolls: KeyedStore<FactorReroll>;
  /** 키운 정보(FAC-12, 저장은 raising.ts) */
  raisings: KeyedStore<FactorRaising>;
  /** 계승 전용 표시(B12, 읽고 쓰기는 inherit-only.ts) */
  marks: KeyedStore<InheritOnlyMark>;
  media: MediaStore;
  now?: () => Date;
}

const nowIso = (deps: Pick<FactorDeps, 'now'>) => (deps.now ?? (() => new Date()))().toISOString();

/** 자르지 않음 */
export const DEFAULT_CROP = { top: 0, bottom: 0, left: 0, right: 0 };

export function newIndividual(
  deps: Pick<FactorDeps, 'now'>,
  init: Partial<FactorIndividual> = {},
): FactorIndividual {
  const at = nowIso(deps);
  return {
    id: createId('f'),
    name: '새 개체',
    complete: false,
    factors: [],
    images: [],
    composite: null,
    imageSettings: { crop: { ...DEFAULT_CROP }, columns: 2 },
    source: 'manual',
    cardId: null,
    memo: '',
    createdAt: at,
    updatedAt: at,
    ...init,
  };
}

/** 개체가 참조하는 사진 id */
const mediaIdsOf = (ind: Pick<FactorIndividual, 'images' | 'composite'> | null | undefined) =>
  ind ? [...ind.images, ...(ind.composite ? [ind.composite.mediaId] : [])] : [];

/** owner의 참조를 prev → next로 바꾼다(새 것 retain 먼저, 빠진 것 release) */
async function swapRefs(
  media: MediaStore,
  owner: string,
  prev: readonly MediaId[],
  next: readonly MediaId[],
) {
  const keep = new Set(next);
  for (const id of new Set(next)) await media.retain(id, owner);
  for (const id of new Set(prev)) if (!keep.has(id)) await media.release(id, owner);
}

/**
 * 사진은 잡았지만 레코드는 아직 쓰지 않았을 수 있는 소유자와 하는 일의 수. 시작 정리(`reconcileFactors`)가 고아로 보고
 * 지우지 않게 표시한다(보관함의 D297과 같은 방식). 잠그지 않으므로 다른 작업이 기다리지 않는다.
 */
const holding = new Map<string, number>();

export async function whileHolding<T>(owner: string, task: () => Promise<T>): Promise<T> {
  holding.set(owner, (holding.get(owner) ?? 0) + 1);
  try {
    return await task();
  } finally {
    const left = holding.get(owner)! - 1;
    if (left) holding.set(owner, left);
    else holding.delete(owner);
  }
}

const sameContent = (a: FactorIndividual, b: FactorIndividual) =>
  JSON.stringify(FactorIndividual.parse(a)) === JSON.stringify(FactorIndividual.parse(b));

/**
 * 저장(검증 → 사진 참조 → 레코드). 같은 id면 덮어쓴다. 육성 카드가 비었는데 키운 정보로 육성마를 알면 채운다(D347):
 * 편집하는 사이 연결된 카드를 화면의 옛 값이 지우지 않게. `added`면 다른 기능이 방금 등록한 것으로 적고, 아니면
 * 사용자가 저장한 것이라 되돌리기 대상에서 뺀다. `keepMark`면 `ind`의 계승 전용을 쓰지 않고 저장된 표시를 둔다:
 * 사용자가 누르지 않았는데 그 사이 다른 탭에서 바꾼 표시를 화면의 옛 값으로 덮지 않게.
 */
export function saveIndividual(
  deps: FactorDeps,
  ind: FactorIndividual,
  { added = false, keepMark = false } = {},
): Promise<FactorIndividual> {
  return inIndividualOrder(async () => {
    justAdded.delete(ind.id);
    const cardId = ind.cardId ?? (await deps.raisings.get(ind.id))?.trainee ?? null;
    const prev = await deps.individuals.get(ind.id);
    const parsed = FactorIndividual.parse({ ...ind, cardId, updatedAt: nowIso(deps) });
    if (!prev && (await deps.individuals.list()).length >= FACTOR_LIMITS.individuals)
      throw new Error(`개체는 최대 ${FACTOR_LIMITS.individuals}개입니다`);
    return whileHolding(ownerOf(parsed.id), async () => {
      await swapRefs(deps.media, ownerOf(parsed.id), mediaIdsOf(prev), mediaIdsOf(parsed));
      const marked = !!(await deps.marks.get(parsed.id))?.on;
      const next = withInheritOnly(parsed, keepMark ? marked : !!parsed.inheritOnly);
      await deps.individuals.put(next.id, next);
      if (!!next.inheritOnly !== marked) await putMark(deps, next.id, !marked);
      if (added) justAdded.set(next.id, versionOf(next));
      return next;
    });
  });
}

/**
 * 개체 레코드는 쓰지 않고 저장한다(B12): 인자와 고친 날이 그대로다(고친 날은 목록과 가계도 후보의 순서를 가린다).
 * `on`을 주면 계승 전용 표시를 바꾸고, 없으면 지금 표시를 둔다. 어느 쪽이든 사용자가 손댄 개체로 남아 되돌리기가 지우지
 * 않는다(표시를 적어 두면 다른 탭도 안다). 저장된 개체를 돌려주고, 이미 지운 개체면 되살리지 않고 null
 */
export function saveMarkOnly(
  deps: FactorDeps,
  id: string,
  on?: boolean,
): Promise<FactorIndividual | null> {
  return inIndividualOrder(async () => {
    if (!(await deps.individuals.get(id))) return null;
    justAdded.delete(id);
    if (on !== undefined) await putMark(deps, id, on);
    else if (!(await deps.marks.get(id))) await deps.marks.put(id, { on: false });
    return (await readIndividual(deps, id)) ?? null;
  });
}

/** 계승 전용 표시를 켜고 끈다. 지운 개체면 false */
export const setInheritOnly = async (deps: FactorDeps, id: string, on: boolean): Promise<boolean> =>
  (await saveMarkOnly(deps, id, on)) !== null;

/** 개체를 지우고 사진 참조를 놓는다(다른 기능이 쓰지 않으면 사진도 지워진다) */
export async function removeIndividual(deps: FactorDeps, id: string): Promise<boolean> {
  const prev = await inIndividualOrder(async () => {
    const cur = await deps.individuals.get(id);
    if (!cur) return cur;
    await deps.individuals.delete(id);
    await deps.marks.delete(id);
    return cur;
  });
  if (!prev) return false;
  await clearRaising(deps, id);
  await releaseRemoved(deps, prev);
  return true;
}

/** 지운 개체의 사진 참조를 놓고 비교 목록에서 뺀다 */
async function releaseRemoved(deps: FactorDeps, prev: FactorIndividual): Promise<void> {
  const { id } = prev;
  for (const m of new Set(mediaIdsOf(prev))) await deps.media.release(m, ownerOf(id));
  const prefs = await deps.prefs.get();
  if (prefs.compare.includes(id))
    await deps.prefs.set({ ...prefs, compare: prefs.compare.filter((x) => x !== id) });
}

// ─── 임시 입력(FAC-07) ───────────────────────────────────

/** `keepMark`면 `ind`의 계승 전용을 적지 않는다: 이어서 열 때 저장된 개체의 표시를 따른다(saveIndividual과 같은 까닭) */
export async function saveDraft(
  deps: FactorDeps,
  ind: FactorIndividual,
  opts: { receipts?: boolean; keepMark?: boolean } = {},
): Promise<void> {
  const cur = await deps.draft.get();
  const next = FactorIndividual.parse(ind);
  // 영수증 표시는 보낼 때 새로 달고, 같은 개체를 다시 임시 저장할 때만 유지한다
  const receiptsFor = opts.receipts
    ? next.id
    : cur.receiptsFor === next.id
      ? cur.receiptsFor
      : undefined;
  await whileHolding(ownerOf(DRAFT_ID), async () => {
    await swapRefs(deps.media, ownerOf(DRAFT_ID), mediaIdsOf(cur.individual), mediaIdsOf(next));
    await deps.draft.set(receiptsFor ? { individual: next, receiptsFor } : { individual: next });
    if (!opts.keepMark) await deps.marks.put(draftMarkKey(next.id), { on: !!next.inheritOnly });
    if (cur.individual && cur.individual.id !== next.id)
      await deps.marks.delete(draftMarkKey(cur.individual.id));
  });
}

/**
 * 영수증에서 돌아온 합성본을 임시 입력에 붙인다.
 * 임시 입력이 영수증으로 보낸 그 개체일 때만 붙인다(그 사이 다른 개체를 임시 저장했으면 붙이지 않음).
 */
export async function attachReceiptComposite(
  deps: FactorDeps,
  composite: string,
  sourceCount?: number,
): Promise<'attached' | 'same' | 'mismatch' | 'missing'> {
  const cur = await deps.draft.get();
  const draft = await readDraft(deps);
  if (!draft || !(await deps.media.info(composite))) return 'missing';
  if (cur.receiptsFor !== draft.id) return 'mismatch';
  if (draft.composite?.mediaId === composite) return 'same';
  await saveDraft(
    deps,
    {
      ...draft,
      composite: { mediaId: composite, sourceCount: sourceCount ?? draft.images.length },
      complete: false,
    },
    { keepMark: true },
  );
  return 'attached';
}

export async function clearDraft(deps: FactorDeps): Promise<void> {
  const prev = (await deps.draft.get()).individual;
  for (const m of new Set(mediaIdsOf(prev))) await deps.media.release(m, ownerOf(DRAFT_ID));
  await deps.draft.set({ individual: null });
  if (prev) await deps.marks.delete(draftMarkKey(prev.id));
}

// ─── 다른 기능에서 등록(intent) ─────────────────────────

/**
 * 넘겨받은 인자를 확인 전 행으로 바꾼다(이름은 사전 정식명 후보로만 보정). `trust`면 보내는 쪽에서 사용자가 확인한 줄은
 * 확인한 것으로 둔다. 별을 모르거나 이름이 고쳐져 사용자가 본 것과 달라지면 확인 전이다.
 */
export function entriesFromInput(
  input: readonly unknown[],
  source: string,
  catalog: FactorCatalog | null,
  trust = false,
): FactorEntry[] {
  const out: FactorEntry[] = [];
  for (const raw of input.slice(0, FACTOR_LIMITS.factorsPerIndividual)) {
    // 모르는 색 후보·범위 밖 일치도는 그 필드만 버리고 인자는 살린다(보낸 쪽 형식이 조금 달라도)
    const r = raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>) } : raw;
    if (r && typeof r === 'object') {
      const o = r as Record<string, unknown>;
      if (o.colorCategory !== undefined && !FactorColor.safeParse(o.colorCategory).success)
        delete o.colorCategory;
      if (typeof o.confidence !== 'number' || o.confidence < 0 || o.confidence > 100)
        delete o.confidence;
      if (typeof o.confirmed !== 'boolean') delete o.confirmed;
    }
    const p = FactorEntryInput.safeParse(r);
    if (!p.success || !p.data.name.trim()) continue;
    const row: FactorEntry = {
      id: createId('r'),
      name: p.data.name.trim(),
      stars: p.data.stars ?? null,
      reviewed: false,
      origin: 'intent',
      sources: [source.slice(0, 120)],
      ...(p.data.colorCategory ? { colorCategory: p.data.colorCategory } : {}),
      ...(p.data.raw ? { raw: p.data.raw } : {}),
      ...(p.data.confidence != null ? { confidence: p.data.confidence } : {}),
      ...(p.data.position ? { position: p.data.position } : {}),
    };
    const named = catalog ? suggestFactorName(row, catalog) : row;
    const seen = normalizeFactorName(named.name) === normalizeFactorName(row.name);
    const reviewed = trust && !!p.data.confirmed && isValidStars(named.stars) && seen;
    out.push({ ...named, reviewed });
  }
  return out;
}

/** 이미 있는 이름이면 뒤에 번호를 붙인다(같은 우마무스메의 개체가 여럿일 수 있다) */
function numbered(name: string, taken: ReadonlySet<string>): string {
  let out = name;
  for (let n = 2; taken.has(out); n++) out = `${name} ${n}`;
  return out;
}

const cardIdOf = (id: string | undefined) => (id && /^\d+$/.test(id) ? id : null);

/** `cardName`: payload.cardId의 카드 이름(모르면 null). 이름을 보내지 않았을 때 쓴다 */
export async function addIndividualFromIntent(
  deps: FactorDeps,
  payload: IntentPayload<'factors.addIndividual'>,
  catalog: FactorCatalog | null,
  cardName: string | null = null,
): Promise<{ individualId: string }> {
  const source = (payload.source || 'intent').slice(0, 40);
  const images = [...new Set(payload.images ?? [])];
  if (images.length > FACTOR_LIMITS.imagesPerIndividual)
    throw new Error(`개체당 사진은 최대 ${FACTOR_LIMITS.imagesPerIndividual}장입니다`);
  for (const id of images)
    if (!(await deps.media.info(id))) throw new Error('넘겨받은 사진을 찾을 수 없습니다');
  let name = payload.name?.trim().slice(0, FACTOR_LIMITS.name);
  if (!name && cardName)
    name = numbered(cardName, new Set((await deps.individuals.list()).map((e) => e.value.name)));
  const ind = newIndividual(deps, {
    name: name || '가져온 개체',
    cardId: cardIdOf(payload.cardId),
    source,
    images,
    factors: entriesFromInput(payload.factors ?? [], source, catalog, true),
  });
  const saved = await saveIndividual(deps, ind, { added: true });
  return { individualId: saved.id };
}

/**
 * 이번 실행에서 `factors.addIndividual`로 만든 개체 → 만들 때의 모습. 사용자가 저장하거나 계승 전용을 누르면 빠지고
 * 다시 들어오지 않는다. 다른 탭의 저장은 고친 시각이, 연결은 육성 카드가 달라져 안다.
 * 저장된 시각만으로는 직접 등록한 개체와 확실히 가를 수 없어 메모리에만 둔다: 앱을 다시 켜면 되돌리지 않는다.
 */
const justAdded = new Map<string, string>();
const versionOf = (ind: FactorIndividual) => `${ind.updatedAt} ${ind.cardId}`;

/** 임시 입력이 이 개체를 고치는 중인지. 저장된 것과 똑같고 열려 있지도 영수증을 기다리지도 않으면 아니다(D479) */
async function isDraftEdited(deps: FactorDeps, cur: FactorIndividual): Promise<boolean> {
  const { receiptsFor } = await deps.draft.get();
  const individual = await readDraft(deps);
  if (individual?.id !== cur.id) return false;
  return isOpen(DRAFT_ID) || receiptsFor !== undefined || !sameContent(individual, cur);
}

/** 손대지 않은 개체를 바꾸거나 지운 뒤: 옛 내용이 남은 임시 입력을 비우고, 열어 둔 화면이 다시 읽게 한다 */
async function dropStale(deps: FactorDeps, id: string): Promise<void> {
  if ((await deps.draft.get()).individual?.id === id) await clearDraft(deps);
  reloadOpen(id);
}

/** 이번 실행에서 다른 기능이 등록했고 그 뒤로 손대지도 쓰지도 않은 개체인지. 연결과 저장이 끼지 못하게 두 줄을 잡고 부른다 */
async function isUntouched(deps: FactorDeps, cur: FactorIndividual): Promise<boolean> {
  const { id } = cur;
  if (justAdded.get(id) !== versionOf(cur) || (await deps.marks.get(id))) return false;
  const linked = (await listRaisings(deps)).some(
    (r) => r.individualId === id || r.raising.parents.includes(id),
  );
  if (linked || (await isDraftEdited(deps, cur))) return false;
  return !(await isIndividualInUse(id));
}

/**
 * intent `factors.replaceAddedIndividual`. 손대지 않은 개체에 인자를 덮어쓴다(D453, D454). 한 번에 쓰므로 실패해도 앞의 것이
 * 남고, 개체 수가 늘지 않으며, id가 그대로라 비교 목록에서 빠지지 않는다. `cardName`은 `addIndividualFromIntent`와 같다
 */
export function replaceAddedIndividual(
  deps: FactorDeps,
  payload: IntentPayload<'factors.replaceAddedIndividual'>,
  catalog: FactorCatalog | null,
  cardName: string | null = null,
): Promise<IntentResult<'factors.replaceAddedIndividual'>> {
  const source = (payload.source || 'intent').slice(0, 40);
  const cardId = cardIdOf(payload.cardId);
  return inOrder(() =>
    inIndividualOrder(async () => {
      const cur = await deps.individuals.get(payload.individualId);
      if (!cur) return { status: 'missing' };
      if (!(await isUntouched(deps, cur))) return { status: 'kept' };
      let name = payload.name?.trim().slice(0, FACTOR_LIMITS.name) || cur.name;
      if (!payload.name?.trim() && cardName && cardId !== cur.cardId) {
        const others = (await deps.individuals.list()).filter((e) => e.id !== cur.id);
        name = numbered(cardName, new Set(others.map((e) => e.value.name)));
      }
      const next = FactorIndividual.parse({
        ...cur,
        name,
        cardId,
        source,
        factors: entriesFromInput(payload.factors, source, catalog, true),
        updatedAt: nowIso(deps),
      });
      await deps.individuals.put(next.id, next);
      justAdded.set(next.id, versionOf(next));
      await dropStale(deps, next.id);
      return { status: 'replaced' };
    }),
  );
}

/**
 * intent `factors.undoAddIndividual`. 방금 다른 기능이 등록했고 그 뒤로 손대지 않은 개체만 지운다. 이미 없으면 true.
 * 연결(`inOrder`)과 저장(`inIndividualOrder`)이 사이에 끼지 못하게 두 줄을 모두 잡고 판단한다.
 */
export async function undoAddIndividual(deps: FactorDeps, id: string): Promise<boolean> {
  const done = await inOrder(() =>
    inIndividualOrder(async (): Promise<FactorIndividual | boolean> => {
      const cur = await deps.individuals.get(id);
      if (!cur) return true;
      if (!(await isUntouched(deps, cur))) return false;
      await deps.individuals.delete(id);
      await dropStale(deps, id);
      return cur;
    }),
  );
  if (typeof done === 'boolean') return done;
  justAdded.delete(id);
  await releaseRemoved(deps, done);
  return true;
}

/**
 * 레코드가 가리키지 않는 '인자 평가 소유' 참조를 정리한다(앱 시작 때 한 번).
 * 뒤에서 도는 사이 편집기에 넣은 사진(startedAt 뒤)은 아직 저장하지 않았을 뿐이라 건드리지 않는다.
 */
export async function reconcileFactors(
  deps: FactorDeps,
  startedAt = new Date().toISOString(),
): Promise<number> {
  // 순서가 중요하다: 사진 목록 → 저장 중인 것 → 레코드. 목록에 있는 사진은 레코드가 이미 있거나 저장 중이다
  const infos = await deps.media.list();
  const live = new Set(holding.keys());
  for (const e of await deps.individuals.list()) live.add(ownerOf(e.id));
  if ((await deps.draft.get()).individual) live.add(ownerOf(DRAFT_ID));
  let released = 0;
  for (const info of infos)
    for (const owner of info.owners) {
      if (!owner.startsWith(OWNER_PREFIX) || live.has(owner)) continue;
      if (owner === EDIT_OWNER && info.createdAt >= startedAt) continue;
      await deps.media.release(info.id, owner);
      released++;
    }
  return released;
}

// ─── 백업(앱 ZIP) ───────────────────────────────────────

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
};

interface BackupDataV1 {
  individuals: FactorIndividual[];
  prefs: FactorPrefs;
  /** media id → ZIP 안 경로 */
  media: Record<string, string>;
  /** 재획득 묶음. 이 항목이 생기기 전 백업에는 없다 */
  rerolls?: FactorReroll[];
  /** 키운 정보. 이 항목이 생기기 전 백업에는 없다 */
  raisings?: RaisingRecord[];
  /** 계승 전용으로 표시한 개체 id(B12). 이 항목이 생기기 전 백업에는 없다 */
  inheritOnly?: string[];
  /** 목록 거르기. 이 항목이 생기기 전 백업에는 없다 */
  filters?: FactorFilters;
}

function parseBackup(payload: BackupPayload): BackupDataV1 {
  if (payload.version !== 1) throw new Error(`알 수 없는 인자 평가 백업 형식(v${payload.version})`);
  const d = payload.data as Partial<BackupDataV1> | null;
  if (!d || !Array.isArray(d.individuals) || typeof d.media !== 'object' || !d.media)
    throw new Error('인자 평가 백업 형식이 잘못됐습니다');
  if (d.individuals.length > FACTOR_LIMITS.individuals)
    throw new Error(`개체는 최대 ${FACTOR_LIMITS.individuals}개입니다`);
  const individuals = d.individuals.map((x) => FactorIndividual.parse(x));
  if (new Set(individuals.map((i) => i.id)).size !== individuals.length)
    throw new Error('인자 평가 백업에 같은 개체 id가 있습니다');
  const rerolls = (d.rerolls ?? []).map((x) => FactorReroll.parse(x));
  if (rerolls.length > FACTOR_LIMITS.rerolls)
    throw new Error(`재획득 묶음은 최대 ${FACTOR_LIMITS.rerolls}개입니다`);
  const ids = new Set(individuals.map((i) => i.id));
  return {
    individuals,
    rerolls,
    raisings: parseRaisings(d.raisings, ids),
    inheritOnly: z
      .array(z.string())
      .parse(d.inheritOnly ?? [])
      .filter((id) => ids.has(id)),
    prefs: factorPrefs.parse(d.prefs),
    filters: factorFilters.parse(d.filters ?? filtersStore.defaults()),
    media: d.media as Record<string, string>,
  };
}

/** BackupSlice: 개체·기준·재획득 묶음·키운 정보는 data, 사진은 media/factors/<mediaId>.<확장자>. 임시 입력은 넣지 않는다 */
export function factorsBackupSlice(getDeps: () => FactorDeps): BackupSlice {
  return {
    id: 'factors',
    title: '인자 평가',
    version: 1,
    async export() {
      const deps = getDeps();
      const individuals: FactorIndividual[] = [];
      const files: NonNullable<BackupPayload['media']> = [];
      const paths: Record<string, string> = {};
      for (const { value } of await deps.individuals.list()) {
        const kept: string[] = [];
        for (const id of mediaIdsOf(value)) {
          if (paths[id]) {
            kept.push(id);
            continue;
          }
          const blob = await deps.media.get(id);
          if (!blob) continue; // 사라진 사진은 빼고 개체는 남긴다
          paths[id] = `${id}.${EXT[blob.type] ?? 'bin'}`;
          files.push({ path: paths[id]!, blob });
          kept.push(id);
        }
        const has = new Set(kept);
        individuals.push({
          ...value,
          images: value.images.filter((i) => has.has(i)),
          composite: value.composite && has.has(value.composite.mediaId) ? value.composite : null,
        });
      }
      const data: BackupDataV1 = {
        individuals,
        prefs: await deps.prefs.get(),
        media: paths,
        rerolls: (await deps.rerolls.list()).map((e) => e.value),
        raisings: await listRaisings(deps),
        inheritOnly: (await deps.marks.list())
          .filter((e) => e.value.on && individuals.some((i) => i.id === e.id))
          .map((e) => e.id),
        filters: await deps.filters.get(),
      };
      return { version: 1, data, media: files };
    },
    async validate(payload) {
      const d = parseBackup(payload);
      const have = new Set((payload.media ?? []).map((m) => m.path));
      for (const ind of d.individuals)
        for (const id of mediaIdsOf(ind))
          if (!d.media[id] || !have.has(d.media[id]!))
            throw new Error(`'${ind.name}' 개체의 사진이 백업에 없습니다`);
    },
    async import(payload) {
      const deps = getDeps();
      const d = parseBackup(payload);
      const blobs = new Map((payload.media ?? []).map((m) => [m.path, m.blob]));
      justAdded.clear();
      await deps.individuals.clear();
      await deps.marks.clear();
      await deps.media.releaseOwners(OWNER_PREFIX);
      await deps.draft.set({ individual: null });
      for (const ind of d.individuals)
        await whileHolding(ownerOf(ind.id), async () => {
          const images: string[] = [];
          let composite = ind.composite;
          for (const id of mediaIdsOf(ind)) {
            const blob = blobs.get(d.media[id] ?? '');
            try {
              if (!blob) throw new Error('없음');
              const info = await deps.media.put(blob, { id, owner: ownerOf(ind.id) });
              if (composite?.mediaId === id) composite = { ...composite, mediaId: info.id };
              else images.push(info.id);
            } catch (e) {
              log.warn('백업 사진을 복원하지 못했습니다', (e as Error).message);
              if (composite?.mediaId === id) composite = null;
            }
          }
          await deps.individuals.put(ind.id, { ...ind, images, composite });
        });
      for (const id of d.inheritOnly ?? []) await deps.marks.put(id, { on: true });
      await restoreRerolls(deps, d.rerolls ?? []);
      await restoreRaisings(deps, d.raisings ?? []);
      await fillCardIds(deps);
      await deps.prefs.set(d.prefs);
      await deps.filters.set(d.filters ?? filtersStore.defaults());
    },
  };
}
