/**
 * 글꼴 등록(한 곳). 글꼴을 바꾸려면 여기 등록과 테마의 `font-base` 토큰만 고친다.
 * 파일은 packages/assets(T01)가 제공한다. SUIT(OFL 1.1)는 원본 woff2 + LICENSE를 그대로 넣는다(서브셋 변형 금지).
 * T01 병합 전까지는 비어 있어 시스템 대체 글꼴로 보인다.
 */
export interface FontRegistration {
  family: string;
  /** woff2 URL(앱 기준 상대 경로 또는 import한 URL) */
  src: string;
  weight?: string;
  style?: string;
}

export const FONTS: FontRegistration[] = [];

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
