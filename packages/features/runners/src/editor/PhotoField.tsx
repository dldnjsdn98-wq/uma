import { useEffect, useRef, useState } from 'preact/hooks';
import { createLogger } from '@uma/core';
import { listedCards } from '@uma/feature-collection/selectors';
import { todayKst, usePlatform } from '@uma/runtime';
import { Button, HelpIcon, Notice, toast } from '@uma/ui';
import { saveRunner } from '../actions.ts';
import type { RunnersData } from '../data.ts';
import { m } from '../messages.ts';
import { dropUnconfirmed, emptied } from '../model.ts';
import {
  applyReads,
  cardsDiffer,
  confirmedDiffs,
  countChanged,
  hasOtherReads,
  mergeCards,
  mergeReads,
  type MergedReads,
  type StatDiff,
} from '../recognize/merge.ts';
import { ownSkills, type SkillReads } from '../recognize/skill-text.ts';
import type { Runner } from '../store.ts';
import type { SkillNames } from '../view.ts';
import { CardOffer, cardTitle } from './CardOffer.tsx';
import { Group } from './Group.tsx';
import { OtherRunner } from './OtherRunner.tsx';
import { SkillHints } from './SkillHints.tsx';

const log = createLogger('runners');

/** 한 번에 읽은 사진들의 결과. 본체 고유와 계승은 넣을 때의 카드로 가른다 */
export interface Found extends ReturnType<typeof mergeCards> {
  values: MergedReads;
  /** 스킬 탭 사진이 하나도 없음 */
  otherTab: boolean;
  /** 고른 카드와 다른 우마무스메라 아직 넣지 않았음 */
  held: boolean;
  /** 확인한 스탯과 분명히 다른 칸들. 있으면 다른 주자로 보고 아직 넣지 않았음(D351) */
  diffs: StatDiff[];
  /** 넣다가 저장에 실패했음. 다시 넣는 것은 사용자가 누른다 */
  failed?: boolean;
}

