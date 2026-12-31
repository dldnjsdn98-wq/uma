/** 버블의 추천(T30): 추천 한 문장과 까닭, 대안, 턴을 쓰지 않는 알림. 값만 받아 그린다 */
import { HelpIcon } from '@uma/ui';
import { Headline } from '../Headline.tsx';
import { m } from '../messages.ts';
import type { AdviceView } from './view.ts';
import './advice.css';

type Item = Pick<AdviceView, 'title' | 'reason' | 'help' | 'say'>;

/** 까닭과 ⓘ, 그 아래 덧붙이는 말. 더 자세한 것은 ⓘ에 있다 */
function Reason({ item: { title, reason, help }, note }: { item: Item; note?: string }) {
  return (
    <>
      <div class="training-say__reason">
        <p class="uma-muted uma-num">{reason}</p>
        {help && <HelpIcon label={`${title}: ${m.advice.why}`}>{help}</HelpIcon>}
      </div>
      {note && <p class="uma-muted">{note}</p>}
    </>
  );
}

/** 추천이나 대안. lead = 패널의 큰 제목, compared = 몇 개를 눌러 봤는지가 비교 행에 이미 있음 */
export function Choice({
  item,
  lead = false,
  compared = false,
}: {
  item: Item;
  lead?: boolean;
  compared?: boolean;
}) {
  const { say } = item;
  const title = say?.title ?? item.title;
  const note = [compared ? null : say?.seen, say?.more].filter(Boolean).join('. ');
  return (
    <div class="training-say">
      {lead ? <Headline>{title}</Headline> : <h2 class="uma-heading">{title}</h2>}
      <Reason item={item} note={note} />
    </div>
  );
}

/** 턴을 쓰지 않는 알림: 모자란 스탯, 남은 이벤트, 건설 계획, 살 수 있는 스킬. bare = 행의 이름이 제목을 대신함 */
export function AdviceNote({ item, bare = false }: { item: Item; bare?: boolean }) {
  return (
    <div class="training-say">
      {!bare && <p class="uma-strong">{item.title}</p>}
      <Reason item={item} />
    </div>
  );
}
