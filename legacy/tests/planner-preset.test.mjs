import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerPreset} from '../dist/planner-preset.js';
const runner={id:'113301',pace:'leader',style:'2'};
const guide={groups:{escape:{parentSkills:['escape skill']}},inherited:[{name:'escape skill',cards:['100001']}]};
test('course preset preserves explicit skills, legacy requirements and rental history',()=>{
 const current={requiredSkills:['skill-a'],mandatory:['outfit-a'],rentalRecord:{position:3,cards:['outfit-b']},rentalRecordId:'saved-1'};
 const before=structuredClone(current), next=plannerPreset(current,runner,guide);
 for(const key of Object.keys(current))assert.deepEqual(next[key],current[key]);
 assert.deepEqual(current,before);assert.equal(next.runner,runner.id);assert.equal(next.style,'2');
});
test('intentionally empty requirements survive; new profiles may use existing escape defaults',()=>{
 assert.deepEqual(plannerPreset({requiredSkills:[]},{...runner,pace:'escape'},guide).requiredSkills,[]);
 assert.deepEqual(plannerPreset({}, {...runner,pace:'escape'},guide).mandatory,['100001']);
 assert.deepEqual(plannerPreset({},runner,guide).mandatory,[]);
});
