import type { IconName } from '@uma/schema';
import type { SupportType } from '@uma/schema/data';
import { Icon } from './Icon.tsx';

/** 카드 유형. 그룹 카드는 친구와 같은 색을 쓰고 아이콘과 글자로 구분한다 */
export type SlotType = SupportType;

const TYPES: Record<SlotType, { label: string; icon: IconName; color: string }> = {
  speed: { label: '스피드', icon: 'type-speed', color: 'speed' },
  stamina: { label: '스태미나', icon: 'type-stamina', color: 'stamina' },
  power: { label: '파워', icon: 'type-power', color: 'power' },
  guts: { label: '근성', icon: 'type-guts', color: 'guts' },
  wit: { label: '지능', icon: 'type-wit', color: 'wit' },
  friend: { label: '친구', icon: 'type-friend', color: 'friend' },
  group: { label: '그룹', icon: 'type-group', color: 'friend' },
};

export interface TypeMarkProps {
  type: SlotType;
  /** 지름(px). 기본 48 */
  size?: number;
  /** 옆에 유형 이름이 없을 때만 준다(스크린리더용) */
  label?: string;
}

/** 유형 아이콘을 넣은 원(추천 훈련 등). 누르는 것이 아니라서 평평하다 */
export function TypeMark({ type, size = 48, label }: TypeMarkProps) {
  const t = TYPES[type];
  return (
    // 아이콘은 글자 크기를 따라가므로(1.15em) 원의 절반이 되게 맞춘다
    <span
      class={`uma-type-mark uma-type--${t.color}`}
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      <Icon name={t.icon} label={label} />
    </span>
  );
}

export interface TraySlot {
  type: SlotType;
  /** 카드 이름(스크린리더와 title). 없으면 유형 이름만 */
  name?: string;
  /** 카드 그림 주소. 있으면 아이콘 대신 보인다 */
  image?: string;
  /** 유형 이름 대신 칸에 보일 글자(`대여`, `Lv 45` 등 4자 이하) */
  caption?: string;
}

export interface SlotTrayProps {
  /** 받침의 이름(스크린리더): '본육성 덱' */
  label: string;
  /** 카드 칸. null은 빈칸. 보통 6칸 */
  slots: readonly (TraySlot | null)[];
  /** 주면 칸이 누르는 버튼이 된다(빈칸 포함) */
  onSelect?: (index: number) => void;
  /** 고른 칸 */
  selected?: number | null;
}

/** 서포트 카드 6칸을 놓은 받침(홈). 폭이 좁거나 글자가 크면 3칸씩 두 줄이 된다 */
export function SlotTray({ label, slots, onSelect, selected }: SlotTrayProps) {
  return (
    <div class="uma-tray" role="group" aria-label={label}>
      <ol class="uma-tray__slots">
        {slots.map((s, i) => {
          const t = s && TYPES[s.type];
          const cls = `uma-tray__slot${t ? ` uma-type--${t.color}` : ' uma-tray__slot--empty'}`;
          const name = t ? [s.name, t.label, s.caption].filter(Boolean).join(', ') : '빈칸';
          const inner = t ? (
            <>
              {s.image ? (
                <img class="uma-tray__image" src={s.image} alt="" loading="lazy" />
              ) : (
                <Icon name={t.icon} />
              )}
              <span class="uma-tray__caption">{s.caption ?? t.label}</span>
            </>
          ) : (
            <Icon name="plus" />
          );
          return (
            <li key={i}>
              {onSelect ? (
                <button
                  type="button"
                  class={cls}
                  aria-label={`${i + 1}번 ${name}`}
                  aria-pressed={selected === undefined ? undefined : selected === i}
                  title={s?.name}
                  onClick={() => onSelect(i)}
                >
                  {inner}
                </button>
              ) : (
                <span class={cls} role="img" aria-label={name} title={s?.name}>
                  {t && inner}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
