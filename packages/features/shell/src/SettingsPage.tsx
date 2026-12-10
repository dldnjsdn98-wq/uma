import type { ComponentChildren } from 'preact';
import { persisted, usePlatform } from '@uma/runtime';
import { applyTheme, HelpIcon, Segmented, Switch, toast, type ThemeMode } from '@uma/ui';
import { settingsStore } from './settings.ts';

const settings = persisted(settingsStore);

function Row({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: ComponentChildren;
}) {
  return (
    <div class="shell-settings__row">
      <div class="shell-settings__label">
        <span>{label}</span>
        {help && <HelpIcon>{help}</HelpIcon>}
      </div>
      <div>{children}</div>
    </div>
  );
}

export default function SettingsPage() {
  const s = settings.value.value;
  const platform = usePlatform();
  const save = (patch: Partial<typeof s>) =>
    settings
      .update((c) => ({ ...c, ...patch }))
      .catch(() => toast.error('설정을 저장하지 못했습니다'));

  return (
    <div class="shell-settings">
      <section class="uma-card">
        <h2 class="shell-settings__heading">화면</h2>
        <Row label="테마">
          <Segmented<ThemeMode>
            label="테마"
            value={s.theme}
            onChange={(theme) => {
              applyTheme(theme);
              void save({ theme });
            }}
            items={[
              { value: 'system', label: '시스템' },
              { value: 'light', label: '밝게', icon: 'sun' },
              { value: 'dark', label: '어둡게', icon: 'moon' },
            ]}
          />
        </Row>
        <Row
          label="미출시 카드 포함"
          help="한국 서버 출시 전이거나 출시일을 모르는 카드도 목록에 보입니다."
        >
          <Switch
            label={<span class="uma-visually-hidden">미출시 카드 포함</span>}
            checked={s.includeUnreleased}
            onChange={(v) => void save({ includeUnreleased: v })}
          />
        </Row>
        <Row label="개발 중 기능 보기" help="아직 완성되지 않은 메뉴를 보입니다.">
          <Switch
            label={<span class="uma-visually-hidden">개발 중 기능 보기</span>}
            checked={s.showPreview}
            onChange={(v) => void save({ showPreview: v })}
          />
        </Row>
      </section>
      <section class="uma-card">
        <h2 class="shell-settings__heading">정보</h2>
        <Row label="실행 형태">
          {platform.kind === 'desktop'
            ? '데스크톱 앱'
            : platform.kind === 'android'
              ? '안드로이드 앱'
              : '웹'}
        </Row>
        <Row label="버전">{platform.info.appVersion}</Row>
      </section>
    </div>
  );
}
