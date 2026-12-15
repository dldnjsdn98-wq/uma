import { render } from 'preact';
import { createLogger } from '@uma/core';
import {
  Button,
  Collapsible,
  DEFAULT_THEME_ID,
  EmptyState,
  getTheme,
  installFonts,
  installTheme,
} from '@uma/ui';

const log = createLogger('app');

const m = {
  title: '앱을 시작하지 못했어요',
  storageTitle: '브라우저 저장소를 열 수 없어요',
  storageHint: '사생활 보호 모드이거나 사이트 데이터가 막혀 있으면 열 수 없어요.',
  quotaTitle: '저장 공간이 부족해요',
  retry: '다시 시도',
  detail: '자세히',
};

/** 저장소(IndexedDB)를 여는 단계에서 난 오류. bootstrap이 표시해 둔다 */
export class StorageOpenError extends Error {
  constructor(override readonly cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'StorageOpenError';
  }
}

type Kind = 'storage' | 'quota' | 'other';

export function startupErrorKind(e: unknown): Kind {
  if (!(e instanceof StorageOpenError)) return 'other';
  const c = e.cause;
  return c instanceof DOMException && c.name === 'QuotaExceededError' ? 'quota' : 'storage';
}

export function startupErrorMessage(e: unknown): string {
  const c = e instanceof StorageOpenError ? e.cause : e;
  return c instanceof Error ? `${c.name}: ${c.message}` : String(c);
}

const TITLE: Record<Kind, string> = {
  storage: m.storageTitle,
  quota: m.quotaTitle,
  other: m.title,
};

function StartupError({ error }: { error: unknown }) {
  return (
    <main class="uma-startup">
      <EmptyState
        icon="warning"
        title={TITLE[startupErrorKind(error)]}
        action={
          <Button variant="primary" onClick={() => location.reload()}>
            {m.retry}
          </Button>
        }
      />
      <Collapsible title={m.detail}>
        {startupErrorKind(error) === 'storage' && <p>{m.storageHint}</p>}
        <code>{startupErrorMessage(error)}</code>
      </Collapsible>
    </main>
  );
}

/** 시작 실패를 흰 화면 대신 보여 준다(웹·데스크톱 진입점이 bootstrap 실패 때 부른다) */
export function showStartupError(root: HTMLElement, error: unknown): void {
  log.error('시작 실패', error);
  try {
    installTheme(getTheme(DEFAULT_THEME_ID));
    installFonts();
  } catch {
    // 테마를 못 넣어도 안내는 보인다
  }
  render(<StartupError error={error} />, root);
}
