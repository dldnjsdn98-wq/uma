import type { ComponentChildren } from 'preact';
import { ANDROID_SETUP_HASH, type Platform } from '@uma/platform';
import { Button, HelpIcon } from '@uma/ui';

/**
 * 설정 > 폰(안드로이드 앱에서만, T19): '폰 준비' 화면(권한·화면 캡처 점검·버블 띄우기)으로 가는 길.
 * 그 화면은 공용 라우터 밖(앱 진입점)이라 해시를 바꿔 연다.
 */
function Row({
  label,
  help,
  children,
}: {
  label: string;
  help: string;
  children: ComponentChildren;
}) {
  return (
    <div class="uma-shell-settings__row">
      <span class="uma-shell-settings__label">
        {label}
        <HelpIcon label={`${label} 도움말`}>{help}</HelpIcon>
      </span>
      {children}
    </div>
  );
}

export function AndroidSettings({ platform }: { platform: Platform }) {
  if (platform.kind !== 'android') return null;
  return (
    <section>
      <h2 class="uma-section-title">폰</h2>
      <Row label="폰 준비" help="권한 확인, 화면 캡처 점검, 버블 띄우기">
        <Button
          size="sm"
          onClick={() => {
            location.hash = ANDROID_SETUP_HASH;
          }}
        >
          열기
        </Button>
      </Row>
    </section>
  );
}
