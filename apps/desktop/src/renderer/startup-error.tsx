import { render } from 'preact';
import { Button, EmptyState } from '@uma/ui';

/**
 * 앱 시작(bootstrap)이 실패했을 때 흰 화면 대신 보여 줄 화면. 한 줄 + 다시 시도(docs/05 6장).
 * bootstrap은 맨 먼저 테마 토큰을 넣으므로 디자인 시스템 컴포넌트를 쓸 수 있다.
 * 자세한 오류는 콘솔에 남긴다(화면에는 긴 설명을 두지 않는다).
 */
export function showStartupError(
  root: HTMLElement,
  error: unknown,
  reload = () => location.reload(),
): void {
  console.error('앱을 시작하지 못함', error);
  render(
    <EmptyState
      icon="error"
      title="앱을 시작하지 못했어요"
      action={
        <Button variant="primary" onClick={reload}>
          다시 시도
        </Button>
      }
    />,
    root,
  );
}
