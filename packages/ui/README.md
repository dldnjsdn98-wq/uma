# @uma/ui — 디자인 시스템

Preact 컴포넌트와 디자인 토큰. **현행 화면을 재현하지 않는다.** 긴 설명문 대신 `HelpIcon`·`Tooltip`·`EmptyState`를 쓴다.
폰 세로 화면(640px 이하, 안드로이드 앱)에서도 쓰이도록 설계했다: 대화상자는 아래 시트, 쪽 넘기기는 `3 / 12`, 터치 기기는 버튼 높이 44px.

```ts
import '@uma/ui/styles.css'; // 앱 진입점에서 한 번(packages/app이 이미 함)
import { Button, Dialog, toast, HelpIcon } from '@uma/ui';
```

갤러리: `pnpm dev:web` → http://localhost:5173/gallery.html (`#dark`면 어두운 테마). 스크린샷 다시 찍기: `pnpm build:web && pnpm ui:screenshots`.

![셸 — 데스크톱](docs/shell-desktop.png)

<img src="docs/shell-phone.png" alt="셸 — 폰" width="320">

## 토큰

`src/styles/tokens.css`의 CSS 변수만 쓴다(색을 직접 쓰지 않는다). 다크 모드는 같은 이름을 다시 정의한다(`data-theme` 또는 OS 설정). 코드에서 이름이 필요하면 `import { color, space, radius, breakpoint } from '@uma/ui'`.

| 분류               | 변수                                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| 바탕               | `--uma-color-bg` `-surface` `-surface-raised` `-surface-sunken` `-border` `-border-strong` `-overlay`                             |
| 글자               | `--uma-color-text` `-text-muted` `-text-subtle`                                                                                   |
| 의미               | `-primary`(+`-hover` `-soft` `on-primary`) `-accent` `-success` `-warning` `-danger`(+`on-danger`) `-info` (+각 `-soft`) `-focus` |
| 서포트 유형        | `--uma-color-type-speed` `-stamina` `-power` `-guts` `-wit` `-friend` `-group`                                                    |
| 간격               | `--uma-space-1`(4) `-2`(8) `-3`(12) `-4`(16) `-5`(20) `-6`(24) `-8`(32)                                                           |
| 모서리             | `--uma-radius-sm`(6) `-md`(10) `-lg`(16) `-full`                                                                                  |
| 글자 크기          | `--uma-text-xs`(12) `-sm`(13) `-md`(15, 기본) `-lg`(18) `-xl`(22) `-2xl`(28)                                                      |
| 글꼴               | `--uma-font-sans`(Pretendard → 시스템 한글 폰트, T01 라이선스 확인 전까지) `--uma-font-mono`                                      |
| 크기               | `--uma-control-h`(36) `-control-h-sm`(28) `-touch-min`(44) `-sidebar-w` `-header-h` `-bottom-nav-h`                               |
| 그림자·움직임·겹침 | `--uma-shadow-sm/md/lg` `--uma-duration(-fast)` `--uma-ease` `--uma-z-nav/popover/dialog/toast/tooltip`                           |
| 반응형             | 640px 이하 폰(하단 탭), 641~1023 아이콘 사이드, 1024 이상 전체 사이드                                                             |

테마 바꾸기: `applyTheme('system' | 'light' | 'dark')` (셸 설정이 저장·적용).

| 밝게                       | 어둡게                    |
| -------------------------- | ------------------------- |
| ![](docs/tokens-light.png) | ![](docs/tokens-dark.png) |
| ![](docs/icons-light.png)  | ![](docs/icons-dark.png)  |

## 컴포넌트

