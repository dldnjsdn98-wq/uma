import type { ComponentType } from 'preact';
import type { IntentHandlerMap } from '@uma/core';
import type { Capability } from './capability.ts';
import type { IconName } from './icons.ts';
import type { IntentMap } from './intents.ts';
import type { BackupSlice, StoreDefinition } from './storage.ts';

/** 기능 화면이 받는 값. route 뒤의 하위 경로와 쿼리. */
export interface FeaturePageProps {
  /** '/planner/abc?x=1' → 'abc' (앞 슬래시 없음, 없으면 '') */
  subpath: string;
  query: URLSearchParams;
}

/** 메뉴 그룹(docs/05 3장). 없으면 그룹 없이 맨 위(홈). */
export const NAV_GROUPS = ['prepare', 'plan', 'train', 'tools'] as const;
export type NavGroup = (typeof NAV_GROUPS)[number];
export const NAV_GROUP_LABELS: Record<NavGroup, string> = {
  prepare: '준비',
  plan: '계획',
  train: '육성',
  tools: '도구',
};

/** 메뉴 노출 설정. */
export interface FeatureNav {
  /** 메뉴 그룹. 없으면 그룹 없이 맨 위 */
  group?: NavGroup;
  /** 메뉴에 넣지 않는다(다른 화면 안에서 열거나 주소·명령 팔레트로만 진입: 가져오기·공략·영수증·설정) */
  hidden?: boolean;
  /** 이 화면에 있을 때 메뉴에서 강조할 기능 id(예: 영수증 → 'factors') */
  parent?: string;
}

/** 명령 팔레트(Ctrl/⌘+K) 항목. */
export interface Command {
  id: string;
  title: string;
  /** 팔레트 안 묶음 이름: '이동', '캐릭터', '스킬' … */
  group?: string;
  icon?: IconName;
  /** 검색에만 쓰는 별칭 */
  keywords?: readonly string[];
  /** 오른쪽에 흐리게 보일 보조 정보 */
  hint?: string;
  run: () => void | Promise<void>;
}

/** 질의를 받아 명령을 돌려준다. 빈 질의에는 자주 쓰는 것 몇 개만 돌려준다. */
export type CommandSource = (query: string) => readonly Command[] | Promise<readonly Command[]>;

/** 이 기능이 받는 intent 처리기. */
export type IntentHandlers = IntentHandlerMap<IntentMap>;

/**
 * 기능 패키지 계약. 기능 패키지는 이 객체 하나를 default export하고,
 * 앱은 등록표(packages/app/src/registry.ts)에 추가하는 것만으로 메뉴·라우트·저장소·intent를 붙인다.
 */
export interface FeatureModule {
  /** 'planner' — 소문자·하이픈. store 이름과 intent 접두어의 기준 */
  id: string;
  /** 메뉴 이름: '가계도 설계' */
  title: string;
  icon: IconName;
  /** 메뉴 순서(작을수록 위) */
  order: number;
  /** '/planner' — 슬래시로 시작, 하위 경로는 FeaturePageProps.subpath로 받는다 */
  route: string;
  /** 메뉴 그룹·숨김·부모(docs/05 3장). 없으면 그룹 없는 메뉴 */
  nav?: FeatureNav;
  /** 필요한 플랫폼 능력. 없는 플랫폼에서는 메뉴·라우트가 숨는다. */
  requires?: readonly Capability[];
  /** 아직 출시하지 않은 기능(개발 중). 설정 '개발 중 기능 보기'를 켜야 보인다. */
  preview?: boolean;
  /** 화면. `lazyPage(() => import('./Page.tsx'))`로 지연 로딩한다. */
  Page: ComponentType<FeaturePageProps>;
  /** 명령 팔레트에 항목을 더한다(캐릭터·스킬 검색, "목표 바꾸기" 등). 메뉴 이동은 셸이 자동으로 넣는다 */
  commands?: CommandSource;
  /** 상단 바의 "현재 목표" 자리에 놓일 칩(goal 기능이 씀). */
  HeaderWidget?: ComponentType;
  /** 이 기능이 소유한 store와 마이그레이션 */
  storage?: readonly StoreDefinition<any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** 백업에 넣을 데이터 */
  backup?: BackupSlice;
  /** 다른 기능이 보낼 수 있는 요청 처리기 */
  intents?: IntentHandlers;
  /** 앱이 시작할 때 한 번(저장소 준비 뒤) 불린다. 해제 함수를 돌려줄 수 있다. */
  setup?: () => void | (() => void) | Promise<void | (() => void)>;
}

/** 타입 추론을 돕는 항등 함수. */
export function defineFeature(module: FeatureModule): FeatureModule {
  return module;
}
