import fs from 'node:fs';import assert from 'node:assert/strict';import {test} from 'node:test';
const catalog=JSON.parse(fs.readFileSync('dist/data/catalog.json','utf8'));
const ko=JSON.parse(fs.readFileSync('dist/data/ko.json','utf8'));
test('한섭 출시 항목의 이름과 카드명이 모두 연결됨',()=>{
for(const kind of ['cards','supports'])for(const c of catalog[kind]){const k=ko[kind][c.id];if(k?.release&&k.release<='2026-10-26'){assert.ok(k.name);assert.ok(k.title);assert.ok(!/[ぁ-ゖァ-ヺ]/.test(k.name+k.title));}}
});
test('같은 캐릭터의 다른 의상은 ID별 한국어 명칭을 유지함',()=>{assert.equal(ko.cards['100601'].name,'오구리 캡');assert.equal(ko.cards['100601'].title,'[스타라이트 비트]');assert.equal(ko.cards['100602'].title,'[기적의 하얀 별]')});
