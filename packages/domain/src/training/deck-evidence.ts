/**
 * 진행 중인 육성의 덱을 화면의 근거로 고른다(TRN-18, T29 조각 C). 후보는 저장한 덱과 지난 육성의 덱이다. 순수 계산
 *
 * 근거로 알 수 있는 것과 없는 것:
 * - 얼굴의 유형: 한 턴에 한 서포트는 한 훈련에만 나오므로, 한 턴에 본 같은 유형의 수는 덱의 그 유형보다 많을 수 없다. 유형 구성이 다른
 *   덱은 이것으로 갈리지만, 같은 유형끼리 바꾼 카드는 알 수 없다
 * - 이벤트의 주인: 제목이 그 카드에만 있을 때만 쓴다. **덱에 없는 카드의 첫 이벤트도 나온다**: 육성 기록 56편에서 81장(한 편에 1.4장)이고 모두
 *   그 카드의 이벤트 하나뿐이었다. 그래서 한 번 본 덱 밖의 카드는 어긋남으로 치지 않는다
 */
import type { TrainingEventTitle } from '@uma/schema/data';
import { hasFace, knownPeople, pairs, type FaceBook, type RunFace } from './face-book.ts';
import type { MenuFaces, SupportType } from './menu-faces.ts';
import { similarity, STAT_KEYS, textKey } from './text.ts';

/** 확실히 읽은 이벤트 하나의 주인 */
export interface SeenOwner {
  kind: 'support' | 'chara';
  id: string;
  eventId: string;
  /** 연속 이벤트의 단계. 아니거나 모르면 null */
  step: number | null;
}

export interface DeckEvidence {
  menus: readonly MenuFaces[];
  events: readonly SeenOwner[];
  scenario: string | null;
  /** 이번 육성에서 본 얼굴(`withRunFaces`). 없으면 얼굴을 쓰지 않는다 */
  faces?: readonly RunFace[];
}

export interface DeckCandidate {
  id: string;
  /** 6칸. 모르는 칸은 null */
  supports: readonly (string | null)[];
  trainee?: string | null;
  scenario?: string | null;
}

/** 후보 하나를 근거와 견준 것 */
export interface DeckFit {
  id: string;
  /** 이벤트나 익힌 얼굴로 덱에 있는 것을 본 서포트 */
  confirmed: string[];
  /** 아직 보지 못한 서포트. 같은 유형의 다른 카드일 수 있다 */
  unconfirmed: string[];
  /** confirmed 가운데 얼굴로만 안 것. 인물과 유형은 맞지만 그 인물의 같은 유형 카드(등급이나 버전이 다른 것)와는 가리지 못한다 */
  byFace: string[];
  /** 화면의 유형 구성이 이 덱과 똑같은 것까지 확인함 */
  typesKnown: boolean;
  /**
   * 아직 익히지 않았고 이 덱의 카드일 수도 없는 얼굴을 봄(그 유형인 카드의 얼굴을 모두 앎). 모르는 얼굴이라 어긋남으로 치지는 않고, 저절로
   * 넣지만 않는다
   */
  newFace: boolean;
  /**
   * 어긋남. out = 이 덱이 아님: 유형이 덱보다 많은 턴이 둘 이상이거나, 덱에 없는 서포트의 이벤트를 둘 이상 봄. doubt = 그럴 수 있음:
   * 유형이 많은 턴이 한 번(잘못 읽었을 수 있음)이거나, 덱에 없는 서포트의 이어진 이벤트(2단계부터)를 하나 봄. 유형 구성을 모두
   * 확인한 뒤에는 유형의 어긋남을 한 단계 낮춘다. 익힌 얼굴은 덱의 카드에 겹치지 않게 짝지어, 짝이 없는 얼굴이 둘이면 out, 하나면
   * doubt이다. 하나여도 덱에 없는 그 인물의 이벤트를 함께 봤으면 out이다
   */
  against: 'out' | 'doubt' | null;
  /** 이 덱에 없는데 덱에 있는 것으로 보이는 서포트 */
  strangers: string[];
  /** 이벤트로 안 육성마와 같은지. 모르면 null. 같은 덱으로 다른 육성마를 키울 수 있어 어긋남으로 치지 않는다 */
  trainee: boolean | null;
  /** 읽은 시나리오와 같은지. 육성마와 같은 까닭으로 순서에만 쓴다 */
  scenario: boolean | null;
}

