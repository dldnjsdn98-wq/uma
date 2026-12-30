# @uma/feature-import — 가져오기(IMP, T03)

메뉴에는 없고(`nav.hidden`, 부모 `collection`) 보유 화면의 [가져오기]·명령 팔레트·intent로 연다. 기능 id는 intent 접두어와 같은 `imports`, 경로는 `#/import`.

| 경로             | 화면                                                                                                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#/import`       | 진입: [게임 화면] / [사진] / [JSON]                                                                                                                                           |
| `#/import/live`  | 게임 화면 실시간 인식(CAP, T04): [게임 창 연결](데스크톱, 지난번 창 기억) · [화면 공유](웹) · [녹화 영상](CAP-06) → 미리보기·화면 종류 → 공통 검토 패널(CAP-07) → [N개 반영]  |
| `#/import/photo` | 사진 보유 등록(IMP-01): 사진 추가(파일·Ctrl+V) → 위·아래 제외 미리보기 → [대조](Worker, 진행률·중단) → 후보 검토(대안 드롭다운, 기본 선택 안 됨, 이름 검색 추가) → [N개 반영] |
| `#/import/json`  | 보유목록 JSON 가져오기(IMP-02). 내보내기는 T02 selector 병합 후 연결(`EXPORT_ENABLED`)                                                                                        |

| 받는 intent                          | 동작                                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `imports.openWithImages({ images })` | 사진 화면으로 이동해 사진을 연다. `media.retain(id, 'imports:<사진 id>')` 후 `get`, 사진을 빼거나 화면을 비우면 `release` |

- 반영: `collection.applyOwnership`(카드 `cards`, 서포트 `supports: [{ id, limitBreak }]`). 서포트 돌파는 사진에서 읽은 값(`readPhotoLimitBreaks`, 실기기 90/90)이고 못 읽거나 직접 추가한 카드는 null(돌파 모름).
- 사진 하나를 빼면 그 사진의 결과만 지운다(`src/review.ts`, 테스트 있음). 같은 사진을 다시 대조하면 그 사진 결과만 바뀌고, 자르기를 바꾼 사진만 다시 대조한다.
- 대조 배율은 `photoMatchPlan`(@uma/vision): 넓은 화면(폴드 펼침·PC 가로 캡처)은 게임 열 폭을 1000px로 키우고, 세로 화면은 폭 1100 이하로만 줄인다. 육성 우마무스메는 미해방 구분 띠 아래를 자동으로 뺀다. 실기기 비교표는 T03 지시서.
- 사진은 메모리에만 둔다(저장·전송 없음). 새로고침하면 사라진다.

### 게임 화면(T04)

- 파이프라인: `platform.capture` 또는 `videoFileSource` → `@uma/capture` 샘플러(3fps, 비슷하면 건너뜀) → 비전 Worker(`frameAnalyzerClient`) → 인식기 3종(말·서포트+돌파·인자) → `live-review.ts`(순수, 테스트).
- 검토 패널: 대상별 탭, 프레임 썸네일 | 도감 그림 | 이름 | 일치도, 서포트 돌파 고치기, 다른 후보, 인자 이름·별 고치기(충돌·표 수 표시). **자동 선택 기준**(기본 50%)은 `imports.live` store에 저장. 사용자가 건드린 행은 그대로 둔다.
- 반영: 보유·돌파 → `collection.applyOwnership`(반영 전 `ownership` selector와 비교해 "보유 +N, 돌파 변경 M, 인자 K종"), 인자 → `factors.addIndividual`(`{ factors: [{ name, stars, colorCategory?, raw?, confidence?, confirmed? }], source: 'capture', cardId? }`(T12 FactorEntryInput), 사람마다 한 번). `confirmed`는 사용자가 직접 고르거나 고친 줄만 켠다. 알림의 [인자 확인]이 만든 개체를 연다. 인자 평가(T12)가 없으면 `imports.live.pendingFactors`에 임시 보관하고 나중에 [보내기]. 백업 slice `imports`.
- 화면·프레임은 메모리에만 둔다. 미리보기(폭 220)와 후보 썸네일도 그렇다. 도구 막대의 [지금 화면 저장]을 눌렀을 때만 마지막 한 장을 보관함에 넣는다(intent `screens.add`). 30초 안에 받은 화면이 없으면 넣지 않고 알린다. 녹화 영상에는 단추가 없다.
- 인식 영역 수동 지정(위·아래·왼쪽·오른쪽 %), 일시정지(재개 시 스크롤 기준 초기화), 인자 상세는 본인과 계승 근원을 나눠 묶는다(본인만 저절로 고르고, [따로 담기]를 켠 계승 근원은 다른 개체로 등록).

| 밝게                           | 어둡게                        |
| ------------------------------ | ----------------------------- |
| ![](docs/entry-light.png)      | ![](docs/entry-dark.png)      |
| ![](docs/photo-light.png)      | ![](docs/photo-dark.png)      |
| ![](docs/json-light.png)       | ![](docs/json-dark.png)       |
| ![](docs/live-empty-light.png) | ![](docs/live-empty-dark.png) |
| ![](docs/live-light.png)       | ![](docs/live-dark.png)       |
