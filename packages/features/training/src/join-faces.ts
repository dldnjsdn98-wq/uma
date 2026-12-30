/**
 * 눌러 본 훈련의 얼굴(TRN-18의 근거). 앱을 다시 켜면 두어 턴이면 다시 모여 기록에는 적지 않는다. 기록 모듈이 부르므로
 * 덱을 정하는 쪽(`join-deck.ts`)과 나눠 둔다
 */
import { signal } from '@preact/signals';
import { withFaces, type MenuFaces } from '@uma/domain/training';

const seen = signal<{ session: string; menus: readonly MenuFaces[] } | null>(null);

export const facesOf = (session: string | null): readonly MenuFaces[] =>
  seen.value && seen.value.session === session ? seen.value.menus : [];

export function noteFaces(
  session: string | null,
  read: Parameters<typeof withFaces>[2],
  turn: number | null,
  conn: string,
): void {
  if (!session || turn == null) return;
  const had = seen.peek();
  const menus = had?.session === session ? had.menus : [];
  // 인식기의 key는 연결마다 처음부터 다시 시작한다
  const next = withFaces(menus, turn, { ...read, key: `${conn}-${read.key}` });
  if (next !== menus) seen.value = { session, menus: next };
}
