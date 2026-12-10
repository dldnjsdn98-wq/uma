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
- **카드는 이미지에만**(`ImageCard`) 쓴다. 나머지 목록은 `Table`이나 레일선 행으로 만든다.
- **강조색은 황동 하나**다. 별, 현재 목표, 선택 상태, 핵심 숫자에만 쓴다. 인자 색(청·적·녹·흰)은 정보를 나타낼 때만 쓴다.
- 상태(통과·주의·미달)는 색만으로 구분하지 않는다. `Badge`에 아이콘을 함께 붙인다.

## 토큰 (`src/styles/tokens.css`)

![색](docs/color-light.png)

| 분류       | 변수                                                                         | 값(밝게 / 어둡게)                                                |
| ---------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 바탕 Paper | `--uma-paper`                                                                | `#F5F6F3` / `#111814`                                            |
| 면 Surface | `--uma-surface`, `--uma-surface-2`(호버·움푹)                                | `#FFFFFF` / `#18211C`                                            |
| 잉크 Ink   | `--uma-ink`(본문·주요 버튼), `--uma-on-ink`                                  | `#1B2420` / `#E4E9E5`                                            |
| 레일 Rail  | `--uma-rail`, `--uma-rail-strong`                                            | `#D8DDD7` / `#2A3530`                                            |
| 흐림 Muted | `--uma-muted`, `--uma-subtle`                                                | `#66716B` / `#94A09A`                                            |
| 황동 Brass | `--uma-brass`, `--uma-brass-strong`, `--uma-brass-soft`                      | `#A9761C` / `#D3A24A`                                            |
| 인자 색    | `--uma-factor-blue` / `-red` / `-green` / `-white`                           | 청 `#3D6FD6`, 적 `#D04A3E`, 녹 `#2C9561`, 흰                     |
| 상태       | `--uma-ok`, `--uma-warn`, `--uma-danger` (+`-soft`)                          | 인자 색과 겹치지 않는 청록·주황·자홍                             |
| 간격       | `--uma-space-1·2·3·4·6·8·12`                                                 | 4·8·12·16·24·32·48                                               |
| 모서리     | `--uma-radius-sm·md·lg`                                                      | 칩·입력 4 / 이미지 카드 8 / 드로어·팝오버 12                     |
| 글꼴       | `--uma-font`                                                                 | SUIT Variable → Pretendard → 시스템(번들은 T01 라이선스 확인 뒤) |
| 글자 크기  | `--uma-text-xs·sm·md·lg·xl·2xl·3xl`                                          | 12·14·16·19·23·28·40                                             |
| 굵기       | `--uma-weight-regular·strong·heavy`                                          | 400·600·800(제목·핵심 숫자, 자간 −0.02em)                        |
| 밀도       | `[data-density="compact"]` → `--uma-control-h` `--uma-row-h` `--uma-row-pad` | 기본 36·48·12 / 조밀 30·36·6                                     |
| 그림자     | `--uma-shadow-float`                                                         | 떠 있는 요소에만                                                 |
| 움직임     | `--uma-duration-fast`(150) `--uma-duration`(200)                             | "동작 줄이기" 설정을 따른다                                      |

코드에서 변수 이름이 필요하면 `import { color, space, radius, text, THUMB_SIZES } from '@uma/ui'`를 쓴다. 테마는 `applyTheme()`나 `ThemeProvider`로 바꾸고, 영역 하나만 조밀하게 하려면 `<ThemeProvider density="compact">`로 감싼다. 이 값은 `useDensity()`로 읽는다.

![글자](docs/type-light.png)

## 컴포넌트

