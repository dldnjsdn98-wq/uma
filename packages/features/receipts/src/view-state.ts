/**
 * 화면 상태(저장하지 않음: 고른 사진, 합치기 실행·실패)와 그 상태를 바꾸거나 토스트로 알리는 동작.
 */
import { signal } from '@preact/signals';
import type { MediaId } from '@uma/schema';
import { toast } from '@uma/ui';
import { addFiles, type AddResult } from './actions.ts';
import { ERROR_MESSAGES, m } from './messages.ts';
import { isCropped } from './presets.ts';
import { runStitch, type RunErrorCode } from './run-stitch.ts';
import { activeWork, deps, ensureWork } from './state.ts';
import type { WorkEntry } from './store.ts';
import { signature } from './work-store.ts';

export const selected = signal<MediaId | null>(null);
export const running = signal<AbortController | null>(null);

interface Failure {
  /** 실행하는 동안 다른 작업이 열릴 수 있어 어느 작업의 것인지 둔다 */
  workId: string;
  /** 실패했을 때의 입력(signature). 사진·영역·순서가 바뀌면 지난 실패다 */
  input: string;
  code: RunErrorCode;
  entries: MediaId[];
}
const failure = signal<Failure | null>(null);

/** 이 작업의 지금 입력에 해당하는 실패 */
export function failureOf({ id, value }: WorkEntry): Failure | null {
  const f = failure.value;
  return f?.workId === id && f.input === signature(value) ? f : null;
}

async function fail(workId: string, code: RunErrorCode, entries: MediaId[]) {
  const work = await deps().works.get(workId);
  if (work) failure.value = { workId, input: signature(work), code, entries };
}

/** 영역 편집을 사용자가 열거나 닫았는지(작업마다). 정하지 않았으면 필요할 때 펼친다 */
const cropChoice = signal<{ workId: string; open: boolean } | null>(null);

export function setCropOpen(workId: string, open: boolean) {
  cropChoice.value = { workId, open };
}

export function cropOpen(work: WorkEntry): boolean {
  const choice = cropChoice.value;
  if (choice?.workId === work.id) return choice.open;
  return !work.value.result && (!!failureOf(work) || !work.value.entries.every(isCropped));
}

/** 사진을 고르면 그 사진의 영역을 보여 준다 */
export function selectPhoto(workId: string, mediaId: MediaId) {
  selected.value = mediaId;
  setCropOpen(workId, true);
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
  cropChoice.value = null; // 성공하면 접히고, 실패하면 다시 펼쳐진다
  failure.value = null;
  try {
    const r = await runStitch(deps(), workId, ctrl.signal).catch(() => ({
      ok: false as const,
      code: 'failed' as const,
      entries: [],
    }));
    if (!r.ok && r.code !== 'aborted') await fail(workId, r.code, r.entries);
  } catch {
    // 실패를 기록할 작업조차 읽지 못했다
    toast.error(ERROR_MESSAGES.failed);
  } finally {
    if (running.value === ctrl) running.value = null;
  }
}
