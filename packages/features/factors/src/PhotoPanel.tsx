import { intents } from '@uma/runtime';
import { Badge, Button, Collapsible, HelpIcon, Input, ProgressBar, Segmented } from '@uma/ui';
import { DEFAULT_CROP } from './actions.ts';
import type { EditorState } from './editor-state.ts';
import { m } from './messages.ts';
import { sendToReceipts } from './receipts.ts';
import { Thumb } from './Thumb.tsx';
import type { Photos } from './use-photos.ts';
import type { Recognition } from './use-recognize.ts';

interface Props {
  editor: EditorState;
  photos: Photos;
  recognition: Recognition;
}

/** 편집기의 사진 영역: 넣기·영수증, 사진 목록, 열 수와 인식, 자르기 */
export function PhotoPanel({ editor, photos, recognition }: Props) {
  const { ind, change } = editor;
  const { busy, locked } = recognition;
  const none = ind.images.length === 0 && !ind.composite;
  /** 아무것도 없는 개체: 사진을 넣는 것이 이 화면의 할 일이다 */
  const first = none && !ind.factors.length;
  return (
    <section class="factors-stack" aria-label={m.photos.title}>
      <div class="factors-row factors-row--spread">
        <h2 class="uma-heading factors-h">{m.photos.title}</h2>
        <div class="factors-row">
          {intents.has('receipts.openWithImages') && ind.images.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              icon="receipt"
              onClick={() => sendToReceipts(ind, !editor.markTouched.current)}
            >
              {m.photos.receipts}
            </Button>
          )}
          {!first && (
            <Button size="sm" icon="image" onClick={photos.pick}>
              {m.photos.add}
            </Button>
          )}
        </div>
      </div>
      {first ? (
        <div class="factors-main">
          <Button variant="primary" size="lg" block icon="image" onClick={photos.pick}>
            {m.photos.add}
          </Button>
        </div>
      ) : none ? (
        <p class="uma-muted factors-legend">{m.photos.noPhotos}</p>
      ) : (
        <PhotoThumbs editor={editor} photos={photos} locked={locked} />
      )}
      <div class="factors-row">
        <Segmented<'1' | '2'>
          label={m.photos.columns}
          value={String(ind.imageSettings.columns) as '1' | '2'}
          onChange={(v) =>
            change({
              ...ind,
              imageSettings: { ...ind.imageSettings, columns: v === '1' ? 1 : 2 },
            })
          }
          items={[
            { value: '1', label: '1열' },
            { value: '2', label: '2열' },
          ]}
        />
        {busy ? (
          <>
            <div class="factors-grow">
              <ProgressBar
                value={busy.total ? busy.done : undefined}
                max={busy.total || 1}
                valueText={busy.total ? m.photos.recognizing(busy.done, busy.total) : undefined}
              />
            </div>
            <Button size="sm" onClick={() => recognition.cancel()}>
              {m.photos.cancel}
            </Button>
          </>
        ) : (
          !none && (
            <Button size="sm" onClick={() => void recognition.recognize()}>
              {recognition.again ? m.photos.again : m.photos.recognize}
            </Button>
          )
        )}
      </div>
      {recognition.asks.map((part) => (
        <div
          class="factors-stack factors-ask"
          role="group"
          aria-label={`사진 ${part.image + 1}`}
          key={part.image}
        >
          <span>
            {m.photos.unsure(part.image + 1, part.rows.length)}{' '}
            <HelpIcon>{m.photos.unsureHelp}</HelpIcon>
          </span>
          <span class="uma-muted">
            {part.rows
              .slice(0, 4)
              .map((r) => r.name)
              .join(', ')}
          </span>
          <div class="factors-row">
            <Button size="sm" onClick={() => recognition.settle(part, true)}>
              {m.photos.unsureAdd}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => recognition.settle(part, false)}>
              {m.photos.unsureDrop}
            </Button>
          </div>
        </div>
      ))}
      {!ind.composite && ind.images.length > 0 && (
        <CropFields editor={editor} photos={photos} locked={locked} />
      )}
    </section>
  );
}

type PartProps = Pick<Props, 'editor' | 'photos'> & { locked: boolean };

function PhotoThumbs({ editor: { ind, change }, photos, locked }: PartProps) {
  return (
    <div class="factors-thumbs">
      {ind.composite && (
        <div class="factors-thumb">
          <Thumb id={ind.composite.mediaId} label={m.photos.composite} />
          <div class="factors-row">
            <Badge tone="accent">{m.photos.composite}</Badge>
            <HelpIcon>{m.photos.compositeHelp}</HelpIcon>
            <Button
              size="sm"
              variant="ghost"
              disabled={locked}
              onClick={() => change({ ...ind, composite: null })}
            >
              {m.photos.useOriginals}
            </Button>
          </div>
        </div>
      )}
      {ind.images.map((id, i) => (
        <div class="factors-thumb" key={id}>
          <Thumb id={id} label={`사진 ${i + 1}`} />
          <div class="factors-row">
            <Button
              size="sm"
              variant="ghost"
              disabled={locked}
              onClick={() => photos.removePhoto(id)}
            >
              {m.photos.remove}
            </Button>
            {ind.images.length > 1 && (
              <Button size="sm" variant="ghost" disabled={locked} onClick={() => photos.split(id)}>
                {m.photos.split}
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function CropFields({ editor: { ind }, photos, locked }: PartProps) {
  return (
    <Collapsible title={m.photos.crop}>
      <div class="factors-row">
        {(['top', 'bottom', 'left', 'right'] as const).map((k) => (
          <label class="factors-crop" key={k}>
            <span class="uma-muted">{m.photos[k]}</span>
            <Input
              type="number"
              min={0}
              max={90}
              step={0.5}
              value={String(Math.round(ind.imageSettings.crop[k] * 10) / 10)}
              disabled={locked}
              onChange={(v) => photos.setCrop({ [k]: Math.min(90, Math.max(0, Number(v) || 0)) })}
            />
          </label>
        ))}
        <Button size="sm" variant="ghost" onClick={() => photos.setCrop(DEFAULT_CROP)}>
          {m.photos.cropReset}
        </Button>
      </div>
    </Collapsible>
  );
}
