/**
 * 스타일 규칙 실패 예시 테스트(docs/05 10.2). 검사기: tools/lint-styles/check.mjs
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error .mjs 모듈(타입 없음)
import { checkSource, checkTree } from '../lint-styles/check.mjs';

type P = { file: string; line: number; rule: string };
const rules = (file: string, src: string) => (checkSource(file, src) as P[]).map((p) => p.rule);

describe('색 값 직접 사용 금지', () => {
  it('기능 CSS의 #hex·rgb·hsl을 잡는다', () => {
    const css =
      '.a {\n  display: grid;\n}\n.b { --x: #a9761c; }\n.c { --y: rgb(0 0 0 / 0.5); }\n.d { --z: hsl(10 20% 30%); }';
    expect(rules('packages/features/x/src/a.css', css)).toEqual([
      'color-literal',
      'color-literal',
      'color-literal',
    ]);
  });
  it('기능 TSX 문자열 안의 색 값을 잡고, 해시 주소는 통과', () => {
    const tsx = "const c = '#1b2420';\nconst link = '#/settings';\nconst s = `rgb(1 2 3)`;";
    expect(rules('packages/features/x/src/A.tsx', tsx)).toEqual(['color-literal', 'color-literal']);
  });
  it('앱 코드도 검사한다', () => {
    expect(
      rules('apps/desktop/src/main/index.ts', "new BrowserWindow({ backgroundColor: '#fff' })"),
    ).toEqual(['color-literal']);
  });
  it('주석과 uma-style-ok 예외', () => {
    expect(rules('packages/features/x/src/a.ts', '// 예: #ffffff\nconst a = 1;')).toEqual([]);
    expect(
      rules(
        'packages/features/x/src/a.ts',
        "// uma-style-ok: 외부 API가 hex를 요구\nconst c = '#fff';",
      ),
    ).toEqual([]);
  });
});

describe('기능 CSS는 배치만', () => {
  it('색·글꼴·모서리·그림자 속성을 잡는다(토큰이어도)', () => {
    const css =
      '.a {\n  display: grid;\n  color: var(--uma-text);\n  font-size: var(--uma-text-sm);\n  border-radius: var(--uma-radius-sm);\n  box-shadow: var(--uma-shadow-float);\n}';
    expect(rules('packages/features/x/src/a.css', css)).toEqual([
      'layout-only',
      'layout-only',
      'layout-only',
      'layout-only',
    ]);
  });
  it('여백을 px로 쓰면 잡고, 토큰·0은 통과', () => {
    const css =
      '.a {\n  gap: 12px;\n  padding: var(--uma-space-4) 0;\n  margin: 0px;\n  width: 320px;\n}';
    expect(rules('packages/features/x/src/a.css', css)).toEqual(['px-spacing']);
  });
  it('인라인 스타일의 색·글꼴을 잡는다', () => {
    expect(rules('packages/features/x/src/A.tsx', "<div style={{ fontSize: '14px' }} />")).toEqual([
      'inline-style',
    ]);
    expect(
      rules('packages/features/x/src/A.tsx', "<div style={{ marginTop: 'var(--uma-space-4)' }} />"),
    ).toEqual([]);
  });
  it('ui 패키지는 대상이 아니고, ui-gallery는 배치 규칙만 예외', () => {
    expect(
      rules('packages/ui/src/styles/components.css', '.a { color: var(--uma-text); }'),
    ).toEqual([]);
    expect(
      rules(
        'packages/features/ui-gallery/src/g.css',
        '.a { border-radius: var(--uma-radius-sm); }',
      ),
    ).toEqual([]);
    expect(rules('packages/features/ui-gallery/src/g.css', '.a { --c: #fff; }')).toEqual([
      'color-literal',
    ]);
  });
});

describe('저장소 전체', () => {
  it('지금 위반이 없다', () => {
    expect(checkTree()).toEqual([]);
  });
});
