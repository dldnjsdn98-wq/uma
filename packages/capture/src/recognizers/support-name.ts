/**
 * 서포트 상세 화면 카드명 교차 확인(CAP-04, 순수 함수).
 *
 * 상세 화면 위쪽의 칭호("[일본 최고의 무대를]")와 캐릭터 이름("스페셜 위크")을 OCR로 읽어 SSR 도감과 맞춰 본다.
 * - 캐릭터 이름이 맞는 카드가 하나뿐이면 그 카드다.
 * - 같은 캐릭터의 다른 의상(SSR이 여러 장)은 칭호로 가린다. 칭호를 못 읽거나 비슷하면 정하지 않는다.
 * - 이름을 못 읽었으면 칭호만으로 정할 수 있다(칭호는 거의 겹치지 않는다).
 * 결과는 그림 대조(ORB) 후보와 합친다(`crossCheck`): 글자가 확실하면 글자를 따르고, 캐릭터만 알면 그 캐릭터의 ORB 후보로 좁힌다.
 */
import { editDistance } from './factor.ts';

export interface SupportName {
  id: string;
  /** 캐릭터 이름(한국어) */
  name: string;
  /** 칭호(대괄호 포함 가능). 한국어 칭호가 없으면 null */
  title: string | null;
}

/** 비교용 키: 공백·괄호·문장부호를 지우고 소문자 */
export function nameKey(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^0-9a-z가-힣ぁ-んァ-ヶ一-龯]/g, '');
}

/** 0~1 비슷함(1 - 편집 거리/긴 쪽 길이) */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  return 1 - editDistance(a, b) / Math.max(a.length, b.length);
}

/** 캐릭터 이름으로 인정하는 비슷함 */
export const NAME_MIN = 0.7;
/** 칭호로 인정하는 비슷함, 그리고 2위와의 차이 */
export const TITLE_MIN = 0.6;
export const TITLE_MARGIN = 0.15;

export interface NameMatch {
  /** 정한 카드(없으면 null) */
  id: string | null;
  /** 읽은 이름이 가리키는 캐릭터의 카드들(칭호로 못 가렸을 때 후보로 좁히는 데 쓴다). 이름을 못 읽었으면 빈 배열 */
  character: string[];
  /** 0~1: 정한 근거의 비슷함(이름·칭호 중 낮은 쪽, 칭호만이면 칭호) */
  score: number;
}

export interface SupportNameIndex {
  match(title: string | null, name: string | null): NameMatch;
}

/** 칭호 비교: 일본어 칭호(한국 미출시)는 키가 한국어가 아니라 거의 맞지 않는다 */
function bestTitles(
  key: string,
  entries: readonly { id: string; title: string }[],
): { id: string; s: number }[] {
  return entries
    .map((e) => ({ id: e.id, s: similarity(key, e.title) }))
    .sort((a, b) => b.s - a.s);
}

export function createSupportNameIndex(list: readonly SupportName[]): SupportNameIndex {
  const entries = list.map((e) => ({
    id: e.id,
    name: nameKey(e.name),
    title: nameKey(e.title),
  }));
  const byName = new Map<string, typeof entries>();
  for (const e of entries) {
    if (!e.name) continue;
    const g = byName.get(e.name) ?? [];
    g.push(e);
    byName.set(e.name, g);
  }
  const names = [...byName.keys()];
  const titled = entries.filter((e) => e.title);

  const byTitle = (key: string, pool: readonly { id: string; title: string }[]) => {
    const ranked = bestTitles(
      key,
      pool.filter((e) => e.title),
    );
    const [a, b] = ranked;
    if (!a || a.s < TITLE_MIN) return null;
    if (b && a.s - b.s < TITLE_MARGIN) return null;
    return a;
  };

  return {
    match(title, name) {
      const tk = title ? nameKey(title) : '';
      const nk = name ? nameKey(name) : '';
      let character: string[] = [];
      let nameScore = 0;
      if (nk) {
        let best = '';
        let bs = 0;
        for (const n of names) {
          const s = similarity(nk, n);
          if (s > bs) {
            bs = s;
            best = n;
          }
        }
        if (bs >= NAME_MIN) {
          character = byName.get(best)!.map((e) => e.id);
          nameScore = bs;
        }
      }
      if (character.length) {
        const pool = entries.filter((e) => character.includes(e.id));
        if (pool.length === 1) {
          // 칭호를 읽었는데 전혀 다른 카드의 칭호라면(이름 오독) 정하지 않는다
          if (tk) {
            const other = byTitle(tk, titled);
            if (other && other.id !== pool[0]!.id && other.s >= 0.8)
              return { id: null, character: [], score: 0 };
          }
          return { id: pool[0]!.id, character, score: nameScore };
        }
        if (tk) {
          const t = byTitle(tk, pool);
          if (t) return { id: t.id, character, score: Math.min(nameScore, t.s) };
        }
        return { id: null, character, score: 0 };
      }
      // 이름 없이 칭호만: 더 엄격하게
      if (tk.length >= 4) {
        const t = byTitle(tk, titled);
        if (t && t.s >= 0.75) return { id: t.id, character: [], score: t.s };
      }
      return { id: null, character: [], score: 0 };
    },
  };
}

export interface OrbHit {
  id: string;
  count: number;
}

export interface CrossCheck {
  /** 정한 카드 */
  id: string;
  /**
   * 근거: both = 그림 대조 1위와 글자가 같다, text = 글자를 따라 바로잡았다(또는 그림 대조 없음),
   * narrowed = 글자로 캐릭터를 알아 그 캐릭터의 그림 대조 후보로 좁혔다, orb = 글자로 확인하지 못했다
   */
  source: 'both' | 'text' | 'narrowed' | 'orb';
}

/**
 * 그림 대조 후보(inlier 순)와 글자 판독을 합친다. 둘 다 없으면 null.
 * - 글자가 카드를 정했으면 그 카드(그림 1위와 같으면 both).
 * - 글자가 캐릭터만 알면: 그림 1위가 그 캐릭터면 orb(그대로), 아니면 그 캐릭터의 그림 후보 중 1위(narrowed).
 */
export function crossCheck(orb: readonly OrbHit[], text: NameMatch | null): CrossCheck | null {
  const top = orb[0]?.id ?? null;
  if (text?.id) return { id: text.id, source: text.id === top ? 'both' : 'text' };
  if (text?.character.length && top && !text.character.includes(top)) {
    const alt = orb.find((h) => text.character.includes(h.id));
    if (alt) return { id: alt.id, source: 'narrowed' };
  }
  return top ? { id: top, source: 'orb' } : null;
}
