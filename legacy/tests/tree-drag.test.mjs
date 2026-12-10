import test from 'node:test';
import assert from 'node:assert/strict';
import {moveTreeCard,createHistory} from '../dist/tree-state.js';
const fixture=()=>Array.from({length:31},(_,index)=>({index,instanceId:'n'+index,cardId:index<7?'c'+index:'',mode:'auto',factor:index?{type:'middle',stars:3}:null,factorLocked:false,note:'note'+index}));
test('single-card swap preserves individuals, factors and annotations without moving ancestors',()=>{
 const draft=fixture();draft[1].factor={type:'dirt',stars:2};draft[1].factorLocked=true;draft[1].badge='keep';const before=structuredClone(draft),next=moveTreeCard(draft,1,3);
 assert.deepEqual(next[3],{...before[1],index:3});assert.deepEqual(next[1],{...before[3],index:1});
 for(const i of [0,2,4,5,6,7,8])assert.deepEqual(next[i],before[i]);
 assert.equal(new Set(next.map(n=>n.instanceId)).size,31);assert.deepEqual(draft,before);
});
test('move into empty slot clears only origin, supports undo/redo including rental origin',()=>{
 const original={draft:fixture(),base:{rentalLocks:{2:{cardId:'c2'}}}},history=createHistory(original);
 const changed={draft:moveTreeCard(original.draft,3,7,{base:original.base}),base:original.base};history.set(changed);
 assert.equal(changed.draft[3].cardId,'');assert.equal(changed.draft[7].cardId,'c3');assert.deepEqual(history.undo(),original);assert.deepEqual(history.redo(),changed);
});
test('exact locks on either participant block moves without mutation',()=>{
 for(const position of [1,3]){const draft=fixture();draft[position].mode='exact';const before=structuredClone(draft);assert.throws(()=>moveTreeCard(draft,1,3),/정확 위치/);assert.deepEqual(draft,before);}
});
test('branch and include locks retain their domains',()=>{
 const draft=fixture();draft[1].mode='branch';assert.equal(moveTreeCard(draft,1,3)[3].mode,'branch');
 assert.throws(()=>moveTreeCard(draft,1,5),/같은 계통/);assert.throws(()=>moveTreeCard(draft,1,7),/같은 계통/);
 draft[1].mode='include';assert.equal(moveTreeCard(draft,1,5)[5].mode,'include');assert.throws(()=>moveTreeCard(draft,1,7),/6칸/);
 draft[1].mode='auto';draft[3].mode='branch';assert.throws(()=>moveTreeCard(draft,2,3),/같은 계통/);
});
test('rental source, destination and registered ancestors cannot be moved',()=>{
 const draft=fixture(),base={rentalLocks:{3:{cardId:'c3',factor:draft[3].factor}},rentalStages:[{position:2}]};
 for(const [a,b]of [[1,3],[3,1],[2,1],[5,1],[1,11]])assert.throws(()=>moveTreeCard(draft,a,b,{base}),/대여/);
 assert.equal(moveTreeCard(draft,1,4,{base})[4].cardId,'c1');
});
test('root, invalid positions and empty sources cannot be dragged; same slot is a no-op',()=>{
 const draft=fixture();for(const [a,b]of [[0,1],[1,0],[1,31],[-1,1],[1,1.5],[8,1]])assert.throws(()=>moveTreeCard(draft,a,b));
 assert.deepEqual(moveTreeCard(draft,1,1),draft);
});
