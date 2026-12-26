import { factorIndividuals, factorRaisings } from '@uma/feature-factors/selectors';
import type { FactorRaisingInput } from '@uma/schema/factors';
import type { TrainingState } from '@uma/domain/training';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  HelpIcon,
  Notice,
  Picker,
  Skeleton,
  toast,
} from '@uma/ui';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { names, retryLoad, scenarios, skills, tiers } from './data.ts';
import { m } from './messages.ts';
import { logOf, raisingOf, recordState } from './record-state.ts';
import { linkRaising, myEvents } from './state.ts';

const count = (list: readonly (string | null)[]) => list.filter(Boolean).length;

const scenarioName = (id: string | null) => scenarios.value.find((s) => s.id === id)?.nameKo;
const cardName = (id: string) => names.card(id) ?? m.unknownCard;

/** 넘길 것 한 줄 */
const summary = (r: FactorRaisingInput): string =>
  [
    scenarioName(r.scenario) ?? m.raising.noScenario,
    r.trainee ? cardName(r.trainee) : m.raising.noTrainee,
    m.raising.supports(count(r.supports)),
    m.raising.parents(count(r.parents)),
    m.raising.hints(r.hintSkillIds.length),
  ].join(' · ');

/** 이 기록이 몰라서 앞의 값이 남는 칸(D170). 다른 육성의 것일 수 있어 무엇이 남는지 이름으로 보인다 */
function keptText(
  sent: FactorRaisingInput,
  { raising: r, kept }: ReturnType<typeof factorRaisings.preview>,
): string {
  const added = (now: readonly (string | null)[], was: readonly (string | null)[]) =>
    now.filter((x, i): x is string => x !== null && x !== was[i]);
  const text = {
    scenario: () => m.raising.keptScenario(scenarioName(r.scenario) ?? m.raising.unknown),
    trainee: () => m.raising.keptTrainee(r.trainee ? cardName(r.trainee) : m.raising.unknown),
    supports: () => m.raising.keptSupports(added(r.supports, sent.supports).length),
    parents: () =>
      m.raising.keptParents(
        added(r.parents, sent.parents)
          .map((id) => factorIndividuals.byId(id)?.name ?? m.raising.unknown)
          .join(', '),
      ),
    hints: () => m.raising.keptHints(r.hintSkillIds.length),
  };
  return kept.map((k) => text[k]()).join(' · ');
}

/** 기록의 상태를 화면과 같은 재료로 계산해 온다(D224). 다 읽기 전에는 undefined. 자료가 늦게 오거나(D155) 기록이 늘면 다시 만든다 */
function useRecordState(recordId: string) {
  const [found, setFound] = useState<TrainingState | null>();
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let on = true;
    recordState(recordId).then(
      (s) => {
        if (!on) return;
        setFound(s);
        setFailed(false);
      },
      () => on && setFailed(true),
    );
    return () => {
      on = false;
    };
  }, [
    recordId,
    round,
    logOf(recordId),
    scenarios.value,
    skills.value,
    tiers.value,
    myEvents.value,
  ]);
  const retry = () => void retryLoad().finally(() => setRound((n) => n + 1));
  return { found, failed, retry };
}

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
  const { found, failed, retry } = useRecordState(recordId);
  // 부모는 개체 목록에 있는 것만 넘긴다: 목록이 늦게 오면 다시 만든다(D248)
  const raising = useMemo(() => found && raisingOf(found, id ?? ''), [found, id, list]);
  // 키운 정보를 못 읽었으면 이미 있는지 모른다: 기다린다
  const ready = factorRaisings.ready.value;
  const send = async () => {
    if (!id || !raising) return;
    if (!asking && factorRaisings.byId(id)) return setAsking(true);
    setBusy(true);
    try {
      // 육성 중인 기록은 그 사이에도 는다: 누른 때의 것을 보낸다
      const now = await recordState(recordId);
      await linkRaising(id, (now && raisingOf(now, id)) ?? raising);
      toast.success(m.raising.done(factorIndividuals.byId(id)?.name ?? ''));
      onClose();
    } catch {
      toast.error(m.raising.failed);
      setBusy(false);
    }
  };
  // 묻는 동안에는 연결한 뒤의 값을 보인다
  const after = asking && id && raising ? factorRaisings.preview(id, raising) : null;
  const empty = !options.length
    ? m.raising.noIndividuals
    : found !== undefined && !raising
      ? m.raising.nothing
      : null;
  return (
    <Dialog
      open
      onClose={onClose}
      title={m.raising.open}
      titleExtra={<HelpIcon label={m.raising.open}>{m.raising.help}</HelpIcon>}
      size="md"
      footer={
        !empty &&
        !failed && (
          <Button
            variant="primary"
            disabled={!id || !raising || !ready || busy}
            onClick={() => void send()}
          >
            {asking ? m.raising.replace : m.raising.link}
          </Button>
        )
      }
    >
      {empty ? (
        <EmptyState icon="info" title={empty} />
      ) : failed ? (
        <div class="training-bar" role="status">
          <Notice tone="warn">{m.raising.notReady}</Notice>
          <Button size="sm" onClick={retry}>
            {m.load.retry}
          </Button>
        </div>
      ) : (
        <div class="training-stack">
          {raising ? (
            <span class="uma-muted">{summary(after?.raising ?? raising)}</span>
          ) : (
            <div role="status" aria-label={m.raising.loading}>
              <Skeleton lines={2} />
            </div>
          )}
          {asking && <strong role="alert">{m.raising.replaceAsk}</strong>}
          {raising && !!after?.kept.length && (
            <span class="training-raising-kept">
              <Badge tone="warn" icon="warning">
                {m.raising.kept}
              </Badge>
              <span>{keptText(raising, after)}</span>
            </span>
          )}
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
