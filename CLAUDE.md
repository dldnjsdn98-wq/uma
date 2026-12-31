# 인자 공방 (리빌드) — 작업 규칙

우마무스메 **한국 서버**용 육성 보조 프로그램을 처음부터 다시 만드는 저장소다. 데스크톱(Electron)이 주 제품이고, 같은 코드로 안드로이드 앱(실시간 화면 인식·알림), 웹판, 크롬 확장을 빌드한다.

## 먼저 읽을 것

1. `docs/04-총괄-운영.md`: 작업 분담, 진행 현황, 작업 절차.
2. 내가 맡은 작업 지시서 `docs/tasks/Txx-*.md`: 범위, 계약, 완료 기준.
3. `docs/02-리빌드-기획.md`의 3장(모듈화 설계): 저장소 구조, FeatureModule 계약, 의존 규칙.
4. 맡은 기능의 명세 `docs/01-기능명세.md`: 기능 ID 기준. `▶ 리빌드 변경` 상자는 확정 사항이다.
5. 다른 패키지를 쓸 때: `docs/06-모듈-API.md`(공개 API 대장)와 그 패키지 README. 코드를 열어 내부를 쓰지 않는다.
6. UI를 만들 때: `docs/05-UI-디자인-원칙.md`.
7. 현행 코드 분석 `docs/analysis/*.md`와 원본 `legacy/`: 동작·알고리즘 확인용.

## 반드시 지킬 것

- **legacy/는 읽기 전용 참고 자료다.** 새 코드에서 import하거나 복사해 붙이지 말고, 동작을 이해한 뒤 새로 작성한다.
- **UI는 현행을 재현하지 않는다.** 긴 설명문을 넣지 말고 `packages/ui` 디자인 시스템과 토큰을 쓴다. 도움말은 아이콘·툴팁으로 넣는다.
- **기능 패키지끼리 직접 import하지 않는다.** 다른 기능과는 intent(`packages/schema/intents.ts`)로만 통신하고, 다른 기능의 스토어는 소유 패키지의 selector로만 읽는다.
- **`packages/domain`은 순수 함수만 둔다.** DOM, 브라우저 API, 저장소 접근을 넣지 않는다. 계산 로직은 반드시 단위 테스트를 붙인다.
- **공유 계약은 함부로 바꾸지 않는다.** `packages/schema`(스키마·intent), `FeatureModule`, `Platform`, `FrameSource`, `ScreenRecognizer`, `SkillValuator`를 바꿔야 하면 PR 설명에 "계약 변경"이라고 적고 영향받는 작업을 나열한다. 총괄이 조정한다.
- **한국 서버 기준이다.** 날짜는 KST를 쓰고, 일정 데이터에는 `krDate`/`krEstimated`/`jpDate` 구분을 둔다(DOM-08).
- **화면과 사진은 기기 안에서만 처리한다.** 게임 입력 자동화나 메모리 접근은 하지 않는다.
- **개인정보:** `legacy`의 원본 `data/private`(보유 목록·스크린샷·로그)는 절대 커밋하지 않는다. fixture는 개인정보가 없는지 확인한 뒤 `fixtures/`에 넣는다.
- 큰 바이너리(50MB 이상)나 비밀값은 커밋하지 않는다.
- 문서와 UI 문구는 한국어로 쓴다. 코드 식별자와 커밋 메시지 제목은 영어로 써도 된다.

## 활용할 스킬

| 언제 | 스킬 | 비고 |
|---|---|---|
| 화면·컴포넌트를 만들 때 | `frontend-design` | 설치되어 있으면 사용. 05 문서가 우선한다. 단계별 순서는 05 문서 9장 |
| 화면 다듬기·디자인 점검 | `impeccable`(`/impeccable critique`·`audit`·`polish` 등) | 저장소 `.claude/skills/`에 있다. 05 문서와 `packages/ui` 토큰이 우선한다 |
| UI/UX 규칙·팔레트·글꼴 조회 | `ui-ux-pro-max` | 저장소 `.claude/skills/`에 있다. 검색 결과는 참고용이고 05 문서가 우선한다 |
| 새 웹 페이지(소개·출시 페이지 등) | `hallmark` | 저장소 `.claude/skills/`에 있다. 앱 화면에는 쓰지 않고, 이름을 불렀을 때만 쓴다 |
| 디자인 시스템·문구·접근성 점검 | Design 플러그인의 `design-system`, `ux-copy`, `accessibility-review`, `design-critique` | 설치되어 있으면 사용 |
| 그래프·통계 표시(미래시, 육성 스탯 등) | `dataviz` | 색은 디자인 토큰을 쓴다 |
| 앱을 띄워 동작·캡처 확인 | `run`(앱 실행·스크린샷), Playwright | PR에 라이트·다크 캡처 첨부 |
| PR 올리기 전 | `/code-review`, `/simplify` | 지적 사항을 반영한 뒤 PR |
| 화면 캡처·확장·안드로이드·파일 입출력 작업 | `/security-review` | 권한·개인정보 점검 |

## 작업을 마칠 때

- 완료 기준(지시서)을 하나씩 확인하고, 테스트 결과를 PR 설명에 적는다.
- 공개 API를 추가·변경했으면 `docs/06-모듈-API.md`의 해당 줄을 고친다(상태: 계획 → 구현).
- 작업 지시서 맨 위의 상태와 `docs/04-총괄-운영.md` 현황표의 내 줄을 갱신한다.
- 명세와 다르게 구현했거나 새로 결정한 것은 지시서의 "결정 기록"에 남긴다.

## 명령 (T00 이후 유효)

```bash
pnpm install
pnpm dev:desktop     # 데스크톱 앱 개발 실행
pnpm dev:web         # 웹판 개발 서버
pnpm test            # 전체 단위 테스트(Vitest)
pnpm lint            # ESLint + 의존 규칙 검사(dependency-cruiser)
pnpm build:data      # 데이터 파이프라인
```
