import { useEffect, useRef } from 'preact/hooks';
import { usePlatform } from '@uma/runtime';
import { Button, EmptyState, HelpIcon, PageHeader, Panel, toast } from '@uma/ui';
import { imagesFromClipboard } from '@uma/workers/image-io';
import { CropEditor } from './CropEditor.tsx';
import { m } from './messages.ts';
import { PhotoList } from './PhotoList.tsx';
import { cropTooSmall } from './presets.ts';
import { ResultView } from './ResultView.tsx';
import { activeWork, ensureWork, loaded } from './state.ts';
import { addToActive, clearFailure, run, running, selected } from './view-state.ts';
import { usedEntries } from './work-store.ts';
import { WorkBar } from './WorkBar.tsx';
import './receipts.css';

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'];

export default function ReceiptsPage() {
  const platform = usePlatform();
  const work = activeWork.value;

  useEffect(() => {
    if (loaded.value && !work) void ensureWork().catch(() => toast.error(m.saveError));
  }, [loaded.value, work]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = imagesFromClipboard(e);
      if (!files.length || running.value) return;
      e.preventDefault();
      void addToActive(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // 입력이 바뀌면 그 작업의 지난 실패 표시를 지운다(다른 작업으로 옮겨 간 것은 바뀐 것이 아니다)
  const input = work ? JSON.stringify([work.value.entries, work.value.cuts, work.value.mode]) : '';
  const shown = useRef({ id: work?.id, input });
  useEffect(() => {
    const same = shown.current.id === work?.id;
    if (work && same && shown.current.input !== input && !running.value) clearFailure(work.id);
    shown.current = { id: work?.id, input };
  }, [work?.id, input]);

  const pick = async () => {
    try {
      const files = await platform.files.open({
        multiple: true,
        filters: [{ name: '이미지', extensions: IMAGE_EXTS }],
      });
      await addToActive(files);
    } catch {
      toast.error(m.addFailed);
    }
  };

  const entries = work?.value.entries ?? [];
  const current = entries.find((e) => e.mediaId === selected.value) ?? entries[0];
  const busy = running.value;
  const used = work ? usedEntries(work.value) : [];

  return (
    <div class="receipts-page">
      <PageHeader
        title={m.title}
        extra={<HelpIcon>{m.captureHelp}</HelpIcon>}
        actions={
          // 빈 작업에서는 본문 빈 상태의 [사진 추가] 하나만 둔다(머리 중복 없음)
          entries.length === 0 && !busy ? undefined : busy ? (
            <Button icon="close" onClick={() => busy.abort()}>
              {m.cancel}
            </Button>
          ) : (
            <>
              <Button icon="plus" onClick={() => void pick()} disabled={!work}>
                {m.add}
              </Button>
              <Button
                variant="primary"
                icon="receipt"
                disabled={!work || used.length < 2 || used.some((e) => cropTooSmall(e.crop))}
                onClick={() => work && void run(work.id)}
              >
                {work?.value.result ? m.rerun : m.run}
              </Button>
            </>
          )
        }
      />
      {work && <WorkBar work={work} />}
      {work && entries.length === 0 ? (
        <Panel>
          <EmptyState
            icon="receipt"
            title={m.empty}
            action={
              <Button variant="primary" icon="plus" onClick={() => void pick()}>
                {m.add}
              </Button>
            }
          />
        </Panel>
      ) : (
        work &&
        current && (
          <div class="receipts-grid">
            <div class="receipts-side">
              <PhotoList work={work} onAdd={() => void pick()} />
              <CropEditor work={work} entry={current} />
            </div>
            <ResultView work={work} />
          </div>
        )
      )}
    </div>
  );
}
