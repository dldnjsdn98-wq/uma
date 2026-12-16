import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 앱 버전(설정 > 정보, 백업 파일 메타)을 한 곳에서 정한다. 웹·안드로이드 웹뷰·데스크톱 빌드가 모두 이 값을
 * `__APP_VERSION__`으로 넣는다.
 *  1. `UMA_APP_VERSION`(릴리스 CI가 태그에서 넣는다, 예: 1.2.3·1.2.3-beta.1) — 그대로
 *  2. 그 밖(개발·PR 빌드) — 루트 package.json의 version + `-dev+<git 짧은 SHA>` (git이 없으면 `-dev`)
 * 제품 버전은 루트 package.json 하나에서만 올린다(앱별 package.json의 version은 쓰지 않는다).
 */
const ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

export interface AppVersionInputs {
  env?: Record<string, string | undefined>;
  /** 루트 package.json version(테스트에서 바꿔 넣는다) */
  rootVersion?: string;
  /** 커밋 짧은 SHA. 없으면 null */
  gitSha?: () => string | null;
}

function readRootVersion(): string {
  const v = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version?: unknown })
    .version;
  return typeof v === 'string' && SEMVER.test(v) ? v : '0.0.0';
}

function readGitSha(): string | null {
  try {
    const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^[0-9a-f]{4,40}$/.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

export function resolveAppVersion(inputs: AppVersionInputs = {}): string {
  const env = inputs.env ?? process.env;
  const fromCi = env['UMA_APP_VERSION']?.trim().replace(/^v/, '');
  if (fromCi) {
    if (!SEMVER.test(fromCi)) throw new Error(`UMA_APP_VERSION이 버전 형식이 아님: ${fromCi}`);
    return fromCi;
  }
  const base = inputs.rootVersion ?? readRootVersion();
  const sha = (inputs.gitSha ?? readGitSha)();
  return sha ? `${base}-dev+${sha}` : `${base}-dev`;
}
