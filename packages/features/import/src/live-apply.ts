/**
 * 읽은 것을 반영하고 되돌리기(CAP-07, T19b). 앱의 [반영]과 버블의 [본인 인자 저장]이 같은 길로 등록한다.
 */
import { signal } from '@preact/signals';
import { createId } from '@uma/core';
import { intents } from '@uma/runtime';
import type { IntentResult } from '@uma/schema';
import { FACTOR_LIMITS } from '@uma/schema/factors';
import {
  clearApplied,
  joinFactors,
  payloadOf,
  restoreApplied,
  toFactorEntryInput,
  withoutChanged,
  type FactorEntryOut,
  type FactorIndividual,
  type LiveReview,
  type LiveTarget,
} from './live-review.ts';
import { fromBubble, saved, savedEpoch, undoable, type SavedIndividual } from './live-saved.ts';
import { live, settings } from './live-state.ts';
import { m } from './messages.ts';

export interface ApplyOutcome {
  ok: boolean;
  text: string;
  /** 만든 인자 개체 id(본인이 먼저). 화면은 옮기지 않는다 */
  created?: string[];
}

/** 선택한 항목을 반영하는 중인지 */
export const applying = signal(false);

/** 선택한 항목 반영. 이미 반영하는 중이면 아무것도 하지 않는다(같은 인자가 두 번 가지 않게, 알릴 문구 없음) */
export async function applyLive(targets: readonly LiveTarget[]): Promise<ApplyOutcome> {
  if (applying.value) return { ok: false, text: '' };
  applying.value = true;
  try {
    return await applySelected(targets);
  } finally {
    applying.value = false;
  }
}

/**
 * 보유·돌파는 collection.applyOwnership, 인자는 `sendIndividuals`(인자 평가가 없으면 임시 보관).
 * 보유만 반영되고 인자가 실패하면 반영한 행은 지우고(다시 눌러도 남은 인자만 보낸다) ok는 false로 알린다
 */
async function applySelected(targets: readonly LiveTarget[]): Promise<ApplyOutcome> {
  const was = live.value;
  const p = payloadOf(was);
  const cards = targets.includes('cards') ? p.cards : [];
  const supports = targets.includes('supports') ? p.supports : [];
  const individuals = targets.includes('factors') ? p.individuals : [];
  const parts: string[] = [];
  /** 반영한 보유 행 */
  const applied: string[] = [];
  const created: string[] = [];
  let failed = false;
  if (cards.length || supports.length) {
    if (!intents.has('collection.applyOwnership'))
      return { ok: false, text: m.review.noCollection };
    try {
      const r = await intents.send('collection.applyOwnership', { cards, supports });
      parts.push(m.live.appliedOwnership(r.added, r.changed));
      if (cards.length) applied.push(...p.keys.cards);
      if (supports.length) applied.push(...p.keys.supports);
    } catch {
      return { ok: false, text: m.review.applyFailed };
    }
  }
  if (individuals.length) {
    const r = await sendIndividuals(individuals, was, true);
    created.push(...r.created);
    // 버블에서 저장한 개체에 앱에서 더한 것은 버블에서 되돌리지 않는다
    fromBubble.value = fromBubble.value.filter((id) => !r.created.includes(id));
    if (!r.people && !applied.length)
      return { ok: false, text: r.full ? m.live.factorsFull : m.review.applyFailed };
    failed = r.failed;
    const { sent, people } = r;
    if (sent) parts.push((r.direct ? m.live.appliedFactors : m.live.stashedFactors)(sent, people));
    if (r.edited) parts.push(m.live.factorsApart);
    if (failed) parts.push(r.full ? m.live.factorsFull : m.live.factorsFailed);
  }
  if (!parts.length) return { ok: false, text: '' };
  live.value = clearApplied(live.value, applied, was);
  return { ok: !failed, text: parts.join(' · '), created };
}

/** 개체가 가득 차 새로 만들지 못함 */
class IndividualsFull extends Error {}

