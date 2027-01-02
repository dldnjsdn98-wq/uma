/**
 * 구입 화면 가져오기(SPB-02): 사진 OCR(기기 안) → 글자 → 후보. 글자를 직접 붙여 넣어도 된다.
 * 사진은 메모리에서만 읽고 저장·전송하지 않는다.
 */
import { useSignal } from '@preact/signals';
import { createLogger } from '@uma/core';
import {
  isPossibleCost,
  joinOcrRows,
  parsePurchaseScreen,
  readPurchasePhoto,
  type PurchaseRead,
} from '@uma/domain/budget';
import { ASSET_BASE, usePlatform } from '@uma/runtime';
import { Button, Drawer, Field, toast } from '@uma/ui';
import type { BudgetData } from './data.ts';
import { m } from './messages.ts';
import { mergeReads } from './model.ts';
import { shownRun, updatePlan } from './save.ts';

const log = createLogger('skill-budget');

export function ImportDrawer({
  open,
  onClose,
  data,
}: {
  open: boolean;
  onClose: () => void;
  data: BudgetData;
}) {
  const platform = usePlatform();
  const text = useSignal('');
  const progress = useSignal<string | null>(null);

  const parseText = (value: string) =>
    parsePurchaseScreen(value, data.names, (id, cost) => isPossibleCost(data.index, id, cost));

  /** run = 읽기 시작할 때 보이던 육성. 사진을 읽는 동안 육성이 바뀔 수 있다 */
  const add = async (
    source: 'photo' | 'text',
    reads: readonly PurchaseRead[],
    run: string | null,
  ) => {
    if (reads.length === 0) {
      toast.error(m.import.none);
      return;
    }
    let added = 0;
    let conflicts = 0;
    let owned = 0;
    try {
      await updatePlan((s) => {
        const r = mergeReads(s, reads, source, data.index.byId);
        added = r.added;
        conflicts = r.conflicts;
        owned = r.owned;
        return r.state;
      }, run);
    } catch {
      toast.error(m.saveFailed);
      return;
    }
    if (added || !owned) toast.success(m.import.added(added));
    if (owned) toast.show(m.import.owned(owned));
    if (conflicts) toast.show(m.import.conflicts(conflicts));
  };

  const readPhotos = async () => {
    const run = shownRun();
    const files = await platform.files.open({
      multiple: true,
      filters: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (files.length === 0) return;
    try {
      // OCR 엔진(tesseract.js)은 무거워서 필요할 때만 불러온다
      const { ocrEngine } = await import('@uma/workers/ocr');
      // tesseract Worker에 넘기는 경로는 절대 URL이어야 한다
      const base = new URL(`${ASSET_BASE}/`, document.baseURI).href.replace(/\/$/, '');
      const ocr = ocrEngine(base);
      const rows: string[] = [];
      const reads: PurchaseRead[] = [];
      for (let i = 0; i < files.length; i++) {
        progress.value = m.import.reading(i + 1, files.length);
        const res = await ocr.recognize(files[i]!, { psm: 11 });
        rows.push(...joinOcrRows(res.lines));
        reads.push(...readPurchasePhoto(res.lines, data.names, data.index));
      }
      const joined = rows.join('\n');
      text.value = text.value ? `${text.value}\n${joined}` : joined;
      await add('photo', reads, run);
    } catch (e) {
      log.warn('구입 화면 OCR 실패', e instanceof Error ? e.message : 'unknown');
      toast.error(m.import.failed);
    } finally {
      progress.value = null;
    }
  };

  return (
    <Drawer open={open} onClose={onClose} title={m.import.title}>
      <div class="spb-stack">
        <Field label={m.import.photos} help={m.import.photosHelp}>
          {() => (
            <div class="spb-row">
              <Button icon="image" onClick={readPhotos} loading={progress.value != null}>
                {m.import.read}
              </Button>
              {progress.value && (
                <span class="uma-muted" role="status">
                  {progress.value}
                </span>
              )}
            </div>
          )}
        </Field>
        <Field label={m.import.text} help={m.import.textHelp}>
          {(id) => (
            <textarea
              id={id}
              class="uma-input spb-text"
              rows={10}
              value={text.value}
              spellcheck={false}
              onInput={(e) => (text.value = (e.target as HTMLTextAreaElement).value)}
            />
          )}
        </Field>
        <div class="spb-row">
          <Button
            variant="primary"
            icon="plus"
            disabled={!text.value.trim()}
            onClick={() => void add('text', parseText(text.value), shownRun())}
          >
            {m.import.parse}
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
