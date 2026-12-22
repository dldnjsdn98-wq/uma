import type { MediaId } from '@uma/schema';
import { usePlatform } from '@uma/runtime';
import { Badge, Button, HelpIcon, Panel, toast } from '@uma/ui';
import { commitReceiptNumber, nextReceiptName } from './actions.ts';
import { ERROR_MESSAGES, m } from './messages.ts';
import { canSendToFactors, deps, finishLinked, sendToFactors } from './state.ts';
import type { Work, WorkEntry } from './store.ts';
import { useMediaUrl } from './thumbs.ts';
import { failureOf, running } from './view-state.ts';
import { removedPixels } from './work-store.ts';

const label = (w: Work, mediaId: MediaId) => {
  const i = w.entries.findIndex((e) => e.mediaId === mediaId);
  return i < 0 ? '?' : String(i + 1);
};

export function ResultView({ work }: { work: WorkEntry }) {
  const platform = usePlatform();
  const v = work.value;
  const r = v.result;
  const url = useMediaUrl(r?.mediaId ?? null, 'original');
  const f = failureOf(work.id);
  const busy = !!running.value;

  const savePng = async () => {
    if (!r) return;
    try {
      const blob = await deps().media.get(r.mediaId);
      if (!blob) throw new Error('missing');
      const name = await nextReceiptName(deps());
      const out = await platform.files.save({
        suggestedName: name,
        data: blob,
        filters: [{ name: 'PNG', extensions: ['png'] }],
      });
      if (out.saved) {
        await commitReceiptNumber(deps());
        toast.success(m.result.saved(name));
      }
    } catch {
      toast.error(m.result.saveFailed);
    }
  };
  const toFactors = async () => {
    if (!r) return;
    try {
      await sendToFactors(r.mediaId);
      toast.success(m.result.sentFactors);
    } catch {
      toast.error(m.result.sendFailed);
    }
  };
  const factorsReady = canSendToFactors();

  return (
    <Panel class="receipts-result">
      <div class="receipts-photos__head">
        <strong>{m.result.title}</strong>
        <span class="receipts-spacer" />
        {r && (
          <Button size="sm" icon="download" onClick={() => void savePng()}>
            {m.result.save}
          </Button>
        )}
        {v.link ? (
          <>
            <Button size="sm" onClick={() => finishLinked(work.id, v.link!.returnTo)}>
              {m.result.back}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!r || busy}
              onClick={() => r && finishLinked(work.id, v.link!.returnTo, r.mediaId)}
            >
              {m.result.send}
            </Button>
          </>
        ) : (
          r && (
            <Button
              size="sm"
              disabled={!factorsReady || busy}
              title={factorsReady ? undefined : m.result.unavailable}
              onClick={() => void toFactors()}
            >
              {m.result.toFactors}
            </Button>
          )
        )}
      </div>
      <div class="receipts-status" role="status">
        {busy ? (
          <span>{m.running}</span>
        ) : f ? (
          <span class="uma-field__error">
            {ERROR_MESSAGES[f.code]}
            {f.entries.length > 0 &&
              ` ${m.failedAt(f.entries.map((id) => label(v, id)).join(' → '))}`}
          </span>
        ) : r ? (
          <span class="receipts-summary">
            <span>
              {m.result.order(
                r.order.map((id) => label(v, id)).join(' → '),
                r.manual.some(Boolean),
              )}
            </span>
            <Badge>{m.result.removed(removedPixels(r))}</Badge>
            {r.duplicates.length > 0 && (
              <Badge tone="warn">{m.result.duplicates(r.duplicates.length)}</Badge>
            )}
            <Badge>{m.result.size(r.width, r.height)}</Badge>
            <HelpIcon>{m.result.check}</HelpIcon>
          </span>
        ) : (
          <span class="uma-stat__hint">{v.entries.length >= 2 ? m.stale : m.result.none}</span>
        )}
      </div>
      {r && url && (
        <div class="receipts-output">
          <img src={url} alt={m.result.alt} width={r.width} height={r.height} />
        </div>
      )}
    </Panel>
  );
}
