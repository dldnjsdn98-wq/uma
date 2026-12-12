/**
 * 데이터 로더: 지연 로딩 · 캐시 · 스키마 검증.
 * 기능 패키지는 직접 fetch하지 않고 이 클라이언트만 쓴다(T01 계약).
 *
 *   const data = createDataClient({ fetchJson: fetchFromBaseUrl('/data/') });
 *   const cards = await data.load('cards');
 *   const catalog = await data.catalog();
 */
import type { z } from 'zod';
import type {
  CourseFile,
  GuideFile,
  MarginsFile,
  TrainingEventsCommonFile,
  TrainingEventsFile,
} from '@uma/schema/data';
import {
  DATA_FILES,
  type DataFileKey,
  type DataFileValue,
  coursePath,
  guidePath,
  marginsPath,
  schemaForPath,
  trainingEventsPath,
  TRAINING_EVENTS_COMMON_PATH,
} from './files';
import { buildCatalogView, type CatalogView } from './catalog-view';
import { getKrJpUserAnchors } from './user-anchors';

/** 상대 경로(예: 'cards.json')를 받아 JSON을 돌려준다. 웹은 fetch, 데스크톱·테스트는 파일 읽기 등으로 주입. */
export type JsonFetcher = (path: string) => Promise<unknown>;

export interface DataClientOptions {
  fetchJson: JsonFetcher;
  /** 스키마 검증(기본 true). 큰 파일 검증을 생략하려면 false */
  validate?: boolean;
}

export class DataLoadError extends Error {
  constructor(
    readonly path: string,
    message: string,
    override readonly cause?: unknown,
  ) {
    super(`${path}: ${message}`);
    this.name = 'DataLoadError';
  }
}

export interface DataClient {
  /** 고정 경로 파일 */
  load<K extends DataFileKey>(key: K): Promise<DataFileValue<K>>;
  course(courseKey: string): Promise<CourseFile>;
  margins(courseKey: string): Promise<MarginsFile | null>;
  guide(key: string): Promise<GuideFile>;
  /**
   * 공략 로더(T08): 매니페스트 순서대로 공략 본문을 읽는다. eventId를 주면 그 대회 공략만.
   * 하나라도 못 읽으면 실패한다(부분 목록을 조용히 보이지 않는다).
   */
  guides(eventId?: string): Promise<GuideFile[]>;
  /**
   * 육성 이벤트(한국어, 인벤 — T01b). 이벤트 데이터는 반드시 이 메서드로만 읽는다
   * (인벤이 삭제를 요청하면 번들 대신 실행 시 받는 방식으로 이 안에서만 바꾼다).
   * - `('chara' | 'support', id)`: 카드별 파일. 이벤트 자료가 없는 카드는 null
   * - `('common')`: 공통 이벤트. 육성마 파일의 `commonEventIds`가 가리킨다
   * 화면에는 `attribution.text`(출처 문구)를 함께 보여 준다.
   */
  trainingEvents(kind: 'common'): Promise<TrainingEventsCommonFile>;
  trainingEvents(kind: 'support' | 'chara', id: string): Promise<TrainingEventsFile | null>;
  /**
   * 카탈로그 뷰모델(카드·서포트·캐릭터 + 서버 기준 날짜).
   * 사용자 격차 보정(`setKrJpUserAnchors`)이 바뀌면 다음 호출에서 다시 만든다.
   */
  catalog(): Promise<CatalogView>;
  /** 캐시 비우기(경로를 주면 그 파일만) */
  clear(path?: string): void;
}

export function createDataClient(options: DataClientOptions): DataClient {
  const { fetchJson, validate = true } = options;
  const cache = new Map<string, Promise<unknown>>();
  let catalogPromise: Promise<CatalogView> | null = null;
  let catalogAnchors = getKrJpUserAnchors();

  function get<T>(path: string, schema: z.ZodTypeAny, optional = false): Promise<T> {
    const hit = cache.get(path);
    if (hit) return hit as Promise<T>;
    const p = (async () => {
      let raw: unknown;
      try {
        raw = await fetchJson(path);
      } catch (e) {
        // 선택 파일이라도 네트워크·파싱 오류는 실패로 돌려 캐시하지 않는다(파일 없음만 null)
        throw new DataLoadError(path, '불러오기 실패', e);
      }
      if (raw == null) {
        if (optional) return null;
        throw new DataLoadError(path, '파일 없음');
      }
      if (!validate) return raw;
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        const first = parsed.error.issues[0];
        throw new DataLoadError(
          path,
          `스키마 불일치 (${first?.path.join('.')}: ${first?.message})`,
          parsed.error,
        );
      }
      return parsed.data;
    })();
    cache.set(path, p);
    // 실패한 요청은 캐시하지 않는다(재시도 가능)
    p.catch(() => {
      if (cache.get(path) === p) cache.delete(path);
    });
    return p as Promise<T>;
  }

  /** 키가 붙는 파일: 경로 패턴에 맞지 않는 키(잘못된 id, '../' 등)는 읽지 않고 거부한다. */
  function keyed<T>(path: string, optional = false): Promise<T> {
    const schema = schemaForPath(path);
    if (!schema) return Promise.reject(new DataLoadError(path, '잘못된 키'));
    return get<T>(path, schema, optional);
  }

  const client: DataClient = {
    load(key) {
      const f = DATA_FILES[key];
      return get(f.path, f.schema);
    },
    course: (k) => keyed(coursePath(k)),
    margins: (k) => keyed(marginsPath(k), true),
    guide: (k) => keyed(guidePath(k)),
    async guides(eventId) {
      const manifest = await client.load('guidesManifest');
      const entries = manifest.items.filter((e) => eventId == null || e.eventId === eventId);
      return Promise.all(
        entries.map(async (e) => {
          const g = await client.guide(e.key);
          if (g.key !== e.key || g.eventId !== e.eventId)
            throw new DataLoadError(guidePath(e.key), '매니페스트와 본문의 키가 다름');
          return g;
        }),
      );
    },
    trainingEvents: ((kind: 'support' | 'chara' | 'common', id?: string) =>
      kind === 'common'
        ? keyed(TRAINING_EVENTS_COMMON_PATH)
        : keyed(trainingEventsPath(kind, id ?? ''), true)) as DataClient['trainingEvents'],
    catalog() {
      const userAnchors = getKrJpUserAnchors();
      if (userAnchors !== catalogAnchors) {
        catalogAnchors = userAnchors;
        catalogPromise = null;
      }
      if (!catalogPromise) {
        catalogPromise = Promise.all([
          client.load('cards'),
          client.load('supports'),
          client.load('characters'),
          client.load('krJpOffset'),
        ]).then(([cards, supports, characters, model]) =>
          buildCatalogView({ cards, supports, characters, model, estimate: { userAnchors } }),
        );
        catalogPromise.catch(() => {
          catalogPromise = null;
        });
      }
      return catalogPromise;
    },
    clear(path) {
      if (path) cache.delete(path);
      else cache.clear();
      catalogPromise = null;
    },
  };
  return client;
}

/** 웹·Electron 렌더러: 기준 URL 아래의 정적 파일을 fetch로 읽는다. */
export function fetchFromBaseUrl(baseUrl: string, fetchImpl: typeof fetch = fetch): JsonFetcher {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return async (path) => {
    const res = await fetchImpl(base + path);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
}
