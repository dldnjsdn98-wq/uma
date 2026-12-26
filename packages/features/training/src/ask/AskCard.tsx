import { Badge, Button, HelpIcon } from '@uma/ui';
import { m } from '../messages.ts';
import type { AskView } from './view.ts';
import './ask.css';

export interface AskCardProps {
  view: AskView;
  /** 앱으로 보내는 길이 없으면(안드로이드 패널이 아직 잇지 않음) 단추를 숨긴다 */
  onAsk?: (() => void) | undefined;
  /** 설정을 열 수 있는 곳(앱)만. 버블·오버레이는 안내만 보인다 */
  onSettings?: (() => void) | undefined;
}

/** AI에게 물어보기(TRN-17): 앱의 추천 아래 한 줄. 값만 받아 그린다(앱·오버레이·버블 공용) */
export function AskCard({ view, onAsk, onSettings }: AskCardProps) {
  const error = view.state === 'error' ? view.error : null;
  const setup = view.state === 'model' || error === 'no-key' || error === 'bad-key';
  const again = !!error || (view.state === 'done' && !!view.changed);
  const text =
    view.state === 'model'
      ? m.ask.model
      : error
        ? m.ask.errors[error]
        : view.state === 'waiting'
          ? m.ask.waiting
          : null;
  return (
    <div class="training-ask">
      <div class="training-ask__status" role="status">
        {view.state === 'done' && <Answer view={view} />}
        {text && <span class={view.state === 'waiting' ? 'uma-visually-hidden' : ''}>{text}</span>}
      </div>
      {view.state === 'waiting' && (
        <Button size="sm" loading>
          {m.ask.waiting}
        </Button>
      )}
      {(view.state === 'ready' || again) && !setup && onAsk && (
        <Button size="sm" onClick={onAsk}>
          {again ? m.ask.again : m.ask.action}
        </Button>
      )}
      {setup && onSettings && (
        <Button size="sm" icon="settings" onClick={onSettings}>
          {m.ask.settings.open}
        </Button>
      )}
    </div>
  );
}

function Answer({ view }: { view: Extract<AskView, { state: 'done' }> }) {
  return (
    <div class="training-ask__answer">
      <Badge tone="neutral">{m.ask.badge}</Badge>
      <span class="training-ask__text">
        <strong>{view.title}</strong>
        {view.same && <Badge tone="ok">{m.ask.same}</Badge>}
        {view.unpressed && <span class="uma-muted">{m.ask.unpressed}</span>}
        {view.reason && <span class="training-ask__line uma-num">{view.reason}</span>}
        {view.alt && <span class="training-ask__line uma-muted">{m.ask.alt(view.alt)}</span>}
      </span>
      <HelpIcon label={m.ask.helpLabel}>{m.ask.help}</HelpIcon>
    </div>
  );
}