export interface DeckGuess {
  /** sure = 저절로 넣어도 됨, likely = 가장 그럴듯한 것부터의 목록, none = 맞는 후보가 없음 */
  kind: 'sure' | 'likely' | 'none';
  /** 맞을 수 있는 후보. 앞이 먼저이고, sure면 맨 앞이 그 덱이다 */
  fits: DeckFit[];
  /** 어긋나 빠진 후보 */
  out: DeckFit[];
  /** sure와 서포트가 똑같아 가릴 수 없는 다른 후보(목적이나 선택지가 다를 수 있다) */
  twins: string[];
  /** 이벤트로 안 육성마(카드 id). 둘 이상 읽혔거나 모르면 null */
  trainee: string | null;
}

const SLOTS = 6;
/** 이만큼 다른 턴에서 봐야 유형의 수를 믿는다. 한 턴은 잘못 읽은 것일 수 있다 */
const FIRM_TURNS = 2;
/**
 * 저절로 넣기 전에 이벤트로 확인할 서포트의 수. 유형 구성은 같고 한 장만 다른 덱(대여 카드를 바꿈)이 새는 비율로 정했다. 육성 기록 56편을
 * 40턴에서 이어받았을 때(`tools/live-runs`의 `deck`) 맞는 덱이 정해지는 비율 / 한 장이 다른 덱이 새는 비율: 2장 71%/48%, 3장 39%/21%, **4장 18%/6%**, 5장 5%/1%
 */
export const SURE_CARDS = 4;

const SURE_TITLE = 0.85;
/** 다른 주인의 제목이 이만큼 가까우면 누구의 것인지 모른다 */
const TITLE_GAP = 0.1;

/**
 * 제목 색인(`events/titles.json`) → 이벤트 제목의 주인. 주인이 하나뿐이고 제목이 뚜렷이 맞을 때만 준다: 여러 카드가 쓰는 제목, 조금이라도
 * 비슷한 다른 주인의 제목이 있으면 null이다
 * @param others 카드의 것이 아닌 제목(공통·시나리오 이벤트)
 * @param stepOf 이벤트 id → 연속 이벤트의 단계
 */
export function buildOwnerLookup(
  items: readonly TrainingEventTitle[],
  others: readonly string[] = [],
  stepOf: (eventId: string) => number | null = () => null,
): (raw: string | null) => SeenOwner | null {
  const entries: { key: string; owner: string; t: TrainingEventTitle | null }[] = [
    ...items.map((t) => ({ key: textKey(t.nameKo), owner: `${t.owner}:${t.ownerId}`, t })),
    ...others.map((name) => ({ key: textKey(name), owner: '', t: null })),
  ];
  return (raw) => {
    const key = raw ? textKey(raw) : '';
    if (key.length < 2) return null;
    const scored = entries.map((e) => ({ e, score: similarity(key, e.key) }));
    const top = scored.reduce((a, b) => (b.score > a.score ? b : a));
    // 잘린 제목은 0.85다: 그것만으로는 다른 이벤트일 수 있다
    if (!top.e.t || top.score <= SURE_TITLE) return null;
    // 글자까지 같으면 비슷한 제목과는 헷갈리지 않는다
    const min = top.score === 1 ? 1 : top.score - TITLE_GAP;
    if (scored.some((x) => x.score >= min && x.e.owner !== top.e.owner)) return null;
    const { owner: kind, ownerId: id, id: eventId } = top.e.t;
    return { kind, id, eventId, step: stepOf(eventId) };
  };
}

/** 유형마다: 한 턴에 본 수가 n명 이상인 서로 다른 턴의 수 */
function turnsWith(menus: readonly MenuFaces[]) {
  const perTurn = new Map<SupportType, Map<number, number>>();
  for (const { turn, faces } of menus) {
    const count = new Map<SupportType, number>();
    for (const type of STAT_KEYS.flatMap((s) => faces[s] ?? []))
      if (type && type !== 'none') count.set(type, (count.get(type) ?? 0) + 1);
    for (const [type, n] of count) {
      const turns = perTurn.get(type) ?? new Map<number, number>();
      perTurn.set(type, turns.set(turn, Math.max(n, turns.get(turn) ?? 0)));
    }
  }
  return {
    types: [...perTurn.keys()],
    atLeast: (type: SupportType, n: number) =>
      [...(perTurn.get(type)?.values() ?? [])].filter((x) => x >= n).length,
  };
}

