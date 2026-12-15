/**
 * 설치본 만들기(electron-builder). `pnpm --filter @uma/desktop dist`
 *
 * 업데이트 배포처(사용자 결정 2026-12-10): 이 저장소는 비공개, 설치 파일·업데이트 메타는 **공개 저장소의 Releases**.
 *   UMA_RELEASE_OWNER / UMA_RELEASE_REPO  공개 배포 저장소(기본 dldnjsdn98-wq / uma-releases)
 *   UMA_UPDATE_URL                        값이 있으면 github 대신 generic(그 주소에 latest.yml·설치 파일)
 * 채널: 버전에 -beta.N이 붙으면 베타(사전 릴리스). 모든 채널 메타를 만들어 베타 사용자도 안정판을 받는다.
 * 서명: CSC_LINK·CSC_KEY_PASSWORD(Windows), Apple 인증서·APPLE_ID…(macOS) 비밀값이 있을 때만 서명한다. 없으면 서명 없이.
 * 비밀값은 커밋하지 않는다(CI 비밀값으로만).
 */
const owner = process.env.UMA_RELEASE_OWNER || 'dldnjsdn98-wq';
const repo = process.env.UMA_RELEASE_REPO || 'uma-releases';
const updateUrl = process.env.UMA_UPDATE_URL;
const version = process.env.npm_package_version || '';
const isPrerelease = version.includes('-');

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.umagongbang.desktop',
  productName: '인자 공방',
  executableName: 'uma-gongbang',
  copyright: '인자 공방',
  artifactName: 'uma-gongbang-${version}-${os}-${arch}.${ext}',
  directories: { output: 'release', buildResources: 'build' },
  // 워크스페이스 패키지·electron-updater는 electron-vite가 out/에 묶었다. node_modules는 넣지 않는다.
  files: ['out/**', 'package.json'],
  asar: true,
  electronLanguages: ['ko', 'en-US'],
  generateUpdatesFilesForAllChannels: true,
  // 배포 안내(서명 없음 → SmartScreen 안내 등, 사용자 결정 2026-12-10). Releases 본문과 업데이트 메타에 들어간다.
  releaseInfo: { releaseNotesFile: 'build/release-notes.md' },
  publish: updateUrl
    ? { provider: 'generic', url: updateUrl }
    : { provider: 'github', owner, repo, releaseType: isPrerelease ? 'prerelease' : 'release' },

  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'build/icon.png',
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: '인자 공방',
    uninstallDisplayName: '인자 공방',
    // 지워도 사용자 데이터(보유 목록 등)는 남긴다.
    deleteAppDataOnUninstall: false,
  },
  mac: {
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
    category: 'public.app-category.utilities',
    icon: 'build/icon.png',
    // 인증서가 없으면 서명을 건너뛴다(macOS 자동 업데이트는 서명이 있어야 동작).
    ...(process.env.CSC_LINK ? {} : { identity: null }),
  },
  linux: {
    target: ['AppImage'],
    category: 'Utility',
    icon: 'build/icon.png',
    executableName: 'uma-gongbang',
  },
};
