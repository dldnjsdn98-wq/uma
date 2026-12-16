import { defineFeature } from '@uma/schema';
import { lazyPage } from '@uma/runtime';
import { m } from './messages.ts';

/**
 * 홈(docs/05 3장·8장, UI/UX 점검 #03): 현재 목표, 다음 할 일, 다가오는 일정, 최근 개체.
 * 메뉴 맨 위(그룹 없음)이고, 처음 켜면 여기로 온다(`/`는 마지막 화면을 이어 연다).
 */
export default defineFeature({
  id: 'home',
  title: m.title,
  icon: 'home',
  order: 0,
  route: '/home',
  nav: {},
  Page: lazyPage(() => import('./HomePage.tsx')),
});