/** 서포트마다 본 이벤트. member = 덱에 있다고 볼 만함: 서로 다른 이벤트를 둘 이상 봄 */
function supportsSeen(events: readonly SeenOwner[]) {
  const by = new Map<string, Map<string, number | null>>();
  for (const e of events)
    if (e.kind === 'support') by.set(e.id, (by.get(e.id) ?? new Map()).set(e.eventId, e.step));
  return [...by].map(([id, seen]) => ({
    id,
    member: seen.size >= 2,
    // 덱 밖의 카드는 거의 첫 이벤트만 나온다(기록의 2단계부터 301번 가운데 3번만 덱 밖)
    chained: [...seen.values()].some((step) => (step ?? 1) >= 2),
  }));
}

function traineeOf(events: readonly SeenOwner[]): string | null {
  const ids = new Set(events.flatMap((e) => (e.kind === 'chara' ? [e.id] : [])));
  return ids.size === 1 ? [...ids][0]! : null;
}

/**
 * 익힌 얼굴을 덱의 카드와 짝지은 것. cards = 덱에 있는 것이 확실한 인물의 카드, lost = 짝이 없는 얼굴의 수, told = 짝이 없는 얼굴이 있고
 * 덱에 없는 그 인물의 이벤트도 봤으면 1(하나뿐인 얼굴로는 덱을 빼지 않으므로 다른 근거와 함께 센다), fresh = `DeckFit.newFace`
 */
function faceFit(
  cards: readonly string[],
  { faces: run, events }: DeckEvidence,
  typeOf: (supportId: string) => SupportType | null,
  /** 유형을 모르는 칸의 수 */
  open: number,
  book: FaceBook | undefined,
): { cards: string[]; lost: number; told: number; fresh: boolean } {
  if (!book || !run?.length) return { cards: [], lost: 0, told: 0, fresh: false };
  const { faces, unknown, sure } = knownPeople(book, run);
  const seats = ({ type, people }: (typeof faces)[number]) =>
    cards.filter((id) => typeOf(id) === type && people.includes(book.personOf(id) ?? ''));
  const lost = Math.max(0, faces.length - pairs(faces.map(seats)) - open);
  const free = (type: SupportType) =>
    cards.filter((id) => typeOf(id) === type && !hasFace(book, book.personOf(id) ?? ''));
  const homeless = faces.filter((f) => !seats(f).length);
  /** 덱에 없는데 이벤트를 본 서포트 */
  const others = events.filter((e) => e.kind === 'support' && !cards.includes(e.id));
  const told =
    lost > 0 &&
    others.some((e) =>
      homeless.some((f) => f.type === typeOf(e.id) && f.people.includes(book.personOf(e.id)!)),
    );
  /** 그 인물의 같은 유형인 다른 카드의 이벤트를 봤음: 얼굴이 그 카드일 수 있다 */
  const otherVersion = (id: string) =>
    others.some((e) => typeOf(e.id) === typeOf(id) && book.personOf(e.id) === book.personOf(id));
  return {
    cards: cards.filter(
      (id) =>
        !otherVersion(id) &&
        sure.some((s) => s.type === typeOf(id) && s.person === book.personOf(id)),
    ),
    lost,
    told: Number(told),
    fresh:
      faces.length + unknown.length - pairs([...faces.map(seats), ...unknown.map(free)]) - open >
      lost,
  };
}

/**
 * 덱 하나가 근거와 맞는지. 저절로 넣은 덱을 되돌릴 때는 `against`가 'out'인지 본다: 한 번 본 것으로는 되돌리지 않는다
 * @param typeOf 서포트 id → 유형. 모르면 null
 * @param book 익힌 얼굴. 없으면 얼굴의 서명을 쓰지 않는다
 */
