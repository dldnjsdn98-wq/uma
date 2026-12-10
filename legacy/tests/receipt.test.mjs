import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {checkSequencePair,orderScreens} from '../dist/receipt-matcher.js';
function list(seed=1,height=700){let s=seed;return {width:160,height,data:Uint8Array.from({length:160*height},()=>{s=(s*1664525+1013904223)>>>0;return s>>>24})};}
function crop(a,y,h=240){return {width:a.width,height:h,data:a.data.slice(y*a.width,(y+h)*a.width)};}
test('overlapping content finds exact advance and duplicate length',()=>{const a=list();const m=checkSequencePair(crop(a,0),crop(a,120));assert.equal(m.ok,true);assert.equal(m.shift,120);assert.equal(m.overlap,120)});
test('independent images and non-overlapping scroll captures are blocked',()=>{const a=list();assert.equal(checkSequencePair(crop(a,0),crop(a,300)).ok,false);assert.equal(checkSequencePair(crop(a,0),crop(list(77),0)).ok,false)});
test('reversed scroll order is diagnosed',()=>{const a=list();assert.equal(checkSequencePair(crop(a,120),crop(a,0)).reason,'reverse')});
test('identical fixed UI with unrelated list content is blocked',()=>{const a=crop(list(),0),b=crop(list(99),0);b.data.set(a.data.slice(0,160*45));b.data.set(a.data.slice(160*195),160*195);assert.equal(checkSequencePair(a,b).ok,false)});
test('flat background and repeated rows are not unique evidence',()=>{const a={width:160,height:240,data:new Uint8Array(160*240).fill(240)};assert.equal(checkSequencePair(a,a).ok,false);const row=list(4,24).data;a.data=Uint8Array.from({length:160*240},(_,i)=>row[i%row.length]);assert.equal(checkSequencePair(a,a).ok,false)});
test('identical captures cannot silently remove a whole image',()=>{const a=crop(list(),0);assert.equal(checkSequencePair(a,a).ok,false)});

test('three real scroll samples reorder every permutation with two and three overlapping rows',t=>{const dir='data/private/receipt-scroll-sample/';if(!fs.existsSync(dir+'01.json'))return t.skip('private samples unavailable');const samples=['01','02','03'].map(n=>JSON.parse(fs.readFileSync(dir+n+'.json')));for(const perm of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){const r=orderScreens(perm.map(i=>samples[i]));assert.equal(r.ok,true);assert.deepEqual(r.order.map(i=>perm[i]),[0,1,2]);assert.ok(Math.abs(r.matches[0].overlap-128)<=2);assert.ok(Math.abs(r.matches[1].overlap-213)<=2)}const duplicate=orderScreens([samples[2],samples[0],samples[1],samples[0]]);assert.equal(duplicate.ok,true);assert.equal(duplicate.duplicates.length,1);assert.equal(orderScreens([samples[0],samples[2]]).ok,false)});
