# 인자 공방 리빌드 문서

| 문서 | 내용 |
|---|---|
| [00-기획-요약.md](00-기획-요약.md) | **검토·컨펌용 요약** (결정 사항, 기능 구성, 게임 화면 인식, 개발 순서, 남은 결정) |
| [01-기능명세.md](01-기능명세.md) | 현행 기능 전체 명세(기능 ID 부여). 추가 기능은 이 ID 기준으로 요청 |
| [02-리빌드-기획.md](02-리빌드-기획.md) | 리빌드 목표, 기술 스택(안), 아키텍처·폴더 구조, 저장소·백업 설계, 고칠 버그, 단계별 로드맵, 결정 필요 사항 |
| [03-리소스-데이터.md](03-리소스-데이터.md) | 재활용할 이미지·폰트·라이브러리·데이터·스크립트·테스트 목록 |
| [analysis/](analysis/) | 영역별 코드 수준 분석(함수·상수·스키마·알고리즘·버그). 배포본(minified)을 정형화해 분석한 것이라 줄 번호는 참고용 |

분석 기준: https://inja-workshop.pages.dev/ (2026-12-10 배포본) + 전달받은 소스 압축본.

- analysis/A-shell-collection.md — 앱 셸, 라우팅, 저장소, 백업, 보유 관리, 사진 보유 등록(OpenCV)
- analysis/B-lineage-planner.md — 가계도 설계(상성, 빔 탐색, 트리 편집, 대여 규칙), 공략 모음
- analysis/C-deck-skills.md — 인자작 덱 추천, 스킬 도감, 조건 판정, 서포트 성능
- analysis/D-factor-receipt-budget.md — 스크린샷 보관함, 영수증 합치기, 스킬 구입장(MCKP), 인자 자동평가(OCR)

> 참고: analysis/ 문서에서 "미러에 없음"으로 적힌 파일(`precise-search.js`, `candidate-batch.js`, `factor-catalog.json`, `factor-details.json`, `tree-workspace.css` 등)은 전달받은 소스의 `dist/`에 모두 있다. 해당 부분은 호출부에서 추론한 내용이므로, 리빌드 때 원본 파일로 확인한다.
