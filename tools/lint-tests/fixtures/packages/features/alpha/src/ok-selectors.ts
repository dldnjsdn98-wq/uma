// 허용: 다른 기능의 selectors.ts(읽기 전용 공개 값)
import { betaValue } from '../../beta/src/selectors.ts';
import { matchText } from '@uma/core';
export const z = matchText('a', 'a') ? betaValue : 0;
