#!/usr/bin/env node
/**
 * 스타일 규칙 검사(docs/05 10.2). `pnpm lint:styles`
 *
 * 대상: packages/features/**, apps/**\/src/** 의 .css .ts .tsx
 *  - color-literal: 색 값(#hex, rgb(), hsl()) 직접 사용 금지 → 토큰 변수(var(--uma-…))만
 *  - layout-only:   기능 CSS는 배치만. 색·배경·글꼴·모서리·테두리·그림자 속성 금지
 *  - px-spacing:    기능 CSS에서 여백·간격·글자 크기를 px로 쓰지 않는다(토큰 사용)
 *  - inline-style:  기능 TSX의 style={{ … }}에서 색·글꼴·모서리·그림자 금지
 * 디자인 시스템 전시 화면(ui-gallery)은 layout-only·inline-style만 예외(색 값 금지는 그대로).
 * 불가피한 줄은 같은 줄이나 바로 윗줄에 `uma-style-ok: <이유>` 주석을 단다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SCAN = ['packages/features', 'apps'];
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage', '.vite']);
/** 경로로 건너뛰는 폴더: Capacitor 네이티브 프로젝트(복사된 웹 번들 포함, T19) */
const SKIP_PATHS = [/(^|[\\/])apps[\\/]android[\\/]android$/];
const LAYOUT_EXEMPT = [/(^|\/)packages\/features\/ui-gallery\//];

const COLOR_IN_CSS = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\s*\(/;
const COLOR_IN_STRING =
  /(['"`])[^'"`\n]*?(?:#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\s*\()[^'"`\n]*?\1/;
const FORBIDDEN_PROPS =
  /^(color|background(-color|-image)?|fill|stroke|font(-family|-size|-weight|-style)?|letter-spacing|line-height|border(-[a-z-]+)?|outline(-[a-z-]+)?|box-shadow|text-shadow|border-radius)$/;
const SPACING_PROPS =
  /^(margin(-[a-z]+)?|padding(-[a-z]+)?|gap|row-gap|column-gap|font-size|inset(-[a-z]+)?)$/;
const PX = /(^|[\s(,])-?\d*\.?\d+px\b/;
const INLINE_FORBIDDEN =
  /style=\{\{[^}]*\b(color|background|backgroundColor|fill|stroke|fontSize|fontWeight|fontFamily|borderRadius|boxShadow|border)\s*:/;
const OK = /uma-style-ok/;

/** @returns {{ file: string, line: number, rule: string, message: string }[]} */
export function checkSource(file, content) {
  const rel = file.split(sep).join('/');
  const layoutExempt = LAYOUT_EXEMPT.some((r) => r.test(rel));
  const isFeature = /(^|\/)packages\/features\//.test(rel);
  const lines = content.split('\n');
  const out = [];
  const okAt = (i) => OK.test(lines[i] ?? '') || OK.test(lines[i - 1] ?? '');
  const add = (i, rule, message) => {
    if (!okAt(i)) out.push({ file: rel, line: i + 1, rule, message });
  };

  if (rel.endsWith('.css')) {
    let inComment = false;
    lines.forEach((raw, i) => {
      let line = raw;
      if (inComment) {
        const end = line.indexOf('*/');
        if (end < 0) return;
        line = line.slice(end + 2);
        inComment = false;
      }
      line = line.replace(/\/\*.*?\*\//g, '');
      const start = line.indexOf('/*');
      if (start >= 0) {
        line = line.slice(0, start);
        inComment = true;
      }
      const m = /^\s*([a-z-]+)\s*:\s*(.+?);?\s*$/.exec(line);
      if (COLOR_IN_CSS.test(line))
        add(i, 'color-literal', '색 값 대신 토큰 변수(var(--uma-…))를 쓰세요');
      if (!m || !isFeature || layoutExempt) return;
      const [, prop, value] = m;
      if (FORBIDDEN_PROPS.test(prop))
        add(
          i,
          'layout-only',
          `기능 CSS는 배치만 둡니다. "${prop}"는 @uma/ui 컴포넌트·변형으로 처리하세요`,
        );
      else if (SPACING_PROPS.test(prop) && PX.test(value) && !/\b0px\b/.test(value))
        add(i, 'px-spacing', `"${prop}"에 px 대신 간격 토큰(var(--uma-space-…))을 쓰세요`);
    });
  } else {
    lines.forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (COLOR_IN_STRING.test(line))
        add(i, 'color-literal', '색 값 대신 토큰(@uma/ui의 color.*)을 쓰세요');
      if (isFeature && !layoutExempt && INLINE_FORBIDDEN.test(line))
        add(i, 'inline-style', '기능 화면의 인라인 스타일에 색·글꼴·모서리를 쓰지 않습니다');
    });
  }
  return out;
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    if (SKIP_PATHS.some((r) => r.test(p))) continue;
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p);
    else if (/\.(css|tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith('.d.ts'))
      yield p;
  }
}

export function checkTree(root = ROOT, dirs = SCAN) {
  const out = [];
  for (const d of dirs) {
    const abs = join(root, d);
    try {
      statSync(abs);
    } catch {
      continue;
    }
    for (const f of walk(abs)) {
      const rel = relative(root, f);
      if (/^apps\/[^/]+\/(?!src\/)/.test(rel.split(sep).join('/'))) continue; // apps는 src만
      out.push(...checkSource(rel, readFileSync(f, 'utf8')));
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dirs = process.argv.slice(2);
  const problems = checkTree(ROOT, dirs.length ? dirs : SCAN);
  for (const p of problems) process.stdout.write(`${p.file}:${p.line}  ${p.rule}  ${p.message}\n`);
  if (problems.length) {
    process.stdout.write(`\n✖ 스타일 규칙 위반 ${problems.length}건\n`);
    process.exit(1);
  }
  process.stdout.write('✔ 스타일 규칙 위반 없음\n');
}
