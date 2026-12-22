/**
 * 화면 상태(저장하지 않음: 고른 사진, 합치기 실행·실패)와 그 상태를 바꾸거나 토스트로 알리는 동작.
 */
import { signal } from '@preact/signals';
import type { MediaId } from '@uma/schema';
import { toast } from '@uma/ui';
import { addFiles, type AddResult } from './actions.ts';
import { m } from './messages.ts';
import { runStitch, type RunErrorCode } from './run-stitch.ts';
import { activeWork, deps, ensureWork } from './state.ts';

export const selected = signal<MediaId | null>(null);
export const running = signal<AbortController | null>(null);
/** 마지막 합치기 실패. 실행하는 동안 다른 작업이 열릴 수 있어 어느 작업의 것인지 함께 둔다 */
const failure = signal<{ workId: string; code: RunErrorCode; entries: MediaId[] } | null>(null);

/** 이 작업의 실패(다른 작업의 실패면 null) */
export const failureOf = (workId: string) =>
  failure.value?.workId === workId ? failure.value : null;

export function clearFailure(workId: string) {
  if (failureOf(workId)) failure.value = null;
}

function report(r: AddResult) {
  if (r.added) toast.success(m.added(r.added));
  if (r.rejected) toast.error(m.rejected(r.rejected));
  if (r.tooLarge) toast.error(m.tooLarge(r.tooLarge));
  if (r.duplicate) toast.show(m.duplicate(r.duplicate));
  if (r.full) toast.error(m.full(r.full));
}

export async function addToActive(files: readonly Blob[]) {
  if (!files.length) return;
  try {
    const id = activeWork.value?.id ?? (await ensureWork());
    report(await addFiles(deps(), id, files));
  } catch {
    toast.error(m.addFailed);
  }
}

/** 저장 실패는 토스트로만 알린다(입력은 화면에 남아 있다) */
export function save<T>(p: Promise<T>): void {
  p.catch(() => toast.error(m.saveError));
}

export async function run(workId: string) {
  const ctrl = new AbortController();
  running.value = ctrl;
  failure.value = null;
  try {
    const r = await runStitch(deps(), workId, ctrl.signal);
    if (!r.ok && r.code !== 'aborted') failure.value = { workId, code: r.code, entries: r.entries };
  } catch {
    failure.value = { workId, code: 'failed', entries: [] };
  } finally {
    if (running.value === ctrl) running.value = null;
  }
}
