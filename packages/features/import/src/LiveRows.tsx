/** 실시간 인식 검토 행(CAP-07): 보유 말·서포트 한 줄과 인자 한 줄 */
import { useEffect, useRef } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { RgbaPixels } from '@uma/capture';
import type { LimitBreak } from '@uma/schema';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Checkbox, HelpIcon, ImageCard, Input, LimitBreakMarks, Select } from '@uma/ui';
import { catalog } from './catalog.ts';
import {
  chooseCandidate,
  editFactor,
  editLimitBreak,
  factorConfident,
  factorName,
  factorStars,
  isNewRow,
  isPicked,
  ownId,
  ownLimitBreak,
  ownScore,
  togglePick,
  type FactorRow,
  type OwnRow,
} from './live-review.ts';
import { live, ownedNow } from './live-state.ts';
import { m } from './messages.ts';

/** RGBA 썸네일(메모리) */
export function Thumb({
  img,
  label,
  class: cls = 'import-live__thumb',
}: {
  img?: RgbaPixels | undefined;
  label: string;
  class?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !img) return;
    c.width = img.width;
    c.height = img.height;
    c.getContext('2d')!.putImageData(
      new ImageData(new Uint8ClampedArray(img.data), img.width, img.height),
      0,
      0,
    );
  }, [img]);
  return img ? (
    <canvas ref={ref} class={cls} role="img" aria-label={label} />
  ) : (
    <span class={cls} />
  );
}

const LB_OPTIONS = [
  { value: 'null', label: m.live.lbUnknown },
  ...[0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: `${n}돌` })),
];

export function OwnRowView({ row, target }: { row: OwnRow; target: 'cards' | 'supports' }) {
  const s = live.value;
  const cat = catalog.value;
  const id = ownId(row);
  const name = cat?.byId[target].get(id)?.label ?? id;
  const lb = ownLimitBreak(row);
  return (
    <div class="import-row import-live__row">
      <Checkbox
        checked={isPicked(s, row)}
        onChange={(on) => (live.value = togglePick(live.value, row.key, on))}
        label={<span class="uma-visually-hidden">{m.review.pick(name)}</span>}
      />
      <Thumb img={row.thumb} label={m.review.thumbAlt} />
      <ImageCard
        src={assetUrl(target, id, 72, ASSET_BASE)}
        alt={name}
        size={48}
        ratio={target === 'supports' ? 0.75 : 1}
      />
      <div class="import-row__body">
        <strong>{name}</strong>
        <div class="import-row__meta">
          <Badge tone={ownScore(row) >= s.threshold ? 'ok' : 'warn'}>
            {m.live.score(Math.round(ownScore(row) * 100))}
          </Badge>
          {ownedNow.value && isNewRow(row, ownedNow.value) && (
            <Badge tone="accent" icon="plus">
              {m.live.newBadge}
            </Badge>
          )}
          {target === 'supports' && <LimitBreakMarks value={lb} />}
        </div>
      </div>
      <div class="import-live__controls">
        {target === 'supports' && (
          <Select
            label={m.live.limitBreak}
            value={String(lb)}
            options={LB_OPTIONS}
            onChange={(v) =>
              (live.value = editLimitBreak(
                live.value,
                row.key,
                (v === 'null' ? null : Number(v)) as LimitBreak,
              ))
            }
          />
        )}
        {row.alternatives.length > 1 && (
          <Select
            label={m.review.alternative}
            value={id}
            options={row.alternatives.map((a) => ({
              value: a.id,
              label: `${cat?.byId[target].get(a.id)?.label ?? a.id} · ${Math.round(a.score * 100)}%`,
            }))}
            onChange={(v) => (live.value = chooseCandidate(live.value, row.key, v))}
          />
        )}
      </div>
    </div>
  );
}

export const STAR_OPTIONS = [1, 2, 3].map((n) => ({ value: String(n), label: '★'.repeat(n) }));

export function FactorRowView({ row }: { row: FactorRow }) {
  const s = live.value;
  const name = factorName(row);
  const stars = factorStars(row);
  return (
    <div class="import-row import-live__row">
      <Checkbox
        checked={isPicked(s, row)}
        onChange={(on) => (live.value = togglePick(live.value, row.key, on))}
        label={<span class="uma-visually-hidden">{m.review.pick(name ?? m.live.unnamed)}</span>}
      />
      <Thumb img={row.thumb} label={m.review.thumbAlt} />
      <div class="import-row__body">
        <Input
          value={name ?? ''}
          placeholder={m.live.unnamed}
          aria-label={m.live.factorName}
          onChange={(v) =>
            v.trim() && (live.value = editFactor(live.value, row.key, { name: v.trim() }))
          }
        />
        <div class="import-row__meta">
          {row.conflict && !row.edit ? (
            <Badge tone="warn" icon="warning">
              {m.live.conflict}
            </Badge>
          ) : (
            <Badge tone={factorConfident(row) ? 'ok' : 'neutral'}>
              {m.live.votes(row.votes.name, row.votes.total)}
            </Badge>
          )}
          {row.conflict && !row.edit && <HelpIcon>{m.live.conflictHelp}</HelpIcon>}
          {row.raw[0] && row.raw[0] !== name && <span class="uma-stat__hint">{row.raw[0]}</span>}
        </div>
      </div>
      <div class="import-live__controls">
        <Select
          label={m.live.stars}
          value={stars ? String(stars) : ''}
          options={stars ? STAR_OPTIONS : [{ value: '', label: '?' }, ...STAR_OPTIONS]}
          onChange={(v) =>
            v && (live.value = editFactor(live.value, row.key, { stars: Number(v) as 1 | 2 | 3 }))
          }
        />
      </div>
    </div>
  );
}
