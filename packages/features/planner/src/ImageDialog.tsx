import { useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { ASSET_BASE, getPlatform } from '@uma/runtime';
import { Button, Checkbox, Dialog, Segmented, toast } from '@uma/ui';
import type { PlannerCtx } from './context.ts';
import {
  factorText,
  lineageSvg,
  paletteFromDocument,
  svgToPng,
  toDataUrl,
  type ImageNode,
} from './image.ts';
import { m } from './messages.ts';

/** 그림 저장(PLN-12): 범위(조부모까지/현조부까지), 형식(SVG/PNG), 메모·배지 포함 */
export function ImageDialog({
  ctx,
  open,
  onClose,
}: {
  ctx: PlannerCtx;
  open: boolean;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<'top' | 'full'>('top');
  const [format, setFormat] = useState<'svg' | 'png'>('png');
  const [notes, setNotes] = useState(true);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const depth = scope === 'full' ? 4 : 2;
      const max = 2 ** (depth + 1) - 2;
      const nodes: ImageNode[] = [];
      for (const n of ctx.draft) {
        if (n.index > max || !n.cardId || ctx.evaluation.hidden.has(n.index)) continue;
        const card = ctx.card(n.cardId);
        const ev = ctx.evaluation.nodes.get(n.index);
        nodes.push({
          index: n.index,
          name:
            (n.individualId && ctx.individual(n.individualId)?.name) ||
            card?.display.label ||
            n.cardId,
          factor: factorText(n),
          status: ev ? (m.status[ev.status] ?? '') : '',
          ...(n.note ? { note: n.note } : {}),
          ...(n.badge ? { badge: n.badge } : {}),
          image: await toDataUrl(
            new URL(assetUrl('cards', n.cardId, 72, ASSET_BASE), document.baseURI).href,
          ),
          failed: ev?.status === 'blocked',
        });
      }
      const svg = lineageSvg(nodes, depth, paletteFromDocument(), notes);
      const data =
        format === 'svg' ? new Blob([svg], { type: 'image/svg+xml' }) : await svgToPng(svg);
      const r = await getPlatform().files.save({
        suggestedName: `가계도-${scope === 'full' ? '전체' : '조부모까지'}.${format}`,
        data,
        filters: [{ name: format.toUpperCase(), extensions: [format] }],
      });
      if (r.saved) {
        toast.success(m.image.saved);
        onClose();
      }
    } catch {
      toast.error(m.image.failed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={m.image.title}
      footer={
        <Button variant="primary" icon="download" loading={busy} onClick={() => void run()}>
          {m.actions.save}
        </Button>
      }
    >
      <div class="pln-stack">
        <Segmented
          label={m.image.scope}
          value={scope}
          onChange={setScope}
          items={[
            { value: 'top', label: m.image.scopes.top },
            { value: 'full', label: m.image.scopes.full },
          ]}
        />
        <Segmented
          label={m.image.format}
          value={format}
          onChange={setFormat}
          items={[
            { value: 'png', label: 'PNG' },
            { value: 'svg', label: 'SVG' },
          ]}
        />
        <Checkbox checked={notes} onChange={setNotes} label={m.image.notes} />
      </div>
    </Dialog>
  );
}
