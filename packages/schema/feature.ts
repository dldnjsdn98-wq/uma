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
  /**
   * 메뉴 위치. main: 주 메뉴, footer: 아래쪽(설정 등), hidden: 메뉴에 없음(오버레이 등 직접 진입)
   * 기본 main
   */
  nav?: 'main' | 'footer' | 'hidden';
  /** 필요한 플랫폼 능력. 없는 플랫폼에서는 메뉴·라우트가 숨는다. */
  requires?: readonly Capability[];
  /** 아직 출시하지 않은 기능(개발 중). 설정 '개발 중 기능 보기'를 켜야 보인다. */
  preview?: boolean;
  /** 화면. `lazyPage(() => import('./Page.tsx'))`로 지연 로딩한다. */
  Page: ComponentType<FeaturePageProps>;
  /** 헤더의 "현재 목표" 자리에 놓일 작은 위젯(goal 기능이 씀). */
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
