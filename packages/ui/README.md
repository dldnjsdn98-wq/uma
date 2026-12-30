# @uma/ui: 디자인 시스템 "경기장과 혈통서"

기준 문서는 [docs/05-UI-디자인-원칙.md](../../docs/05-UI-디자인-원칙.md)이다. 기능 화면은 여기 토큰과 컴포넌트만 쓴다(기능 안에서 임의 색·크기 금지).
움직이는 예시는 앱의 **`#/ui-gallery`** 화면에 있다. 메뉴에는 없고 명령 팔레트에서 "UI 갤러리"로 연다. `?theme=dark|light`를 붙이면 테마를 저장하지 않고 미리 볼 수 있다.
캡처를 다시 찍으려면 `pnpm build:web && pnpm ui:screenshots`를 돌린다(결과는 `docs/`에 저장).

| 밝게                        | 어둡게                     |
| --------------------------- | -------------------------- |
| ![](docs/gallery-light.png) | ![](docs/gallery-dark.png) |
| ![](docs/drawer-light.png)  | ![](docs/drawer-dark.png)  |
| ![](docs/palette-light.png) | ![](docs/palette-dark.png) |

<img src="docs/phone-light.png" alt="폰 밝게" width="280"> <img src="docs/phone-dark.png" alt="폰 어둡게" width="280">

전체 페이지 캡처: [밝게](docs/gallery-full-light.png), [어둡게](docs/gallery-full-dark.png)

```ts
import '@uma/ui/styles.css'; // 앱 진입점에서 한 번(packages/app이 이미 함)
import { Button, Drawer, PageHeader, toast } from '@uma/ui';
```

## 원칙 요약

- **화면 머리는 `PageHeader` 하나**: 제목 한 줄과 주요 동작 1~2개만 둔다. 부제나 설명 문단은 넣지 않는다.
- **설명은 ⓘ(`HelpIcon`)나 빈 상태 한 줄(`EmptyState`)로만** 한다. 고급 설정은 `Collapsible`(기본 닫힘)에 넣는다.
- **상세 정보는 `Drawer`**로 보여 준다. `Dialog`는 확인(삭제 등)과 선택기에만 쓴다.
- `Drawer`·`Dialog`의 본문은 맨 위에서 열린다. 첫 단추가 접힌 아래에 있으면 단추 대신 본문이 포커스를 받는다.
- `Table`의 머리글은 페이지를 내려도 상단 바 아래에 남는다(가로로 넘치는 표는 제외). 표를 `overflow`가 있는 상자에 넣으면 붙는 자리가 어긋나니 넣지 않는다.
- **카드는 이미지에만**(`ImageCard`) 쓴다. 나머지 목록은 `Table`이나 레일선 행으로 만든다.
- **강조색은 하나**(`accent`, 지금 테마에서는 황동)다. 별, 현재 목표, 선택 상태, 핵심 숫자에만 쓴다. 인자 색(`factor-*`)은 정보를 나타낼 때만 쓴다.
- 상태(통과·주의·미달)는 색만으로 구분하지 않는다. `Badge`에 아이콘을 함께 붙인다.
- **링크**(외부 원문·출처)는 따로 색을 두지 않는다: 본문 글자 색 + 레일 색 밑줄(가리키면 글자 색 밑줄). `base.css`의 `a` 기본 모양이라 기능은 `<a>`만 쓰면 된다. 브라우저 기본 파란색은 쓰지 않는다.

## 토큰과 테마

토큰은 `src/tokens/` 한 곳에서 정의한다(docs/05 10장).

