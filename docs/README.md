# 인자 공방 리빌드 문서

| 문서 | 내용 |
|---|---|
| [00-기획-요약.md](00-기획-요약.md) | **검토·컨펌용 요약**: 결정 사항, 신규·변경 기능, 모듈 구조, 진행 방식 |
| [01-기능명세.md](01-기능명세.md) | 기능 전체 명세(기능 ID). 현행 기능은 1~17장, 리빌드 신규 기능은 18장 목표(GOAL)·19장 미래시(FUT)·20장 육성 도우미(TRN) |
| [02-리빌드-기획.md](02-리빌드-기획.md) | 실행 형태(데스크톱·안드로이드·웹·확장), 기술 스택, 모듈화 설계(저장소 구조·FeatureModule 계약·의존 규칙), 저장·백업·데이터 파이프라인, 고칠 버그, 로드맵, 결정 사항 |
| [03-리소스-데이터.md](03-리소스-데이터.md) | 재활용할 이미지·폰트·라이브러리·데이터·스크립트·테스트 목록 |
| [04-총괄-운영.md](04-총괄-운영.md) | **작업 분담·진행 현황**, 작업 절차, 공유 계약 목록, intent 목록 |
| [05-UI-디자인-원칙.md](05-UI-디자인-원칙.md) | **UI 전면 개편 원칙**: 지울 것, 메뉴 재편, 레이아웃, 디자인 토큰, 글쓰기 규칙, 화면별 노출 기준 |
| [06-모듈-API.md](06-모듈-API.md) | **공개 API 대장**: 패키지별 공개 함수·타입·intent·selector와 구현 상태 |
| [07-실기기-연결-준비.md](07-실기기-연결-준비.md) | PC·폰을 연결하는 날의 확인 순서와 준비물 |
| [08-배포-안내.md](08-배포-안내.md) | 사용자용 설치·업데이트 안내(SmartScreen, uma-releases) |
| [tasks/](tasks/) | 작업 지시서 T00~T19. 새 채팅에 각 지시서의 "시작 문구"를 붙여 넣어 시작 |
| [analysis/](analysis/) | 현행 코드 수준 분석(함수·상수·스키마·알고리즘·버그). 줄 번호는 참고용 |

- 현행 원본: [`../legacy/`](../legacy/README-LEGACY.md). 참고만 하고 import하지 않는다.
- 작업 규칙: [`../CLAUDE.md`](../CLAUDE.md)

분석 기준: https://inja-workshop.pages.dev/ (2026-12-10 배포본) + 전달받은 소스 압축본.

- analysis/A-shell-collection.md: 앱 셸, 라우팅, 저장소, 백업, 보유 관리, 사진 보유 등록(OpenCV)
- analysis/B-lineage-planner.md: 가계도 설계(상성, 빔 탐색, 트리 편집, 대여 규칙), 공략 모음
- analysis/C-deck-skills.md: 인자작 덱 추천, 스킬 도감, 조건 판정, 서포트 성능
- analysis/D-factor-receipt-budget.md: 스크린샷 보관함, 영수증 합치기, 스킬 구입장(MCKP), 인자 자동평가(OCR)

> analysis/ 문서에 "미러에 없음"으로 적힌 파일(`precise-search.js`, `candidate-batch.js`, `factor-catalog.json`, `factor-details.json`, `tree-workspace.css` 등)은 모두 `legacy/dist/`에 있다. 해당 부분은 호출부에서 추론한 내용이므로 원본 파일로 확인한다.
