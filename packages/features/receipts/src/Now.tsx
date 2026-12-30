import type { MediaId } from '@uma/schema';
import { usePlatform } from '@uma/runtime';
import { Button, HelpIcon, PageHeader, toast, type ButtonProps } from '@uma/ui';
import { commitReceiptNumber, nextReceiptName } from './actions.ts';
import { ERROR_MESSAGES, m } from './messages.ts';
import { planOf, type PrimaryAction } from './plan.ts';
import { canSendToFactors, deps, finishLinked, sendToFactors } from './state.ts';
import type { StitchSummary, Work, WorkEntry } from './store.ts';
import { failureOf, run, running } from './view-state.ts';
import { removedPixels } from './work-store.ts';

const label = (w: Work, mediaId: MediaId) => {
  const i = w.entries.findIndex((e) => e.mediaId === mediaId);
  return i < 0 ? '?' : String(i + 1);
};
const sequence = (w: Work, ids: readonly MediaId[]) => ids.map((id) => label(w, id)).join(' → ');

/** 합친 순서와, 뺀 것·만든 크기 */
function Summary({ work, result: r }: { work: Work; result: StitchSummary }) {
  return (
    <div class="receipts-summary">
      <div class="receipts-line">
        <span>{m.result.order(sequence(work, r.order), r.manual.some(Boolean))}</span>
        <HelpIcon>{m.result.check}</HelpIcon>
      </div>
      <span class="uma-muted">
        {m.result.made(removedPixels(r), r.width, r.height)}
        {r.duplicates.length > 0 && ` ${m.result.duplicates(r.duplicates.length)}`}
      </span>
    </div>
  );
}

/** 지금 할 일: 문장 제목, 결과나 실패 사유, 큰 버튼 하나와 그다음 선택 */
export function Now(props: { work: WorkEntry; changed: boolean; onAdd: () => void }) {
  const { work, changed, onAdd } = props;
  const platform = usePlatform();
  const v = work.value;
  const r = v.result;
  const busy = running.value;
  const failure = failureOf(work);
  const plan = planOf({ work: v, failed: !!failure, factorsReady: canSendToFactors() });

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
  const back = (composite?: MediaId) => v.link && finishLinked(work.id, v.link.returnTo, composite);

  const PRIMARY: Record<PrimaryAction, ButtonProps> = {
    add: { icon: 'plus', children: m.add, onClick: onAdd },
    merge: { icon: 'receipt', children: m.run, onClick: () => void run(work.id) },
    send: { children: m.result.send, onClick: () => back(r?.mediaId) },
    factors: { children: m.result.toFactors, onClick: () => void toFactors() },
    save: { icon: 'download', children: m.result.save, onClick: () => void savePng() },
  };

  return (
    <>
      <PageHeader
        kind="sentence"
        title={busy ? m.now.running : plan.title}
        extra={<HelpIcon>{m.captureHelp}</HelpIcon>}
        note={
          v.link?.individualName
            ? m.works.individual(v.link.individualName)
            : v.link && m.works.linked
        }
      />
      <div class="receipts-status" role="status">
        {busy ? (
          <span class="uma-visually-hidden">{m.now.running}</span>
        ) : failure ? (
          <span class="uma-field__error">
            {ERROR_MESSAGES[failure.code]}
            {failure.entries.length > 0 && (
              <>
                {' '}
                <span class="receipts-status__photos">
                  {m.failedAt(sequence(v, failure.entries))}
                </span>
              </>
            )}
          </span>
        ) : r ? (
          <Summary work={v} result={r} />
        ) : (
          changed && <span class="uma-muted">{m.now.changed}</span>
        )}
      </div>
      <div class="receipts-actions">
        {busy ? (
          <Button size="lg" block onClick={() => busy.abort()}>
            {m.cancel}
          </Button>
        ) : (
          <Button
            variant="primary"
            size="lg"
            block
            disabled={plan.blocked}
            {...PRIMARY[plan.primary]}
          />
        )}
        {!busy && r && plan.primary !== 'save' && <Button size="lg" block {...PRIMARY.save} />}
        {v.link && (
          <Button size="lg" block onClick={() => back()}>
            {m.result.back}
          </Button>
        )}
      </div>
    </>
  );
}
