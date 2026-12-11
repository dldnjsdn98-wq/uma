# 인자 공방 (리빌드)

우마무스메 한국 서버용 육성 보조 프로그램. 데스크톱(Electron)이 주 제품이고, 같은 코드로 웹판·안드로이드 앱·크롬 확장을 빌드한다.
작업 규칙은 [CLAUDE.md](CLAUDE.md), 진행 현황은 [docs/04-총괄-운영.md](docs/04-총괄-운영.md)를 본다.

## 시작

```bash
pnpm install
pnpm dev:web         # 웹판 http://localhost:5173 (UI 갤러리: 설정 '개발 중 기능'을 켜고 #/ui-gallery)
pnpm dev:desktop     # 데스크톱 앱(리눅스 root 컨테이너에서는 apps/desktop에서 `pnpm exec electron-vite dev --noSandbox`)
pnpm test            # 단위 테스트(Vitest)
pnpm lint            # ESLint + 의존 규칙(dependency-cruiser)
pnpm typecheck       # 패키지별 tsc
pnpm build           # 웹 + 데스크톱 빌드
pnpm test:e2e        # Playwright(먼저 pnpm build, 리눅스는 xvfb-run -a)
pnpm build:data      # 데이터 파이프라인(T01, 원본 필요)
pnpm check:data      # 커밋된 데이터 산출물이 파이프라인 결과와 같은지(CI)
pnpm golden:check    # 회귀 기준값 확인(CI)
pnpm ui:screenshots  # packages/ui/docs 스크린샷 다시 찍기(먼저 pnpm build:web)
```

## 구조

```
apps/web, apps/desktop     진입점(플랫폼 구현만 다름) → packages/app
packages/app               기능 등록표(registry.ts) + 부트스트랩
packages/features/*        기능 패키지(FeatureModule 하나씩). shell = 레이아웃·설정·명령 팔레트, _example = 새 기능 템플릿(앱에 등록하지 않음), ui-gallery = 디자인 시스템 갤러리(개발 중 기능)
packages/runtime           기능이 쓰는 실행 도구: intent 버스, 라우터, store 시그널, lazyPage
packages/ui                디자인 시스템(토큰·컴포넌트)
packages/storage           IndexedDB store·마이그레이션·백업 수집
packages/platform          Platform 인터페이스(web·electron)
packages/schema            공유 계약 타입(FeatureModule, intents, StoreDefinition, BackupSlice)
packages/core              공용 유틸(텍스트 정규화·초성, KST 날짜, Result, 로거)
packages/domain            순수 계산(T05~)
packages/data, schema/data, packages/assets, tools/build-data, tools/golden   데이터·이미지·글꼴(T01). 앱은 data/·assets/ 경로로 내보낸다(tools/vite-static)
```

의존 방향: `apps → app → features → runtime·ui·storage·platform → schema → core`. 기능끼리는 import하지 않는다(다른 기능의 `selectors.ts`만 예외). `pnpm lint`가 강제한다.

## 새 기능 만들기

[packages/features/_example/README.md](packages/features/_example/README.md)를 본다. 요약: 폴더 복사 → `FeatureModule` 수정 → `packages/app/src/registry.ts`에 한 줄 추가.

## 배포

사용자용 설치·업데이트 안내(Windows 서명 없음 → SmartScreen "추가 정보 → 실행", 업데이트는 공개 저장소 `uma-releases`): [docs/08-배포-안내.md](docs/08-배포-안내.md). 릴리스 절차는 [T17 지시서](docs/tasks/T17-desktop-release.md).

## 계약 문서

공개 API 대장: [docs/06-모듈-API.md](docs/06-모듈-API.md). UI 원칙: [docs/05-UI-디자인-원칙.md](docs/05-UI-디자인-원칙.md).

| 계약                                     | 문서                                                         |
| ---------------------------------------- | ------------------------------------------------------------ |
| FeatureModule, intent                    | [packages/schema](packages/schema/README.md)                 |
| intent 버스·라우터·store 시그널·lazyPage | [packages/runtime](packages/runtime/README.md)               |
| StoreDefinition·마이그레이션·BackupSlice | [packages/storage](packages/storage/README.md)               |
| Platform                                 | [packages/platform](packages/platform/README.md)             |
| ui 컴포넌트·토큰                         | [packages/ui](packages/ui/README.md)                         |
| 셸(메뉴 규칙·설정 selector)              | [packages/features/shell](packages/features/shell/README.md) |
