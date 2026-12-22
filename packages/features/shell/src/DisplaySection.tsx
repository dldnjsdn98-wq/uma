import { Segmented, Select, Switch, THEMES, type ColorMode, type Density } from '@uma/ui';
import type { AppSettings } from './settings.ts';
import { Row } from './SettingsRow.tsx';

/** 설정 > 화면: 테마·색 모드·밀도와 보일 항목 */
export function DisplaySection({
  value: s,
  onChange: save,
}: {
  value: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
}) {
  return (
    <section>
      <h2 class="uma-section-title">화면</h2>
      <Row label="테마">
        <Select
          label="테마"
          value={s.uiTheme}
          onChange={(uiTheme) => save({ uiTheme })}
          options={THEMES.map((t) => ({ value: t.id, label: t.name }))}
        />
      </Row>
      <Row label="색 모드">
        <Segmented<ColorMode>
          label="색 모드"
          value={s.colorMode}
          onChange={(colorMode) => save({ colorMode })}
          items={[
            { value: 'system', label: '시스템' },
            { value: 'light', label: '밝게', icon: 'sun' },
            { value: 'dark', label: '어둡게', icon: 'moon' },
          ]}
        />
      </Row>
      <Row label="밀도" help="조밀하게 하면 한 화면에 행이 더 많이 보여요">
        <Segmented<Density>
          label="밀도"
          value={s.density}
          onChange={(density) => save({ density })}
          items={[
            { value: 'comfortable', label: '기본' },
            { value: 'compact', label: '조밀' },
          ]}
        />
      </Row>
      <Row
        label="미출시 항목 포함"
        help="한국 서버 출시 전이거나 출시일을 모르는 말·서포트·스킬도 보여요"
      >
        <Switch
          label={<span class="uma-visually-hidden">미출시 항목 포함</span>}
          checked={s.includeUnreleased}
          onChange={(v) => save({ includeUnreleased: v })}
        />
      </Row>
      <Row
        label="개발 중 기능"
        help="개발 중인 화면과 인식 진단을 켜요(가져오기 화면 진단 줄, 안드로이드 adb 로그 UmaCapture)"
      >
        <Switch
          label={<span class="uma-visually-hidden">개발 중 기능</span>}
          checked={s.showPreview}
          onChange={(v) => save({ showPreview: v })}
        />
      </Row>
    </section>
  );
}
