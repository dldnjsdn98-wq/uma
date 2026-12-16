# @uma/extension — 인벤 친구 필터 (크롬 확장, T16)

인벤 친구 목록(`https://uma.inven.co.kr/dataninfo/friends/*`)에 흰인자 수·공통 스킬 수·GⅠ 승수·최근 기간·청적인자 조건과 대표·부모 초상화를 더한다(EXT-01~03).

| 밝게                      | 어둡게                   |
| ------------------------- | ------------------------ |
| ![](docs/panel-light.png) | ![](docs/panel-dark.png) |

## 명령

```bash
pnpm --filter @uma/extension build     # dist/ (압축 해제 로드용 폴더)
pnpm --filter @uma/extension package   # release/uma-inven-friend-filter-<버전>.zip (루트 pnpm build:extension, CI에서도 실행)
pnpm test apps/extension               # 파싱·필터 fixture 테스트, 패널 jsdom 테스트
```

## 설치(개발자 모드)

1. ZIP을 풀거나 `dist/`를 쓴다.
2. `chrome://extensions` → 개발자 모드 → **압축해제된 확장 프로그램을 로드합니다** → `manifest.json`이 있는 폴더.
3. 인벤 친구 찾기를 새로고침하고 오른쪽 아래 **인자 필터** 버튼을 누른다.

## 구조

| 경로                                   | 역할                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/engine/parse.ts`                  | 인벤 DOM → `FriendRecord`. 닉네임·친구코드·본문은 읽지 않는다. 초상화는 `https://static.inven.co.kr/…/uma/charaicon/`만 통과 |
| `src/engine/filter.ts`                 | 집계·판정·기본 조건·저장값 검증·KST 최근 2개월                                                                               |
| `src/engine/classify.ts`, `catalog.ts` | T01 인자 분류 사전(빌드 때 묶음)으로 기타 인자 세부 분류                                                                     |
| `src/content/`                         | Shadow DOM 안의 Preact 패널(`@uma/ui` 컴포넌트·토큰). 페이지 CSS와 섞이지 않는다                                             |
| `public/manifest.json`                 | MV3, 권한 `storage`만, 호스트 권한·백그라운드 없음                                                                           |
| `scripts/package.mjs`, `zip.mjs`       | 의존성 없는 ZIP 패키징(고정 시각 → 같은 입력이면 같은 ZIP)                                                                   |

## 집계 기준

- 흰인자 = 인벤 분류 공통 스킬 + 경기 + 기타 인자 + 시나리오(별 1개 이상). 개수는 이름 종류 수다.
- 대표+부모는 인벤 "전체" 별을 쓰고 같은 이름은 1종이다.
- 청·적인자 조건: 종류(또는 아무 종류) + 집계 범위의 최소 별.
- 조건에 필요한 값(별·승수·날짜)이 없으면 통과하지 않는다.
- 인벤에 불러온 목록만 검사한다. 페이지가 목록을 더 불러오면 MutationObserver로 다시 읽는다.
- 목록은 저장·전송하지 않는다. 조건만 `chrome.storage.local`에 둔다.