| 컴포넌트                  | 용도 · 요점                                                                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `Icon`                    | `<Icon name="star" label?="…" />` — 이름은 `@uma/schema`의 `IconName`. label 없으면 장식(aria-hidden)                                         |
| `Button`, `IconButton`    | variant `primary`·`secondary`·`ghost`·`danger`, size `sm`·`md`, `icon`, `loading`, `block`. IconButton은 `label` 필수(aria-label·title)       |
| `Badge`, `Card`           | 상태 표시(`tone`), 카드 틀                                                                                                                    |
| `Dialog`                  | 포커스 가두기, ESC·배경·닫기 버튼, 닫으면 포커스 복귀. **중첩 시 맨 위만 ESC 반응.** `dismissible={false}`로 진행 중 잠금. 폰에서는 아래 시트 |
| `toast`, `Toaster`        | 큐 방식. 토스트마다 타이머가 따로라 앞 타이머가 뒤 메시지를 지우지 않음. 최대 3개, 마우스 올리면 멈춤                                         |
| `Tooltip`, `HelpIcon`     | 짧은 설명. HelpIcon은 (?) 아이콘: 마우스·포커스·탭으로 열림, ESC·바깥 탭으로 닫힘                                                             |
| `Tabs`, `Segmented`       | 탭(방향키·Home·End, 비활성 건너뜀), 몇 개 중 하나(라디오 그룹)                                                                                |
| `Switch`                  | 켜기/끄기(role=switch)                                                                                                                        |
| `Table`                   | 열 정의, 정렬(`sortValue`), 숫자 열, 빈 상태, 머리글 고정·가로 스크롤                                                                         |
| `Picker`                  | 검색 선택기: 공백·초성·별칭(`keywords`) 검색, ↑↓·Enter·Esc, `inline`/`popover`                                                                |
| `Pagination`, `pageItems` | 쪽 넘기기(생략 표시). 폰에서는 `3 / 12`                                                                                                       |
| `EmptyState`              | 빈 화면: 아이콘 + 한 줄 + 행동 버튼                                                                                                           |
| `ProgressBar`             | 진행률, 값이 없으면 움직이는 막대                                                                                                             |

![버튼·배지](docs/buttons-light.png)
![버튼·배지 — 어둡게](docs/buttons-dark.png)
![탭·쪽·진행](docs/tabs-light.png)
![선택기·표](docs/picker-light.png)
![빈 상태](docs/feedback-light.png)
![대화상자·토스트](docs/dialog-toast-light.png)

## 사용 예

```tsx
import { Button, Dialog, EmptyState, HelpIcon, Picker, Table, Tabs, toast } from '@uma/ui';

// 토스트
toast.show('저장했습니다');
toast.success('3개 항목을 반영했습니다');
toast.error('파일을 읽지 못했습니다');                   // 6초
toast.show('삭제했습니다', { action: { label: '되돌리기', onClick: undo } });

// 대화상자
<Dialog
  open={open.value}
  onClose={() => (open.value = false)}
  title="백업 불러오기"
  titleExtra={<HelpIcon>지금 데이터는 백업 내용으로 바뀝니다.</HelpIcon>}
  footer={<><Button onClick={close}>취소</Button><Button variant="primary" onClick={apply}>불러오기</Button></>}
>
  보유 목록 · 설정을 불러옵니다.
</Dialog>

// 빈 상태(긴 안내문 대신)
<EmptyState icon="image" title="아직 등록한 사진이 없습니다" description="Ctrl+V로 붙여 넣을 수 있습니다"
  action={<Button variant="primary" icon="upload" onClick={pick}>사진 추가</Button>} />

// 검색 선택기
<Picker label="캐릭터" value={id} onChange={setId}
  options={cards.map((c) => ({ value: c.id, label: c.nameKo, keywords: [c.nameEn], description: c.title }))} />

// 표
<Table caption="후보" rows={rows} rowKey={(r) => r.id} initialSort={{ key: 'score', dir: 'desc' }}
  columns={[
    { key: 'name', header: '이름', sortValue: (r) => r.name },
    { key: 'score', header: '점수', numeric: true, sortValue: (r) => r.score },
  ]}
  empty={<EmptyState title="조건에 맞는 후보가 없습니다" />} />

// 탭(하위 경로와 묶으면 새로고침해도 유지)
<Tabs label="보유" value={subpath || 'cards'} onChange={(t) => navigate(`/collection/${t}`, { replace: true })}
  items={[{ value: 'cards', label: '육성 우마무스메', icon: 'users' }, { value: 'supports', label: '서포트 카드', icon: 'cards' }]}>
  …
</Tabs>
```

## 새 컴포넌트를 더할 때

- 토큰만 쓰고, 클래스 이름은 `uma-` 접두어(`src/styles/components.css`).
- 키보드·스크린리더(role·aria) 동작을 넣고 jsdom 테스트를 붙인다(`*.test.tsx`, 맨 위 `// @vitest-environment jsdom`).
- 갤러리(`apps/web/src/gallery.tsx`)에 예시를 추가하고 스크린샷을 다시 찍는다.
