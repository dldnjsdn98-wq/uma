/**
 * 진행 중인 육성을 이어받았을 때 덱을 정한다(TRN-18). 판단은 domain `guessDeck`이 한다. 확실하면 넣고 알리고, 아니면 가장
 * 그럴듯한 것을 한 번 눌러 넣게 한다. 사용자가 고른 것은 바꾸지 않는다
 */
import { batch, computed, effect, signal, untracked } from '@preact/signals';
import {
  deckFit,
  EMPTY_DECK,
  guessDeck,
  joinedAt,
  latestTurn,
  resolveScenario,
  type DeckEvidence,
  type SeenOwner,
  type TrainingEntry,
} from '@uma/domain/training';
import { deckSelection } from '@uma/feature-deck/selectors';
import { catalog, deckEvents, loadOwnerLookup, names, ownerLookup, scenarios } from './data.ts';
import { joinCandidates, type JoinCandidate } from './join-candidates.ts';
import {
  faceBook,
  runFacesOf,
  seenIn,
  supportType as typeOf,
  typesOf,
  visitIn,
} from './join-faces.ts';
import { lastScenario } from './last-scenario.ts';
import { m } from './messages.ts';
import type { JoinOffer } from './overlay-model.ts';
import {
  activeId,
  activeLog,
  append,
  debugLog,
  diagOn,
  editDeck,
  guessScenario,
  live,
  records,
  setPlannedChoices,
  setPurpose,
  purposeDecided,
  sinceReconnect,
  splitResumed,
  state,
  switching,
} from './state.ts';

/** 무인도. 발전 Pt는 이 시나리오에만 있다 */
const ISLAND = 'mujinto';
type JoinMark = Extract<TrainingEntry, { kind: 'join-deck' }>;

// ── 근거 ────────────────────────────────────────────────────────────────────

/** 확실히 읽은 이벤트의 주인 */
function ownersOf(log: readonly TrainingEntry[]): SeenOwner[] {
  const find = ownerLookup.value;
  if (!find) return [];
  const rejected = new Set(log.flatMap((e) => (e.kind === 'reject' ? [e.target] : [])));
  return log.flatMap((e) => {
    if (e.kind !== 'event' || rejected.has(e.key)) return [];
    const owner = find(e.title);
    const step = owner && (deckEvents.value?.index.byId(owner.eventId)?.event.step ?? null);
    return owner ? [{ ...owner, step }] : [];
  });
}
const scenarioOf = (s: { turns: readonly { islandMain?: unknown }[] }) =>
  s.turns.some((t) => t.islandMain) ? ISLAND : null;

// ── 덱 고르기 ───────────────────────────────────────────────────────────────

/**
 * 마지막으로 정한 것과 그 뒤에 사용자가 서포트를 고쳤는지. 덱 창은 늘 덱을 통째로 적으므로, 시나리오나 목적만 고친 것은
 * 덱을 정한 것이 아니다
 */
const mark = computed(() => {
  const log = activeLog.value;
  const at = log.findLastIndex((e) => e.kind === 'join-deck');
  const last = at < 0 ? null : (log[at] as JoinMark);
  const decks = log
    .slice(at + 1)
    .flatMap((e) => (e.kind === 'deck' && e.deck.supports ? [e.deck.supports.join()] : []));
  // 넣거나 되돌리며 함께 적은 것이 맨 앞이다(`write`)
  const own = last && last.did !== 'close' ? decks[0] : EMPTY_DECK.supports.join();
  return { last, touched: decks.some((x) => x !== own) };
});
const joined = computed(() => {
  const s = state.value;
  return !!activeId.value && !s.ended && joinedAt(s) != null;
});
/** 사용자가 정했거나 닫았다: 더 묻지도 바꾸지도 않는다 */
const settled = computed(() => {
  const { last, touched } = mark.value;
  return touched || last?.did === 'close' || last?.did === 'load';
});
const open = computed(() => joined.value && !settled.value);
/** 앱이 스스로 적는 것은 화면을 읽는 동안에만 한다: 옛 기록을 열어 보기만 해도 바뀌지 않게 */
const reading = computed(() => joined.value && !!live.value);
/** 덱을 아직 모른다 */
const asking = computed(
  () => open.value && mark.value.last?.did !== 'auto' && !state.value.deck.supports.some(Boolean),
);

const candidates = computed<JoinCandidate[]>(() => {
  if (!joined.value) return [];
  const others = records.value.filter((r) => r.id !== activeId.value);
  // 되돌린 것은 다시 권하지 않는다
  const undone = new Set(
    activeLog.value.flatMap((e) => (e.kind === 'join-deck' && e.did === 'undo' ? [e.id] : [])),
  );
  return joinCandidates(deckSelection.value, others).filter((c) => !undone.has(c.id));
});
const evidence = computed<DeckEvidence>(() => ({
  menus: typesOf(activeId.value),
  faces: runFacesOf(activeId.value),
  events: ownersOf(activeLog.value),
  scenario: scenarioOf(state.value),
}));
const guess = computed(() =>
  asking.value ? guessDeck(candidates.value, evidence.value, typeOf, faceBook.value) : null,
);

