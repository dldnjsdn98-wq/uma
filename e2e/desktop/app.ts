import { _electron as electron, type ElectronApplication } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
/** electron은 apps/desktop의 의존성이다. 그 위치에서 실행 파일 경로를 찾는다 */
export const electronPath = createRequire(appDir)('electron') as unknown as string;
export const appArgs = [appDir, ...(process.env.CI ? ['--no-sandbox'] : [])];

export const tempDir = (prefix: string) => mkdtempSync(join(tmpdir(), prefix));

/** 빌드 결과를 baseDir 프로필로 실행하는 환경 변수 */
export const appEnv = (baseDir: string) => ({
  ...process.env,
  ELECTRON_RENDERER_URL: '',
  UMA_DEV_BASE_DIR: baseDir,
});

/**
 * 데스크톱 앱(빌드 결과)을 실행한다. 기본은 빈 임시 프로필이다: 공용 개발 프로필(~/.config/uma-gongbang-dev)에
 * 다른 브랜치가 더 새 버전 store를 써 두면 이 트리의 셸이 그 store를 열지 못해 시작에 실패한다
 * (APK 108 검증 중 #107의 설정 v5 → #106 트리 v4). 개발자의 프로필도 건드리지 않는다.
 */
export const launchApp = (baseDir = tempDir('uma-e2e-profile-')): Promise<ElectronApplication> =>
  electron.launch({ executablePath: electronPath, args: appArgs, env: appEnv(baseDir) });
