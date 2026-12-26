import { describe, expect, it } from 'vitest';
import type { FeatureModule } from '@uma/schema';
import {
  activeMenuId,
  bottomTabs,
  menuFeatures,
  menuSections,
  resolveRoute,
  routableFeatures,
} from './nav.ts';

const Page = () => null;
const m = (id: string, over: Partial<FeatureModule> = {}): FeatureModule => ({
  id,
  title: id,
  icon: 'star',
  order: 1,
  route: `/${id}`,
  Page,
  ...over,
});
const web = { has: () => false };
const desktop = { has: (c: string) => c === 'screenCapture' };

const all = [
  m('home', { order: 0 }),
  m('collection', { order: 20, nav: { group: 'prepare' } }),
  m('goal', { order: 10, nav: { group: 'prepare' } }),
  m('training', { order: 50, nav: { group: 'train' }, requires: ['screenCapture'] }),
  m('factors', { order: 60, nav: { group: 'train' } }),
  m('receipts', { order: 61, nav: { hidden: true, parent: 'factors' } }),
  m('future', { order: 80, nav: { group: 'tools' }, preview: true }),
  m('settings', { order: 999, nav: { hidden: true } }),
];

describe('메뉴', () => {
  it('웹판은 requires를 못 채운 기능을, 기본 설정은 preview를 숨긴다', () => {
    expect(menuFeatures(all, { platform: web, showPreview: false }).map((x) => x.id)).toEqual([
      'home',
      'goal',
      'collection',
      'factors',
    ]);
    expect(
      routableFeatures(all, { platform: desktop, showPreview: true }).map((x) => x.id),
    ).toContain('receipts');
  });
  it('그룹으로 묶고 빈 그룹은 뺀다', () => {
    const s = menuSections(menuFeatures(all, { platform: web, showPreview: false }));
    expect(s.map((x) => x.label)).toEqual([null, '준비', '육성']);
    expect(s[1]!.items.map((x) => x.id)).toEqual(['goal', 'collection']);
  });
});

describe('폰 하단 탭', () => {
  const withPlan = [
    ...all,
    m('planner', { order: 40, nav: { group: 'plan' } }),
    m('deck', { order: 45, nav: { group: 'plan' } }),
  ];
  const tabs = (modules: FeatureModule[], platform: { has: (c: string) => boolean }) =>
    bottomTabs(menuFeatures(modules, { platform, showPreview: true }), 4).map((x) => x.id);
  it('이 기기에서만 되는 기능(육성 도우미)은 뒤쪽 메뉴여도 들어간다', () => {
    expect(tabs(withPlan, desktop)).toEqual(['home', 'goal', 'deck', 'training']);
  });
  it('쓸 수 없는 기기(웹판)는 그 자리에 가계도', () => {
    expect(tabs(withPlan, web)).toEqual(['home', 'goal', 'deck', 'planner']);
  });
  it('정해 둔 기능이 없으면 메뉴 순서로 채운다', () => {
    expect(tabs(all, web)).toEqual(['home', 'goal', 'collection', 'factors']);
  });
  it('사이드바 순서는 그대로다', () => {
    const menu = menuFeatures(withPlan, { platform: web, showPreview: false });
    expect(menuSections(menu).flatMap((s) => s.items.map((x) => x.id))).toEqual([
      'home',
      'goal',
      'collection',
      'planner',
      'deck',
      'factors',
    ]);
  });
});

describe('resolveRoute', () => {
  const f = { platform: web, showPreview: false, lastRoute: null };
  it('/는 마지막 화면, 없으면 첫 메뉴', () => {
    expect(resolveRoute('/', all, f)).toEqual({ kind: 'redirect', to: '/home' });
    expect(resolveRoute('/', all, { ...f, lastRoute: '/settings' })).toEqual({
      kind: 'redirect',
      to: '/settings',
    });
    expect(resolveRoute('/', all, { ...f, lastRoute: '/training' })).toEqual({
      kind: 'redirect',
      to: '/home',
    });
  });
  it('하위 경로, 메뉴에 없는 기능도 열린다', () => {
    const r = resolveRoute('/collection/supports', all, f);
    expect(r.kind === 'page' && r.subpath).toBe('supports');
    expect(resolveRoute('/receipts', all, f).kind).toBe('page');
  });
  it('쓸 수 없는 기능·없는 화면', () => {
    expect(resolveRoute('/training', all, f).kind).toBe('unavailable');
    expect(resolveRoute('/nope', all, f).kind).toBe('notFound');
  });
  it('메뉴에 없는 화면은 부모 메뉴를 강조', () => {
    expect(activeMenuId(resolveRoute('/receipts', all, f))).toBe('factors');
    expect(activeMenuId(resolveRoute('/goal', all, f))).toBe('goal');
  });
});
