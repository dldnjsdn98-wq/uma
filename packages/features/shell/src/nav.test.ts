import { describe, expect, it } from 'vitest';
import type { FeatureModule } from '@uma/schema';
import { resolveRoute, visibleFeatures } from './nav.ts';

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
  m('collection', { order: 1 }),
  m('training', { order: 2, requires: ['screenCapture'] }),
  m('future', { order: 3, preview: true }),
  m('settings', { order: 99, nav: 'footer' }),
];

describe('visibleFeatures', () => {
  it('웹판은 requires를 못 채운 메뉴를 숨긴다', () => {
    expect(visibleFeatures(all, { platform: web, showPreview: false }).map((x) => x.id)).toEqual([
      'collection',
      'settings',
    ]);
    expect(visibleFeatures(all, { platform: desktop, showPreview: true }).map((x) => x.id)).toEqual(
      ['collection', 'training', 'future', 'settings'],
    );
  });
});

describe('resolveRoute', () => {
  const f = { platform: web, showPreview: false, lastRoute: null };
  it('/는 마지막 화면, 없으면 첫 주 메뉴로', () => {
    expect(resolveRoute('/', all, f)).toEqual({ kind: 'redirect', to: '/collection' });
    expect(resolveRoute('/', all, { ...f, lastRoute: '/settings' })).toEqual({
      kind: 'redirect',
      to: '/settings',
    });
    // 마지막 화면이 지금 숨겨진 기능이면 무시
    expect(resolveRoute('/', all, { ...f, lastRoute: '/training' })).toEqual({
      kind: 'redirect',
      to: '/collection',
    });
  });
  it('하위 경로를 넘긴다', () => {
    const r = resolveRoute('/collection/supports', all, f);
    expect(r.kind === 'page' && r.subpath).toBe('supports');
  });
  it('쓸 수 없는 기능·없는 화면', () => {
    expect(resolveRoute('/training', all, f).kind).toBe('unavailable');
    expect(resolveRoute('/nope', all, f).kind).toBe('notFound');
  });
});
