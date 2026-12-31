import { Button } from '@uma/ui';
import { m } from './messages.ts';
import type { StitchSummary, WorkEntry } from './store.ts';
import { useMediaUrl } from './thumbs.ts';
import { run, running } from './view-state.ts';

/** 합친 그림(없으면 다시 합칠 때까지 자리만). 무엇을 했는지와 보내기·저장은 맨 위(Now)에 있다 */
export function ResultView({ work, result }: { work: WorkEntry; result: StitchSummary | null }) {
  const url = useMediaUrl(result?.mediaId ?? null, 'original');
  return (
    <section class="receipts-section" aria-labelledby="receipts-result">
      <div class="receipts-head">
        <h2 class="uma-heading" id="receipts-result">
          {m.result.title}
        </h2>
        {result && (
          <Button
            size="sm"
            variant="ghost"
            disabled={!!running.value}
            onClick={() => void run(work.id)}
          >
            {m.rerun}
          </Button>
        )}
      </div>
      {!result && <p class="receipts-note uma-muted">{m.result.again}</p>}
      {result && url && (
        <div class="receipts-output" role="region" aria-label={m.result.alt} tabIndex={0}>
          <img src={url} alt={m.result.alt} width={result.width} height={result.height} />
        </div>
      )}
    </section>
  );
}
