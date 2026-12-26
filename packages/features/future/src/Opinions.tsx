/** 유튜버 의견(FUT-03·03b): 픽업·일정 드로어에만 보인다. 계산·정렬·기본값에는 쓰지 않는다 */
import { useEffect } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { ASSET_BASE, todayKst } from '@uma/runtime';
import type { FutureOpinion, FutureOpinionsFile } from '@uma/schema/data';
import { Badge, HelpIcon, Icon, ImageCard } from '@uma/ui';
import { futureOpinions, loadOpinions } from './data.ts';
import { fmtDate, m } from './messages.ts';
import { PICKUP_EVENT_PREFIX } from './model.ts';

export type OpinionTarget = FutureOpinion['target'];

/** 일정 탭의 픽업 행(id가 `pickup-…`)은 그 픽업의 의견을 보여 준다 */
export const eventOpinionTarget = (eventId: string): OpinionTarget =>
  eventId.startsWith(PICKUP_EVENT_PREFIX)
    ? { kind: 'banner', id: eventId.slice(PICKUP_EVENT_PREFIX.length) }
    : { kind: 'event', id: eventId };

/** 이 대상의 의견(적힌 순서). 기한이 지난 것은 뺀다 */
export const opinionsFor = (
  file: Pick<FutureOpinionsFile, 'items'> | null,
  target: OpinionTarget,
  today: string,
): FutureOpinion[] =>
  (file?.items ?? []).filter(
    (o) =>
      o.target.kind === target.kind &&
      o.target.id === target.id &&
      (o.until === null || today <= o.until),
  );

/** 그 시각부터 재생하는 주소 */
export const videoUrl = (url: string, at: number | null): string =>
  at === null ? url : `${url}&t=${at}s`;

export function Opinions({ target }: { target: OpinionTarget }) {
  useEffect(() => {
    void loadOpinions();
  }, []);
  const file = futureOpinions.value;
  const today = todayKst.value;
  const list = opinionsFor(file, target, today);
  if (!file || !list.length) return null;
  return (
    <section class="future-stack" data-testid="future-opinions">
      <h3 class="future-subhead">
        {m.opinions.title} <HelpIcon label={m.opinions.title}>{m.opinions.help}</HelpIcon>
      </h3>
      <ul class="uma-rows">
        {list.map((o, i) => (
          <Opinion
            key={i}
            opinion={o}
            video={file.videos.find((v) => v.id === o.videoId)!}
            today={today}
          />
        ))}
      </ul>
    </section>
  );
}

function Opinion({
  opinion: o,
  video,
  today,
}: {
  opinion: FutureOpinion;
  video: FutureOpinionsFile['videos'][number];
  today: string;
}) {
  return (
    <li class="uma-row future-opinion">
      <span class="future-opinion__head">
        <strong>{video.channel}</strong>
        <small>{m.opinions.published(fmtDate(video.publishedAt, today))}</small>
        {o.basis && <Badge>{m.opinions.basis(o.basis)}</Badge>}
        <a href={videoUrl(video.url, o.at)} target="_blank" rel="noopener noreferrer">
          {m.opinions.video(o.at)} <Icon name="external" size={14} />
        </a>
      </span>
      {(o.subject || o.text) && (
        <span>
          {o.subject && <strong>{o.subject}</strong>} {o.text}
        </span>
      )}
      {o.runners.length > 0 && (
        <span class="future-opinion__runners">
          {o.runners.map((r) => (
            <span key={r.name}>
              {r.cardId && (
                <ImageCard
                  src={assetUrl('cards', r.cardId, 32, ASSET_BASE)}
                  alt=""
                  size={32}
                  ratio={1}
                />
              )}
              {r.name}
              {r.styles.length > 0 && <small>{m.opinions.styles(r.styles)}</small>}
            </span>
          ))}
        </span>
      )}
    </li>
  );
}
