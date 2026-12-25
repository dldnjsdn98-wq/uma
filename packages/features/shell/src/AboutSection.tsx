import { joinUrl } from '@uma/assets';
import type { Platform } from '@uma/platform';
import { ASSET_BASE } from '@uma/runtime';
import { Button, Collapsible, FONT_LICENSES } from '@uma/ui';
import { ENGINE_LICENSES } from '@uma/workers';
import { DATA_SOURCES, LIBRARY_LICENSES, type LibraryLicense } from './about.ts';
import { openTour } from './onboarding.ts';
import { Row } from './SettingsRow.tsx';
import { tourMessages } from './tour-messages.ts';
import './about.css';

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

/** 설정 > 정보: 실행 형태·버전·고지, 데이터 출처, 라이선스 */
export function AboutSection({ platform }: { platform: Platform }) {
  return (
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
              <a class="uma-shell-settings__value" href={l.href} target="_blank" rel="noreferrer">
                {l.license}
              </a>
            </Row>
          ))}
        </ul>
      </Collapsible>
    </section>
  );
}
