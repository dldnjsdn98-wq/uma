/**
 * 게임 창 캡처(T04, main 전용). 읽기 전용이다: 창 그림만 받고 입력 자동화·메모리 접근은 하지 않는다.
 *
 * 흐름: 렌더러가 창 목록(listSources)에서 하나를 고르면 select(id)로 그 창을 "다음 한 번" 허락해 두고,
 * 렌더러가 getDisplayMedia를 부르면 setDisplayMediaRequestHandler가 그 창을 넘긴다. 허락은 한 번 쓰면 사라진다.
 * 고를 때 얻은 창 객체를 그대로 넘기고 다시 나열하지 않는다(나열이 가끔 비는 환경에서 허락이 사라지던 문제).
 * 고른 창은 이름으로 기억한다(창 id는 실행마다 바뀐다).
 */
import type { CaptureSourceInfo } from '@uma/schema/capture';

/** desktopCapturer.getSources 결과의 필요한 부분 */
export interface DesktopSourceLike {
  id: string;
  name: string;
  thumbnail?: { isEmpty(): boolean; toDataURL(): string };
}

export interface CaptureServiceDeps {
  getSources(): Promise<DesktopSourceLike[]>;
  remembered(): string | undefined;
  remember(name: string | undefined): void;
  /** 허락 유효 시간(ms, 기본 15초) */
  grantTtlMs?: number;
  now?: () => number;
  /** 빈 목록일 때 다시 묻는 횟수(기본 3)와 간격(ms, 기본 150) */
  retries?: number;
  retryDelayMs?: number;
}

export function createCaptureService(d: CaptureServiceDeps) {
  const ttl = d.grantTtlMs ?? 15_000;
  const now = d.now ?? Date.now;
  const retries = d.retries ?? 3;
  const retryDelay = d.retryDelayMs ?? 150;
  /** 허락한 창: 고를 때 얻은 원본 객체를 그대로 넘긴다(다시 나열하지 않음) */
  let grant: { source: DesktopSourceLike; until: number } | null = null;
  /** 마지막으로 보여 준 목록(main이 직접 나열한 것만). select는 여기서 먼저 찾는다 */
  let listed: { at: number; sources: DesktopSourceLike[] } | null = null;
  const kindOf = (id: string): CaptureSourceInfo['kind'] =>
    id.startsWith('screen:') ? 'screen' : 'window';
  /**
   * 창 목록. 일부 환경(X11·가상 화면)에서 getSources가 가끔 빈 목록을 돌려주므로 비어 있으면 몇 번 다시 묻는다.
   */
  const enumerate = async (): Promise<DesktopSourceLike[]> => {
    for (let i = 0; ; i++) {
      const sources = await d.getSources();
      if (sources.length || i >= retries - 1) return sources;
      await new Promise((r) => setTimeout(r, retryDelay));
    }
  };
  return {
    async list(): Promise<CaptureSourceInfo[]> {
      const remembered = d.remembered();
      const sources = await enumerate();
      listed = { at: now(), sources };
      return sources.map((s) => ({
        id: s.id,
        name: s.name,
        kind: kindOf(s.id),
        ...(s.thumbnail && !s.thumbnail.isEmpty() ? { thumbnail: s.thumbnail.toDataURL() } : {}),
        ...(remembered && s.name === remembered ? { remembered: true } : {}),
      }));
    },
    /**
     * main이 나열한 창만 허락한다: 최근 목록(1분 안)에 있으면 그것을, 없으면 다시 나열해 찾는다.
     * 같은 창을 다시 나열하다 가끔 빈 목록이 와도 허락이 흔들리지 않게 한다.
     */
    async select(id: unknown): Promise<boolean> {
      if (typeof id !== 'string') return false;
      const recent = listed && now() - listed.at <= LIST_TTL_MS ? listed.sources : [];
      const s = recent.find((x) => x.id === id) ?? (await enumerate()).find((x) => x.id === id);
      if (!s) return false;
      grant = { source: s, until: now() + ttl };
      if (kindOf(s.id) === 'window') d.remember(s.name);
      return true;
    },
    /** getDisplayMedia 요청에 넘길 창(허락이 없거나 지났으면 null). 한 번 쓰면 사라진다 */
    async take(): Promise<DesktopSourceLike | null> {
      const g = grant;
      grant = null;
      if (!g || g.until < now()) return null;
      return g.source;
    },
    remembered: () => d.remembered() ?? null,
    forget: () => d.remember(undefined),
  };
}

/** select가 믿는 최근 목록의 유효 시간 */
const LIST_TTL_MS = 60_000;