| 파일                          | 역할                                                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `tokens/names.ts`             | 토큰 **이름** 목록(의미 이름만): `COLOR_TOKENS`, `SCALE_TOKENS`, `DENSITY_TOKENS`                                                         |
| `tokens/themes/racecourse.ts` | 지금 테마 "경기장과 혈통서"의 **값**(라이트·다크 두 벌 + 크기·글꼴 + 조밀 값). 원시 색 이름(Paper·Ink·Rail·Brass)은 이 파일 안에서만 쓴다 |
| `tokens/themes/index.ts`      | 고를 수 있는 테마 목록 `THEMES`, `getTheme(id)`                                                                                           |
| `tokens/theme.ts`             | `defineTheme`, `themeToCss`, `installTheme`(`<style id="uma-theme">`에 CSS 변수를 넣는다)                                                 |
| `tokens/fonts.ts`             | 글꼴 등록 `FONTS` + `installFonts()`(한 곳)                                                                                               |
| `components/icon-set.ts`      | `IconName` → 아이콘 매핑(한 곳, 지금은 Lucide)                                                                                            |

기능 코드와 컴포넌트 CSS는 **의미 이름**만 쓴다. CSS에서는 `var(--uma-<이름>)`, TS에서는 `color.accent`, `space[4]`, `font.family.base`처럼 쓴다.

### 재질과 테마 `turf`(T30)

떠 있는 것은 **유리**, 누르는 것은 **입체**, 게이지·받침은 **홈**, 나머지는 **평면**이다(docs/05 5.1). 재질은 컴포넌트가 고르므로 기능은 토큰을 직접 쓰지 않는다. 기본 테마 `racecourse`에서는 턱과 흐림이 0이라 재질이 보이지 않는다.

- 유리는 `.uma-glass`(Panel·Dialog·Drawer·Popover·ActionBar가 쓴다). 안에서는 `text-muted`가 유리용 색으로 바뀐다. 유리 안에 유리를 넣지 않는다(유리 안의 팝오버는 저절로 `glass-solid`).
- 흐림을 못 쓰면 `glass`가 `glass-solid`로 바뀐다: 지원하지 않는 웹뷰, "투명도 줄이기", `<html data-glass="solid">`. 규칙은 `tokens/theme.ts` 한 곳에 있다.
- 입체 버튼의 면과 턱은 `::after`가 그린다. 턱은 버튼 높이 안에 있어 간격에 저절로 들어가고, 눌러도 상자는 움직이지 않는다.
- 색을 바꾸면 `tokens/contrast.test.ts`가 대비를 잰다. 유리는 뒤가 흰색일 때와 검은색일 때를 모두 본다.
- 미리 보기: 인식 진단을 켜고 `#/ui-gallery?ui=turf&theme=dark`(저장하지 않는다).

| 재질·역할       | 이름(`--uma-…`)                                                                                                                                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 유리            | `glass` `glass-solid` `glass-line` `glass-filter` `text-on-glass-muted` `text-on-glass-subtle`                                                                                                                         |
| 입체            | `primary-face` `primary-line` `primary-edge` `key` `key-line` `key-line-hover` `key-edge` `danger-face` `danger-edge` `key-depth`                                                                                      |
| 명판(현재 목표) | `accent-surface` `accent-edge` `on-accent-surface` `on-accent-surface-muted`                                                                                                                                           |
| 홈              | `groove` `groove-line` `groove-pad` `gauge-track` `gauge` `gauge-h` `gauge-pad` `field` `tray` `on-tray` `cell-edge` `shadow-groove` `shadow-segment`                                                                  |
| 카드 유형       | `type-speed·stamina·power·guts·wit·friend`, 옅은 바탕은 `-soft`                                                                                                                                                        |
| 글자 역할       | `text-2xs` `text-body` `text-heading` `text-title` `text-title-glass` `text-action` `weight-heading` `leading-title`                                                                                                   |
| 모서리 역할     | `radius-cell` `radius-key` `radius-panel` `radius-glass`                                                                                                                                                               |
| 켜짐·알림·크기  | `check` `on-check` `toast` `toast-solid` `toast-line` `on-toast` `toast-icon` `panel-line` `panel-pad` `action-h` `chip-h` `switch-w` `switch-h` `check-size` `icon-stroke` `factor-bar` `factor-bar-mix` `factor-dot` |

### 토큰 이름 목록

