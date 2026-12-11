/** Run with node scripts/native-system-tab-selftest.mjs. UIKit appearance needs a separate phone check. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const req = createRequire(resolve(root, 'native/package.json'));
const ts = req('typescript');
const model = {};
const file = resolve(root, 'native/src/shell/system-tab-model.ts');
runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: model });
const tabs = ['home','baseball','dumbbell','records'].map(icon => ({ href: '/' + icon, icon }));
const env = { ios: true, phone: true, glass: true, portrait: true, width: 283, tabs, active: '/home' };
assert.equal(model.canUseSystemTabs(env), true);
for (const change of [
  {ios:false}, {phone:false}, {glass:false}, {portrait:false}, {width:155}, {width:219}, {active:null}, {active:'/coach'},
  {tabs:[...tabs.slice(0,3),{...tabs[3],href:' '}]}, {tabs:[...tabs.slice(0,3),{...tabs[3],icon:'home'}]},
  {tabs:[]}, {tabs:[...tabs, ...tabs]}, {tabs:[...tabs.slice(0,3),tabs[0]]},
  {tabs:[...tabs.slice(0,3),{...tabs[3],locked:true}]}, {tabs:[...tabs.slice(0,3),{...tabs[3],icon:'menu'}]},
]) assert.equal(model.canUseSystemTabs({...env,...change}),false,JSON.stringify(change));
for (const origin of ['programmatic-native','programmatic-js','implicit','user']) {
  const event = {selectedScreenKey:'/baseball', actionOrigin:origin, isRepeated:false, provenance:9};
  assert.equal(model.userTabIndex(tabs, event, 8),origin==='user'?1:-1);
  assert.equal(model.userTabIndex(tabs, event, 10),-1);
  assert.equal(model.userTabIndex(tabs, {...event,selectedScreenKey:'/removed'}, 8),-1);
}
assert.equal(model.userTabIndex(tabs, {selectedScreenKey:'/home', actionOrigin:'user',isRepeated:true,provenance:9},9),0);
console.log('System tab eligibility and event routing passed');
