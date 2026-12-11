import type { ComponentChildren } from 'preact';
import { joinUrl } from '@uma/assets';
import { ASSET_BASE, persisted, usePlatform } from '@uma/runtime';
import { ENGINE_LICENSES } from '@uma/workers';
import {
  HelpIcon,
  PageHeader,
  FONT_LICENSES,
  Segmented,
  Select,
  Switch,
  THEMES,
  toast,
  type ColorMode,
  type Density,
} from '@uma/ui';
import { DesktopSettings } from './DesktopSettings.tsx';
import { AndroidSettings } from './AndroidSettings.tsx';
import { settingsStore } from './settings.ts';
import { BackupSection } from './BackupSection.tsx';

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
    <div class="uma-shell-settings__row">
      <span class="uma-shell-settings__label">
        {label}
        {help && <HelpIcon label={`${label} 도움말`}>{help}</HelpIcon>}
      </span>
      {children}
    </div>
  );
}

export default function SettingsPage() {
  const s = settings.value.value;
  const platform = usePlatform();
  const save = (patch: Partial<typeof s>) =>
    settings
      .update((c) => ({ ...c, ...patch }))
      .catch(() => toast.error('설정을 저장하지 못했어요'));

  return (
    <>
      <PageHeader title="설정" />
      <div class="uma-shell-settings">
        <section>
          <h2 class="uma-section-title">화면</h2>
          <Row label="테마">
            <Select
              label="테마"
              value={s.uiTheme}
              onChange={(uiTheme) => void save({ uiTheme })}
              options={THEMES.map((t) => ({ value: t.id, label: t.name }))}
            />
          </Row>
          <Row label="색 모드">
            <Segmented<ColorMode>
              label="색 모드"
              value={s.colorMode}
              onChange={(colorMode) => void save({ colorMode })}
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
              onChange={(density) => void save({ density })}
              items={[
                { value: 'comfortable', label: '기본' },
                { value: 'compact', label: '조밀' },
              ]}
            />
          </Row>
          <Row
            label="미출시 카드 포함"
            help="한국 서버 출시 전이거나 출시일을 모르는 카드도 보여요"
          >
            <Switch
              label={<span class="uma-visually-hidden">미출시 카드 포함</span>}
              checked={s.includeUnreleased}
              onChange={(v) => void save({ includeUnreleased: v })}
            />
          </Row>
          <Row label="개발 중 기능">
            <Switch
              label={<span class="uma-visually-hidden">개발 중 기능</span>}
              checked={s.showPreview}
              onChange={(v) => void save({ showPreview: v })}
            />
          </Row>
        </section>
        <DesktopSettings platform={platform} />
        <AndroidSettings platform={platform} />
        <BackupSection />
        <section>
          <h2 class="uma-section-title">정보</h2>
          <Row label="실행 형태">
            <span class="uma-shell-settings__value">
              {platform.kind === 'desktop'
                ? '데스크톱 앱'
                : platform.kind === 'android'
                  ? '안드로이드 앱'
                  : '웹'}
            </span>
          </Row>
          {FONT_LICENSES.map((f) => (
            <Row key={f.family} label={`글꼴 ${f.family}`}>
              <a class="uma-shell-settings__value" href={f.url} target="_blank" rel="noreferrer">
                {f.license}
              </a>
            </Row>
          ))}
          {ENGINE_LICENSES.map((l) => (
            <Row key={l.name} label={l.name}>
              <a
                class="uma-shell-settings__value"
                href={joinUrl(ASSET_BASE, l.path)}
                target="_blank"
                rel="noreferrer"
              >
                {l.license}
              </a>
            </Row>
          ))}
          <Row label="버전">
            <span class="uma-shell-settings__value uma-num">{platform.info.appVersion}</span>
          </Row>
        </section>
      </div>
    </>
  );
}
