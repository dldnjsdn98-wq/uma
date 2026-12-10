import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseFriendHTML,summarizeFriend} from '../dist/friend-factor-engine.js';
test('확장 패키지는 인벤 친구 페이지만 대상으로 하고 필수 파일을 포함한다',()=>{
 const manifest=JSON.parse(fs.readFileSync('chrome-extension/manifest.json','utf8'));
 assert.equal(manifest.manifest_version,3);assert.deepEqual(manifest.permissions,['storage']);
 assert.deepEqual(manifest.content_scripts[0].matches,['https://uma.inven.co.kr/dataninfo/friends/*']);
 for(const file of [...manifest.content_scripts[0].js,...manifest.content_scripts[0].css,manifest.action.default_popup])assert.ok(fs.existsSync('chrome-extension/'+file));
});
test('확장용 엔진과 기존 모듈은 이름 정규화와 대표·전체 집계 결과가 같다',()=>{
 const context=vm.createContext({});for(const name of ['engine.js','catalog.js'])vm.runInContext(fs.readFileSync('chrome-extension/'+name,'utf8'),context);
 const html='<section data-article-idx="1"><li class="total-view co-sk"><span class="factor-name-text">코너 회복◯</span><span aria-label="대표 2"></span><span class="factor-count">(전체 6)</span></li></section>';
 const r=parseFriendHTML(html)[0],extension=context.InjaFriendEngine,catalog=context.InjaFriendCatalog;
 for(const scope of ['main','total'])assert.deepEqual(JSON.parse(JSON.stringify(extension.summarizeFriend(extension.parseFriendHTML(html)[0],catalog,scope))),JSON.parse(JSON.stringify(summarizeFriend(r,catalog,scope))));
});
