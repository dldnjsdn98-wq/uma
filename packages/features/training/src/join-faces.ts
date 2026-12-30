/**
 * 눌러 본 훈련의 얼굴(TRN-18의 근거). 기록 모듈이 부르므로 덱을 정하는 쪽(`join-deck.ts`)과 나눠 둔다
 * - 유형: 연결한 동안만 기억한다. 앱을 다시 켜면 두어 턴이면 다시 모인다
 * - 서명: 이 기기의 저장소에만 적는다. 육성 기록·로그·백업·AI에 보내는 내용에는 넣지 않는다
 */
import { computed, effect, signal, untracked } from '@preact/signals';
import { createLogger, sameFace } from '@uma/core';
import {
  learnFaces,
  sameSix,
  withFaces,
  withRunFaces,
  type FaceBook,
  type KnownFace,
  type MenuFaces,
  type RunFace,
  type TrainingEntry,
  type TrainingState,
} from '@uma/domain/training';
import { persisted } from '@uma/runtime';
import { catalog } from './data.ts';
import {
  facesStore,
  KNOWN_FACES_MAX,
  runFacesStore,
  type KnownFaces,
  type RunFaces,
} from './store.ts';

const log = createLogger('training');
const known = persisted(facesStore);
const run = persisted(runFacesStore);
const failed = (e: unknown) => log.warn('얼굴 저장 실패', e instanceof Error ? e.name : 'error');

const types = signal<{ session: string; menus: readonly MenuFaces[] } | null>(null);
/** 되돌려 앞 기록에 붙인 기록 → 앞 기록. 되돌리는 사이에 본 얼굴도 앞 기록의 것이다 */
const joinedTo = new Map<string, string>();
const owner = (session: string | null) => (session && joinedTo.get(session)) || session;
export const typesOf = (session: string | null): readonly MenuFaces[] =>
  types.value && types.value.session === owner(session) ? types.value.menus : [];
export const runFacesOf = (session: string | null): readonly RunFace[] =>
  session && run.value.value.session === owner(session) ? run.value.value.faces : [];

export const supportType = (id: string) => catalog.value?.support(id)?.type ?? null;
export const faceBook = computed<FaceBook>(() => ({
  known: known.value.value.known,
  same: sameFace,
  personOf: (id) => catalog.value?.support(id)?.characterId ?? null,
}));

export function noteFaces(
  id: string | null,
  read: Parameters<typeof withFaces>[2],
  turn: number | null,
  conn: string,
): void {
  const session = owner(id);
  if (!session || turn == null) return;
  // 인식기의 key는 연결마다 처음부터 다시 시작한다
  const e = { ...read, key: `${conn}-${read.key}` };
  const had = types.peek();
  const menus = had?.session === session ? had.menus : [];
  const next = withFaces(menus, turn, e);
  if (next !== menus) types.value = { session, menus: next };

  // 아직 못 읽었으면 저장된 것을 빈 것으로 덮지 않게 기다린다
  if (!run.loaded.peek()) return;
  const saved = run.value.peek();
  const faces = saved.session === session ? saved.faces : [];
  const more = withRunFaces(faces, turn, e, sameFace);
  if (more !== faces) void run.set({ session, faces: more }).catch(failed);
}

/** 고른 연결에서 본 것만 */
export const seenIn = (
  faces: readonly RunFace[],
  mine: (visit: string) => boolean,
): readonly RunFace[] =>
  faces.flatMap((x) => {
    const seen = x.seen.filter((v) => mine(v.visit));
    return seen.length ? [{ ...x, seen }] : [];
  });
/** 이 연결들에서 본 자리인지 */
export const visitIn = (conns: readonly string[]) => (visit: string) =>
  conns.some((c) => visit.startsWith(`${c}-`));

/** 읽은 시작 화면마다 그때의 연결(최근 몇 개). 앱을 다시 켜면 모른다 */
const starts = signal<readonly { key: string; conn: string }[]>([]);
const STARTS_MAX = 5;
export function noteStart(key: string, conn: string): void {
  const had = starts.peek().find((x) => x.key === key);
  if (had?.conn === conn) return;
  starts.value = [...starts.peek().filter((x) => x !== had), { key, conn }].slice(-STARTS_MAX);
}

