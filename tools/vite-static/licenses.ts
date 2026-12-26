import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

/**
 * 앱에 묶여 나가는 라이브러리의 라이선스 전문(설정 > 정보). 화면에 보일 이름은 shell의 LIBRARY_LICENSES에 있다.
 * 묶음에 새 라이브러리가 들어왔는데 여기 없으면 licenseGuard가 빌드를 멈춘다.
 */
const ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));
/** 패키지에 전문이 없어 저장소에 둔 것 */
const OWN = join(ROOT, 'tools/vite-static/licenses');

/**
 * Node 해석 규칙대로 `from` 폴더(실제 위치)에서 위로 올라가며 `node_modules/<name>`을 찾는다.
 * pnpm 링크·hoisting이 바뀌어도 그 의존성을 쓰는 패키지 기준으로 찾는다. 못 찾으면 null.
 */
function packageDir(from: string, name: string): string | null {
  let dir = existsSync(from) ? realpathSync(from) : from;
  for (;;) {
    const cand = join(dir, 'node_modules', name);
    if (existsSync(cand)) return realpathSync(cand);
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

/** `from`은 '패키지>라이브러리'처럼 이어 쓸 수 있다(signals가 묶음에 넣는 signals-core는 signals 위치에서 찾는다). */
function libraryDir(from: string, name: string): string {
  const [first, ...hops] = from.split('>');
  let base: string | null = join(ROOT, first!);
  for (const hop of [...hops, name]) base = base && packageDir(base, hop);
  return base ?? join(ROOT, 'missing', name);
}

/** [공개 이름, 찾기 시작할 패키지, 라이브러리, 파일 이름(기본 LICENSE)] */
const SINGLE: readonly (readonly [string, string, string, string?])[] = [
  ['preact', 'packages/ui', 'preact'],
  ['preact-signals', 'packages/runtime', '@preact/signals'],
  ['preact-signals-core', 'packages/runtime>@preact/signals', '@preact/signals-core'],
  ['lucide', 'packages/ui', 'lucide-preact'],
  ['zod', 'packages/schema', 'zod'],
  ['idb', 'packages/storage', 'idb'],
  ['fflate', 'packages/storage', 'fflate'],
  ['regenerator-runtime', 'packages/workers>tesseract.js', 'regenerator-runtime'],
  ['electron', 'apps/desktop', 'electron'],
  ['electron-updater', 'apps/desktop', 'electron-updater'],
  ['anthropic-sdk', 'apps/desktop', '@anthropic-ai/sdk'],
  ['anthropic-sdk-mit', 'apps/desktop', '@anthropic-ai/sdk', 'LICENSE-MIT'],
  ['opentelemetry-api', 'apps/desktop>@anthropic-ai/sdk', '@opentelemetry/api'],
  ['stablelib-base64', 'apps/desktop>@anthropic-ai/sdk>standardwebhooks', '@stablelib/base64'],
  ['fast-sha256', 'apps/desktop>@anthropic-ai/sdk>standardwebhooks', 'fast-sha256'],
  ['capacitor', 'apps/android', '@capacitor/core'],
];

export const LICENSE_FILES: readonly { url: string; file: string }[] = [
  ...SINGLE.map(([slug, from, name, file = 'LICENSE']) => ({
    url: `assets/licenses/${slug}.txt`,
    file: join(libraryDir(from, name), file),
  })),
  // npm 패키지에 전문이 없어 같은 프로젝트의 PyPI 배포본(standardwebhooks 1.4.2)에서 옮겼다
  { url: 'assets/licenses/standardwebhooks.txt', file: join(OWN, 'standardwebhooks.txt') },
  // 안드로이드의 네이티브 라이브러리: 이름 목록과 전문(또는 약관 주소)
  { url: 'assets/licenses/android-apache.txt', file: join(OWN, 'android-apache.txt') },
  { url: 'assets/licenses/android-google.txt', file: join(OWN, 'android-google.txt') },
];

/** 웹 묶음에 없고 APK를 만들 때 Gradle이 넣는 것(apps/android/android/app/licenses.gradle) */
export const APK_ONLY_LICENSES: readonly string[] = ['assets/licenses/mlkit-third-party.txt'];

const UPDATER = 'apps/desktop>electron-updater';
/** electron-updater와 함께 데스크톱 main에 들어가는 것 */
const UPDATER_DEPS: readonly (readonly [string, string, string?])[] = [
  [UPDATER, 'builder-util-runtime'],
  [`${UPDATER}>builder-util-runtime`, 'debug'],
  [UPDATER, 'fs-extra'],
  [`${UPDATER}>fs-extra`, 'graceful-fs', 'LICENSE.md'],
  [`${UPDATER}>builder-util-runtime>debug>supports-color`, 'has-flag', 'license'],
  [UPDATER, 'js-yaml'],
  [`${UPDATER}>fs-extra`, 'jsonfile'],
  [UPDATER, 'lazy-val', join(OWN, 'lazy-val.txt')],
  [UPDATER, 'lodash.escaperegexp'],
  [UPDATER, 'lodash.isequal'],
  [`${UPDATER}>builder-util-runtime>debug`, 'ms', 'license.md'],
  [`${UPDATER}>builder-util-runtime`, 'sax', 'LICENSE.md'],
  [UPDATER, 'semver'],
  [`${UPDATER}>builder-util-runtime>debug`, 'supports-color', 'license'],
  [`${UPDATER}>fs-extra`, 'universalify'],
];

/** 여러 라이브러리의 전문을 이어 붙인 파일. 버전이 오르면 빌드 때 새로 만든다. */
export const LICENSE_COLLECTIONS: readonly { url: string; text(): string }[] = [
  {
    url: 'assets/licenses/electron-updater-deps.txt',
    text: () =>
      UPDATER_DEPS.map(([from, name, file = 'LICENSE']) => {
        const dir = libraryDir(from, name);
        const { version, license } = JSON.parse(
          readFileSync(join(dir, 'package.json'), 'utf8'),
        ) as { version: string; license: string };
        const text = readFileSync(resolve(dir, file), 'utf8').trim();
        return `${'='.repeat(78)}\n${name} ${version} (${license})\n${'='.repeat(78)}\n\n${text}\n`;
      }).join('\n\n'),
  },
];

/** 전문을 싣는 라이브러리. 위 두 표에 없는 것은 따로 적는다(뒤의 둘은 @uma/workers의 ENGINE_LICENSES) */
const LISTED: ReadonlySet<string> = new Set([
  ...SINGLE.map(([, , name]) => name),
  ...UPDATER_DEPS.map(([, name]) => name),
  'standardwebhooks',
  '@techstark/opencv-js',
  'tesseract.js',
]);

/** 모듈 경로 → 외부 패키지 이름(우리 코드면 null). pnpm은 node_modules가 두 번 나오므로 마지막 것을 본다. */
export function packageOf(id: string): string | null {
  const rest = id.replaceAll('\\', '/').split('/node_modules/');
  if (rest.length < 2) return null;
  const [scope, name] = rest.at(-1)!.split('/');
  return scope!.startsWith('@') ? `${scope}/${name}` : scope!;
}

/** 라이선스 목록에 없는 패키지(이름순) */
export function unlistedPackages(ids: Iterable<string>): string[] {
  const names = new Set([...ids].map(packageOf).filter((n) => n !== null));
  return [...names].filter((n) => !LISTED.has(n)).sort();
}

/** 묶음에 실제로 들어간 모듈을 목록과 맞춰 보고, 빠진 것이 있으면 빌드를 멈춘다. */
export function licenseGuard(): Plugin {
  return {
    name: 'uma-license-guard',
    generateBundle(_options, bundle) {
      const used = Object.values(bundle).flatMap((c) =>
        c.type === 'chunk'
          ? Object.entries(c.modules).flatMap(([id, m]) => (m.renderedLength > 0 ? [id] : []))
          : [],
      );
      const missing = unlistedPackages(used);
      if (missing.length)
        this.error(
          `라이선스 목록에 없는 라이브러리가 묶음에 들어갔습니다: ${missing.join(', ')}. ` +
            'tools/vite-static/licenses.ts와 features/shell/src/about.ts에 더해 주세요.',
        );
    },
  };
}
