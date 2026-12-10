import { describe, expect, it } from 'vitest';
import { formatHash, matchRoute, parseHash } from './router.ts';

describe('해시 라우터', () => {
  it('해시를 경로·쿼리로 나눈다', () => {
    const l = parseHash('#/planner/abc?x=1&y=2');
    expect(l.path).toBe('/planner/abc');
    expect(l.query.get('y')).toBe('2');
    expect(parseHash('').path).toBe('/');
    expect(parseHash('#settings/').path).toBe('/settings');
  });
  it('경로를 해시로', () => {
    expect(formatHash('/a', { q: '스페' })).toBe('#/a?q=%EC%8A%A4%ED%8E%98');
    expect(formatHash('b')).toBe('#/b');
  });
  it('route와 하위 경로', () => {
    expect(matchRoute('/planner', '/planner')).toBe('');
    expect(matchRoute('/planner', '/planner/x/y')).toBe('x/y');
    expect(matchRoute('/planner', '/plannerx')).toBeNull();
    expect(matchRoute('/', '/a')).toBeNull();
  });
});