/** 이 육성이 익힌 것을 되돌린 목록 */
function unlearned({ known: list, last }: KnownFaces): readonly KnownFace[] {
  if (!last) return list;
  const touched = new Set([...last.added, ...last.was.map((x) => x.face)]);
  return [...last.was, ...list.filter((x) => !touched.has(x.face))];
}
const sameList = (a: readonly KnownFace[], b: readonly KnownFace[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/** 앱 시작 때 한 번. 기록 모듈의 값은 받아서 쓴다: 서로 불러오지 않는다. 저장에 실패해도 거듭 돌지 않게 익힌 것은 지켜보지 않는다 */
export function wireFaces(now: {
  id: () => string | null;
  log: () => readonly TrainingEntry[];
  state: () => TrainingState;
}): () => void {
  const save = (next: KnownFaces) => untracked(() => void known.set(next).catch(failed));
  const offs = [
    /**
     * 익히기: 시작 화면에서 6장을 모두 읽은 기록에서, **그 화면을 본 연결이 이어지는 동안** 본 얼굴만. 끊거나 멈췄다 이은 뒤의 것은
     * 다른 육성의 얼굴일 수 있다
     */
    effect(() => {
      const session = now.id();
      const seen = now.log().find((e) => e.kind === 'deck-seen' && !e.fromEvent);
      const start = seen && starts.value.find((x) => x.key === seen.key);
      if (!session || !start || seen.kind !== 'deck-seen') return;
      if (!known.loaded.value || !catalog.value) return;
      const faces = seenIn(runFacesOf(session), visitIn([start.conn]));
      const read = (seen.deck.supports ?? []).flatMap((id) => id ?? []);
      if (!faces.length || read.length !== 6 || !sameSix(read, now.state().deck.supports)) return;
      const cur = known.value.peek();
      const mine = cur.last?.session === session;
      const next = learnFaces(faceBook.peek(), faces, read, supportType).slice(-KNOWN_FACES_MAX);
      if (sameList(next, cur.known)) return;
      // 이 육성을 시작하기 전과 견줘 바뀐 것만 남긴다
      const base = mine ? unlearned(cur) : cur.known;
      const added = next.flatMap((x) => (base.some((b) => b.face === x.face) ? [] : [x.face]));
      const kept = new Map(next.map((x) => [x.face, x.people.join()]));
      const was = base.filter((b) => kept.get(b.face) !== b.people.join());
      save({ known: next, last: { session, deck: read, added, was } });
    }),
    // 그 덱을 잘못 읽었다(사용자가 고침): 끝낸 뒤나 앱을 다시 켠 뒤에 고쳐도 되돌린다
    effect(() => {
      const session = now.id();
      const { supports } = now.state().deck;
      if (!known.loaded.value) return;
      const cur = known.value.peek();
      if (cur.last?.session === session && !sameSix(cur.last!.deck, supports))
        save({ known: unlearned(cur).slice(-KNOWN_FACES_MAX), last: null });
    }),
    // 끝난 육성의 얼굴은 더 쓰지 않는다. 익힌 것은 남는다
    effect(() => {
      if (!run.loaded.value || !now.state().ended) return;
      const id = now.id();
      untracked(() => void (id && forgetFaces(id)));
    }),
  ];
  return () => offs.forEach((off) => off());
}

function clearRunFaces(): void {
  void run.set({ session: null, faces: [] }).catch(failed);
}
/** 갈라질 때 앞 기록에 두고 온 얼굴. 되돌리면 다시 붙인다 */
let parked: RunFaces | null = null;
/** 기록이 갈라졌다: 이 연결들에서 본 얼굴은 새 기록의 것이다 */
export function splitFaces(from: string, to: string, conns: readonly string[]): void {
  const here = visitIn(conns);
  if (types.peek()?.session === from)
    types.value = { session: to, menus: typesOf(from).filter((x) => here(x.visit)) };
  const saved = run.value.peek();
  parked = null;
  if (saved.session !== from) return;
  parked = { session: from, faces: seenIn(saved.faces, (v) => !here(v)) };
  void run.set({ session: to, faces: seenIn(saved.faces, here) }).catch(failed);
}
/** [되돌리기]: 갈라진 기록의 얼굴은 모두 앞 기록의 것이다. 기록을 바꾸기 전에 부른다 */
export function joinFaces(from: string, to: string): void {
  if (types.peek()?.session === from) types.value = { session: to, menus: types.peek()!.menus };
  const saved = run.value.peek();
  joinedTo.set(from, to);
  if (saved.session !== from) return;
  const faces = (parked?.session === to ? parked.faces : []).map((x) => ({ ...x }));
  for (const x of saved.faces) {
    const had = faces.find((f) => sameFace(f.face, x.face));
    if (had) had.seen = [...had.seen, ...x.seen];
    else faces.push({ ...x });
  }
  parked = null;
  void run.set({ session: to, faces }).catch(failed);
}
/** 기록을 지웠다 */
export function forgetFaces(session: string): void {
  // 되돌려 붙인 기록을 지우는 것이면 얼굴은 앞 기록의 것이다
  if (run.value.peek().session === session) clearRunFaces();
}
