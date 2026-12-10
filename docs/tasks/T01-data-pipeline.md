# T01 데이터·리소스 파이프라인 (한국 서버 기준)

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | 없음(T00과 병행. 패키지 위치만 T00 구조를 따름) | DOM-08, `docs/03-리소스-데이터.md`, 02 문서 4.3 | `feat/t01-data-pipeline` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T01-data-pipeline.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t01-data-pipeline로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

현행 데이터·이미지를 새 구조의 앱 데이터로 변환하는 재현 가능한 파이프라인을 만든다. 모든 일정 데이터는 한국 서버 기준으로 정규화한다.

## 범위

- 원본 압축본을 받아(링크는 사용자·총괄에게) `data/raw`, `dist/assets`, `dist/vendor`를 작업 폴더에 푼다. **`data/private`는 열지도 커밋하지도 않는다**
- `tools/build-data`: legacy/dist/data + raw → `packages/data/generated/*.json`(02-4.3 표: cards, supports, skills 인덱스/상세 분리, support-performance 슬림본, affinity, inherited-skills, factor-catalog, events(대회), guides 매니페스트, margins/{courseKey})
- zod 스키마(`packages/schema/data/*`)와 로더(`packages/data`: 지연 로딩·캐시·검증), 카탈로그 뷰모델(한국어 병합, id 문자열 통일)
- 서버 기준 날짜: 모든 항목에 `krDate` / `krEstimated` / `jpDate`, 한·일 격차 모델 데이터(`kr-jp-offset.json`)와 해석 함수(`resolveKrDate`), 출시 판정 유틸(KST)
- 이미지: 카드·서포트 PNG → WebP(+썸네일) `packages/assets`. ORB 템플릿은 원본 PNG에서 바이너리(`.bin`+메타)로 재생성
- 신규 데이터 조사·수집 스크립트 골격: 코스 데이터(GOAL-02), 서포트·육성마 이벤트(한국어 제목·선택지·힌트, TRN-04), 스킬 효과 수치(GOAL-03 휴리스틱용). 출처·라이선스·갱신 방법을 문서화
- `tools/golden`: legacy 엔진(node로 실행 가능한 모듈)으로 회귀 기준값 생성 — 상성 점수, 균형 덱, MCKP, 조건 판정, 인자 평가
- **서포트 돌파별 레벨 상한 교차 확인**: 현재 기획값(SSR 0~4돌 = 30/35/40/45/50)은 임의값이다. 한국 서버 공지, 게임 데이터, 공략 사이트로 SSR·SR·R의 돌파 단계별 상한을 확인해 `limit-break` 데이터로 만들고, 출처·확인일을 결정 기록에 남긴다. 값이 다르면 총괄에 알린다
- 폰트(ChocoCookie) 배포 라이선스 확인, 결과를 결정 기록에 남김

## 만들 위치

`tools/build-data`, `tools/golden`, `packages/{schema/data,data,assets}`

## 참고 자료

`docs/03-리소스-데이터.md`(파일·스크립트 목록, 유지/폐기 분류), `docs/analysis/*`(데이터 소비 방식), `legacy/scripts`, `legacy/dist/data`

## 계약

- 내놓음: 데이터 스키마·로더·뷰모델, `resolveKrDate`, 이미지 경로 헬퍼, ORB 템플릿 바이너리, 골든 파일
- 이후 데이터가 필요한 작업은 이 로더만 쓴다(직접 fetch 금지)

## 완료 기준

1. `pnpm build:data`가 깨끗한 환경에서 같은 산출물을 만든다(결정적 출력)
2. 모든 산출 JSON이 스키마 검증을 통과한다
3. 이미지 총용량과 변환 전후 비교표, 썸네일 생성
4. 골든 파일이 `fixtures/golden/`에 생성되고 생성 방법이 문서화됨
5. 신규 데이터(코스·이벤트·스킬 효과) 출처 조사 결과와 미확보 항목 목록을 지시서에 기록

## 범위 밖

- 미래시 데이터 수집(T14), 화면 프로필(T04), 기능 화면

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)
