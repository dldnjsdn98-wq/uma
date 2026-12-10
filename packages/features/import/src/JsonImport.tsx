import { useSignal } from '@preact/signals';
import { intents, usePlatform } from '@uma/runtime';
import { Badge, Button, HelpIcon, Panel, toast } from '@uma/ui';
import { catalog } from './catalog.ts';
import { m } from './messages.ts';
import {
  parseOwnershipJson,
  type OwnershipJson,
  type OwnershipJsonError,
} from './ownership-json.ts';

/**
 * 보유목록 내보내기는 보유 selector(T02 `@uma/feature-collection/selectors`)가 병합되면 연결한다.
 * 그 전까지 버튼을 숨긴다(ownership-json.ts의 ownershipToJson(ownership.all()), 테스트 있음).
 */
export const EXPORT_ENABLED = false;

function errorText(e: OwnershipJsonError): string {
  const t = m.json.errors[e.code];
  return typeof t === 'function' ? t('ids' in e ? e.ids : []) : t;
}

export function JsonImport() {
  const platform = usePlatform();
  const parsed = useSignal<OwnershipJson | null>(null);
  const error = useSignal<string | null>(null);
  const busy = useSignal(false);

  const open = async () => {
    const [file] = await platform.files.open({ filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!file || !catalog.value) return;
    const r = parseOwnershipJson(await file.text(), catalog.value.ownership);
    parsed.value = r.ok ? r.value : null;
    error.value = r.ok ? null : errorText(r.error);
  };

  const applyJson = async () => {
    const v = parsed.value;
    if (!v) return;
    if (!intents.has('collection.applyOwnership')) {
      toast.error(m.review.noCollection);
      return;
    }
    busy.value = true;
    try {
      const r = await intents.send('collection.applyOwnership', {
        cards: v.cards,
        supports: v.supports.map((id) => ({ id, limitBreak: null })),
      });
      toast.success(m.review.applied(r.added + r.changed));
      parsed.value = null;
    } catch {
      toast.error(m.review.applyFailed);
    } finally {
      busy.value = false;
    }
  };

  return (
    <Panel class="import-json">
      <div class="import-toolbar">
        <strong>{m.json.title}</strong>
        <HelpIcon>{m.json.help}</HelpIcon>
        <span class="import-spacer" />
        <Button icon="upload" onClick={open} disabled={!catalog.value}>
          {m.json.open}
        </Button>
        {EXPORT_ENABLED && <Button icon="download">{m.json.export}</Button>}
      </div>
      {error.value && (
        <p class="uma-field__error" role="alert">
          {error.value}
        </p>
      )}
      {parsed.value && (
        <div class="import-toolbar">
          <Badge tone="accent">
            {m.json.summary(parsed.value.cards.length, parsed.value.supports.length)}
          </Badge>
          <span class="import-spacer" />
          <Button variant="primary" icon="check" loading={busy.value} onClick={applyJson}>
            {m.review.apply}
          </Button>
        </div>
      )}
    </Panel>
  );
}
