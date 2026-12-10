import test from 'node:test';
import assert from 'node:assert/strict';
import {lineageSVG} from '../dist/lineage-view.js';
const nodes=[{index:0,depth:0,cardId:'1',note:'<script>bad</script>',badge:'중요 & 보유'},{index:7,depth:3,cardId:'2',factor:{type:'dirt',stars:3},note:'바깥 메모'}];
const catalog={cards:[{id:'1'},{id:'2'}]},label=c=>'캐릭터 '+c.id;
test('partial disconnected draft exports without inventing parent links or cached checks',()=>{
 const svg=lineageSVG({nodes,checks:[]},label,catalog,true);
 assert.match(svg,/캐릭터 2/);assert.doesNotMatch(svg,/<path /);assert.match(svg,/시작 적성 미검증/);assert.match(svg,/&lt;script&gt;/);assert.doesNotMatch(svg,/<script>/);
});
test('export range and annotation choice do not mutate the source draft',()=>{
 const before=structuredClone(nodes),svg=lineageSVG({nodes,checks:[]},label,catalog,false,false);
 assert.match(svg,/캐릭터 1/);assert.doesNotMatch(svg,/캐릭터 2|바깥 메모|중요|script/);assert.deepEqual(nodes,before);
});
