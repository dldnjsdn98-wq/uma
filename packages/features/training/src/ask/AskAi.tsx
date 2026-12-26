import { Badge, Button, HelpIcon } from '@uma/ui';
import { m } from '../messages.ts';
import type { AskView } from './view.ts';
import './ask.css';

interface AskAiProps {
  view: AskView;
  /** 없으면 단추를 숨긴다(앱으로 보내는 길이 없는 패널) */
  onAsk?: (() => void) | undefined;
  /** 앱 창에만 있다. 키와 동의는 오버레이·버블에서 받지 않는다 */
  onSettings?: (() => void) | undefined;
}

/** AI에게 물어보기(TRN-17): 추천 카드 아래의 단추와 답. 값만 받아 그린다 */
export function AskAi({ view, onAsk, onSettings }: AskAiProps) {
  const t = m.ask;
  return (
    <div class="training-ask">
      {view.state === 'answer' ? (
        <>
          <Answer view={view} />
          {view.failed && <span role="status">{view.failed}</span>}
          {view.again && (onAsk || view.again === 'waiting') && (
            <Button size="sm" loading={view.again === 'waiting'} onClick={onAsk}>
              {view.again === 'waiting' ? t.waiting : t.again}
            </Button>
          )}
        </>
      ) : view.state === 'setup' || view.state === 'error' ? (
        <>
          <span role="status">{view.text}</span>
          {view.state === 'error' && onAsk && (
            <Button size="sm" onClick={onAsk}>
              {t.again}
            </Button>
          )}
          {(view.state === 'setup' || view.settings) && onSettings && (
            <Button size="sm" icon="settings" onClick={onSettings}>
              {t.settings}
            </Button>
          )}
        </>
      ) : view.state === 'waiting' ? (
        <Button size="sm" loading>
          {t.waiting}
        </Button>
      ) : (
        onAsk && (
          <Button size="sm" onClick={onAsk}>
            {t.button}
          </Button>
        )
      )}
    </div>
  );
}

function Answer({ view }: { view: Extract<AskView, { state: 'answer' }> }) {
  const t = m.ask;
  return (
    <div class="training-ask__answer" role="status">
      <Badge tone="accent">{t.badge}</Badge>
      <span class="training-advice__text">
        <strong>{view.title}</strong>
        {view.same && <span class="uma-muted">{t.same}</span>}
        {view.scope && <span class="uma-muted">{view.scope}</span>}
        {view.reason && <span class="training-advice__reason uma-num">{view.reason}</span>}
        {view.alt && (
          <span class="training-advice__reason uma-muted uma-num">{t.alt(view.alt)}</span>
        )}
      </span>
      <HelpIcon label={t.help}>{t.help}</HelpIcon>
    </div>
  );
}
