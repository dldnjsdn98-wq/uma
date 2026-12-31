import { ANDROID_SETUP_HASH, type Platform } from '@uma/platform';
import { Button, Segmented, Select, Switch } from '@uma/ui';
import type { AppSettings, BubbleAlert } from './settings.ts';
import { Row } from './SettingsRow.tsx';

type BubblePrefs = Pick<
  AppSettings,
  'bubbleAlert' | 'bubbleCollapseSec' | 'skillOutlines' | 'leaveOnConnect'
>;

const COLLAPSE_OPTIONS = [
  { value: '0', label: '계속 펼침' },
  { value: '5', label: '5초' },
  { value: '10', label: '10초' },
  { value: '20', label: '20초' },
];

/**
 * 설정 > 폰(안드로이드 앱에서만, T19): '폰 준비' 화면(권한·화면 캡처 점검·버블 띄우기)으로 가는 길과
 * 버블 알림 방식·자동 접힘(TRN-07), 스킬 화면 테두리(TRN-12), 연결하면 게임으로 가기(T19b). '폰 준비' 화면은 공용 라우터 밖(앱 진입점)이라 해시를 바꿔 연다.
 */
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
      <Row label="폰 준비" help="권한과 화면 캡처를 확인하고 버블을 띄워요">
        <Button
          size="sm"
          onClick={() => {
            location.hash = ANDROID_SETUP_HASH;
          }}
        >
          열기
        </Button>
      </Row>
      <Row
        label="연결하면 게임으로 가기"
        help="화면을 연결하면 게임을 열고 버블을 띄워요. 끄면 앱에 그대로 있어요"
      >
        <Switch
          label={<span class="uma-visually-hidden">연결하면 게임으로 가기</span>}
          checked={value.leaveOnConnect}
          onChange={(leaveOnConnect) => onChange({ leaveOnConnect })}
        />
      </Row>
      <Row label="이벤트 알림" help="육성하다 이벤트가 뜨면 버블이 이렇게 알려요">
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
        <Row label="자동 접힘" help="저절로 펼친 패널을 이만큼 지나면 접어요">
          <Select
            label="자동 접힘"
            value={COLLAPSE_OPTIONS.some((o) => o.value === collapse) ? collapse : '0'}
            onChange={(v) => onChange({ bubbleCollapseSec: Number(v) })}
            options={COLLAPSE_OPTIONS}
          />
        </Row>
      )}
      <Row
        label="스킬 화면 테두리"
        help="스킬을 배우는 화면에서 목표 스킬에 테두리를 그려요. 게임은 그대로 누를 수 있어요"
      >
        <Switch
          label={<span class="uma-visually-hidden">스킬 화면 테두리</span>}
          checked={value.skillOutlines}
          onChange={(skillOutlines) => onChange({ skillOutlines })}
        />
      </Row>
    </section>
  );
}
