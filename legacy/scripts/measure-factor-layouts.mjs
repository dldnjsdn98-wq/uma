import fs from 'node:fs/promises';
import {makeCatalog,mergeFactors,evaluateIndividual,compareIndividuals,normalizeName} from '../dist/factor-engine.js';
const root='data/private/factor-tests/';
const expected=JSON.parse(await fs.readFile(root+'validation-layouts-expected.json'));
// Only spaces, middle-dot variants and terminal circle OCR variants are normalized.
const norm=s=>normalizeName(s).replace(/[○ㅇᄋ0o]+$/,'');
const metrics=[];
for(const [label,key] of [['left','left'],['middle','middle'],['right','right'],['single','right'],['splice','right']]){
 const rows=JSON.parse(await fs.readFile(root+'validation-'+label+'-cards.json')),truth=expected[key].columns.flat();
 metrics.push({sample:label,expected:truth.length,detected:rows.length,names:rows.filter((r,i)=>truth[i]&&norm(r.text)===norm(truth[i][0])).length,stars:rows.filter((r,i)=>truth[i]&&r.stars===truth[i][1]).length,errors:rows.flatMap((r,i)=>truth[i]&&(norm(r.text)!==norm(truth[i][0])||r.stars!==truth[i][1])?[{expected:truth[i],actual:[r.text,r.stars]}]:[])});
}
const skills=JSON.parse(await fs.readFile('dist/data/skills.json')),extra=JSON.parse(await fs.readFile('dist/data/factor-catalog.json'));
const catalog=makeCatalog(skills.skills,extra.entries);
const confirmed=key=>expected[key].columns.flat().map(([name,stars])=>({name,stars,reviewed:true,sources:[key]}));
const evaluations=['left','middle','right'].map(key=>evaluateIndividual({id:key,name:key,complete:true,factors:confirmed(key)},{catalog,event:{status:'confirmed',ground:1,distance:2200,track:10009,season:2,weather:2,condition:2},style:'2',criteria:{minSkills:0,minHidden:0,required:[]}}));
const common=compareIndividuals(evaluations).find(r=>r.name==='Joy to the World');
const rawA=JSON.parse(await fs.readFile(root+'validation-single-cards.json')),rawB=JSON.parse(await fs.readFile(root+'validation-splice-cards.json'));
const rawMerge=mergeFactors([...rawA,...rawB].map(r=>({name:r.text,stars:r.stars,reviewed:false,sources:['OCR']})),catalog);
const result={scope:expected.scope,ocr:metrics,threeIndividuals:{expectedTotal:73,retained:evaluations.reduce((n,e)=>n+e.rows.length,0),commonJoyStars:common?.values},sameRecord:{afterManualTranscription:mergeFactors([...confirmed('right'),...confirmed('right')],catalog).factors.length,uncorrectedOCR:rawMerge.factors.length,note:'동일 개체를 사용자가 지정해 묶은 경우의 이름 중복 제거. OCR 이름 오독이 있으면 수동 수정 전 완전 제거 불가.'}};
await fs.writeFile(root+'validation-layouts-metrics.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({ocr:metrics.map(({errors,...m})=>m),threeIndividuals:result.threeIndividuals,sameRecord:result.sameRecord},null,2));
