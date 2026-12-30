/**
 * 눌러 본 훈련의 얼굴(TRN-18의 근거). 기록 모듈이 부르므로 덱을 정하는 쪽(`join-deck.ts`)과 나눠 둔다
 * - 유형: 연결한 동안만 기억한다. 앱을 다시 켜면 두어 턴이면 다시 모인다
 * - 서명: 이 기기의 저장소에만 적는다. 육성 기록·로그·백업·AI에 보내는 내용에는 넣지 않는다
 */
import { computed, effect, signal, untracked } from '@preact/signals';
import { createLogger, sameFace } from '@uma/core';
import {
  learnFaces,
  withFaces,
  withRunFaces,
  type FaceBook,
  type MenuFaces,
  type RunFace,
  type TrainingEntry,
  type TrainingState,
} from '@uma/domain/training';
import { persisted } from '@uma/runtime';
import { catalog } from './data.ts';
import { facesStore, KNOWN_FACES_MAX, runFacesStore } from './store.ts';

const log = createLogger('training');
const known = persisted(facesStore);
const run = persisted(runFacesStore);
const failed = (e: unknown) => log.warn('얼굴 저장 실패', e instanceof Error ? e.name : 'error');

const types = signal<{ session: string; menus: readonly MenuFaces[] } | null>(null);
export const typesOf = (session: string | null): readonly MenuFaces[] =>
  types.value && types.value.session === session ? types.value.menus : [];
export const runFacesOf = (session: string | null): readonly RunFace[] =>
  session && run.value.value.session === session ? run.value.value.faces : [];

export const supportType = (id: string) => catalog.value?.support(id)?.type ?? null;
export const faceBook = computed<FaceBook>(() => ({
  known: known.value.value.known,
  same: sameFace,
  personOf: (id) => catalog.value?.support(id)?.characterId ?? null,
}));

export function noteFaces(
  session: string | null,
  read: Parameters<typeof withFaces>[2],
  turn: number | null,
  conn: string,
): void {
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
/** 이 연결에서 본 자리인지 */
export const visitOf = (conn: string) => (visit: string) => visit.startsWith(`${conn}-`);

/** 마지막으로 읽은 시작 화면: 그 기록의 key와 그때의 연결. 앱을 다시 켜면 모른다 */
const started = signal<{ key: string; conn: string } | null>(null);
export function noteStart(key: string, conn: string): void {
  const had = started.peek();
  if (had?.key !== key || had.conn !== conn) started.value = { key, conn };
}

/** 앱 시작 때 한 번. 기록 모듈의 값은 받아서 쓴다: 서로 불러오지 않는다 */
export function wireFaces(now: {
  id: () => string | null;
  log: () => readonly TrainingEntry[];
  state: () => TrainingState;
}): () => void {
  const offs = [
    /**
     * 익히기: 시작 화면에서 6장을 모두 읽은 기록에서, **그 화면을 본 연결이 이어지는 동안** 본 얼굴만. 끊거나 멈췄다 이은 뒤의 것은
     * 다른 육성의 얼굴일 수 있다. 저장에 실패해도 거듭 돌지 않게, 익힌 것은 여기서 지켜보지 않는다
     */
    effect(() => {
      const start = started.value;
      const entry = start && now.log().find((e) => e.key === start.key);
      if (!known.loaded.value || !catalog.value || entry?.kind !== 'deck-seen') return;
      const faces = seenIn(runFacesOf(now.id()), visitOf(start!.conn));
      const read = entry.deck.supports ?? [];
      if (!faces.length || read.length !== 6 || !read.every(Boolean)) return;
      const was = known.value.peek().known;
      const { supports } = now.state().deck;
      const next = read.every((x, i) => x === supports[i])
        ? learnFaces(faceBook.peek(), faces, read, supportType)
        : // 사용자가 덱을 고쳤다: 잘못 읽은 덱으로 이미 익혔을 수 있다
          was.filter((x) => !faces.some((f) => sameFace(x.face, f.face)));
      if (next.length === was.length && next.every((x, i) => x === was[i])) return;
      untracked(() => void known.set({ known: next.slice(-KNOWN_FACES_MAX) }).catch(failed));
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
/** 기록이 갈라지거나 되돌려졌다: 이 연결에서 본 얼굴은 옮겨 간 기록의 것이다. 앞 기록의 것은 더 모으지 않으므로 두지 않는다 */
export function moveFaces(from: string, to: string, conn: string): void {
  const here = visitOf(conn);
  const menus = typesOf(from).filter((x) => here(x.visit));
  if (types.peek()?.session === from) types.value = { session: to, menus };
  const saved = run.value.peek();
  if (saved.session !== from) return;
  void run.set({ session: to, faces: seenIn(saved.faces, here) }).catch(failed);
}
/** 기록을 지웠다 */
export function forgetFaces(session: string): void {
  if (run.value.peek().session === session) clearRunFaces();
}