export function deckFit(
  deck: DeckCandidate,
  evidence: DeckEvidence,
  typeOf: (supportId: string) => SupportType | null,
  book?: FaceBook,
): DeckFit {
  const cards = deck.supports.flatMap((id) => id ?? []);
  const types = cards.map((id) => typeOf(id));
  // 모르는 칸은 어느 유형이든 될 수 있다
  const open = SLOTS - types.filter((t) => t != null).length;
  const has = (type: SupportType) => types.filter((t) => t === type).length;
  const { types: shown, atLeast } = turnsWith(evidence.menus);
  const over = shown.map((t) => atLeast(t, has(t) + open + 1));
  const seen = supportsSeen(evidence.events);
  const strange = seen.filter((s) => !cards.includes(s.id) && (s.member || s.chained));
  // 모르는 칸에 들어갈 수 있는 만큼은 어긋난 것이 아니다
  const room = SLOTS - cards.length;
  const members = strange.filter((s) => s.member).length;
  const typesKnown =
    open === 0 && types.every((t) => t != null && atLeast(t, has(t)) >= FIRM_TURNS);
  // 구성을 다 봤는데도 넘친 턴이 있으면 어느 한쪽을 잘못 읽은 것이다: 한 단계 낮춰, 잘못 읽은 턴이 맞는 덱을 끝까지 막지 않게 한다
  const face = faceFit(cards, evidence, typeOf, open, book);
  const excess = Math.max(0, ...over) - (typesKnown ? 1 : 0);
  const out = (excess >= FIRM_TURNS && !typesKnown) || members > room || face.lost + face.told >= 2;
  const doubt = excess > 0 || strange.length > room || face.lost > 0;
  const byEvent = cards.filter((id) => seen.some((s) => s.id === id));
  const confirmed = cards.filter((id) => byEvent.includes(id) || face.cards.includes(id));
  const trainee = traineeOf(evidence.events);
  return {
    id: deck.id,
    confirmed,
    unconfirmed: cards.filter((id) => !confirmed.includes(id)),
    byFace: confirmed.filter((id) => !byEvent.includes(id)),
    typesKnown,
    newFace: face.fresh,
    against: out ? 'out' : doubt ? 'doubt' : null,
    strangers: strange.map((s) => s.id),
    trainee: trainee && deck.trainee ? trainee === deck.trainee : null,
    scenario: evidence.scenario && deck.scenario ? evidence.scenario === deck.scenario : null,
  };
}

const sameCards = (a: DeckCandidate, b: DeckCandidate) => {
  const key = ({ supports }: DeckCandidate) =>
    supports
      .map((id) => id ?? '')
      .sort()
      .join();
  return key(a) === key(b);
};

/**
 * 근거에 맞는 덱을 고른다. sure는 셋을 모두 채울 때만이다: 유형 구성이 똑같음을 봤고, 서포트 `SURE_CARDS`장을 이벤트로 확인했고, 남은 다른
 * 후보마다 그 덱에는 없는 카드를 하나는 확인했고 거꾸로는 없음
 * @param candidates 앞이 먼저다(본육성 덱, 인자작 덱, 가까운 육성부터). 근거가 같으면 이 순서다
 */
export function guessDeck(
  candidates: readonly DeckCandidate[],
  evidence: DeckEvidence,
  typeOf: (supportId: string) => SupportType | null,
  book?: FaceBook,
  /** 기준을 잴 때만 바꾼다 */
  { cards: sureCards, faces: sureFaces } = { cards: SURE_CARDS, faces: SLOTS },
): DeckGuess {
  const all = candidates.map((deck) => ({ deck, fit: deckFit(deck, evidence, typeOf, book) }));
  const rank = ({ fit }: (typeof all)[number]) => [
    Number(fit.against == null),
    fit.confirmed.length,
    Number(fit.trainee ?? 0.5),
    Number(fit.typesKnown),
    Number(fit.scenario ?? 0.5),
  ];
  const left = all
    .filter((x) => x.fit.against !== 'out')
    // 정렬은 같은 것끼리 받은 순서를 지킨다
    .sort((a, b) => {
      const [x, y] = [rank(a), rank(b)];
      return x.map((v, k) => y[k]! - v).find((d) => d) ?? 0;
    });
  const [best] = left;
  const rivals = best ? left.filter((x) => !sameCards(x.deck, best.deck)) : [];
  /** a에서 확인했는데 b에는 없는 카드가 있음 */
  const ahead = (a: (typeof all)[number], b: (typeof all)[number]) =>
    a.fit.confirmed.some((id) => !b.deck.supports.includes(id));
  const confirmedEnough = ({ confirmed, byFace, typesKnown, newFace }: DeckFit) =>
    // 여섯을 모두 봤으면 유형 구성은 저절로 맞는다
    confirmed.length >= SLOTS ||
    (typesKnown &&
      !newFace &&
      (confirmed.length - byFace.length >= sureCards || confirmed.length >= sureFaces));
  const sure =
    !!best &&
    best.fit.against == null &&
    confirmedEnough(best.fit) &&
    rivals.every((r) => ahead(best, r) && !ahead(r, best));
  return {
    kind: sure ? 'sure' : best ? 'likely' : 'none',
    fits: left.map((x) => x.fit),
    out: all.filter((x) => x.fit.against === 'out').map((x) => x.fit),
    twins: sure
      ? left.filter((x) => x !== best && sameCards(x.deck, best.deck)).map((x) => x.deck.id)
      : [],
    trainee: traineeOf(evidence.events),
  };
}
