import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {raceTypes} from '../dist/lineage.js';
import {contextFor,compatibility} from '../dist/recommendation-engine.js';
import {getCampaign} from '../dist/campaign.js';
import {presetDeck,initializeCampaignProfile} from '../dist/campaign-profiles.js';
const guide=JSON.parse(fs.readFileSync('dist/data/cm39-guide.json'));
const catalog=JSON.parse(fs.readFileSync('dist/data/catalog.json'));
const supportData=JSON.parse(fs.readFileSync('dist/data/skills.json')).supports;
const ko=JSON.parse(fs.readFileSync('dist/data/ko.json'));

test('planner and skills agree at every distance boundary, including 1400 and 1500',()=>{
 for(const [distance,type,id] of [[1000,'short',1],[1400,'short',1],[1500,'short',1],[1600,'mile',2],[1800,'mile',2],[1900,'middle',3],[2400,'middle',3],[2500,'long',4],[4000,'long',4]]){
  assert.equal(raceTypes({distance,style:'2'})[1],type);
  assert.equal(contextFor({distance},'2').distance_type,id);
  assert.equal(compatibility({name:'test',conditions:[`distance_type==${id}`]},{distance},'2').valid,true);
  assert.equal(compatibility({name:'test',conditions:[`distance_type==${id===1?2:1}`]},{distance},'2').valid,false);
 }
});
test('optional guide handles missing, malformed and rejected data then recovers',async()=>{
 const original=globalThis.fetch;
 try{
  for(const response of [async()=>({ok:false}),async()=>{throw Error('offline')},async()=>({ok:true,json:async()=>{throw Error('bad json')}}),async()=>({ok:true,json:async()=>({runners:[]})})]){
   globalThis.fetch=response;assert.equal(await getCampaign(),null);
  }
  globalThis.fetch=async()=>({ok:true,json:async()=>guide});assert.deepEqual(await getCampaign(),guide);
 }finally{globalThis.fetch=original;}
});
test('stored main-deck presets have six released distinct supports and exclude their runner',()=>{
 for(const runner of guide.runners)for(const preset of runner.mainDeckPresets){
  assert.equal(preset.cards.length,6);
  const supports=preset.cards.map(id=>catalog.supports.find(c=>String(c.id)===id));
  assert.ok(supports.every(Boolean));assert.equal(new Set(supports.map(c=>supportData.find(x=>x.id===String(c.id))?.characterId)).size,6);
  const character=catalog.cards.find(c=>String(c.id)===runner.id).characterId;
  assert.ok(supports.every(c=>supportData.find(x=>x.id===String(c.id))?.characterId!==character&&ko.supports[c.id]?.release<='2026-10-26'));
 }
});
test('preset initialization retains custom decks and separates Fine comparison from guide default',()=>{
 const runner=guide.runners.find(r=>r.id==='113301'),[base,fine]=runner.mainDeckPresets;
 const profile={event:'cm39',runner:runner.id,mainDeck:Array(6).fill('')};
 assert.equal(initializeCampaignProfile(profile,guide,base.cards),true);
 assert.deepEqual(profile.mainDeck,base.cards);assert.ok(!profile.mainDeck.includes('30214'));assert.ok(fine.cards.includes('30214'));
 profile.mainDeck[0]='30010';assert.equal(initializeCampaignProfile(profile,guide,base.cards),false);assert.equal(profile.mainDeck[0],'30010');
 const manual={event:'cm39',runner:runner.id,mainDeck:['30010','','','','','']};assert.equal(initializeCampaignProfile(manual,guide,base.cards),false);
 const cleared={event:'cm39',runner:runner.id,mainDeck:Array(6).fill(''),mainDeckPreset:'custom'};assert.equal(initializeCampaignProfile(cleared,guide,base.cards),false);
});
test('preset permits one rental only and leaves other missing cards unfilled',()=>{
 const preset={cards:['1','2','3','4','5','6']};
 const one=presetDeck(preset,['2','3','4','5','6']);assert.deepEqual(one.deck,['2','3','4','5','6','1']);assert.deepEqual(one.missing,[]);
 const two=presetDeck(preset,['3','4','5','6']);assert.deepEqual(two.deck,['3','4','5','6','','1']);assert.deepEqual(two.missing,['2']);
 assert.deepEqual(presetDeck(preset,[]).deck,['','','','','','1']);
});