async function addIndividual(
  factors: readonly FactorEntryOut[],
  cardId: string | null,
): Promise<string> {
  try {
    const { individualId } = await intents.send('factors.addIndividual', {
      factors: factors.map(toFactorEntryInput),
      source: 'capture',
      ...(cardId && { cardId }),
    });
    return individualId;
  } catch (e) {
    const { factorIndividuals } = await import('@uma/feature-factors/selectors');
    throw factorIndividuals.list.value.length >= FACTOR_LIMITS.individuals
      ? new IndividualsFull()
      : e;
  }
}

/** 지웠으면 true. 사용자가 고쳤거나 쓰고 있으면 false */
const removeIndividual = async (individualId: string): Promise<boolean> =>
  (await intents.send('factors.undoAddIndividual', { individualId })).removed;

/** 저장된 개체의 이름. 아직 목록을 읽지 못했거나 없으면 undefined */
async function nameOf(id: string): Promise<string | undefined> {
  const { factorIndividuals } = await import('@uma/feature-factors/selectors');
  return factorIndividuals.byId(id)?.name;
}

/** 앞에 저장한 개체의 인자를 바꾼다. 사용자가 고쳤거나 쓰고 있으면 'kept', 지웠으면 'missing'이고 아무것도 바꾸지 않는다 */
const replaceIndividual = async (
  { id: individualId }: SavedIndividual,
  { factors, cardId, name }: Pick<SavedIndividual, 'factors' | 'cardId' | 'name'>,
) =>
  (
    await intents.send('factors.replaceAddedIndividual', {
      individualId,
      factors: factors.map(toFactorEntryInput),
      source: 'capture',
      ...(cardId && { cardId }),
      ...(name && { name }),
    })
  ).status;

/**
 * 한 사람을 등록한다. 이 연결에서 앞서 저장한 사람이면 앞 개체에 더한다. 사용자가 앞 개체를 고쳤으면 `apart`일 때는
 * 새 줄만으로 따로 만들고, 아니면 null. 지웠으면 새 줄만으로 만든다(지운 인자를 되살리지 않는다)
 */
async function register(
  x: FactorIndividual,
  apart: boolean,
): Promise<{ to: Omit<SavedIndividual, 'rows'>; edited: boolean } | null> {
  const { person, factors } = x;
  const last = person ? saved.value.find((y) => y.person === person) : undefined;
  const guessId = x.guessId ?? last?.guessId;
  const who = { person, ...(guessId && { guessId }) };
  let status: Awaited<ReturnType<typeof replaceIndividual>> = 'missing';
  if (last) {
    const name = await nameOf(last.id);
    const all = joinFactors(last.factors, factors);
    // 이름은 보내지 않는다: 지금 이름을 두고, 우마무스메를 이제 알았으면 그 이름으로 바뀐다
    const next = { factors: all, cardId: x.cardId ?? last.cardId };
    status = await replaceIndividual(last, next);
    if (status === 'replaced')
      return {
        to: { id: last.id, ...who, ...next, before: { ...last, ...(name && { name }) } },
        edited: false,
      };
    if (status === 'kept' && !apart) return null;
  }
  const edited = status === 'kept';
  const cardId = x.cardId ?? (edited ? last!.cardId : null);
  return { to: { id: await addIndividual(factors, cardId), ...who, cardId, factors }, edited };
}

/**
 * 사람마다 개체 하나를 만들고 보낸 줄을 목록에서 뺀다. 중간에 실패하면 거기서 멈추고 나머지 줄은 남긴다.
 * was는 보낼 줄을 고른 때의 상태: 기다리는 사이 고친 줄은 남긴다(D452)
 */
