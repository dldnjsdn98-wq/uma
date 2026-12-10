/**
 * 모듈 경계 규칙(docs/02-리빌드-기획.md 3.3).
 * 경로 정규식은 앞에 (^|/)를 둬서 tools/lint-tests/fixtures 아래 가짜 저장소에도 같은 규칙이 걸리게 한다.
 */
const P = '(^|/)packages/';
const FEATURE = `${P}features/([^/]+)/`;

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-feature-to-feature',
      comment:
        '기능 패키지끼리 직접 import 금지. intent(@uma/runtime의 intents)로만 통신하고, 다른 기능 상태는 그 기능의 selectors.ts로만 읽는다.',
      severity: 'error',
      from: { path: FEATURE },
      to: {
        path: FEATURE,
        pathNot: [`${P}features/$2/`, `${P}features/[^/]+/src/selectors\\.ts$`],
      },
    },
    {
      name: 'domain-pure',
      comment:
        'packages/domain은 schema·core(·zod)만 쓴다. 다른 @uma 패키지·UI·저장소·브라우저 라이브러리 금지.',
      severity: 'error',
      from: { path: `${P}domain/` },
      to: {
        pathNot: [
          `${P}domain/`,
          `${P}schema/`,
          `${P}core/`,
          '(^|/)node_modules/zod/',
          '(^|/)node_modules/\\.pnpm/zod@',
        ],
      },
    },
    {
      name: 'vision-pure',
      comment: 'packages/vision은 schema·core만 쓴다(OpenCV·tesseract는 주입).',
      severity: 'error',
      from: { path: `${P}vision/` },
      to: {
        pathNot: [`${P}vision/`, `${P}schema/`, `${P}core/`, '(^|/)node_modules/(\\.pnpm/)?zod'],
      },
    },
    {
      name: 'core-bottom',
      comment: 'packages/core는 가장 아래 층이다. 다른 @uma 패키지를 쓰지 않는다.',
      severity: 'error',
      from: { path: `${P}core/` },
      to: { path: P, pathNot: `${P}core/` },
    },
    {
      name: 'schema-low',
      comment: 'packages/schema는 core만 쓴다.',
      severity: 'error',
      from: { path: `${P}schema/` },
      to: { path: P, pathNot: [`${P}schema/`, `${P}core/`] },
    },
    {
      name: 'shared-not-features',
      comment: '공용 패키지(ui·storage·platform·runtime·data 등)는 기능 패키지를 모른다.',
      severity: 'error',
      from: {
        path: `${P}(core|schema|domain|ui|storage|platform|runtime|data|vision|workers|capture|assets)/`,
      },
      to: { path: `${P}features/` },
    },
    {
      name: 'only-app-uses-app',
      comment: 'packages/app(등록표·부트스트랩)은 apps/*만 쓴다.',
      severity: 'error',
      from: { path: P, pathNot: `${P}app/` },
      to: { path: `${P}app/` },
    },
    {
      name: 'packages-not-apps',
      comment: 'packages는 apps를 import하지 않는다.',
      severity: 'error',
      from: { path: P },
      to: { path: '(^|/)apps/' },
    },
    {
      name: 'no-legacy',
      comment:
        'legacy/는 참고 전용이다. import 금지. 예외: tools/golden(현행 엔진으로 회귀 기준값을 만드는 도구, T01).',
      severity: 'error',
      from: { pathNot: '(^|/)tools/golden/' },
      to: { path: '(^|/)legacy/' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // node_modules는 따라가지 않되(doNotFollow) 의존 자체는 기록한다(domain → preact 같은 위반을 잡기 위해).
    exclude: { path: '(^|/)(dist|out|coverage)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.depcruise.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
    },
  },
};
