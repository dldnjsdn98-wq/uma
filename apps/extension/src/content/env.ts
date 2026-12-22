import { classifyFactor } from '../engine/catalog.ts';
import {
  parseFriendList,
  SECTION_SELECTOR,
  sanitizeSettings,
  type FactorClassifier,
  type FilterSettings,
  type ParsedList,
} from '../engine/index.ts';

/** 페이지·저장소와 닿는 부분(테스트에서 바꿔 끼운다) */
export interface PageEnv {
  /** 지금 페이지의 친구 목록을 읽는다 */
  scan(): ParsedList;
  /** 목록이 바뀌면 부른다. 해제 함수를 돌려준다 */
  watch(onChange: () => void): () => void;
  /** 원문 게시물로 스크롤 */
  reveal(node: Element): void;
  /** 인벤 기본 검색으로 스크롤 */
  toSearch(): void;
  /** 페이지 맨 아래로(인벤 무한 스크롤) */
  toBottom(): void;
  loadSettings(): Promise<unknown>;
  saveSettings(s: FilterSettings): void;
  classify: FactorClassifier;
  now?: () => Date;
}

/** chrome.storage.local 키. 조건만 저장하고 목록은 저장·전송하지 않는다(EXT-03). */
const STORAGE_KEY = 'umaFriendFilter.v1';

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
