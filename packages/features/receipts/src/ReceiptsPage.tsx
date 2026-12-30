import { useEffect, useRef } from 'preact/hooks';
import { usePlatform } from '@uma/runtime';
import { toast } from '@uma/ui';
import { imagesFromClipboard } from '@uma/workers/image-io';
import { CropEditor } from './CropEditor.tsx';
import { m } from './messages.ts';
import { Now } from './Now.tsx';
import { PhotoList } from './PhotoList.tsx';
import { ResultView } from './ResultView.tsx';
import { activeWork, ensureWork, loaded } from './state.ts';
import { useHeldSpace } from './use-held-space.ts';
import { addToActive, failureOf, running, selected } from './view-state.ts';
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

  // 이 화면에서 본 결과가 입력을 고쳐 무효가 된 작업: 다시 합칠 때까지 결과 자리를 지킨다
  const result = work?.value.result ?? null;
  const seen = useRef<string>();
  if (work && result) seen.current = work.id;
  const changed =
    !!work &&
    !result &&
    seen.current === work.id &&
    work.value.entries.length > 1 &&
    !failureOf(work);
  const now = useHeldSpace(!!result, changed);
  const output = useHeldSpace(!!result, changed);

  if (!work) return <h1 class="uma-visually-hidden">{m.title}</h1>;
  const { entries } = work.value;
  const current = entries.find((e) => e.mediaId === selected.value) ?? entries[0];

  return (
    <div class="receipts-page">
      <div class="receipts-now" {...now}>
        <Now work={work} changed={changed} onAdd={() => void pick()} />
      </div>
      <div class="receipts-result" hidden={!result && !changed} {...output}>
        {(result || changed) && <ResultView work={work} result={result} />}
      </div>
      <div class="receipts-edit">
        {current && <PhotoList work={work} onAdd={() => void pick()} />}
        {current && <CropEditor work={work} entry={current} />}
        <WorkBar work={work} />
      </div>
    </div>
  );
}
