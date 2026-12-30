import { ICON_NAMES } from '@uma/schema';
import { Icon, Stat } from '@uma/ui';
import { Section } from './Section.tsx';

/** 의미 토큰 이름(코드에서 쓰는 이름) + 쓰임 */
const COLORS: [string, string, string][] = [
  ['bg', '바탕', '--uma-bg'],
  ['surface', '면', '--uma-surface'],
  ['text', '글자', '--uma-text'],
  ['line', '선', '--uma-line'],
  ['text-muted', '보조 글자', '--uma-text-muted'],
  ['accent', '강조', '--uma-accent'],
];
const FACTORS: [string, string][] = [
  ['청 스탯', '--uma-factor-stat'],
  ['적 적성', '--uma-factor-aptitude'],
  ['녹 고유', '--uma-factor-unique'],
  ['흰 스킬', '--uma-factor-skill'],
];
const STATUS: [string, string][] = [
  ['통과', '--uma-ok'],
  ['주의', '--uma-warn'],
  ['미달', '--uma-danger'],
];
/** 역할로 고르는 글자 크기. 값은 테마마다 다르다 */
const TYPE: [string, string, number][] = [
  ['title', '--uma-text-title', 800],
  ['title-glass', '--uma-text-title-glass', 800],
  ['lg', '--uma-text-lg', 600],
  ['heading', '--uma-text-heading', 600],
  ['body', '--uma-text-body', 400],
  ['sm', '--uma-text-sm', 400],
  ['xs', '--uma-text-xs', 400],
];

function Swatch({ name, sub, v }: { name: string; sub?: string; v: string }) {
  return (
    <div class="g-swatch">
      <span class="g-swatch__chip" style={{ background: `var(${v})` }} />
      <span class="g-swatch__name">{name}</span>
      {sub && <span class="g-swatch__sub">{sub}</span>}
    </div>
  );
}

/** 색 토큰 */
export function ColorSection() {
  return (
    <Section id="color" title="색">
      <div class="g-swatches">
        {COLORS.map(([n, s, v]) => (
          <Swatch key={v} name={n} sub={s} v={v} />
        ))}
      </div>
      <div class="g-swatches g-swatches--small">
        {FACTORS.map(([n, v]) => (
          <Swatch key={v} name={n} v={v} />
        ))}
        {STATUS.map(([n, v]) => (
          <Swatch key={v} name={n} v={v} />
        ))}
      </div>
    </Section>
  );
}

/** 글자 크기 */
export function TypeSection() {
  return (
    <Section id="type" title="글자">
      <div class="g-type">
        {TYPE.map(([size, v, w]) => (
          <div key={size} class="g-type__row">
            <span class="g-type__meta uma-num">{size}</span>
            <span
              style={{
                fontSize: `var(${v})`,
                fontWeight: w,
                letterSpacing: w === 800 ? '-0.02em' : undefined,
              }}
            >
              {w === 800 ? '12월 챔피언스 미팅' : '선행으로 코너를 돌아 직선에서 앞선다'}
            </span>
          </div>
        ))}
        <div class="g-type__row">
          <span class="g-type__meta">숫자</span>
          <Stat label="남는 Pt" value="1,240" unit="Pt" accent />
        </div>
      </div>
    </Section>
  );
}

/** 아이콘 이름표 */
export function IconSection() {
  return (
    <Section id="icons" title="아이콘 (Lucide)">
      <div class="g-icons">
        {ICON_NAMES.map((n) => (
          <span key={n} class="g-icon" title={n}>
            <Icon name={n} />
            <code>{n}</code>
          </span>
        ))}
      </div>
    </Section>
  );
}
