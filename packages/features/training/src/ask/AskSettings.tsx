import { useEffect, useState } from 'preact/hooks';
import type { AiProvider } from '@uma/platform';
import { getPlatform } from '@uma/runtime';
import {
  Badge,
  Button,
  Checkbox,
  Drawer,
  Field,
  Input,
  Notice,
  Select,
  Stat,
  StatRow,
  toast,
} from '@uma/ui';
import { m } from '../messages.ts';
import {
  aiKeys,
  aiModel,
  aiModelGone,
  aiModels,
  aiProvider,
  askUsage,
  clearAiKey,
  loadAiModels,
  refreshAiKey,
  saveAiKey,
  setAiModel,
  setAiProvider,
} from './ask-state.ts';
import './ask.css';

const t = m.ask.settings;

/** AI 설정(TRN-17): 제공자, 동의와 키, 모델, 이번 육성에서 쓴 양. 키를 넣는 곳은 여기뿐이다 */
export function AskSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ai } = getPlatform();
  if (!ai) return null;
  return (
    <Drawer open={open} onClose={onClose} title={t.title}>
      <Body providers={ai.providers} />
    </Drawer>
  );
}

function Body({ providers }: { providers: readonly AiProvider[] }) {
  const p = aiProvider.value;
  const hasKey = !!p && !!aiKeys.value[p];
  useEffect(() => {
    if (p) void refreshAiKey(p);
  }, [p]);
  return (
    <div class="training-ask-settings">
      <Field label={t.provider}>
        {(id) => (
          <Select<AiProvider | ''>
            id={id}
            value={p ?? ''}
            onChange={(v) => v && void setAiProvider(v)}
            options={[
              ...(p ? [] : [{ value: '' as const, label: t.providerNone, disabled: true }]),
              ...providers.map((x) => ({ value: x, label: t.providers[x].name })),
            ]}
          />
        )}
      </Field>
      {p && !hasKey && <KeyForm key={p} provider={p} />}
      {p && hasKey && <Keyed key={p} provider={p} />}
      <Usage />
    </div>
  );
}

/** 무엇을 어디로 보내는지 보이고 동의를 받은 뒤에만 키를 받는다. 적은 키는 이 칸에만 있다 */
function KeyForm({ provider }: { provider: AiProvider }) {
  const [agreed, setAgreed] = useState(false);
  const [key, setKey] = useState('');
  const [error, setError] = useState<keyof typeof t.keyErrors | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    const r = await saveAiKey(provider, key.trim());
    setSaving(false);
    if (r.ok) setKey('');
    setError(r.ok ? null : r.error);
  };
  return (
    <form
      autocomplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        if (agreed && key.trim() && !saving) void save();
      }}
    >
      <strong>{t.consentTitle}</strong>
      <ul>
        {t.consent(provider).map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <Checkbox checked={agreed} onChange={setAgreed} label={t.agree} />
      <Field label={t.key} help={t.keyHelp} {...(error ? { error: t.keyErrors[error] } : {})}>
        {(id) => (
          <Input
            id={id}
            type="password"
            autocomplete="off"
            spellcheck={false}
            disabled={!agreed}
            value={key}
            onChange={(v) => {
              setKey(v);
              setError(null);
            }}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" disabled={!agreed || !key.trim()} loading={saving}>
        {t.save}
      </Button>
    </form>
  );
}

function Keyed({ provider }: { provider: AiProvider }) {
  const list = aiModels.value[provider];
  useEffect(() => {
    if (!list || (list !== 'loading' && !list.ok)) void loadAiModels(provider);
  }, []);
  const chosen = aiModelGone.value ? '' : (aiModel.value ?? '');
  const clear = async () => {
    if (!(await clearAiKey(provider))) toast.error(t.clearFailed);
  };
  return (
    <>
      <div class="training-bar">
        <Badge tone="ok" icon="check">
          {t.saved}
        </Badge>
        <span class="training-spacer" />
        <Button size="sm" variant="ghost" icon="trash" onClick={() => void clear()}>
          {t.clear}
        </Button>
      </div>
      {!list || list === 'loading' ? (
        <span class="uma-muted" role="status">
          {t.modelLoading}
        </span>
      ) : !list.ok ? (
        <>
          <Notice tone="warn">{m.ask.errors[list.error]}</Notice>
          <div>
            <Button size="sm" onClick={() => void loadAiModels(provider)}>
              {t.retry}
            </Button>
          </div>
        </>
      ) : !list.models.length ? (
        <Notice tone="warn">{t.modelEmpty}</Notice>
      ) : (
        <>
          {aiModelGone.value && <Notice tone="warn">{t.modelGone}</Notice>}
          <Field label={t.model}>
            {(id) => (
              <Select
                id={id}
                value={chosen}
                onChange={(v) => v && void setAiModel(provider, v)}
                options={[
                  ...(chosen ? [] : [{ value: '', label: t.modelNone, disabled: true }]),
                  ...list.models.map((x) => ({ value: x.id, label: x.name })),
                ]}
              />
            )}
          </Field>
        </>
      )}
    </>
  );
}

function Usage() {
  const { asks, input, cached, output } = askUsage.value;
  if (!asks) return null;
  return (
    <section aria-label={t.usage}>
      <strong>{t.usage}</strong>
      <StatRow>
        <Stat label={t.asks} value={t.count(asks)} />
        <Stat
          label={t.input}
          value={t.count(input)}
          {...(cached ? { hint: t.cached(cached) } : {})}
        />
        <Stat label={t.output} value={t.count(output)} />
      </StatRow>
    </section>
  );
}
