/// <reference lib="webworker" />
/** 카드 찾기(DECK-14) Worker. 스킬이 많으면 몇 초 걸려 화면이 멈추지 않게 따로 돌린다(D74) */
import { findDeckCases } from '@uma/domain/deck';
import { exposeWorker } from '@uma/workers';

exposeWorker({ find: findDeckCases }, self as unknown as Parameters<typeof exposeWorker>[1]);
