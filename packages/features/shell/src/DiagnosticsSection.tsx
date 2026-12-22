import { Switch } from '@uma/ui';
import type { AppSettings } from './settings.ts';
import { Row } from './SettingsRow.tsx';

/**
 * 설정 > 문제 확인(맨 아래): 화면 인식이 안 될 때 켜는 진단. 저장값은 `showPreview`이고,
 * 출시하지 않은 화면(`preview`: UI 갤러리)도 함께 열린다.
 */
export function DiagnosticsSection({
  value,
  onChange,
}: {
  value: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
}) {
  return (
    <section>
      <h2 class="uma-section-title">문제 확인</h2>
      <Row
        label="인식 진단"
        help="화면 인식이 안 될 때 켜요. 가져오기와 육성 도우미에 진단 줄이 나오고, 안드로이드는 adb 로그(UmaCapture)를 남겨요"
      >
        <Switch
          label={<span class="uma-visually-hidden">인식 진단</span>}
          checked={value.showPreview}
          onChange={(showPreview) => onChange({ showPreview })}
        />
      </Row>
    </section>
  );
}
