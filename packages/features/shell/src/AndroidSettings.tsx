import { ANDROID_SETUP_HASH, type Platform } from '@uma/platform';
import { Button, Segmented, Select, Switch } from '@uma/ui';
import type { AppSettings, BubbleAlert } from './settings.ts';
import { Row } from './SettingsRow.tsx';

type BubblePrefs = Pick<
  AppSettings,
  'bubbleAlert' | 'bubbleCollapseSec' | 'skillOutlines' | 'leaveOnConnect'
>;

const COLLAPSE_OPTIONS = [
  { value: '0', label: '접지 않음' },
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
      <Row
        label="연결하면 게임으로 가기"
        help="화면 공유를 허용하면 앱을 뒤로 보내고 버블을 띄워요. 끄면 앱에 그대로 있어요"
      >
        <Switch
          label={<span class="uma-visually-hidden">연결하면 게임으로 가기</span>}
          checked={value.leaveOnConnect}
          onChange={(leaveOnConnect) => onChange({ leaveOnConnect })}
        />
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
      <Row
        label="스킬 화면 테두리"
        help="스킬 습득 화면에서 목표 스킬 줄에 테두리를 그려요. 게임 조작은 그대로 돼요"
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
