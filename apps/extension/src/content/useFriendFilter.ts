import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  DEFAULT_SETTINGS,
  matchesFriend,
  recentCutoff,
  sanitizeSettings,
  summarizeFriend,
  type ColorCondition,
  type FilterSettings,
  type FriendSummary,
  type ParsedList,
} from '../engine/index.ts';
import type { PageEnv } from './env.ts';

/** 한 번에 보여 주는 결과 수 */
const PAGE = 50;

export interface FoundFriend {
  /** 원문 게시물 */
  node: Element;
  s: FriendSummary;
}

/** 바뀐 항목만 담는다. 청·적인자는 종류와 별 중 바꾼 쪽만 */
export type SettingsPatch = Partial<Omit<FilterSettings, 'blue' | 'red'>> & {
  blue?: Partial<ColorCondition>;
  red?: Partial<ColorCondition>;
};

const applyPatch = (s: FilterSettings, p: SettingsPatch): FilterSettings => ({
  ...s,
  ...p,
  blue: { ...s.blue, ...p.blue },
  red: { ...s.red, ...p.red },
});

/** 목록·조건·결과 상태: 페이지를 읽고, 저장된 조건을 불러오고, 조건에 맞는 친구를 고른다. */
export function useFriendFilter(env: PageEnv) {
  const [settings, setSettings] = useState<FilterSettings>(() => structuredClone(DEFAULT_SETTINGS));
  const [list, setList] = useState<ParsedList>(() => env.scan());
  const [limit, setLimit] = useState(PAGE);
  const [loaded, setLoaded] = useState(false);
  /** 저장된 조건을 불러오기 전에 바꾼 항목(순서대로). 불러온 뒤에는 null */
  const early = useRef<SettingsPatch[] | null>([]);

  useEffect(() => env.watch(() => setList(env.scan())), [env]);

  useEffect(() => {
    let alive = true;
    env
      .loadSettings()
      .catch(() => undefined)
      .then((raw) => {
        const patches = early.current ?? [];
        early.current = null;
        const next = patches.reduce(applyPatch, sanitizeSettings(raw));
        if (patches.length > 0) env.saveSettings(next);
        if (!alive) return;
        setSettings(next);
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [env]);

  const update = (patch: SettingsPatch) => {
    const next = applyPatch(settings, patch);
    setSettings(next);
    setLimit(PAGE);
    // 저장된 값을 아직 모르면 기본값으로 덮어쓰지 않게 모아 두고, 불러온 뒤 합쳐 저장한다
    if (early.current) early.current.push(patch);
    else env.saveSettings(next);
  };

  const cutoff = recentCutoff(env.now?.() ?? new Date());
  const summaries = useMemo<FoundFriend[]>(
    () =>
      list.items.map((it) => ({
        node: it.node,
        s: summarizeFriend(it.record, env.classify, settings.scope),
      })),
    [list, settings.scope, env.classify],
  );
  const found = useMemo(
    () => summaries.filter(({ s }) => matchesFriend(s, settings, settings.recent ? cutoff : '')),
    [summaries, settings, cutoff],
  );

  return {
    settings,
    /** 저장된 조건을 불러왔는지(없거나 실패해도 끝나면 true) */
    loaded,
    update,
    cutoff,
    list,
    rescan: () => setList(env.scan()),
    found,
    limit,
    showMore: () => setLimit(limit + PAGE),
  };
}
