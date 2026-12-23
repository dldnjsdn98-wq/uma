import { factorIndividuals, factorRaisings } from '@uma/feature-factors/selectors';
import type { FactorRaisingInput } from '@uma/schema/factors';
import { Button, Dialog, EmptyState, HelpIcon, Picker, toast } from '@uma/ui';
import { useMemo, useState } from 'preact/hooks';
import { names, scenarios, skills } from './data.ts';
import { m } from './messages.ts';
import { linkRaising, raisingOf } from './state.ts';

const count = (list: readonly (string | null)[]) => list.filter(Boolean).length;

/** 넘길 것 한 줄 */
const summary = (r: FactorRaisingInput): string =>
  [
    scenarios.value.find((s) => s.id === r.scenario)?.nameKo ?? m.raising.noScenario,
    r.trainee ? (names.card(r.trainee) ?? m.unknownCard) : m.raising.noTrainee,
    m.raising.supports(count(r.supports)),
    m.raising.parents(count(r.parents)),
    m.raising.hints(r.hintSkillIds.length),
  ].join(' · ');

/** 육성 기록을 인자 평가 개체에 연결(FAC-12). 이미 키운 정보가 있으면 바꾸기 전에 묻는다 */
export function LinkRaisingDialog({
  recordId,
  trainee,
  onClose,
}: {
  recordId: string;
  trainee: string | null;
  onClose: () => void;
}) {
  const [id, setId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = factorIndividuals.list.value;
  // 같은 육성마로 등록한 개체를 앞에
  const options = useMemo(
    () =>
      [...list]
        .sort((a, b) => Number(b.cardId === trainee) - Number(a.cardId === trainee))
        .map((x) => {
          const card = x.cardId ? names.card(x.cardId) : undefined;
          return { value: x.id, label: x.name, ...(card ? { description: card } : {}) };
        }),
    [list, trainee],
  );
  // 시나리오·스킬 자료가 늦게 오면 다시 만든다(D155)
  const raising = useMemo(
    () => raisingOf(recordId, id ?? ''),
    [recordId, id, scenarios.value, skills.value],
  );
  // 자료를 못 읽었으면 시나리오와 힌트가 빠지고, 키운 정보를 못 읽었으면 있는지 모른다: 기다린다
  const ready = factorRaisings.ready.value && scenarios.value.length > 0 && !!skills.value;
  const send = async () => {
    if (!id || !raising) return;
    if (!asking && factorRaisings.byId(id)) return setAsking(true);
    setBusy(true);
    try {
      await linkRaising(id, raising);
      toast.success(m.raising.done(factorIndividuals.byId(id)?.name ?? ''));
      onClose();
    } catch {
      toast.error(m.raising.failed);
      setBusy(false);
    }
  };
  const usable = raising && options.length > 0;
  return (
    <Dialog
      open
      onClose={onClose}
      title={m.raising.open}
      titleExtra={<HelpIcon label={m.raising.open}>{m.raising.help}</HelpIcon>}
      size="md"
      footer={
        usable && (
          <Button variant="primary" disabled={!id || !ready || busy} onClick={() => void send()}>
            {asking ? m.raising.replace : m.raising.link}
          </Button>
        )
      }
    >
      {!usable ? (
        <EmptyState icon="info" title={raising ? m.raising.noIndividuals : m.raising.nothing} />
      ) : (
        <div class="training-stack">
          <span class="uma-muted">{summary(raising)}</span>
          {asking && <strong role="alert">{m.raising.replaceAsk}</strong>}
          <Picker
            label={m.raising.pick}
            options={options}
            value={id}
            onChange={(v) => {
              setId(v);
              setAsking(false);
            }}
          />
        </div>
      )}
    </Dialog>
  );
}
