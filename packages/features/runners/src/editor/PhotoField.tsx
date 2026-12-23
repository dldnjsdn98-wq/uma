import { useEffect, useRef, useState } from 'preact/hooks';
import { createLogger } from '@uma/core';
import { listedCards } from '@uma/feature-collection/selectors';
import { todayKst, usePlatform } from '@uma/runtime';
import { Button, HelpIcon, Notice, toast } from '@uma/ui';
import { saveRunner } from '../actions.ts';
import type { RunnersData } from '../data.ts';
import { m } from '../messages.ts';
import { applyReads, mergeCards, mergeReads } from '../recognize/merge.ts';
import type { SkillReads } from '../recognize/skill-text.ts';
import type { Runner } from '../store.ts';
import type { SkillNames } from '../view.ts';
import { CardOffer } from './CardOffer.tsx';
import { Group } from './Group.tsx';
import { SkillHints } from './SkillHints.tsx';

const log = createLogger('runners');

/** '우마무스메 상세 › 스킬' 사진을 읽어 넣는다. 읽은 값은 확인하기 전까지 결과에 쓰지 않는다 */
export function PhotoField({
  runner,
  edit,
  onCard,
  data,
  names,
}: {
  runner: Runner;
  edit: (fn: (r: Runner) => Runner) => void;
  onCard: (cardId: string) => void;
  data: RunnersData;
  names: SkillNames;
}) {
  const platform = usePlatform();
  const [progress, setProgress] = useState<string | null>(null);
  const [reads, setReads] = useState<SkillReads | null>(null);
  const [cards, setCards] = useState<ReturnType<typeof mergeCards> | null>(null);
  const abort = useRef<AbortController | null>(null);
  // 드로어를 닫거나 다른 주자로 바꾸면 읽기를 멈춘다
  useEffect(() => () => abort.current?.abort(), []);

  const read = async () => {
    const files = await platform.files.open({
      multiple: true,
      filters: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (files.length === 0) return;
    const control = new AbortController();
    abort.current = control;
    setProgress(m.photo.reading(1, files.length));
    setCards(null);
    try {
      const { readFiles } = await import('../recognize/read-files.ts');
      const card = runner.cardId ? data.catalog.card(runner.cardId) : undefined;
      const photos = await readFiles(
        files,
        {
          names: { names: data.names, index: data.index, uniqueIds: card?.skills.unique ?? [] },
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
      const found = mergeCards(photos);
      setCards(found);
      if (found.mixed) {
        setReads(null);
        return;
      }
      const merged = mergeReads(photos);
      let before = 0;
      let after = 0;
      const saved = await saveRunner(runner.id, (r) => {
        const next = applyReads(r, merged);
        before = r.review.length;
        after = next.review.length;
        return next;
      });
      if (!saved || control.signal.aborted) return;
      setReads(merged.skills);
      if (after > before) toast.success(m.photo.added(after - before));
      else toast.show(m.photo.none, { tone: 'warning' });
      if (photos.every((p) => p.tab === 'other')) toast.show(m.photo.otherTab, { tone: 'warning' });
    } catch (e) {
      if (control.signal.aborted) return;
      log.warn('주자 사진 읽기 실패', e instanceof Error ? e.message : 'unknown');
      toast.error(m.photo.failed);
    } finally {
      if (abort.current === control) setProgress(null);
    }
  };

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
      {cards?.mixed && (
        <div role="status">
          <Notice tone="warn">{m.photo.mixed}</Notice>
        </div>
      )}
      <CardOffer
        cardIds={cards?.cardIds ?? []}
        current={runner.cardId}
        catalog={data.catalog}
        onCard={(id) => {
          onCard(id);
          setCards(null);
        }}
      />
      <SkillHints reads={reads} runner={runner} edit={edit} names={names} />
    </Group>
  );
}
