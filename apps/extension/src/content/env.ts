import { classifyFactor } from '../engine/catalog.ts';
import {
  parseFriendList,
  SECTION_SELECTOR,
  sanitizeSettings,
  type FilterSettings,
} from '../engine/index.ts';
import type { PageEnv } from './App.tsx';

/** chrome.storage.local 키. 조건만 저장하고 목록은 저장·전송하지 않는다(EXT-03). */
export const STORAGE_KEY = 'umaFriendFilter.v1';

const hasSection = (n: Node) =>
  n instanceof Element && (n.matches(SECTION_SELECTOR) || !!n.querySelector(SECTION_SELECTOR));

/** 실제 인벤 페이지용 PageEnv */
export function createPageEnv(doc: Document, host: Element): PageEnv {
  return {
    classify: classifyFactor,
    scan: () => parseFriendList(doc, doc.location.href),
    watch(onChange) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const observer = new MutationObserver((changes) => {
        const relevant = changes.some(
          (c) =>
            c.type === 'childList' &&
            !host.contains(c.target) &&
            [...c.addedNodes, ...c.removedNodes].some(hasSection),
        );
        if (!relevant) return;
        clearTimeout(timer);
        timer = setTimeout(onChange, 150);
      });
      observer.observe(doc.body, { childList: true, subtree: true });
      return () => {
        clearTimeout(timer);
        observer.disconnect();
      };
    },
    reveal: (node) => node.scrollIntoView({ behavior: 'smooth', block: 'center' }),
    toSearch: () =>
      (doc.querySelector('#search-top') ?? doc.querySelector('#option-filter'))?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      }),
    toBottom: () =>
      doc.defaultView?.scrollTo({ top: doc.documentElement.scrollHeight, behavior: 'smooth' }),
    async loadSettings() {
      try {
        const data = await chrome.storage.local.get(STORAGE_KEY);
        return data[STORAGE_KEY];
      } catch {
        return undefined;
      }
    },
    saveSettings(s: FilterSettings) {
      try {
        void chrome.storage.local.set({ [STORAGE_KEY]: sanitizeSettings(s) }).catch(() => {});
      } catch {
        /* 저장소를 못 쓰면 이번 페이지에서만 유지 */
      }
    },
  };
}
