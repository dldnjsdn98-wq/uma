import { assetUrl } from '@uma/assets';
import { ASSET_BASE } from '@uma/runtime';
import { Chip, CourseRail, ImageCard, PedigreeLines } from '@uma/ui';
import { Section } from './Section.tsx';

/** 코스 레일(대표 요소): 코스·육성·일정 */
export function RailSection() {
  return (
    <Section id="rail" title="코스 레일">
      <div class="g-stack">
        <div>
          <div class="g-caption">목표 코스 분석, 한신 잔디 2200m</div>
          <CourseRail
            label="한신 잔디 2200m, 종반 1467m부터, 코너 회복 발동 구간 1000~1300m"
            length={2200}
            format={(v) => `${v}m`}
            segments={[
              { from: 0, to: 420, kind: 'straight', label: '직선' },
              { from: 420, to: 800, kind: 'corner', label: '1~2코너' },
              { from: 800, to: 1100, kind: 'straight', label: '직선' },
              { from: 1100, to: 1700, kind: 'corner', label: '3~4코너' },
              { from: 1700, to: 2200, kind: 'straight', label: '최종 직선' },
            ]}
            slopes={[
              { from: 1250, to: 1450, kind: 'downhill' },
              { from: 1950, to: 2100, kind: 'uphill' },
            ]}
            ranges={[
              { from: 1100, to: 1400, label: '코너 회복' },
              { from: 1850, to: 2050, label: '직선 가속' },
            ]}
            markers={[{ at: 1467, label: '종반', tone: 'accent' }]}
          />
        </div>
        <div>
          <div class="g-caption">육성 진행, 72턴</div>
          <CourseRail
            label="육성 진행, 지금 41턴, 목표 레이스 60턴"
            length={72}
            step={6}
            format={(v) => `${v}`}
            segments={[
              { from: 0, to: 24, label: '주니어' },
              { from: 24, to: 48, label: '클래식' },
              { from: 48, to: 72, label: '시니어' },
            ]}
            markers={[
              { at: 36, label: '일본 더비' },
              { at: 60, label: '목표: 아리마 기념', tone: 'accent' },
            ]}
            current={41}
          />
        </div>
        <div>
          <div class="g-caption">미래시 타임라인, 주 단위</div>
          <CourseRail
            label="미래시 타임라인, 3주차부터 5주차까지 쥬얼 부족"
            length={12}
            step={1}
            format={(v) => `${v + 1}주`}
            ranges={[{ from: 3, to: 5, label: '쥬얼 부족', tone: 'danger' }]}
            markers={[
              { at: 2, label: '픽업 A' },
              { at: 2.3, label: '픽업 겹침' },
              { at: 2.6, label: '픽업 겹침 2' },
              { at: 7, label: '픽업 B', tone: 'accent' },
            ]}
          />
        </div>
      </div>
    </Section>
  );
}

/** 혈통서 괄호선(대표 요소) */
export function PedigreeSection() {
  return (
    <Section id="pedigree" title="혈통서 괄호선">
      <PedigreeLines
        label="가계도: 주인공, 부모 2, 조부모 4"
        draw
        root={{
          id: 'me',
          content: <ImageCard alt="주인공" title="주인공" size={48} />,
          parents: [
            {
              id: 'p1',
              content: '스페셜 위크',
              parents: [
                { id: 'g1', content: '사일런스 스즈카' },
                { id: 'g2', content: '엘 콘도르 파사' },
              ],
            },
            {
              id: 'p2',
              content: '토카이 테이오',
              parents: [
                { id: 'g3', content: '메지로 맥퀸' },
                { id: 'g4', content: '골드 쉽' },
              ],
            },
          ],
        }}
      />
      <div class="g-caption">덱에서 카드가 주는 목표 스킬</div>
      <PedigreeLines
        label="서포트 카드에서 얻는 목표 스킬 3개"
        gap={20}
        root={{
          id: 'card',
          content: <ImageCard alt="서포트" size={48} ratio={0.75} limitBreak={4} />,
          parents: [
            { id: 'a', content: <Chip factor="white">코너 회복</Chip> },
            { id: 'b', content: <Chip factor="white">직선 가속</Chip> },
            { id: 'c', content: <Chip factor="white">선두의 경치</Chip> },
          ],
        }}
      />
    </Section>
  );
}

/** 이미지 카드: 보유·돌파·크기 */
export function CardSection() {
  return (
    <Section id="cards" title="이미지 카드">
      <div class="g-cards">
        <ImageCard
          alt="스페셜 위크 [스페셜 드리머]"
          src={assetUrl('cards', '100101', 72, ASSET_BASE)}
          title="스페셜 위크"
          subtitle="스페셜 드리머"
          size={72}
        />
        <ImageCard
          alt="사일런스 스즈카 [사일런트 이노센스]"
          src={assetUrl('cards', '100201', 72, ASSET_BASE)}
          title="사일런스 스즈카"
          subtitle="미보유"
          size={72}
          owned={false}
        />
        <ImageCard
          alt="스페셜 위크 [일본 최고의 무대를]"
          src={assetUrl('supports', '30001', 72, ASSET_BASE)}
          title="스페셜 위크"
          subtitle="SSR 스피드"
          size={72}
          ratio={0.75}
          limitBreak={4}
          selected
        />
        <ImageCard
          alt="토카이 테이오 [꿈은 내걸으라고 있는 거야!]"
          src={assetUrl('supports', '30003', 72, ASSET_BASE)}
          title="토카이 테이오"
          subtitle="돌파 미입력"
          size={72}
          ratio={0.75}
          limitBreak={null}
        />
      </div>
      <div class="g-cards g-cards--sizes">
        {([32, 48, 72, 112] as const).map((sz) => (
          <ImageCard
            key={sz}
            alt={`${sz}px`}
            src={assetUrl('supports', '30002', sz, ASSET_BASE)}
            title={`${sz}`}
            size={sz}
            ratio={0.75}
            limitBreak={sz >= 48 ? 2 : undefined}
          />
        ))}
      </div>
    </Section>
  );
}
