import { useState } from 'preact/hooks';
import { Badge, Button, Chip, Drawer, Field, Input, Skeleton, toast } from '@uma/ui';
import { updateScreen } from './actions.ts';
import { kstLabel, sizeLabel, titleOf } from './labels.ts';
import { m } from './messages.ts';
import { addTags } from './query.ts';
import { SendButtons } from './SendButtons.tsx';
import { deps } from './state.ts';
import { MEMO_MAX, NAME_MAX, type ScreenEntry } from './store.ts';
import { useThumb } from './thumbs.ts';

interface DetailProps {
  entry: ScreenEntry | null;
  onClose: () => void;
  onZoom: () => void;
  onDelete: () => void;
}

/** 사진마다 새로 만들어(key) 초안 상태가 앞 사진에서 넘어오지 않게 한다. */
export function DetailDrawer(props: DetailProps) {
  if (!props.entry) return null;
  return <DetailPanel key={props.entry.id} {...props} entry={props.entry} />;
}

function DetailPanel({ entry, onClose, onZoom, onDelete }: DetailProps & { entry: ScreenEntry }) {
  const [name, setName] = useState(entry.value.name);
  const [memo, setMemo] = useState(entry.value.memo);
  const [tagDraft, setTagDraft] = useState('');
  const src = useThumb(entry.value.mediaId);

  const v = entry.value;
  const save = async (patch: Parameters<typeof updateScreen>[2]) => {
    try {
      await updateScreen(deps(), entry.id, patch);
    } catch {
      toast.error(m.detail.saveFailed);
    }
  };
  // 입력 직후 Enter가 와도 놓치지 않게 화면 상태 대신 입력칸의 현재 값을 쓴다
  const commitTags = (raw: string) => {
    setTagDraft('');
    if (!raw.trim()) return;
    void save((item) => {
      const tags = addTags(item.tags, raw);
      return tags.length === item.tags.length ? null : { tags };
    });
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title={titleOf(entry)}
      footer={
        <div class="screens-actions">
          <SendButtons images={[v.mediaId]} />
          <span class="screens-actions__spacer" />
          <Button variant="danger" size="sm" icon="trash" onClick={onDelete}>
            {m.remove.action}
          </Button>
        </div>
      }
    >
      <div class="screens-detail">
        <button type="button" class="screens-preview" onClick={onZoom} aria-label={m.detail.open}>
          {src ? <img src={src} alt={titleOf(entry)} /> : <Skeleton height={240} />}
        </button>
        <Field label={m.detail.name}>
          {(fid) => (
            <Input
              id={fid}
              value={name}
              maxLength={NAME_MAX}
              placeholder={kstLabel(v.createdAt)}
              onChange={setName}
              onBlur={(e: FocusEvent) => {
                const next = (e.currentTarget as HTMLInputElement).value.trim();
                if (next !== v.name) void save({ name: next });
              }}
              onKeyDown={(e: KeyboardEvent) =>
                e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()
              }
            />
          )}
        </Field>
        <Field label={m.detail.tags}>
          {(fid) => (
            <div class="screens-detail">
              {v.tags.length > 0 && (
                <div class="screens-tags">
                  {v.tags.map((t) => (
                    <Chip
                      key={t}
                      icon="close"
                      aria-label={m.detail.removeTag(t)}
                      onClick={() =>
                        void save((item) => ({ tags: item.tags.filter((x) => x !== t) }))
                      }
                    >
                      {t}
                    </Chip>
                  ))}
                </div>
              )}
              <Input
                id={fid}
                value={tagDraft}
                placeholder={m.detail.tagInput}
                onChange={setTagDraft}
                onBlur={(e: FocusEvent) => commitTags((e.currentTarget as HTMLInputElement).value)}
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key === 'Enter' && !e.isComposing) {
                    e.preventDefault();
                    commitTags((e.currentTarget as HTMLInputElement).value);
                  }
                }}
              />
            </div>
          )}
        </Field>
        <Field label={m.detail.memo}>
          {(fid) => (
            <Input
              id={fid}
              value={memo}
              maxLength={MEMO_MAX}
              onChange={setMemo}
              onBlur={(e: FocusEvent) => {
                const next = (e.currentTarget as HTMLInputElement).value;
                if (next !== v.memo) void save({ memo: next });
              }}
            />
          )}
        </Field>
        <div class="screens-tags" aria-label={m.detail.info}>
          <Badge>{m.detail.size(v.width, v.height)}</Badge>
          <Badge>{sizeLabel(v.size)}</Badge>
          <Badge>{kstLabel(v.createdAt)}</Badge>
        </div>
      </div>
    </Drawer>
  );
}
