/**
 * 첫 운동 가이드 카드 렌더 시험의 모듈 훅(FIRST-EXERCISE-GUIDE r1) — 실행:
 *   node --import ./scripts/guide-card-render/hooks.mjs scripts/guide-card-render/card.mts
 * 진짜로 도는 것: native/src/workout/guide/guide-card.tsx · card-frame.ts 와 '@/lib' 의 순수 코드(가이드 내용 · 강도 · 문구).
 * 나머지 앱 모듈(체크인 카드 부품 · 영상 · 단추 · 화면 읽기)은 눌림 · 글자만 남기는 가짜로 바꾼다. DB · 네트워크 · 시뮬레이터 · Metro 없음.
 * 이 시험은 실제 기기 화면 · 영상 재생 확인이 아니다.
 */
import { registerHooks, createRequire } from 'node:module';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
process.env.REPO = REPO;
const req = createRequire(REPO + '/package.json');
const ts = req('typescript');
const React = req('react');
globalThis.__R = React;
globalThis.__presses = [];
globalThis.__announced = [];
globalThis.__win = { width: 390, height: 844, fontScale: 1, scale: 3 };
const reactUrl = pathToFileURL(req.resolve('react')).href;
const jsxUrl = pathToFileURL(req.resolve('react/jsx-runtime')).href;
const REAL = new Set(['native/src/workout/guide/guide-card.tsx', 'native/src/workout/guide/card-frame.ts', 'native/src/workout/exercise-video-copy.ts'].map((p) => path.join(REPO, p)));
const data = (src) => ({ url: 'data:text/javascript,' + encodeURIComponent(src), shortCircuit: true });
const isFile = (p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};
const find = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(isFile);
const H = `const h=globalThis.__R.createElement;const press=(p,label)=>{globalThis.__presses.push({...p,label});};`;
const RN = `${H}
export const View=({children,accessibilityLabel,accessibilityViewIsModal,accessible})=>h('div',{'aria-label':accessibilityLabel,'aria-modal':accessibilityViewIsModal?'true':undefined},children);
export const Text=({children,accessibilityRole})=>h('span',accessibilityRole?{role:accessibilityRole}:null,children);
export const ScrollView=({children})=>h('div',{'data-scroll':'1'},children);
export const Modal=({visible,children})=>visible?h('div',{role:'dialog'},children):null;
export const Image=({accessibilityLabel})=>h('img',{alt:accessibilityLabel});
export const TextInput=({value,accessibilityLabel})=>h('input',{value,'aria-label':accessibilityLabel,readOnly:true});
export const Pressable=View;
export const Animated={View,Value:class {interpolate(){return 0}}};
export const StyleSheet={create:(x)=>x,hairlineWidth:1,absoluteFill:{},absoluteFillObject:{},flatten:(x)=>x};
export const Platform={OS:'ios',select:(o)=>o.ios??o.default};
export const Keyboard={addListener:()=>({remove(){}})};
export const AccessibilityInfo={isReduceMotionEnabled:()=>Promise.resolve(false),addEventListener:()=>({remove(){}}),announceForAccessibility:(t)=>globalThis.__announced.push(t),sendAccessibilityEvent:()=>{}};
export const useWindowDimensions=()=>globalThis.__win;`;
const ENTRY = `${H}
export const EntryBackdrop=()=>null;
export const EntryCardHead=({title,onClose})=>{press({onPress:onClose,accessibilityLabel:'닫기'},'close');return h('h2',null,title);};
export const EntryBoxHead=({title})=>h('h3',null,title);
export const EntryTabs=({tabs,current})=>h('nav',null,tabs.map((t,i)=>h('span',{key:i,'data-current':i===current?'1':undefined},t.label)));
export const EntryPrev=({onPress,disabled})=>{press({onPress,disabled},'prev');return h('button',null,'이전');};
export const entryCard=new Proxy({},{get:()=>({})});
export const useEntrySheetSkin=()=>({});`;
const UI = `export const TYPE=new Proxy({},{get:()=>({})});export const usePalette=()=>new Proxy({},{get:()=>'#123456'});export const withAlpha=(c)=>c;`;
const BUTTON = `${H}export const ActionButton=(p)=>{press(p,p.label);return h('button',{'data-action':p.label,disabled:p.disabled||p.busy},p.label);};`;
const VIDEO = `${H}export const ExerciseVideo=(p)=>h('video',{'data-path':p.path,'data-ref':p.referenceVideoId});`;
const CLIP = `${H}export const GuideClip=(p)=>h('video',{'data-clip':p.clip.mediaId,'data-start':p.clip.start,'data-end':p.clip.end});`;
registerHooks({
  resolve(s, c, next) {
    if (s === 'react') return { url: reactUrl, shortCircuit: true };
    if (s === 'react/jsx-runtime') return { url: jsxUrl, shortCircuit: true };
    if (s === 'react-native') return data(RN);
    if (s === 'react-native-safe-area-context') return data('export const useSafeAreaInsets=()=>globalThis.__inset??{top:59,bottom:34,left:0,right:0};');
    if (s === '~/shell/entry-card') return data(ENTRY);
    if (s === '~/lib/ui') return data(UI);
    if (s === '~/shell/action-button') return data(BUTTON);
    if (s === '~/workout/parts') return data(VIDEO);
    if (s === '../exercise-video-visibility') return data('export const useExerciseVideoLifecycle=()=>{};');
    if (s === './guide-reference') return data("export const GuideReferencePlayer=({segment})=>globalThis.__R.createElement('iframe',{'data-purpose':segment.purpose});");
    if (s === './guide-clip') return data(CLIP);
    const parent = c.parentURL?.startsWith('file:') ? fileURLToPath(c.parentURL) : '';
    if ((s.startsWith('./') || s.startsWith('../')) && (!parent.startsWith(REPO) || parent.includes(`${path.sep}node_modules${path.sep}`))) return next(s, c);
    let file = null;
    if (s.startsWith('@/')) file = find(path.join(REPO, s.slice(2)));
    else if (s.startsWith('~/')) file = find(path.join(REPO, 'native/src', s.slice(2)));
    else if (s.startsWith('./') || s.startsWith('../')) file = parent ? find(path.resolve(path.dirname(parent), s)) : null;
    if (file) {
      const pureLib = file.startsWith(path.join(REPO, 'lib') + path.sep) && !file.endsWith('.tsx') && !file.includes(`${path.sep}lib${path.sep}prisma`);
      if (REAL.has(file) || pureLib) return next(pathToFileURL(file).href, c);
      throw new Error(`guide-card-render: 가짜가 없는 모듈 ${path.relative(REPO, file)} (${parent && path.relative(REPO, parent)})`);
    }
    return next(s, c);
  },
  load(url, c, next) {
    if (url.startsWith('file:') && url.endsWith('.tsx'))
      return {
        format: 'module',
        shortCircuit: true,
        source: ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText,
      };
    return next(url, c);
  },
});
