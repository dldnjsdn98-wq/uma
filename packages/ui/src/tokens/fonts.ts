/**
 * 글꼴 등록(한 곳). 글꼴을 바꾸려면 여기 등록과 테마의 `font-base` 토큰만 고친다(docs/05 10장).
 *
 * SUIT Variable(SIL OFL 1.1, © 2022 SUNN): `@uma/assets/fonts/`에 원본 woff2와 LICENSE를 **그대로** 둔다.
 * OFL 조건: 배포물에 LICENSE를 함께 넣고, 서브셋·변환 등 수정본은 "SUIT" 이름을 쓰지 않는다.
 * `?url` import라 빌드 결과에 두 파일이 같이 나간다. 설정 > 정보에서 라이선스를 열 수 있다.
 */
import suitVariableWoff2 from '@uma/assets/fonts/SUIT-Variable.woff2?url';
import suitLicense from '@uma/assets/fonts/SUIT-LICENSE.txt?url';

export interface FontRegistration {
  family: string;
  /** woff2 URL */
  src: string;
  weight?: string;
  style?: string;
}

export interface FontLicense {
  family: string;
  license: string;
  /** LICENSE 파일 URL */
  url: string;
}

export const FONTS: readonly FontRegistration[] = [
  { family: 'SUIT Variable', src: suitVariableWoff2, weight: '100 900' },
];

export const FONT_LICENSES: readonly FontLicense[] = [
  { family: 'SUIT', license: 'SIL Open Font License 1.1', url: suitLicense },
];

const STYLE_ID = 'uma-fonts';

/** 등록된 글꼴의 @font-face를 문서에 넣는다(앱 시작 때 한 번). */
export function installFonts(
  fonts: readonly FontRegistration[] = FONTS,
  doc: Document = document,
): void {
  if (fonts.length === 0 || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = fonts
    .map(
      (f) =>
        `@font-face{font-family:'${f.family}';src:url('${f.src}') format('woff2');font-weight:${f.weight ?? '100 900'};font-style:${f.style ?? 'normal'};font-display:swap}`,
    )
    .join('\n');
  doc.head.append(el);
}