| 분류                   | 이름(`--uma-…`)                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 바탕·면·선             | `bg` `surface` `surface-hover` `line` `line-strong` `overlay`                                                                                     |
| 글자                   | `text` `text-muted` `text-subtle` — 읽어야 하는 글자는 `text-muted`까지(4.5:1). `text-subtle`은 자리표시자·아이콘·장식용                          |
| 주요 버튼              | `primary` `primary-hover` `on-primary`                                                                                                            |
| 뒤집힌 면(토스트·툴팁) | `inverse` `on-inverse`                                                                                                                            |
| 강조(유일)             | `accent` `accent-strong` `accent-soft` `on-accent` `focus`                                                                                        |
| 인자 색(정보 전용)     | `factor-stat`(청) `factor-aptitude`(적) `factor-unique`(녹) `factor-skill`(흰)                                                                    |
| 상태                   | `ok` `ok-soft` `warn` `warn-soft` `danger` `danger-soft` `on-danger`                                                                              |
| 돌파 마름모            | `limit-break-on` `limit-break-off` `limit-break-bg`                                                                                               |
| 대표 요소              | `rail-line` `rail-post` `rail-line-width` `pedigree-line` `pedigree-line-width`                                                                   |
| 그림자                 | `shadow-float`                                                                                                                                    |
| 글꼴                   | `font-base` · 크기 `text-xs`~`text-3xl`(12·14·16·19·23·28·40) · 굵기 `weight-regular`·`weight-strong`·`weight-heavy` · `leading` `tracking-tight` |
| 간격                   | `space-1·2·3·4·6·8·12`(4·8·12·16·24·32·48)                                                                                                        |
| 모서리                 | `radius-sm·md·lg·full`(4·8·12)                                                                                                                    |
| 움직임                 | `duration-fast` `duration` `ease`                                                                                                                 |
| 크기                   | `control-h` `row-h` `row-pad`(밀도로 바뀜) `touch-min` `sidebar-w` `sidebar-w-collapsed` `topbar-h` `bottom-nav-h` `content-max` `drawer-w`       |
| 겹침                   | `z-nav` `z-drawer` `z-popover` `z-dialog` `z-toast` `z-tooltip`                                                                                   |

색 모드(시스템·밝게·어둡게)는 `<html data-theme>`로 정하고(`applyColorMode`), 밀도는 `[data-density="compact"]`로 정한다. 셸은 설정 값으로 `<ThemeProvider theme={uiTheme} mode={colorMode} density={density}>`를 둔다. 영역 하나만 조밀하게 하려면 `<ThemeProvider density="compact">`로 감싸고, 이 값은 `useDensity()`로 읽는다.

![색](docs/color-light.png)
![글자](docs/type-light.png)

### 테마 바꾸는 법

**지금 테마의 값을 바꿀 때**(예: "강조색을 남색으로", "모서리를 더 둥글게")

1. `tokens/themes/racecourse.ts`의 값만 고친다. 강조색은 `light`·`dark` 팔레트의 `brass…` 값을 바꾼다. 모서리는 `scale`의 `radius-*` 값이다.
2. `pnpm build:web && pnpm ui:screenshots`로 `#/ui-gallery` 캡처를 다시 찍어 전후를 비교한다.
3. 기능 코드는 고치지 않는다. `pnpm test`의 토큰 검사가 빠진 값이나 모르는 변수를 잡는다.

**새 테마를 추가할 때**

1. `tokens/themes/<id>.ts`를 만든다. 보통 `racecourse.ts`를 복사한다. `defineTheme({ id, name, light, dark, scale, compact })` 형태이고, 토큰을 하나라도 빠뜨리면 컴파일 오류가 난다.
2. `tokens/themes/index.ts`의 `THEMES`에 추가한다. 그러면 설정 > 화면 > 테마에 나타난다(store `shell.settings`의 `uiTheme`).
3. 갤러리 캡처를 찍어 PR에 첨부한다.

