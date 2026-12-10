# legacy/ — 현행 인자 공방 원본 (참고 전용)

리빌드 때 **읽기만 하는** 원본 자료다. 이 폴더의 코드를 새 코드에서 import하지 않는다. 새 구현은 `packages/`·`apps/`에 처음부터 작성한다.

| 경로 | 내용 |
|---|---|
| `dist/*.js, *.css, index.html` | 배포본 소스(빌드 단계 없는 ES 모듈). 기능 동작·알고리즘의 기준 |
| `dist/data/` | 런타임 데이터(JSON). 새 데이터 파이프라인(`tools/build-data`)의 입력 |
| `scripts/` | 데이터 수집·가공·진단 스크립트(일부는 `data/raw`, `data/private`를 전제) |
| `tests/` | node:test 단위 테스트. 회귀 기준값(골든) 생성에 쓴다 |
| `chrome-extension/` | 인벤 친구 필터 확장(MV3) 원본 |
| `screenshots/` | 현행 UI 화면 캡처(디자인 재현 참고) |
| `reports/` | 원작자의 구현·검증 보고서 |
| `README.md`, `package.json` | 원본 그대로 |

## 저장소에 넣지 않은 것

| 자료 | 크기 | 받는 방법 |
|---|---|---|
| `dist/assets/` (카드 271·서포트 563 PNG, 폰트, 경기장 SVG) | 215MB | T01(데이터·리소스 파이프라인) 작업에서 원본 압축본을 받아 WebP·썸네일로 변환해 `packages/assets`에 넣는다 |
| `dist/vendor/` (opencv.js, tesseract + kor/eng traineddata) | 26MB | npm 패키지 또는 공식 배포본에서 받는다(버전은 `docs/03-리소스-데이터.md`) |
| `data/raw/` (수집 원본) | 275MB | 원본 압축본. 파이프라인 재수집 시에만 필요 |
| `data/private/` (개인 보유 목록·스크린샷·로그·배포 도구) | 380MB | **절대 커밋 금지.** 필요한 fixture만 개인정보를 확인한 뒤 골라 `fixtures/`에 넣는다 |

원본 압축본은 사용자가 Google Drive로 공유했다. 위치는 총괄 채팅이나 사용자에게 받는다(저장소에 링크를 적지 않는다).
