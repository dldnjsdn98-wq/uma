/**
 * 화면 상태(저장하지 않음)와 화면 조각이 함께 쓰는 동작: 고른 사진, 합치기 실행·실패, 저장 실패 알림.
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
export const failure = signal<{ code: RunErrorCode; entries: MediaId[] } | null>(null);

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
    if (!r.ok && r.code !== 'aborted') failure.value = { code: r.code, entries: r.entries };
  } catch {
    failure.value = { code: 'failed', entries: [] };
  } finally {
    if (running.value === ctrl) running.value = null;
  }
}
