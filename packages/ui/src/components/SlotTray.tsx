import type { ComponentChildren } from 'preact';
import { Badge } from './Badge.tsx';
import { Icon } from './Icon.tsx';

export interface TraySlot {
  /** 카드 이름. `row`에서는 보이지 않고 스크린리더와 title로만 쓴다 */
  name: string;
  /** 카드 그림 주소(3:4). `grid`는 112 단계, `row`는 48 단계 썸네일이면 또렷하다. 없으면 회색 자리 */
  image?: string;
  /** 이름 아래 한 줄(`스킬 11개`). `grid`에서만 보인다 */
  note?: string;
  /** 그림 위 배지(`대여`). `row`에서는 그림을 가려 보이지 않고 이름으로만 읽힌다 */
  badge?: string;
}

export interface SlotTrayProps {
  /** 스크린리더용 이름: '추천 덱' */
  label: string;
  /** 카드 칸. null은 빈칸. 보통 6칸 */
  slots: readonly (TraySlot | null)[];
  /**
   * - `'grid'`(기본): 3칸씩 두 줄, 그림 96×128에 이름과 설명. 넓으면 여섯 칸이 한 줄
   * - `'row'`: 한 줄에 여섯 칸, 그림 42×56만(버블 창)
   */
  layout?: 'grid' | 'row';
  /** 주면 칸이 누르는 버튼이 된다(빈칸 포함) */
  onSelect?: (index: number) => void;
}

function Picture({ slot, add, badge }: { slot: TraySlot | null; add: boolean; badge: boolean }) {
  return (
    <span class="uma-tray__picture">
      {slot?.image ? (
        // 카드 그림에는 테두리와 둥근 모서리가 있다. 자르거나 깎지 않고 전체를 보여 준다(docs/05 5.3)
        <img class="uma-tray__image" src={slot.image} alt="" loading="lazy" />
      ) : (
        <span class="uma-tray__blank">
          <Icon name={slot || !add ? 'image' : 'plus'} />
        </span>
      )}
      {slot?.badge && badge && (
        <span class="uma-tray__badge">
          <Badge tone="accent">{slot.badge}</Badge>
        </span>
      )}
    </span>
  );
}

/** 서포트 카드 6칸. 덱을 보여 주거나(`onSelect` 없음) 칸을 골라 바꾼다 */
export function SlotTray({ label, slots, layout = 'grid', onSelect }: SlotTrayProps) {
  const grid = layout === 'grid';
  return (
    <div class="uma-tray-box">
      <ol class={`uma-tray uma-tray--${layout}`} aria-label={label}>
        {slots.map((slot, i) => {
          const name = slot
            ? [slot.name, slot.badge, slot.note].filter(Boolean).join(', ')
            : '빈칸';
          let text: ComponentChildren = null;
          if (grid)
            text = (
              <>
                <span class="uma-tray__name">{slot ? slot.name : '빈칸'}</span>{' '}
                {slot?.note && <span class="uma-tray__note">{slot.note}</span>}
              </>
            );
          const inner = (
            <>
              <Picture slot={slot} add={!!onSelect} badge={grid} /> {text}
            </>
          );
          return (
            <li key={i}>
              {onSelect ? (
                <button
                  type="button"
                  class="uma-tray__slot"
                  aria-label={`${i + 1}번 ${name}`}
                  title={grid ? undefined : slot?.name}
                  onClick={() => onSelect(i)}
                >
                  {inner}
                </button>
              ) : grid ? (
                <span class="uma-tray__slot">{inner}</span>
              ) : (
                <span class="uma-tray__slot" role="img" aria-label={name} title={slot?.name}>
                  {inner}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