async function sendIndividuals(
  individuals: readonly FactorIndividual[],
  was: LiveReview,
  apart: boolean,
) {
  const direct = intents.has('factors.addIndividual');
  const created: string[] = [];
  let sent = 0;
  let people = 0;
  let failed = false;
  let full = false;
  let edited = false;
  try {
    for (const x of individuals) {
      if (direct) {
        const epoch = savedEpoch();
        const r = await register(x, apart);
        edited ||= !r || r.edited;
        if (!r) continue;
        const { to } = r;
        const now = live.value;
        const left = clearApplied(now, x.keys, was).factors;
        const rows = x.keys.flatMap((k) => (left.has(k) ? [] : (now.factors.get(k) ?? [])));
        const factors = withoutChanged(to.factors, to.before?.factors ?? [], now, was, x.keys);
        if (epoch === savedEpoch())
          saved.value = [
            ...saved.value.filter((y) => !to.person || y.person !== to.person),
            { ...to, factors, rows },
          ];
        created.push(to.id);
      } else await stashFactors(x.factors);
      live.value = clearApplied(live.value, x.keys, was);
      sent += x.factors.length;
      people++;
    }
  } catch (e) {
    failed = true;
    full = e instanceof IndividualsFull;
  }
  return { direct, created, sent, people, failed, full, edited };
}

/**
 * 본인 것으로 골라진 인자만 저장한다(안드로이드 버블, intent `imports.applyFactors`). [반영]과 같은 규칙이고, 담겠다고 한
 * 계승 근원과 보유·돌파는 앱에 남긴다. 하나도 저장하지 못하면 던진다
 */
export async function applyOwnFactors(): Promise<IntentResult<'imports.applyFactors'>> {
  const was = live.value;
  const mine = payloadOf(was).individuals.filter((x) => x.own);
  if (applying.value || !mine.length) return { saved: 0, individualIds: [] };
  applying.value = true;
  try {
    const r = await sendIndividuals(mine, was, false);
    if (r.failed && !r.sent) throw new Error(m.review.applyFailed);
    // 기다리는 사이 목록을 비웠으면 saved에 없어 되돌릴 것으로 치지 않는다
    if (r.created.length) fromBubble.value = r.created;
    return {
      saved: r.sent,
      individualIds: r.created,
      ...(r.failed && { failed: true }),
      ...(r.edited && { edited: true }),
    };
  } finally {
    applying.value = false;
  }
}

/**
 * 버블에서 마지막으로 저장한 것을 되돌린다(intent `imports.undoApplyFactors`). 앞 개체에 더한 것이면 앞의 모습으로 되돌리고,
 * 이번에 넣은 줄만 되살린다. 사용자가 고쳤거나 쓰고 있는 개체는 그대로 둔다
 */
export async function undoOwnFactors(): Promise<IntentResult<'imports.undoApplyFactors'>> {
  const out = { removed: 0, kept: 0 };
  if (applying.value) return out;
  applying.value = true;
  try {
    for (const x of undoable()) {
      const epoch = savedEpoch();
      const { before } = x;
      // 사용자가 이미 지웠으면('missing') 앞의 모습도 되살리지 않는다
      const status = before && (await replaceIndividual(x, before));
      const done = before ? status !== 'kept' : await removeIndividual(x.id);
      fromBubble.value = fromBubble.value.filter((id) => id !== x.id);
      if (!done) {
        out.kept++;
        continue;
      }
      out.removed++;
      if (epoch !== savedEpoch()) continue;
      saved.value = saved.value.flatMap((y) =>
        y.id !== x.id ? [y] : before && status === 'replaced' ? [before] : [],
      );
      live.value = restoreApplied(live.value, x.rows);
    }
    return out;
  } finally {
    applying.value = false;
  }
}

/** 인자 평가가 없으면 임시로 보관한다 */
const stashFactors = (factors: FactorEntryOut[]) =>
  settings.update((s) => ({
    ...s,
    pendingFactors: [
      ...s.pendingFactors.slice(-49),
      {
        id: createId('capf'),
        createdAt: new Date().toISOString(),
        factors: factors.map(({ confirmed: _, ...f }) => f),
      },
    ],
  }));
