import { ASSIST_GUIDE, assistJson, assistText, latestTurn } from '@uma/domain/training';
import { Button, Collapsible, HelpIcon, toast } from '@uma/ui';
import { m } from './messages.ts';
import { readAssist } from './skydive-assist.ts';
import { state } from './state.ts';

/** 누를 때만 부른다. 클립보드에 쓰기만 하고 어디에도 보내지 않는다 */
async function copy(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error(m.assist.failed);
  }
}

/** UMA ASSIST(B18): 지금 육성의 읽기 전용 요약과 로컬 지침을 복사한다. 펼치기 전에는 요약을 만들지 않는다 */
export function SkydiveAssistCard() {
  if (!latestTurn(state.value)) return null;
  return (
    <Collapsible title={m.assist.title} look="row">
      <AssistBody />
    </Collapsible>
  );
}

function AssistBody() {
  const t = m.assist;
  const summary = readAssist();
  const text = assistText(summary);
  return (
    <div class="training-stack">
      <section class="training-assist__text uma-num" aria-label={t.summary}>
        {text}
      </section>
      <div class="training-bar">
        <Button onClick={() => void copy(text, t.copied)}>{t.copy}</Button>
        <Button onClick={() => void copy(ASSIST_GUIDE, t.guideCopied)}>{t.copyGuide}</Button>
        <Button onClick={() => void copy(assistJson(summary), t.jsonCopied)}>{t.copyJson}</Button>
        <HelpIcon label={t.helpLabel}>{t.help}</HelpIcon>
      </div>
    </div>
  );
}
