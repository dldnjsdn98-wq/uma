# @uma/feature-shell

앱 레이아웃(사이드 내비 / 폰 하단 탭 + 헤더 + 화면), 라우트 해석, 설정 화면·store.
셸은 다른 기능을 import하지 않는다. 메뉴는 `@uma/runtime`의 `features`(시작한 기능 목록)로 만든다.

## 메뉴·라우트 규칙

- 메뉴: `order` 순. `nav: 'footer'`는 아래쪽, `'hidden'`은 메뉴 없이 주소로만.
- `requires`를 플랫폼이 못 채우면 숨김(웹판에서 화면 인식 등). 그 주소로 들어오면 "쓸 수 없는 기능" 안내.
- `preview: true`는 설정의 "개발 중 기능 보기"를 켜야 보임.
- `#/`로 들어오면 마지막으로 연 화면, 없으면 첫 주 메뉴로 이동. 없는 주소는 "없는 화면".
- 폰(640px 이하): 하단 탭에 주 메뉴 앞 4개 + "전체"(시트).
- 헤더 오른쪽 "현재 목표" 자리: `HeaderWidget`을 가진 기능(goal, T06)의 위젯을 그린다. 없으면 "목표 없음" 자리 표시.

## 설정 selector

```ts
import { appSettings, includeUnreleased } from '@uma/feature-shell/selectors';

const visibleCards = computed(
  () => cards.filter((c) => includeUnreleased.value || isReleased(c, todayKst.value)), // APP-04
);
```

store `shell.settings`(v1): `includeUnreleased`, `theme`, `showPreview`, `lastRoute`. 백업 slice `shell`.
