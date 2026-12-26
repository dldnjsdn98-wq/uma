import { useState } from 'preact/hooks';
import type { AiProvider } from '@uma/platform';
import { usePlatform } from '@uma/runtime';
import {
  Button,
  Checkbox,
  Collapsible,
  Dialog,
  Field,
  Input,
  Segmented,
  Select,
  toast,
} from '@uma/ui';
import { m } from '../messages.ts';
import { activeId } from '../state.ts';
import {
  agreeAi,
  aiDevice,
  aiKeys,
  aiModels,
  aiSettings,
  aiSettingsOpen,
  clearAiKey,
  loadModels,
  saveAiKey,
  setAiModel,
  setAiProvider,
} from './ask-state.ts';
import './ask.css';

const t = m.ask;

/** AI에게 물어보기 설정(TRN-17): 제공자, 동의, 키, 모델, 쓴 양. 앱 창에만 있다 */
export function AiSettings() {
  const { ai } = usePlatform();
  if (!ai) return null;
  return (
    <Dialog
      open={aiSettingsOpen.value}
      onClose={() => (aiSettingsOpen.value = false)}
      title={t.title}
    >
      <Body providers={ai.providers} />
    </Dialog>
  );
}

function Body({ providers }: { providers: readonly AiProvider[] }) {
  const saved = aiSettings.value.value.provider;
  const p = saved && providers.includes(saved) ? saved : providers[0]!;
  return (
    <div class="training-stack">
      <Segmented
        label={t.provider}
        value={p}
        onChange={(v) => void setAiProvider(v)}
        items={providers.map((value) => ({ value, label: t.providers[value] }))}
      />
      <Provider key={p} provider={p} />
      <Usage />
    </div>
  );
}

function Provider({ provider: p }: { provider: AiProvider }) {
  const hasKey = !!aiKeys.value[p];
  const agreed = aiDevice.value.value.consent.includes(p);
  if (!agreed)
    return (
      <>
        <Notice provider={p} />
        <Checkbox checked={false} onChange={() => void agreeAi(p)} label={t.notice.agree} />
        {hasKey && <SavedKey provider={p} />}
      </>
    );
  return (
    <>
      <Collapsible title={t.notice.title}>
        <Notice provider={p} />
      </Collapsible>
      {hasKey ? <SavedKey provider={p} /> : <NewKey provider={p} />}
      {hasKey && <Model provider={p} />}
    </>
  );
}

function Notice({ provider: p }: { provider: AiProvider }) {
  const { sent, kept, when, to, hosts, cost, extra } = t.notice;
  const rows = [sent, kept, when, [to, hosts[p]], cost, ...extra[p]];
  return (
    <dl class="training-ask__notice" aria-label={t.notice.title}>
      {rows.map(([name, text]) => [
        <dt key={name} class="uma-strong">
          {name}
        </dt>,
        <dd key={`${name}:`}>{text}</dd>,
      ])}
    </dl>
  );
}

function NewKey({ provider: p }: { provider: AiProvider }) {
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<keyof typeof t.keyError | null>(null);
  const save = async (e: Event) => {
    e.preventDefault();
    if (!key.trim() || saving) return;
    setSaving(true);
    const r = await saveAiKey(p, key.trim()).catch(() => ({ ok: false, error: 'failed' }) as const);
    setSaving(false);
    // 저장했으면 이 칸은 사라진다. 실패하면 고칠 수 있게 남긴다
    if (!r.ok) setError(r.error);
  };
  return (
    <form onSubmit={(e) => void save(e)}>
      <Field label={t.key} help={t.keyHelp} {...(error ? { error: t.keyError[error] } : {})}>
        {(id) => (
          <div class="training-ask__row">
            <Input
              id={id}
              type="password"
              autocomplete="off"
              spellcheck={false}
              value={key}
              onChange={setKey}
            />
            <Button type="submit" variant="primary" loading={saving} disabled={!key.trim()}>
              {t.keySave}
            </Button>
          </div>
        )}
      </Field>
    </form>
  );
}

function SavedKey({ provider: p }: { provider: AiProvider }) {
  const [busy, setBusy] = useState(false);
  const clear = async () => {
    setBusy(true);
    await clearAiKey(p).catch(() => toast.error(t.clearFailed));
    setBusy(false);
  };
  return (
    <div class="training-ask__row">
      <span>{t.keySaved}</span>
      <Button size="sm" icon="trash" loading={busy} onClick={() => void clear()}>
        {t.keyClear}
      </Button>
    </div>
  );
}

/** 모델은 사용자가 고른다. 목록은 누를 때만 받는다: 설정을 여는 것만으로는 인터넷에 보내지 않는다 */
function Model({ provider: p }: { provider: AiProvider }) {
  const { models: list, loading, error } = aiModels.value[p] ?? {};
  const chosen = aiSettings.value.value.models[p];
  const gone = !!list && !!chosen && !list.some((x) => x.id === chosen.id);
  const shown = list ?? (chosen ? [chosen] : []);
  const problem = error
    ? t.error[error]
    : list && !list.length
      ? t.modelNone
      : gone
        ? t.setup.gone
        : null;
  return (
    <Field label={t.model} {...(problem ? { error: problem } : {})}>
      {(id) => (
        <div class="training-ask__row">
          {shown.length > 0 && (
            <Select
              id={id}
              value={chosen && !gone ? chosen.id : ''}
              onChange={(v) => {
                const x = shown.find((o) => o.id === v);
                if (x) void setAiModel(p, x);
              }}
              options={[
                { value: '', label: t.modelPick, disabled: true },
                ...shown.map((x) => ({ value: x.id, label: x.name })),
              ]}
            />
          )}
          {!list && (
            <Button loading={!!loading} onClick={() => void loadModels(p)}>
              {t.modelLoad}
            </Button>
          )}
        </div>
      )}
    </Field>
  );
}

function Usage() {
  const u = aiDevice.value.value.usage;
  if (!u || u.session !== activeId.value) return null;
  return (
    <p class="uma-muted uma-num">
      {t.usage}: {t.asks(u.asks)} · {t.tokens(u.input, u.cached, u.output)}
    </p>
  );
}
