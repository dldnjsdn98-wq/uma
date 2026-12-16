import type { ComponentChildren } from 'preact';
import { joinUrl } from '@uma/assets';
import { ASSET_BASE, persisted, usePlatform } from '@uma/runtime';
import { ENGINE_LICENSES } from '@uma/workers';
import {
  Button,
  Collapsible,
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
import { openTour } from './onboarding.ts';
import { tourMessages } from './tour-messages.ts';
import { BackupSection } from './BackupSection.tsx';
import { KrCalibrationSection } from './KrCalibrationSection.tsx';
import { DATA_SOURCES, LIBRARY_LICENSES, type LibraryLicense } from './about.ts';
import './about.css';

const settings = persisted(settingsStore);

function Row({
  label,
  help,
  as: Tag = 'div',
  children,
}: {
  label: ComponentChildren;
  /** 도움말(문자열 label일 때만) */
  help?: string;
  /** 목록 안에 둘 때 'li' */
  as?: 'div' | 'li';
  children: ComponentChildren;
}) {
  return (
    <Tag class="uma-shell-settings__row">
      <span class="uma-shell-settings__label">
        {label}
        {help && <HelpIcon label={`${String(label)} 도움말`}>{help}</HelpIcon>}
      </span>
      {children}
    </Tag>
  );
}

/** 이 실행 형태에서 보일 라이선스(글꼴·인식 엔진·라이브러리) */
function licensesFor(kind: string) {
  const files: readonly LibraryLicense[] = [...ENGINE_LICENSES, ...LIBRARY_LICENSES];
  return [
    ...FONT_LICENSES.map((f) => ({ name: `글꼴 ${f.family}`, license: f.license, href: f.url })),
    ...files
      .filter((l) => !l.only || l.only === kind)
      .map((l) => ({ name: l.name, license: l.license, href: joinUrl(ASSET_BASE, l.path) })),
  ];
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
            label="미출시 항목 포함"
            help="한국 서버 출시 전이거나 출시일을 모르는 말·서포트·스킬도 보여요"
          >
            <Switch
              label={<span class="uma-visually-hidden">미출시 항목 포함</span>}
              checked={s.includeUnreleased}
              onChange={(v) => void save({ includeUnreleased: v })}
            />
          </Row>
          <Row
            label="개발 중 기능"
            help="개발 중인 화면과 인식 진단을 켜요(가져오기 화면 진단 줄, 안드로이드 adb 로그 UmaCapture)"
          >
            <Switch
              label={<span class="uma-visually-hidden">개발 중 기능</span>}
              checked={s.showPreview}
              onChange={(v) => void save({ showPreview: v })}
            />
          </Row>
        </section>
        <KrCalibrationSection />
        <DesktopSettings platform={platform} />
        <AndroidSettings platform={platform} value={s} onChange={(patch) => void save(patch)} />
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
          <Row label="고지">
            <span class="uma-shell-settings__value">
              비공식 팬 도구 · 캐릭터 이미지 © Cygames, Inc.
            </span>
          </Row>
          <Row label="버전">
            <span class="uma-shell-settings__value uma-num">{platform.info.appVersion}</span>
          </Row>
          <Row label={tourMessages.settingsRow}>
            <Button size="sm" icon="help" onClick={openTour}>
              {tourMessages.reopen}
            </Button>
          </Row>
          <Collapsible title="데이터 출처">
            <p class="uma-muted">요청이 있으면 해당 데이터를 뺍니다.</p>
            <ul class="shell-about__list" aria-label="데이터 출처">
              {DATA_SOURCES.map((d) => (
                <Row
                  key={d.name}
                  as="li"
                  label={
                    <span class="shell-about__name">
                      {d.url ? (
                        <a href={d.url} target="_blank" rel="noreferrer">
                          {d.name}
                        </a>
                      ) : (
                        d.name
                      )}
                      <span class="uma-muted">{d.use}</span>
                    </span>
                  }
                >
                  <span class="uma-shell-settings__value uma-num">
                    {d.checkedAt ? `확인 ${d.checkedAt}` : '확인일 없음'}
                  </span>
                </Row>
              ))}
            </ul>
          </Collapsible>
          <Collapsible title="오픈소스 라이선스">
            <ul class="shell-about__list" aria-label="오픈소스 라이선스">
              {licensesFor(platform.kind).map((l) => (
                <Row key={l.name} as="li" label={l.name}>
                  <a
                    class="uma-shell-settings__value"
                    href={l.href}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {l.license}
                  </a>
                </Row>
              ))}
            </ul>
          </Collapsible>
        </section>
      </div>
    </>
  );
}