**글꼴을 바꿀 때**: `tokens/fonts.ts`의 `FONTS`(파일 등록)·`FONT_LICENSES`와 테마 `scale['font-base']`만 고친다. 지금 글꼴은 SUIT Variable(SIL OFL 1.1)이다. 원본 `@uma/assets/fonts/SUIT-Variable.woff2`와 `SUIT-LICENSE.txt`를 그대로 쓰고(서브셋·변환 금지), `?url` import라 빌드 결과에 두 파일이 같이 나간다. 라이선스는 설정 > 정보에서 열 수 있다.

**아이콘 세트를 바꿀 때**: `components/icon-set.ts`의 매핑만 고친다(`IconName`은 `@uma/schema`).

**새 토큰이 필요할 때**: `tokens/names.ts`에 이름을 추가하고, 모든 테마 파일에 값을 넣는다. 그다음 `docs/06-모듈-API.md`의 ui 줄을 고친다.

### 자동 검사(`pnpm lint` → `lint:styles`)

- `packages/features/**`와 `apps/**/src`에서 색 값(#hex, rgb(), hsl())을 쓰면 오류다. 토큰만 쓴다.
- 기능 CSS는 배치만 쓸 수 있다. 색·배경·글꼴·모서리·테두리·그림자 속성과 px 여백·간격·글자 크기를 쓰면 오류다. 인라인 스타일도 같다.
- 디자인 시스템 전시 화면(`features/ui-gallery`)은 배치 규칙만 예외다.
- 불가피한 줄은 `uma-style-ok: <이유>` 주석을 단다.
- 실패 예시 테스트는 `tools/lint-tests/styles.test.ts`에 있다.

## 컴포넌트

| 컴포넌트                                                        | 요점                                                                                                                                                                                         |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`, `IconButton`                                          | 기본(잉크)·보조·고스트·위험. `icon`, `loading`, `size="sm"`·`"lg"`(화면의 주요 버튼). IconButton은 `label` 필수                                                                              |
| `Input`, `SearchInput`, `Select`, `Checkbox`, `Switch`, `Field` | 값은 `value`/`onChange(value)`로 주고받는다. `Field`는 라벨 + ⓘ + 오류 한 줄, `SearchInput`은 ESC로 지운다                                                                                   |
| `Segmented`, `Tabs`                                             | 몇 개 중 하나 고르기 / 탭(선택 표시는 황동 밑줄). 방향키로 옮긴다                                                                                                                            |
| `Chip`, `ChipGroup`                                             | 필터·선택(`selected`, `count`) 또는 표시용(`factor="blue"`는 인자 색 표시). × 칩처럼 동작이 글자에 없으면 `aria-label="단거리 빼기"`                                                         |
| `Badge`, `Kbd`                                                  | `예상`·`확인 필요`·`종료`(neutral·accent·ok·warn·danger + `icon`) / 단축키 표시                                                                                                              |
| `Notice`                                                        | 문장형 안내·경고 한 줄(줄바꿈 됨). 짧은 상태 낱말은 `Badge`, 문장은 `Notice`(배지에 문장을 넣으면 좁은 폭에서 넘친다)                                                                        |
| `Tooltip`, `HelpIcon`                                           | 한 줄 설명 / ⓘ(마우스·포커스·탭으로 열고 ESC로 닫음)                                                                                                                                         |
| `Popover`                                                       | 버튼 아래 작은 패널(보기 설정, 메뉴는 `.uma-menu-item`)                                                                                                                                      |
| `Dialog`                                                        | 확인·선택기 전용. 포커스를 가두고 ESC로 닫으며, 중첩되면 맨 위 것만 닫힌다. 폰에서는 시트로 뜬다                                                                                             |
| `Drawer`                                                        | 상세 패널(비모달). 오른쪽에 뜨고 폰에서는 아래 시트가 된다. ESC로 닫으면 포커스가 돌아간다. `docked`면 넓은 화면(1024px 이상)에서 본문 폭을 줄여 목록을 가리지 않는다                        |
| `StepDialog`                                                    | 단계형 대화상자(첫 실행 둘러보기). `steps`(아이콘·제목·본문), `onClose('done'\|'skip')`, `labels`. Esc는 건너뛰기, ←·→로 이동, 단계 안내를 `aria-live`로 알림                                |
| `CommandPalette`, `filterCommands`                              | Ctrl/⌘+K(셸이 연결). 소스(`CommandSource`)마다 결과를 받아 group으로 묶는다                                                                                                                  |
| `toast`                                                         | 큐 방식이고 토스트마다 타이머가 따로 돈다. 문구는 "12종 반영됨"처럼 한 줄. 드로어·대화상자가 열려 있으면 그 패널을 피해 왼쪽(폰: 위)으로 비켜 뜬다                                           |
| `PageHeader`, `Panel`                                           | 화면 머리(`kind="sentence"` 문장 제목, `size="glass"` 버블 창) / 패널(`material="glass"` 떠 있는 창)                                                                                         |
| `LinkList`, `LinkRow`                                           | 다른 화면으로 가는 레일선 행(`href`, `icon`, 오른쪽 `meta`, 끝에 ›). 홈의 할 일·일정 목록에 쓴다                                                                                             |
| `Table`                                                         | 레일선 행, 정렬, `selectedKey`, `onRowClick`(Enter 포함). 행 높이는 밀도를 따른다. 폰에서 보조 열은 `phone: 'hide'`나 `phone: { under: 'name' }`(둘째 줄로 접기), 좁은 창은 `narrow: 'hide'` |
| `Picker`                                                        | 검색 선택기(공백·초성·별칭, ↑↓·Enter·Esc)                                                                                                                                                    |
| `ImageCard`, `LimitBreakMarks`                                  | 크기 32/48/72/112와 비율을 고정한다. 미보유는 채도를 낮추고 투명도 60%. 돌파는 마름모 4개(미입력은 점선)                                                                                     |
| `Stat`, `StatRow`                                               | 핵심 숫자 800 굵기에 작은 단위. `accent`는 화면에 하나만                                                                                                                                     |
| `Skeleton`, `ProgressBar`, `EmptyState`                         | 불러오기 자리 / 진행률(`tone` 색, `markers` 기준선 눈금) / 한 줄 + 동작 버튼                                                                                                                 |
| `ActionBar`                                                     | 아래 붙은 버튼 띠(유리). 주요 버튼 하나와 한 줄 `note`. 폰에서는 있는 동안 하단 탭이 비킨다. 뒤로 갈 길이 있는 화면에서만 쓴다                                                               |
| `SlotTray`, `TypeMark`                                          | 카드 6칸의 받침(`slots`, `null`은 빈칸, `onSelect`를 주면 칸이 버튼) / 유형 아이콘을 넣은 원                                                                                                 |
| `Collapsible`                                                   | 고급 설정(기본 닫힘)                                                                                                                                                                         |
| `Chart`                                                         | 가벼운 선·막대 그래프. `label`(요약) 필수, `baseline` 점선                                                                                                                                   |
| **`CourseRail`**                                                | 대표 요소. 레일과 거리 눈금 띠로, 코스 분석·육성 진행·미래시 타임라인에 공용으로 쓴다. `step`(눈금), `lineWidth`, `lineColor`(토큰 이름), `tickHeight`, `minLabelSpacing`                    |
| **`PedigreeLines`**                                             | 대표 요소. 혈통서 괄호선으로 가계도와 덱의 카드에서 얻는 스킬을 잇는다. `draw`(선이 한 번 그려짐), `gap`, `lineWidth`, `lineColor`                                                           |
| `Icon`                                                          | 선 아이콘 1.5px. 이름은 `@uma/schema`의 `IconName`, 매핑은 `components/icon-set.ts`                                                                                                          |

| 코스 레일                | 혈통서 괄호선                |
| ------------------------ | ---------------------------- |
| ![](docs/rail-light.png) | ![](docs/pedigree-light.png) |

![컨트롤](docs/controls-light.png)
![표·숫자](docs/data-light.png)

## 사용 예

```tsx
import {
  Badge, Button, Chip, ChipGroup, Collapsible, CourseRail, Drawer, EmptyState,
  ImageCard, PageHeader, PedigreeLines, SearchInput, Stat, StatRow, Table, ThemeProvider, toast,
} from '@uma/ui';

// 화면 머리: 제목 + 주요 동작 1~2개
<PageHeader title="보유" actions={<Button variant="primary" icon="import">가져오기</Button>} />

// 통계는 Stat 한 줄로
<StatRow>
  <Stat label="보유" value="124" unit="/ 210" />
  <Stat label="풀돌 SSR" value="31" accent />
</StatRow>

// 필터 칩 + 검색
<SearchInput label="캐릭터 검색" value={q} onChange={setQ} />
<ChipGroup label="필터">
  <Chip selected={owned} onClick={toggleOwned} count={124}>보유</Chip>
  <Chip selected={unset} onClick={toggleUnset} count={6}>돌파 미입력</Chip>
</ChipGroup>

// 이미지 격자
<ImageCard alt={c.name} title={c.name} src={assetUrl('supports', c.id, 72)} size={72} ratio={0.75}
  owned={has(c.id)} limitBreak={lb(c.id)} onClick={() => open(c.id)} />

// 표가 많은 화면은 조밀하게, 행을 누르면 드로어
<ThemeProvider density="compact">
  <Table rows={rows} rowKey={(r) => r.id} selectedKey={sel} onRowClick={(r) => setSel(r.id)}
    columns={[{ key: 'name', header: '스킬' }, { key: 'pt', header: 'Pt', numeric: true }]}
    empty={<EmptyState icon="book" title="조건에 맞는 스킬이 없어요" />} />
</ThemeProvider>
<Drawer open={!!sel} onClose={() => setSel(null)} title={name}
  footer={<Button variant="primary" onClick={add}>추가</Button>}>
  …
  <Collapsible title="계산 근거">…</Collapsible>
</Drawer>

// 코스 레일: 거리·시간이 있는 정보. 거리면 endTick을 켜 2500m처럼 눈금 간격과 맞지 않는 결승도 표시한다
<CourseRail label="한신 2200m" length={2200} endTick format={(v) => `${v}m`}
  segments={[{ from: 1100, to: 1700, kind: 'corner', label: '3~4코너' }]}
  ranges={[{ from: 1850, to: 2050, label: '직선 가속' }]}
  markers={[{ at: 1467, label: '종반', tone: 'accent' }]} />

// 혈통서 괄호선: 자동 설계 결과가 나올 때 한 번 그린다
<PedigreeLines label="추천 가계도" draw root={{ id: 'me', content: '주인공', parents: [...] }} />

// 알림: 한 줄, 같은 동작은 같은 이름([반영] 버튼, "반영됨" 알림). 문구는 기능의 messages.ts에 둔다
toast.success('12종 반영됨');
toast.error('이 파일은 읽을 수 없어요. 인자 공방 ZIP 백업을 선택하세요');
```

## 짧은 설명: Tooltip과 HelpIcon

| 붙일 곳                                                 | 쓰는 것                |
| ------------------------------------------------------- | ---------------------- |
| 버튼에 덧붙이는 말, 행을 누르면 여는 상세에도 있는 내용 | `Tooltip`              |
| 글자·배지·아이콘의 설명이고 다른 곳에 없음              | 옆에 `HelpIcon`        |
| 화면에 보이는 글자와 같은 말                            | 아무것도 붙이지 않는다 |

`Tooltip`은 폰에서 터치로 읽을 수 없고, 초점이 가지 않는 요소에 붙이면 키보드로도 볼 수 없다. HTML `title`도 같다. `HelpIcon`은 버튼이라 터치·키보드·화면 읽기로 모두 닿고, 표 안에 두어도 행이 함께 눌리지 않는다.

말풍선은 화면 안으로 옮겨 뜨고, 위에 자리가 없으면 아래로 열린다(`placement`는 먼저 열어 볼 쪽). 브라우저의 맨 위 층에 떠서 서랍이나 표처럼 넘친 부분을 숨기는 칸에서도 잘리지 않는다. 대상이 화면이나 스크롤 칸 밖으로 나가면 숨는다. 눌러 연 `HelpIcon`은 다시 누르거나 바깥을 누르거나 초점이 떠나면 닫히고, 손가락으로 스크롤할 때는 남는다. 쓰는 쪽에서 자리를 맞추는 CSS를 넣지 않는다.

## 검색 선택기(Picker)와 화면 키보드

터치 기기에서 화면 키보드가 뜨면 `Picker`가 스스로 칸을 위로 올리고 목록 높이를 남은 자리에 맞춘다. 쓰는 쪽에서 스크롤하거나 목록 높이를 정하지 않는다. 마우스를 쓰는 기기에서는 움직이지 않는다.

## 숫자 칸(NumberField)

```tsx
<NumberField label="거리(m)" value={distance} onChange={setDistance} min={100} max={4000} />
<NumberField label="보유 돌파" value={lb} onChange={setLb} max={4} min={0} allowEmpty /> // 빈칸 = null
```

- 숫자는 `Input type="number"`를 직접 쓰지 않고 이것을 쓴다. 치는 동안 범위에 맞추면 1800의 첫 글자가 100이 되어 값이 엉뚱해진다.
- 범위에 맞는 값은 치는 동안에도 바로 `onChange`로 온다(결과가 함께 바뀜). 맞지 않는 값은 칸을 떠나거나 Enter를 누를 때 맞춰서 온다.
- `step`이 정수면(기본 1) 반올림한 정수, 소수면(0.05) 소수를 그대로 준다.
- 앞의 0은 저절로 뗀다("0" 뒤에 3을 넣으면 "3"). `Input type="number"`도 같다.
- 비운 채 떠나면 원래 값으로 돌아간다. 빈칸이 0이면 `allowEmpty`와 `v ?? 0`을 쓴다. `data-testid`, `placeholder`, `disabled`는 그대로 넘어간다.

## 새 컴포넌트를 더할 때

1. 토큰만 쓰고 클래스는 `uma-` 접두어를 붙인다. 모양은 `src/styles/components/<이름>.css`에 두고 `src/styles/components.css`에 `@import`를 더한다(순서가 우선순위라서 기존 줄의 순서는 바꾸지 않는다).
2. 키보드·스크린리더(role·aria)를 넣고 jsdom 테스트(`*.test.tsx`, 맨 위에 `// @vitest-environment jsdom`)를 붙인다.
3. 떠 있는 층이면 `layers.ts`의 `pushLayer`로 ESC 순서를 맞춘다. 층 안에서 ESC를 직접 처리하는 컴포넌트(검색어 지우기 등)는 `preventDefault()`를 부른다. 그러면 층이 닫히지 않는다(층은 버블 단계에서 듣는다).
4. `packages/features/ui-gallery`에 예시를 추가하고 캡처를 다시 찍는다. `docs/06-모듈-API.md`의 ui 목록도 갱신한다.

### 좁은 화면 표(UI/UX 점검 #05)

```tsx
<Table
  rows={skills}
  rowKey={(r) => r.id}
  columns={[
    { key: 'name', header: '스킬' },
    // 폰: 이름 아래 둘째 줄("발동 구간 중반")
    { key: 'zone', header: '발동 구간', phone: { under: 'name', label: true } },
    // 폰: 숨김(상세 드로어에서 본다)
    { key: 'grade', header: '등급', phone: 'hide' },
    // 1023px 이하부터 숨김
    { key: 'note', header: '메모', narrow: 'hide' },
    { key: 'pt', header: 'Pt', numeric: true },
  ]}
/>
```