| 컴포넌트                                                        | 요점                                                                                                       |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `Button`, `IconButton`                                          | 기본(잉크)·보조·고스트·위험. `icon`, `loading`, `size="sm"`. IconButton은 `label` 필수                     |
| `Input`, `SearchInput`, `Select`, `Checkbox`, `Switch`, `Field` | 값은 `value`/`onChange(value)`로 주고받는다. `Field`는 라벨 + ⓘ + 오류 한 줄, `SearchInput`은 ESC로 지운다 |
| `Segmented`, `Tabs`                                             | 몇 개 중 하나 고르기 / 탭(선택 표시는 황동 밑줄). 방향키로 옮긴다                                          |
| `Chip`, `ChipGroup`                                             | 필터·선택(`selected`, `count`) 또는 표시용(`factor="blue"`는 인자 색 띠)                                   |
| `Badge`, `Kbd`                                                  | `예상`·`확인 필요`·`종료`(neutral·brass·ok·warn·danger + `icon`) / 단축키 표시                             |
| `Tooltip`, `HelpIcon`                                           | 한 줄 설명 / ⓘ(마우스·포커스·탭으로 열고 ESC로 닫음)                                                       |
| `Popover`                                                       | 버튼 아래 작은 패널(보기 설정, 메뉴는 `.uma-menu-item`)                                                    |
| `Dialog`                                                        | 확인·선택기 전용. 포커스를 가두고 ESC로 닫으며, 중첩되면 맨 위 것만 닫힌다. 폰에서는 시트로 뜬다           |
| `Drawer`                                                        | 상세 패널(비모달). 오른쪽에 뜨고 폰에서는 아래 시트가 된다. ESC로 닫으면 포커스가 돌아간다                 |
| `CommandPalette`, `filterCommands`                              | Ctrl/⌘+K(셸이 연결). 소스(`CommandSource`)마다 결과를 받아 group으로 묶는다                                |
| `toast`                                                         | 큐 방식이고 토스트마다 타이머가 따로 돈다. 문구는 "12종 반영됨"처럼 한 줄                                  |
| `PageHeader`, `Panel`                                           | 화면 머리 / 1px 레일 테두리 면                                                                             |
| `Table`                                                         | 레일선 행, 정렬, `selectedKey`, `onRowClick`(Enter 포함). 행 높이는 밀도를 따른다                          |
| `Picker`                                                        | 검색 선택기(공백·초성·별칭, ↑↓·Enter·Esc)                                                                  |
| `ImageCard`, `LimitBreakMarks`                                  | 크기 32/48/72/112와 비율을 고정한다. 미보유는 채도를 낮추고 투명도 60%. 돌파는 마름모 4개(미입력은 점선)   |
| `Stat`, `StatRow`                                               | 핵심 숫자 800 굵기에 작은 단위. `accent`(황동)는 화면에 하나만                                             |
| `Skeleton`, `ProgressBar`, `EmptyState`                         | 불러오기 자리 / 진행률 / 한 줄 + 동작 버튼                                                                 |
| `Collapsible`                                                   | 고급 설정(기본 닫힘)                                                                                       |
| `Chart`                                                         | 가벼운 선·막대 그래프. `label`(요약) 필수, `baseline` 점선                                                 |
| **`CourseRail`**                                                | 대표 요소. 레일과 거리 눈금 띠로, 코스 분석·육성 진행·미래시 타임라인에 공용으로 쓴다                      |
| **`PedigreeLines`**                                             | 대표 요소. 혈통서 괄호선으로 가계도, 덱의 "카드 → 스킬"을 잇는다. `draw`를 켜면 선이 한 번 그려진다        |
| `Icon`                                                          | Lucide 선 아이콘 1.5px. 이름은 `@uma/schema`의 `IconName`                                                  |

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

// 코스 레일: 거리·시간이 있는 정보
<CourseRail label="한신 2200m" length={2200} format={(v) => `${v}m`}
  segments={[{ from: 1100, to: 1700, kind: 'corner', label: '코너 3·4' }]}
  ranges={[{ from: 1850, to: 2050, label: '직선 가속' }]}
  markers={[{ at: 1467, label: '종반', tone: 'brass' }]} />

// 혈통서 괄호선: 자동 설계 결과가 나올 때 한 번 그린다
<PedigreeLines label="추천 가계도" draw root={{ id: 'me', content: '주인공', parents: [...] }} />

// 알림: 한 줄, 같은 동작은 같은 이름([반영] → "반영됨")
toast.success('12종 반영됨');
toast.error('이 파일은 읽을 수 없어요. 인자 공방 ZIP 백업을 선택하세요');
```

## 새 컴포넌트를 더할 때

1. 토큰만 쓰고 클래스는 `uma-` 접두어를 붙인다(`src/styles/components.css`).
2. 키보드·스크린리더(role·aria)를 넣고 jsdom 테스트(`*.test.tsx`, 맨 위에 `// @vitest-environment jsdom`)를 붙인다.
3. 떠 있는 층이면 `layers.ts`의 `pushLayer`로 ESC 순서를 맞춘다.
4. `packages/features/ui-gallery`에 예시를 추가하고 캡처를 다시 찍는다. `docs/06-모듈-API.md`의 ui 목록도 갱신한다.