const nameOf = (c: JoinCandidate): string =>
  c.kind === 'past'
    ? m.join.past((c.trainee && names.cardName(c.trainee)) || null)
    : m.join.saved[c.kind];

/** [다른 덱]을 눌러 넣었거나 앱이 넣은 것. 그 뒤에 고쳤으면 없다 */
const linked = computed(() => {
  const { last, touched } = mark.value;
  if (!joined.value || touched || (last?.did !== 'auto' && last?.did !== 'load')) return null;
  const found = candidates.value.find((c) => c.id === last.id);
  return { id: last.id, name: found ? nameOf(found) : m.join.other, at: last.at };
});

/** 넣은 때의 턴. 다음 턴이 되거나 닫으면 버블의 알림은 비킨다. 앱 화면에는 남는다 */
const notice = signal<{ at: number; turn: number | null } | null>(null);
const turnNow = () => latestTurn(state.value)?.turn ?? null;
/** 앱 화면의 것. 버블은 `joinOffer` */
export const joinLinked = computed(() => (linked.value ? linked.value.name : null));
export const joinOffer = computed<JoinOffer | null>(() => {
  if (!live.value) return null;
  const l = linked.value;
  if (l) {
    const n = notice.value;
    return n?.at === l.at && n.turn === turnNow() ? { kind: 'linked', name: l.name } : null;
  }
  const g = guess.value;
  if (!g) return null;
  const list = g.fits.flatMap((f) => candidates.value.find((c) => c.id === f.id) ?? []);
  const card = (id: string | null) => id && { id, name: names.support(id) ?? m.unknownCard };
  return {
    kind: 'ask',
    decks: list.map((c) => ({
      id: c.id,
      name: nameOf(c),
      cards: c.supports.map((id) => card(id) || null),
    })),
  };
});

/** 이벤트로 안 육성마를 적은 기록 */
const TRAINEE_KEY = 'join:trainee';

function write(
  mark: Omit<JoinMark, 'kind' | 'seq' | 'key' | 'at'>,
  deck: Parameters<typeof editDeck>[0],
  choices: JoinCandidate['choices'],
  purpose: JoinCandidate['purpose'],
): void {
  const at = Date.now();
  batch(() => {
    append({ kind: 'join-deck', ...mark }, undefined, at);
    editDeck(deck, at);
    setPlannedChoices(choices, at);
    // 사용자가 고른 목적은 그대로 둔다
    if (!purposeDecided()) setPurpose(purpose, true, at);
    notice.value = { at, turn: turnNow() };
  });
}
/** [덱 고치기]의 불러오기와 똑같이 적는다. 지난 육성의 육성마는 지금 것이 아닐 수 있어 넣지 않는다 */
function load(did: 'auto' | 'load', c: JoinCandidate): void {
  const trainee = c.kind === 'factor' && !state.value.deck.trainee ? c.trainee : null;
  write(
    { id: c.id, did, ...(trainee ? { trainee: true } : {}) },
    { supports: [...c.supports], ...(trainee ? { trainee } : {}) },
    c.choices,
    c.purpose,
  );
}

export function loadJoinDeck(id: string): void {
  const c = asking.value ? candidates.value.find((x) => x.id === id) : undefined;
  if (c) load('load', c);
}
export function undoJoinDeck(): void {
  const { last } = mark.value;
  if (!linked.value || !last) return;
  const deck = { supports: [...EMPTY_DECK.supports], ...(last.trainee ? { trainee: null } : {}) };
  write({ id: last.id, did: 'undo' }, deck, [], null);
}
export function closeJoin(): void {
  if (linked.value) notice.value = null;
  else if (asking.value) append({ kind: 'join-deck', id: '', did: 'close' });
}

/** 버블의 [덱 고르기]·[바꾸기]가 여는 앱의 덱 창 */
export const deckWanted = signal(false);

/** 이어받은 뒤 스킬 습득 화면을 아직 보지 않았다: 못 받은 힌트에 이미 받은 것이 섞여 있을 수 있다 */
export const hintsUnchecked = computed(
  () => joined.value && !activeLog.value.some((e) => e.kind === 'skill-seen'),
);

// ── 앱 시작 때 한 번 ────────────────────────────────────────────────────────

