import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFriendHTML,summarizeFriend,matchesFriend,recentCutoff} from '../dist/friend-factor-engine.js';
import {makeCatalog} from '../dist/factor-engine.js';
const catalog=makeCatalog([],[{name:'일본 더비',category:'경기장'},{name:'히든 예시',category:'히든'}]);
const row=(name,c,main,total)=>`<li class="total-view ${c}"><span class="factor-name-text">${name}</span><span class="factor-stars" ${main===null?'':`aria-label="대표 ${main}"`}></span>${total===null?'':`<span class="factor-count">(전체 ${total})</span>`}</li>`;
const page=body=>`<section class="board-list" data-article-idx="123"><div class="char"><img alt="테스트 말"></div><div class="nick">수집하지 않음</div><input class="ipt-friendcode" value="123456">${body}</section>`;
test('대표/전체 및 화면 전환용 중복을 구별하며 개인정보를 추출하지 않는다',()=>{
 const records=parseFriendHTML(page(row('스피드','st',3,9)+row('일본 더비','ga',2,6)+row('히든 예시','ot-sk',0,3)+'<li class="representative-view ga"><span class="factor-name-text">일본 더비</span></li>'));
 const s=summarizeFriend(records[0],catalog);assert.equal(s.whiteTypes,1);assert.equal(s.whiteStars,2);assert.equal(s.groups['경기장'].items,1);assert.equal(s.rows[0].totalStars,9);assert.equal(s.main.length,2);assert.equal(JSON.stringify(records).includes('수집하지'),false);assert.equal(JSON.stringify(records).includes('123456'),false);
});
test('30종과 30별은 다르며 부모에만 있는 인자는 제외한다',()=>{
 const r=parseFriendHTML(page(Array.from({length:30},(_,i)=>row('흰인자'+i,'co-sk',i===29?0:3,3)).join('')))[0];
 assert.equal(matchesFriend(summarizeFriend(r,catalog),{minWhite:30}),false);
 r.factors[29].stars=1;assert.equal(matchesFriend(summarizeFriend(r,catalog),{minWhite:30}),true);
 assert.equal(summarizeFriend(r,catalog).groups['미분류'].types,30);
});
test('적인자·청인자 종류, 항목, 별 수를 각각 검사한다',()=>{
 const s=summarizeFriend(parseFriendHTML(page(row('스피드','st',3,9)+row('마일','ap',2,5)+row('장거리','ap',0,3)))[0],catalog);
 assert.equal(matchesFriend(s,{blue:'스피드',minBlueItems:1,minBlueStars:3,red:'마일',minRedStars:2}),true);
 assert.equal(matchesFriend(s,{red:'장거리'}),false);assert.equal(matchesFriend(s,{minRedStars:3}),false);assert.equal(matchesFriend(s,{minBlueItems:2}),false);
});
test('미확인 값을 0으로 처리하지 않고 양수 최소 조건에서 제외한다',()=>{
 const s=summarizeFriend(parseFriendHTML(page(row('일본 더비','ga',null,null)))[0],catalog);
 assert.equal(s.whiteTypes,null);assert.equal(s.rows[0].stars,null);assert.equal(s.rows[0].totalStars,null);assert.equal(matchesFriend(s,{minWhite:1}),false);
 assert.throws(()=>parseFriendHTML('<html>로그인</html>'));
 assert.throws(()=>parseFriendHTML(page(row('일본 더비','ga',1,3)+row('일본 더비','ga',1,3))));
});
test('대표+부모는 이름 합집합과 별 합계를 집계하고 개체별 항목 수를 추정하지 않는다',()=>{
 const r=parseFriendHTML(page(row('일본 더비','ga',2,6)+row('부모 스킬','co-sk',0,4)+row('히든 예시','ot-sk',1,3)))[0];
 const main=summarizeFriend(r,catalog),total=summarizeFriend(r,catalog,'total');
 assert.equal(main.whiteTypes,2);assert.equal(main.skillTypes,0);assert.equal(total.whiteTypes,3);assert.equal(total.skillTypes,1);assert.equal(total.whiteStars,13);assert.equal(total.groups['경기장'].items,null);
 assert.equal(matchesFriend(total,{minWhite:3,minSkills:1}),true);assert.equal(matchesFriend(main,{minSkills:1}),false);
});
test('날짜와 대표·부모 GⅠ 승수를 구분하고 17승은 제외한다',()=>{
 const html=page('<div class="date">2026-08-29 12:00:00</div><span class="g1-win">(G1 <strong>18</strong>승)</span><span class="parent-g1-record"><strong>G1</strong><em>17승</em></span><span class="parent-g1-record"><strong>G1</strong><em>20승</em></span>'+row('일본 더비','ga',1,3));
 const r=parseFriendHTML(html)[0],s=summarizeFriend(r,catalog);
 assert.equal(r.date,'2026-08-29');assert.equal(r.g1Wins,18);assert.deepEqual(r.parentG1Wins,[17,20]);
 assert.equal(matchesFriend(s,{since:'2026-08-29',minG1:18}),true);assert.equal(matchesFriend(s,{since:'2026-08-30'}),false);assert.equal(matchesFriend(s,{minG1:18,g1Scope:'each'}),false);
 r.g1Wins=17;assert.equal(matchesFriend(s,{minG1:18}),false);r.g1Wins=null;assert.equal(matchesFriend(s,{minG1:18}),false);r.date=null;assert.equal(matchesFriend(s,{since:'2026-08-29'}),false);
});
test('최근 2개월은 한국 날짜와 달력 월말을 기준으로 계산한다',()=>{
 assert.equal(recentCutoff(new Date('2026-10-29T01:00:00Z')),'2026-08-29');
 assert.equal(recentCutoff(new Date('2026-04-30T01:00:00Z')),'2026-02-28');
 assert.equal(recentCutoff(new Date('2026-01-01T00:00:00Z')),'2025-11-01');
 assert.equal(recentCutoff(new Date('2026-10-28T16:00:00Z')),'2026-08-29');
 const r=parseFriendHTML(page('<div class="date">2026-02-30 00:00:00</div>'+row('일본 더비','ga',1,3)))[0];assert.equal(r.date,null);
});
test('인벤 분류별 이름·대표·전체 별 조건을 동시에 적용한다',()=>{
 const s=summarizeFriend(parseFriendHTML(page(row('스피드','st',2,8)+row('부모 스킬','co-sk',0,3)))[0],catalog,'total');
 assert.equal(matchesFriend(s,{factorFilters:[{sourceClass:'st',name:'스피드',main:2,total:8}]}),true);
 assert.equal(matchesFriend(s,{factorFilters:[{sourceClass:'st',name:'스피드',main:3,total:8}]}),false);
 assert.equal(matchesFriend(s,{factorFilters:[{sourceClass:'co-sk',name:'부모 스킬',main:0,total:3}]}),true);
});
