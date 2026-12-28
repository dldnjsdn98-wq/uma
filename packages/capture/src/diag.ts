/**
 * 개발용 인식 진단(설정 '인식 진단', T19·T04): 마지막 프레임의 화면 판정·프로필·크기·후보 탐침을 한 줄로.
 * 가져오기(T04)와 육성 도우미(T15)가 같이 쓴다. 프레임 자체는 남기지 않고 숫자·이름만 다룬다.
 */
import type { FrameInfo, ScreenCandidate } from '@uma/vision';
import type { AndroidGameArea } from './android.ts';

export interface FrameDiag {
  kind: string;
  profileId: string | null;
  width: number;
  height: number;
  area: { width: number; height: number };
  /** 판정 진단(진단을 켰을 때만): 화면 후보별 탐침 결과 */
  candidates?: ScreenCandidate[];
}

export const toFrameDiag = (i: FrameInfo): FrameDiag => ({
  kind: i.kind,
  profileId: i.profileId,
  width: i.width,
  height: i.height,
  area: { width: Math.round(i.area.width), height: Math.round(i.area.height) },
  ...(i.candidates ? { candidates: i.candidates } : {}),
});

const colorText = (c: readonly number[] | null) => (c ? `(${c.join(',')})` : '(질감)');

/**
 * 화면 후보 진단: "후보 owned-cards(기준) 1/3 #2 (40,40,50)≠(52,60,71) …" 맞은 비율이 높은 후보 둘까지.
 * 안 맞은 탐침마다 기대 색 ≠ 실제 평균색(탐침 자리). '(가림)'은 우리 패널·버블이 덮어 판정에서 뺀 탐침이다. 보정 때 프로필의 탐침 색·위치를 고치는 근거로 쓴다.
 */
export function candidatesText(cs: readonly ScreenCandidate[], limit = 2): string {
  return cs
    .slice(0, limit)
    .map((c) => {
      const misses = c.misses
        .slice(0, 3)
        .map(
          (m) => `#${m.index} ${colorText(m.want)}≠${colorText(m.got)}${m.hidden ? '(가림)' : ''}`,
        )
        .join(' ');
      return `${c.kind}(${c.origin === 'override' ? '예외' : '기준'}) ${c.hits}/${c.total}${misses ? ` ${misses}` : ''}`;
    })
    .join(' / ');
}

const ratio = (w: number, h: number) => (h ? (w / h).toFixed(4) : '—');

/**
 * 진단 한 줄. game을 주면(안드로이드: 네이티브가 자른 게임 영역) 원본 프레임 크기와 그 안 게임 영역·비율을 앞에 붙인다.
 * 프로필은 파이프라인이 받은 프레임(= 게임 영역)의 비율로 고른다.
 */
export function diagText(
  d: FrameDiag,
  game?: AndroidGameArea | null,
  /** 이 화면 종류들은 순위가 낮아도 가장 잘 맞은 것 하나씩 더 보인다(육성 도우미: training-*) */
  focus?: (kind: string) => boolean,
): string {
  const profile = d.profileId ?? `프로필 없음(비율 ${ratio(d.area.width, d.area.height)})`;
  const head = game
    ? `원본 ${game.fullWidth}×${game.fullHeight} → 게임 ${game.x},${game.y} ${game.width}×${game.height}(${ratio(game.width, game.height)})${game.note ? ` [${game.note}]` : ''}${game.held ? ` · 알림 보류 ${game.held}` : ''}${game.seq ? ` · 네이티브 #${game.seq} 받음 ${game.received ?? 0}` : ''}${game.occluded ? ` · 오버레이 가림 ${game.occluded}` : ''} · `
    : '';
  const cands = d.candidates?.length ? ` · 후보 ${candidatesText(d.candidates)}` : '';
  const extra = focus && d.candidates ? focusCandidates(d.candidates, focus) : [];
  const more = extra.length ? ` · 육성 후보 ${candidatesText(extra, extra.length)}` : '';
  return `${head}${d.kind} · ${profile} · ${d.width}×${d.height} · 영역 ${d.area.width}×${d.area.height}${cands}${more}`;
}

/**
 * 진단 로그 한 줄(logcat·콘솔용, 숫자와 id만): 화면 종류·프로필·프레임 크기·게임 영역과 출처·처리 ms·알림 보류.
 * 예: "UmaCapture frame id=12 kind=support-list profile=… size=720x1680 area=0,67,720x1613 from=candidate ms=412 held=0"
 */
export function frameLogLine(i: FrameInfo, ms: number, game?: AndroidGameArea | null): string {
  const a = i.area;
  const area = `${Math.round(a.x)},${Math.round(a.y)},${Math.round(a.width)}x${Math.round(a.height)}`;
  const native = game
    ? ` native=${game.x},${game.y},${game.width}x${game.height}/${game.fullWidth}x${game.fullHeight} held=${game.held ?? 0}`
    : '';
  return `UmaCapture frame id=${i.id} kind=${i.kind} profile=${i.profileId ?? '-'} size=${i.width}x${i.height} area=${area} from=${i.areaFrom ?? '-'} ms=${Math.round(ms)}${native}`;
}

/** 화면 종류마다 가장 잘 맞은 후보 하나(이미 앞 둘에 든 것은 뺀다). 후보 목록은 맞은 비율 순 */
export function focusCandidates(
  cs: readonly ScreenCandidate[],
  focus: (kind: string) => boolean,
  shown = 2,
): ScreenCandidate[] {
  const seen = new Set(cs.slice(0, shown).map((c) => c.kind));
  const out: ScreenCandidate[] = [];
  for (const c of cs.slice(shown))
    if (focus(c.kind) && !seen.has(c.kind)) {
      seen.add(c.kind);
      out.push(c);
    }
  return out;
}

/**
 * 진단 로그 한 줄(후보, 숫자·색만): "UmaCapture cands id=12 training-start(기준) 1/3 #2 (60,170,170)≠(…) / …".
 * kind가 other일 때 탐침 색을 보정하는 근거(실기기 시작·스킬 화면)
 */
export function candidatesLogLine(i: FrameInfo, cs: readonly ScreenCandidate[]): string {
  return `UmaCapture cands id=${i.id} kind=${i.kind} ${candidatesText(cs, cs.length)}`;
}
