/** 못 받은 힌트(TRN-14): 데스크톱 오버레이와 안드로이드 버블이 함께 쓴다 */
import { Badge, Button, HelpIcon } from '@uma/ui';
import { useState } from 'preact/hooks';
import { m } from './messages.ts';
import { isLater, type MissingHintView } from './missing-view.ts';

/** 처음에 보이는 줄 수 */
const FIRST = 3;

/** 목록만 그린다(제목과 건수는 부르는 쪽). [모두 보기]는 이 컴포넌트가 들고 있어 내용이 바뀌어도(턴이 지나도) 그대로다 */
export function MissingHints({
  rows,
  unchecked = false,
}: {
  rows: readonly MissingHintView[];
  /** 이어받은 뒤 스킬 습득 화면을 아직 보지 않음(TRN-18) */
  unchecked?: boolean;
}) {
  const [all, setAll] = useState(false);
  return (
    <>
      {unchecked && (
        <div class="training-bar">
          <Badge tone="neutral" icon="info">
            {m.join.unchecked}
          </Badge>
          <HelpIcon label={m.join.unchecked}>{m.join.uncheckedHelp}</HelpIcon>
        </div>
      )}
      <ul class="training-rows">
        {(all ? rows : rows.slice(0, FIRST)).map((r, i) => (
          <li key={i} class="training-missing">
            <span class="training-missing__line">
              <span class="uma-strong">{r.name}</span>
              {r.planned ? (
                <Badge tone="ok" icon="deck">
                  {m.planned.mark}
                </Badge>
              ) : (
                r.important && (
                  <Badge tone="accent" icon="star">
                    {m.deckSkills.goal}
                  </Badge>
                )
              )}
              {r.fromMain && <Badge tone="neutral">{m.missing.fromMain}</Badge>}
              {r.gone && <Badge tone="neutral">{m.missing.gone}</Badge>}
              {!r.gone && !r.ways.length && <Badge tone="neutral">{m.missing.unknown}</Badge>}
              {r.ways.map((w) => (
                <Badge key={w} tone="neutral">
                  {m.missing.ways[w]}
                </Badge>
              ))}
            </span>
            <span class="uma-muted">{r.cards.join(', ')}</span>
          </li>
        ))}
      </ul>
      <div class="training-bar">
        {rows.length > FIRST && (
          <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? m.missing.less : m.missing.more}
          </Button>
        )}
        <HelpIcon label={m.missing.title}>
          {rows.some(isLater) ? `${m.missing.fromMainHelp}. ${m.missing.help}` : m.missing.help}
        </HelpIcon>
      </div>
    </>
  );
}
