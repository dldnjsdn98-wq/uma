/**
 * 눌러 본 훈련의 얼굴(TRN-18의 근거). 기록 모듈이 부르므로 덱을 정하는 쪽(`join-deck.ts`)과 나눠 둔다
 * - 유형: 연결한 동안만 기억한다. 앱을 다시 켜면 두어 턴이면 다시 모인다
 * - 서명: 이 기기의 저장소에만 적는다. 육성 기록·로그·백업·AI에 보내는 내용에는 넣지 않는다
 */
import { computed, effect, signal, untracked } from '@preact/signals';
import { createLogger, sameFace } from '@uma/core';
import {
  joinedAt,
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

/** 그 기록의 시작 화면에서 읽은 6장. 다 읽지 못했거나 지금 덱이 그것과 다르면 null */
export function deckRead(
  entries: readonly TrainingEntry[],
  supports: readonly (string | null)[],
): readonly string[] | null {
  const rejected = new Set(entries.flatMap((e) => (e.kind === 'reject' ? [e.target] : [])));
  const slots: (string | null)[] = [null, null, null, null, null, null];
  for (const e of entries)
    if (e.kind === 'deck-seen' && !e.fromEvent && !rejected.has(e.key))
      slots.forEach((id, i) => (slots[i] = id ?? e.deck.supports?.[i] ?? null));
  const six = slots.filter((id) => id !== null);
  return six.length === 6 && six.every((id, i) => id === supports[i]) ? six : null;
}

/** 앱 시작 때 한 번. 기록 모듈의 값은 받아서 쓴다: 서로 불러오지 않는다 */
export function wireFaces(now: {
  id: () => string | null;
  log: () => readonly TrainingEntry[];
  state: () => TrainingState;
  /** 시작 화면을 본 연결이 그대로 이어지고 있음. 끊었다 이은 뒤의 얼굴은 다른 육성의 것일 수 있다 */
  steady: () => boolean;
}): () => void {
  const offs = [
    effect(() => {
      const id = now.id();
      const faces = runFacesOf(id);
      if (!faces.length || !known.loaded.value) return;
      const s = now.state();
      if (!s.startSeen || joinedAt(s) != null || !now.steady()) return;
      const deck = deckRead(now.log(), s.deck.supports);
      if (!deck) return;
      const was = known.value.value.known;
      const next = learnFaces(faceBook.value, faces, deck, supportType);
      if (next !== was)
        untracked(() => void known.set({ known: next.slice(-KNOWN_FACES_MAX) }).catch(failed));
    }),
    // 끝난 육성의 얼굴은 더 쓰지 않는다. 익힌 것은 남는다
    effect(() => {
      if (now.state().ended && runFacesOf(now.id()).length) untracked(clearRunFaces);
    }),
  ];
  return () => offs.forEach((off) => off());
}

function clearRunFaces(): void {
  void run.set({ session: null, faces: [] }).catch(failed);
}
/** 기록을 지웠다 */
export function forgetFaces(session: string): void {
  if (run.value.peek().session === session) clearRunFaces();
}
