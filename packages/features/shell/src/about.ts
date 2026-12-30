/**
 * 설정 > 정보에 보이는 데이터 출처·오픈소스 라이선스 모음(T01 결정, T18).
 *
 * 출처 목록은 데이터 파일의 `sources`(파일 meta와 항목별 근거)를 묶어 적은 것이다. `about.test.ts`가
 * `packages/data/generated`의 모든 출처가 아래 묶음 중 하나에 들어가는지, 확인일이 최신 값과 같은지 검사하므로
 * 데이터를 다시 수집하면 테스트가 알려 준다.
 */
export interface DataSourceGroup {
  /** 화면에 보일 이름 */
  name: string;
  /** 짧은 용도 */
  use: string;
  url?: string;
  /** 이 묶음에 든 출처 중 가장 늦은 확인일(KST, YYYY-MM-DD). 기록이 없으면 null */
  checkedAt: string | null;
  /** 데이터 파일의 출처 이름·주소가 이 묶음인지 판별(위에서부터 처음 맞는 묶음) */
  match: RegExp;
}

export const DATA_SOURCES: readonly DataSourceGroup[] = [
  {
    name: 'GameTora',
    use: '한국어 명칭·출시일, 스킬·인자, 상성, 코스·레이스 목록, 챔피언스 미팅 일정',
    url: 'https://gametora.com/ko/umamusume',
    checkedAt: '2026-12-29',
    match: /gametora/i,
  },
  {
    name: 'ウマ娘.攻略.tools',
    use: '카드·서포트 효과표, 스킬 마신차',
    url: 'https://xn--gck1f423k.xn--1bvt37a.tools',
    checkedAt: '2026-12-11',
    match: /攻略\.tools|xn--gck1f423k/,
  },
  {
    name: '인벤',
    use: '육성 이벤트 한국어(선택지·보상), 한국 출시 여부',
    url: 'https://uma.inven.co.kr/dataninfo/deckbuilder/',
    checkedAt: '2026-12-24',
    match: /인벤|inven\.co\.kr/,
  },
  {
    name: '한국 서버 육성 기록',
    use: '시나리오 이벤트의 결과',
    checkedAt: '2026-12-29',
    match: /^한국 서버 육성 기록$/,
  },
  {
    name: '우마무스메 일본 공식 공지',
    use: '미래시 일정, 시나리오 소개',
    url: 'https://umamusume.jp/news/',
    checkedAt: '2026-12-23',
    match: /umamusume\.jp/,
  },
  {
    name: '유튜브 미래시 영상',
    use: '대회 코스, 유튜버 의견(AI가 정리)',
    checkedAt: '2026-12-25',
    match: /youtube\.com/,
  },
  {
    name: '사용자 시트 「말딸 미래시 계산기」',
    use: '미래시 수입원·계산 기준',
    checkedAt: '2026-12-10',
    match: /사용자 시트|미래시 계산기/,
  },
  {
    name: '시트가 인용한 공략·위키',
    use: 'Game8·kamigame·wikiru 등, 미래시 항목별 근거',
    checkedAt: null,
    match: /^시트 출처$/,
  },
  {
    name: '카카오게임즈 공식 안내',
    use: '대회 금지 스킬',
    checkedAt: '2026-10-28',
    match: /카카오게임즈|kakaogames/,
  },
  {
    name: '커뮤니티 공략(디시 등)',
    use: '공략 모음',
    checkedAt: null,
    match: /커뮤니티|디시/,
  },
  {
    name: 'Game8·게임 내 표기',
    use: '서포트 돌파 상한·가챠 확률 교차 확인',
    checkedAt: '2026-12-10',
    match: /Game8|가챠 제공 비율/i,
  },
];

export interface LibraryLicense {
  name: string;
  license: string;
  /** ASSET_BASE 기준 라이선스 전문 경로(tools/vite-static이 함께 내보낸다) */
  path: string;
  /** 이 실행 형태에서만 쓰는 라이브러리 */
  only?: 'desktop' | 'android';
}

/** 앱에 들어가는 오픈소스 라이브러리(글꼴·인식 엔진은 FONT_LICENSES·ENGINE_LICENSES). */
export const LIBRARY_LICENSES: readonly LibraryLicense[] = [
  { name: 'Preact', license: 'MIT', path: 'licenses/preact.txt' },
  { name: '@preact/signals', license: 'MIT', path: 'licenses/preact-signals.txt' },
  { name: '@preact/signals-core', license: 'MIT', path: 'licenses/preact-signals-core.txt' },
  { name: 'Lucide', license: 'ISC', path: 'licenses/lucide.txt' },
  { name: 'Zod', license: 'MIT', path: 'licenses/zod.txt' },
  { name: 'idb', license: 'ISC', path: 'licenses/idb.txt' },
  { name: 'fflate', license: 'MIT', path: 'licenses/fflate.txt' },
  { name: 'regenerator-runtime', license: 'MIT', path: 'licenses/regenerator-runtime.txt' },
  // Chromium 등 번들 구성 요소 고지는 electron-builder가 설치 폴더에 LICENSES.chromium.html로 함께 넣는다
  {
    name: 'Electron(Chromium 포함)',
    license: 'MIT',
    path: 'licenses/electron.txt',
    only: 'desktop',
  },
  {
    name: 'electron-updater',
    license: 'MIT',
    path: 'licenses/electron-updater.txt',
    only: 'desktop',
  },
  // 이름과 전문은 모음 파일 하나에 있다(tools/vite-static/licenses.ts)
  {
    name: 'electron-updater와 함께 쓰는 15개',
    license: 'MIT · ISC · BlueOak-1.0.0',
    path: 'licenses/electron-updater-deps.txt',
    only: 'desktop',
  },
  // 데스크톱의 AI에게 물어보기(T23). SDK와, SDK가 끌어와 main 묶음에 실제로 들어가는 것
  {
    name: '@anthropic-ai/sdk',
    license: 'Apache-2.0',
    path: 'licenses/anthropic-sdk.txt',
    only: 'desktop',
  },
  {
    name: '@anthropic-ai/sdk(1.0 이전 부분)',
    license: 'MIT',
    path: 'licenses/anthropic-sdk-mit.txt',
    only: 'desktop',
  },
  {
    name: '@opentelemetry/api',
    license: 'Apache-2.0',
    path: 'licenses/opentelemetry-api.txt',
    only: 'desktop',
  },
  {
    name: 'standardwebhooks',
    license: 'MIT',
    path: 'licenses/standardwebhooks.txt',
    only: 'desktop',
  },
  {
    name: '@stablelib/base64',
    license: 'MIT',
    path: 'licenses/stablelib-base64.txt',
    only: 'desktop',
  },
  {
    name: 'fast-sha256',
    license: 'Unlicense',
    path: 'licenses/fast-sha256.txt',
    only: 'desktop',
  },
  { name: 'Capacitor', license: 'MIT', path: 'licenses/capacitor.txt', only: 'android' },
  // 네이티브 라이브러리. 이름 목록이 APK와 다르면 Gradle 빌드가 멈춘다(apps/android/android/app/licenses.gradle)
  {
    name: 'AndroidX·Kotlin 등 62개',
    license: 'Apache-2.0',
    path: 'licenses/android-apache.txt',
    only: 'android',
  },
  {
    name: 'ML Kit·Google Play 서비스 11개',
    license: '구글 약관',
    path: 'licenses/android-google.txt',
    only: 'android',
  },
  {
    name: 'ML Kit에 든 오픈소스',
    license: '항목마다 다름',
    path: 'licenses/mlkit-third-party.txt',
    only: 'android',
  },
];