export function wireJoinDeck(): () => void {
  const offs = [
    effect(() => {
      if (diagLine.value) debugLog(diagLine.value);
    }),
    effect(() => {
      if (open.value || (live.value && sinceReconnect())) void loadOwnerLookup();
    }),
    // 확실하면 넣는다. 저장한 두 덱이 같은 6장이면 목적을 몰라 사용자가 고른다
    effect(() => {
      const g = guess.value;
      const best = g?.kind === 'sure' ? g.fits[0]!.id : null;
      if (!g || !best || !live.value || switching()) return;
      const same = [best, ...g.twins].flatMap(
        (id) => candidates.value.find((c) => c.id === id) ?? [],
      );
      const saved = same.filter((c) => c.kind !== 'past');
      if (saved.length < 2) untracked(() => load('auto', saved[0] ?? same[0]!));
    }),
    // 넣은 덱이 틀렸으면 되돌린다
    effect(() => {
      const { last, touched } = mark.value;
      if (!reading.value || switching() || touched || last?.did !== 'auto') return;
      // 다시 연결한 뒤에 새로 어긋난 것이면 덱이 아니라 육성이 다르다: 아래에서 가른다
      const since = sinceReconnect(activeLog.value);
      if (since && isOther(since)) return;
      const deck = { id: last.id, supports: state.value.deck.supports };
      if (deckFit(deck, evidence.value, typeOf, faceBook.value).against === 'out')
        untracked(undoJoinDeck);
    }),
    // 이벤트로 안 육성마. 빈 칸만 채운다(읽은 것과 같이)
    effect(() => {
      if (!reading.value || switching() || state.value.deck.trainee) return;
      if (activeLog.value.some((e) => e.key === TRAINEE_KEY)) return;
      const ids = new Set(evidence.value.events.flatMap((e) => (e.kind === 'chara' ? [e.id] : [])));
      const [id] = ids;
      if (id && ids.size === 1)
        untracked(() =>
          append({ kind: 'deck-seen', deck: { trainee: id }, fromEvent: true }, TRAINEE_KEY),
        );
    }),
    // 시나리오: 화면의 근거 → 지난번 것
    effect(() => {
      if (!reading.value || switching()) return;
      const guessed = activeLog.value.findLast((e) => e.kind === 'scenario-guess')?.scenario;
      const known = resolveScenario(state.value.deck.scenario, scenarios.value)?.id ?? null;
      if (known && known !== guessed) return;
      const others = records.value.filter((r) => r.id !== activeId.value);
      const id = evidence.value.scenario ?? guessed ?? lastScenario(others, scenarios.value);
      if (id && id !== guessed) untracked(() => guessScenario(id));
    }),
    // 다시 연결한 뒤의 근거가 앞 기록의 덱과 어긋나면 다른 육성이다
    effect(() => {
      const since = live.value ? sinceReconnect(activeLog.value) : null;
      if (since && isOther(since)) untracked(splitResumed);
    }),
  ];
  return () => offs.forEach((off) => off());
}

/** 진단 줄(숫자와 종류만): 본 얼굴과 익힌 얼굴의 수, 덱을 묻는 동안의 근거. 서명은 적지 않는다 */
const diagLine = computed(() => {
  if (!diagOn.value || !live.value) return null;
  const faces = `seen=${runFacesOf(activeId.value).length} known=${faceBook.value.known.length}`;
  if (!joined.value) return `UmaCapture faces ${faces}`;
  const g = guess.value;
  const [best] = g?.fits ?? [];
  const deck = best?.id.split(':')[0] ?? mark.value.last?.id.split(':')[0];
  const why =
    best &&
    ` ok=${best.confirmed.length} byface=${best.byFace.length} types=${best.typesKnown ? 1 : 0} against=${best.against ?? 'n'}`;
  return `UmaCapture join ${g?.kind ?? mark.value.last?.did ?? 'user'} deck=${deck || 'n'}${why ?? ''} ${faces}`;
});

/** 앞 기록에서도 보인 어긋남은 덱을 잘못 넣은 것이다: 새로 나온 것만 본다 */
function isOther({ before, late, links }: NonNullable<ReturnType<typeof sinceReconnect>>) {
  const old = ownersOf(before);
  const known = new Set(old.map((e) => e.id));
  // 끊기 전에도 보인 주인은 뺀다
  const now = ownersOf(late).filter((e) => !known.has(e.id));
  const { trainee, supports } = state.value.deck;
  const chara = (id: string | null) => (id && catalog.value?.card(id)?.characterId) || null;
  const mine = chara(trainee);
  const ids = new Set(now.flatMap((e) => (e.kind === 'chara' ? [chara(e.id)] : [])));
  // 옷이 다른 같은 우마무스메는 잘못 읽은 것일 수 있다
  if (mine && ids.size === 1 && !ids.has(null) && !ids.has(mine)) return true;
  if (!supports.every(Boolean)) return false;
  // 덱을 다시 연결한 뒤에 정했으면 어긋난 것은 덱이다
  if (late.some((e) => e.kind === 'deck' && e.deck.supports)) return false;
  const faces = runFacesOf(activeId.value);
  const here = visitIn(links);
  const wrong = (events: SeenOwner[], seen: typeof faces) =>
    deckFit(
      { id: '', supports },
      { menus: [], events, scenario: null, faces: seen },
      typeOf,
      faceBook.value,
    ).against === 'out';
  return (
    !wrong(
      old,
      seenIn(faces, (v) => !here(v)),
    ) &&
    wrong(
      now,
      // 끊기 전에도 본 얼굴은 뺀다: 덱을 잘못 넣은 것이다
      faces.filter((x) => x.seen.every((v) => here(v.visit))),
    )
  );
}
