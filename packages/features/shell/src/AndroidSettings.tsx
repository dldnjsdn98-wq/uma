import type { ComponentChildren } from 'preact';
import { ANDROID_SETUP_HASH, type Platform } from '@uma/platform';
import { Button, HelpIcon, Segmented, Select } from '@uma/ui';
import type { AppSettings, BubbleAlert } from './settings.ts';

/**
 * 설정 > 폰(안드로이드 앱에서만, T19): '폰 준비' 화면(권한·화면 캡처 점검·버블 띄우기)으로 가는 길과
 * 버블 알림 방식·자동 접힘(TRN-07). '폰 준비' 화면은 공용 라우터 밖(앱 진입점)이라 해시를 바꿔 연다.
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

type BubblePrefs = Pick<AppSettings, 'bubbleAlert' | 'bubbleCollapseSec'>;

const COLLAPSE_OPTIONS = [
  { value: '0', label: '접지 않음' },
  { value: '5', label: '5초' },
  { value: '10', label: '10초' },
  { value: '20', label: '20초' },
];

export function AndroidSettings({
  platform,
  value,
  onChange,
}: {
  platform: Platform;
  value: BubblePrefs;
  onChange: (patch: Partial<BubblePrefs>) => void;
}) {
  if (platform.kind !== 'android') return null;
  const collapse = String(value.bubbleCollapseSec);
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
      <Row label="이벤트 알림" help="육성 중 이벤트 화면이 뜰 때 버블이 알리는 방식">
        <Segmented<BubbleAlert>
          label="이벤트 알림"
          value={value.bubbleAlert}
          onChange={(bubbleAlert) => onChange({ bubbleAlert })}
          items={[
            { value: 'expand', label: '자동 펼침' },
            { value: 'badge', label: '배지만' },
            { value: 'vibrate', label: '진동' },
          ]}
        />
      </Row>
      {value.bubbleAlert === 'expand' && (
        <Row label="자동 접힘" help="자동으로 펼친 패널을 이 시간이 지나면 접어요">
          <Select
            label="자동 접힘"
            value={COLLAPSE_OPTIONS.some((o) => o.value === collapse) ? collapse : '0'}
            onChange={(v) => onChange({ bubbleCollapseSec: Number(v) })}
            options={COLLAPSE_OPTIONS}
          />
        </Row>
      )}
    </section>
  );
}
