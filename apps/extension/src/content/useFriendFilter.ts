import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  DEFAULT_SETTINGS,
  matchesFriend,
  recentCutoff,
  sanitizeSettings,
  summarizeFriend,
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

/** 목록·조건·결과 상태: 페이지를 읽고, 저장된 조건을 불러오고, 조건에 맞는 친구를 고른다. */
export function useFriendFilter(env: PageEnv) {
  const [settings, setSettings] = useState<FilterSettings>(() => structuredClone(DEFAULT_SETTINGS));
  const [list, setList] = useState<ParsedList>(() => env.scan());
  const [limit, setLimit] = useState(PAGE);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => env.watch(() => setList(env.scan())), [env]);

  useEffect(() => {
    let alive = true;
    env
      .loadSettings()
      .then((raw) => {
        if (alive && raw !== undefined) setSettings(sanitizeSettings(raw));
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [env]);

  const update = (patch: Partial<FilterSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    setLimit(PAGE);
    env.saveSettings(next);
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