/** '우마무스메 상세 › 스킬' 사진을 읽어 넣는다. 읽은 값은 확인하기 전까지 결과에 쓰지 않는다 */
export function PhotoField({
  runner,
  edit,
  withCard,
  onNew,
  initial,
  data,
  names,
}: {
  runner: Runner;
  edit: (fn: (r: Runner) => Runner) => void;
  /** 카드를 바꾼 주자 */
  withCard: (r: Runner, cardId: string) => Runner;
  /** 읽은 값으로 새 주자를 만들고 그 주자로 옮긴다 */
  onNew: (found: Found) => void;
  /** 이 주자를 만든 사진. 우마무스메 제안과 비슷한 스킬을 이어서 보여 준다 */
  initial?: Found | undefined;
  data: RunnersData;
  names: SkillNames;
}) {
  const platform = usePlatform();
  const [progress, setProgress] = useState<string | null>(null);
  const [reads, setReads] = useState<SkillReads | null>(initial?.values.skills ?? null);
  const [found, setFound] = useState<Found | null>(initial ?? null);
  /** 읽는 동안 주자를 고칠 수 있어 지금 값을 본다 */
  const latest = useRef(runner);
  latest.current = runner;
  /** 앞서 넣은 사진의 후보. 서랍을 닫으면 잊고, 그 뒤로는 스탯으로만 가른다 */
  const lastCards = useRef<readonly string[]>(initial?.cardIds ?? []);
  const abort = useRef<AbortController | null>(null);
  // 드로어를 닫거나 다른 주자로 바꾸면 읽기를 멈춘다
  useEffect(() => () => abort.current?.abort(), []);

  const uniqueIds = (id: string | null) => (id && data.catalog.card(id)?.skills.unique) || [];
  const own = (skills: SkillReads, id: string | null) =>
    ownSkills(skills, { index: data.index, uniqueIds: uniqueIds(id) });

  /**
   * 읽은 값을 넣는다. change가 있으면 카드도 함께 바꾼다. 카드가 바뀌거나(묻는 동안 직접 고른 것도)
   * 앞서 읽은 사진이 다른 주자의 것이면, 전에 읽고 확인하지 않은 값을 비운다. [값만 넣기]는 비우지 않는다
   */
  const insert = async (from: Found, change?: string) => {
    const { values, otherTab, held, cardIds } = from;
    let added = 0;
    let other = false;
    // 저장으로 카드가 바뀌어도 아래 효과가 한 번 더 넣지 않게 먼저 거둔다
    if (held) setFound(null);
    const saved = await saveRunner(runner.id, (r) => {
      const card = change ?? (held && r.cardId && cardIds.includes(r.cardId) ? r.cardId : null);
      other = !held && (cardsDiffer(lastCards.current, cardIds) || hasOtherReads(r, values));
      const kept = card || other ? dropUnconfirmed(r) : r;
      const base = card ? withCard(kept, card) : kept;
      const next = applyReads(base, { ...values, skills: own(values.skills, base.cardId) });
      added = countChanged(base, next);
      return next;
    });
    if (!saved) {
      if (held) setFound({ ...from, failed: true });
      return;
    }
    // [값만 넣기]는 사진의 후보를 물리고 지금 카드의 값으로 넣은 것이다(D281)
    if (held && !change && runner.cardId) lastCards.current = [runner.cardId];
    else if (cardIds.length > 0 || other) lastCards.current = cardIds;
    setReads(values.skills);
    if (added > 0) toast.success(m.photo.added(added));
    else toast.show(m.photo.none, { tone: 'warning' });
    if (otherTab) toast.show(m.photo.otherTab, { tone: 'warning' });
  };

  /** 이 주자의 값을 모두 비우고 사진의 값으로 바꾼다. 카드는 그대로 두고 제안만 한다 */
  const replace = async (from: Found) => {
    const { values, cardIds } = from;
    const before = latest.current;
    const beforeCards = lastCards.current;
    let added = 0;
    setFound(null);
    const saved = await saveRunner(runner.id, (r) => {
      // 다른 우마무스메의 사진이면 지금 카드의 고유로 보지 않는다
      const mine = r.cardId && !cardsDiffer([r.cardId], cardIds) ? r.cardId : null;
      const base = r.cardId ? withCard(emptied(r), r.cardId) : emptied(r);
      const next = applyReads(base, { ...values, skills: own(values.skills, mine) });
      added = countChanged(base, next);
      return next;
    });
    if (!saved) {
      setFound(from);
      return;
    }
    lastCards.current = cardIds;
    setFound({ ...from, held: false, diffs: [] });
    setReads(values.skills);
    toast.success(m.photo.replaced(added), {
      duration: 8000,
      action: {
        label: m.runners.undo,
        onClick: () => {
          setFound(null);
          setReads(null);
          // 견줄 후보도 되돌린다. 남겨 두면 이 주자의 다음 장을 다른 주자로 보고 앞 장의 값을 비운다(D413)
          void saveRunner(before.id, () => before).then((ok) => {
            if (ok) lastCards.current = beforeCards;
          });
        },
      },
    });
  };

  // 묻는 동안 사진의 카드를 직접 골랐으면 같은 카드이므로 바로 넣는다
  useEffect(() => {
    if (
      found?.held &&
      !found.diffs.length &&
      !found.failed &&
      runner.cardId &&
      found.cardIds.includes(runner.cardId)
    )
      void insert(found);
  }, [found, runner.cardId]);

  const read = async () => {
    const files = await platform.files.open({
      multiple: true,
      filters: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (files.length === 0) return;
    const control = new AbortController();
    abort.current = control;
    setProgress(m.photo.reading(1, files.length));
    setFound(null);
    try {
      const { readFiles } = await import('../recognize/read-files.ts');
      const photos = await readFiles(
        files,
        {
          names: { names: data.names, index: data.index, uniqueIds: [] },
          // 미출시 카드는 빼고, 보유로 등록한 카드는 남긴다
          cards: listedCards(data.catalog, { includeUpcoming: false, today: todayKst.value }).map(
            (c) => ({ id: c.id, name: c.display.name, title: c.title }),
          ),
        },
        {
          signal: control.signal,
          onProgress: (i) => setProgress(m.photo.reading(i + 1, files.length)),
        },
      );
      if (control.signal.aborted) return;
      const { cardIds, mixed } = mergeCards(photos);
      const values = mergeReads(photos);
      const { cardId: now } = latest.current;
      const next: Found = {
        cardIds,
        mixed,
        values,
        otherTab: photos.every((p) => p.tab === 'other'),
        held: now != null && cardIds.length > 0 && !cardIds.includes(now),
        diffs: mixed ? [] : confirmedDiffs(latest.current, values),
      };
      setFound(next);
      setReads(null);
      if (next.diffs.length) return;
      if (next.held) toast.show(m.photo.held, { tone: 'warning' });
      else if (!mixed) await insert(next);
    } catch (e) {
      if (control.signal.aborted) return;
      log.warn('주자 사진 읽기 실패', e instanceof Error ? e.message : 'unknown');
      toast.error(m.photo.failed);
    } finally {
      if (abort.current === control) setProgress(null);
    }
  };

  const only = found?.cardIds.length === 1 ? data.catalog.card(found.cardIds[0]!) : undefined;
  const photoCard = only ? cardTitle(only) : null;

  return (
    <Group
      id="photo"
      title={m.photo.title}
      extra={<HelpIcon label={m.photo.title}>{m.photo.help}</HelpIcon>}
    >
      <div class="runners-row">
        <Button icon="image" loading={progress != null} onClick={() => void read()}>
          {m.photo.read}
        </Button>
        {progress && (
          <span class="uma-muted" role="status">
            {progress}
          </span>
        )}
      </div>
      {found?.mixed && (
        <div role="status">
          <Notice tone="warn">{m.photo.mixed}</Notice>
        </div>
      )}
      {found && found.diffs.length > 0 && (
        <OtherRunner
          diffs={found.diffs}
          card={photoCard}
          onNew={() => onNew(found)}
          onReplace={() => void replace(found)}
        />
      )}
      <CardOffer
        cardIds={found && !found.diffs.length ? found.cardIds : []}
        current={runner.cardId}
        catalog={data.catalog}
        onCard={(id) => {
          if (found?.held) {
            void insert(found, id);
            return;
          }
          edit((r) => withCard(r, id));
          setFound(null);
        }}
        onValuesOnly={found?.held ? () => void insert(found) : undefined}
      />
      <SkillHints
        reads={reads && own(reads, runner.cardId)}
        runner={runner}
        edit={edit}
        names={names}
      />
    </Group>
  );
}
