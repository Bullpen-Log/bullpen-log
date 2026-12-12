/**
 * 첫 운동 가이드 — 진짜 공용 재생기 렌더 시험의 모듈 훅(FIRST-EXERCISE-GUIDE r2, AC3). 실행:
 *   node --import ./scripts/guide-card-render/player-hooks.mjs scripts/guide-card-render/player.mts
 * 진짜로 도는 것: guide-card.tsx · card-frame.ts · workout/parts.tsx(ExerciseVideo · LibraryClip · ClipPlayer) · exercise-video-youtube.tsx ·
 * exercise-video-fullscreen.tsx · exercise-video-copy.ts · exercise-video-active.ts 와 '@/lib' 의 순수 코드, 그리고 react-dom/client(아주 작은
 * 가짜 DOM 위 — 효과 · 상태가 실제로 돈다). 가짜: react-native · expo-video(시험이 상태를 바꾸는 가짜 재생기) · WebView(받은 props 를 남김) ·
 * 서버 주소 요청 · 폰 파일 · 조작부 · 화면 이탈 훅 · 카드 부품. DB · 네트워크 · 시뮬레이터 · Metro 없음 — 실제 기기 · 영상 재생 확인이 아니다.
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
globalThis.__win = { width: 390, height: 844, fontScale: 1, scale: 3 };
globalThis.__reduce = false;
globalThis.__players = [];
globalThis.__web = null;
globalThis.__ctl = null;
globalThis.__call = () => Promise.reject(new Error('no server'));
const URLS = Object.fromEntries(['react', 'react/jsx-runtime', 'react-dom/client'].map((s) => [s, pathToFileURL(req.resolve(s)).href]));
const REAL = new Set(
  [
    'native/src/workout/guide/guide-card.tsx',
    'native/src/workout/guide/guide-reference.tsx',
    'native/src/workout/guide/card-frame.ts',
    'native/src/workout/parts.tsx',
    'native/src/workout/exercise-video-youtube.tsx',
    'native/src/workout/exercise-video-fullscreen.tsx',
    'native/src/workout/exercise-video-copy.ts',
    'native/src/workout/exercise-video-active.ts',
  ].map((p) => path.join(REPO, p))
);
const data = (src) => ({ url: 'data:text/javascript,' + encodeURIComponent(src), shortCircuit: true });
const isFile = (p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};
const find = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(isFile);
const H = `const R=globalThis.__R;const h=R.createElement;const reg=(p,extra)=>{globalThis.__presses.push({...p,...extra});};
const host=(tag)=>({children,accessibilityLabel,accessibilityRole,testID})=>h(tag,{'aria-label':accessibilityLabel,role:accessibilityRole,'data-testid':testID},children);`;
const RN = `${H}
export const View=host('div');
export const Text=host('span');
export const ScrollView=host('div');
export const Pressable=(p)=>{reg(p,{});return h('button',{'aria-label':p.accessibilityLabel},p.children);};
export const Modal=({visible,children})=>visible?h('div',{role:'dialog'},children):null;
export const Image=({accessibilityLabel})=>h('img',{alt:accessibilityLabel});
export const TextInput=({value,accessibilityLabel})=>h('input',{value,'aria-label':accessibilityLabel,readOnly:true});
export const ActivityIndicator=({accessibilityLabel})=>h('i',{'aria-label':accessibilityLabel??'spinner'});
export const StatusBar=()=>null;
export const StyleSheet={create:(x)=>x,hairlineWidth:1,absoluteFill:{},absoluteFillObject:{},flatten:(x)=>x};
export const Linking={openURL:async()=>{}};export const Platform={OS:'ios',select:(o)=>o.ios??o.default};
export const Keyboard={addListener:()=>({remove(){}})};
export const Alert={alert(){}};
export const AppState={currentState:'active',addEventListener:()=>({remove(){}})};
export const Dimensions={get:()=>globalThis.__win};
class AV{constructor(v){this.v=v}setValue(v){this.v=v}interpolate(){return this}}
export const Animated={Value:AV,View:host('div'),timing:(_value,options)=>({start(done){if(done)globalThis.__anim={done,...options,stopped:false}},stop(){if(globalThis.__anim)globalThis.__anim.stopped=true}}),spring:()=>({start(){}})};
export const AccessibilityInfo={isReduceMotionEnabled:()=>Promise.resolve(globalThis.__reduce),addEventListener:()=>({remove(){}}),announceForAccessibility:()=>{},sendAccessibilityEvent:()=>{}};
export const useWindowDimensions=()=>globalThis.__win;`;
const ENTRY = `${H}
export const EntryBackdrop=()=>null;
export const EntryCardHead=({title,onClose})=>{reg({onPress:onClose,accessibilityLabel:'닫기'});return h('h2',null,title);};
export const EntryBoxHead=({title})=>h('h3',null,title);
export const EntryTabs=({tabs,current})=>h('nav',null,tabs.map((t,i)=>h('span',{key:i},t.label)));
export const EntryPrev=({onPress})=>{reg({onPress,accessibilityLabel:'이전'});return h('button',null,'이전');};
export const entryCard=new Proxy({},{get:()=>({})});
export const useEntrySheetSkin=()=>({});`;
const UI = `const P=new Proxy({},{get:()=>'#123456'});export const TYPE=new Proxy({},{get:()=>({})});export const usePalette=()=>P;export const withAlpha=(c)=>c;export const PALETTES=new Proxy({},{get:()=>P});export const SURFACE=new Proxy({},{get:()=>({})});`;
const BUTTON = `${H}export const ActionButton=(p)=>{reg({onPress:p.onPress,accessibilityLabel:p.label});return h('button',null,p.label);};`;
const CLIP = `${H}export const GuideClip=(p)=>h('video',{'data-clip':p.clip.mediaId});`;
const PRESS = `${H}export const Press=(p)=>{reg(p,{});return h('button',{'aria-label':p.accessibilityLabel},p.children);};`;
const VIDEO = `${H}
class FakePlayer{constructor(uri){this.uri=uri;this.status=globalThis.__initialStatus??'loading';this.playing=false;this.muted=false;this.loop=false;this.playbackRate=1;this.currentTime=0;this.duration=0;this.videoTrack=null;this.timeUpdateEventInterval=0;this.plays=0;this.pauses=0;this.l={};globalThis.__players.push(this);}
play(){this.plays++;}pause(){this.pauses++;}
addListener(n,f){(this.l[n]??=new Set()).add(f);return{remove:()=>this.l[n].delete(f)};}
emit(n,p){if(n==='statusChange')this.status=p.status;if(n==='playingChange')this.playing=p.isPlaying;for(const f of [...(this.l[n]??[])])f(p);}}
export const useVideoPlayer=(uri,setup)=>R.useMemo(()=>{const p=new FakePlayer(uri);setup?.(p);return p;},[uri]);
export const VideoView=()=>h('video',null);`;
const EXPO = `const R=globalThis.__R;
export const useEvent=(em,name,init)=>{const [v,set]=R.useState(init);R.useEffect(()=>{const s=em.addListener(name,(p)=>set(p));return()=>s.remove();},[em,name]);return v;};
export const useEventListener=(em,name,fn)=>{const r=R.useRef(fn);r.current=fn;R.useEffect(()=>{const s=em.addListener(name,(p)=>r.current(p));return()=>s.remove();},[em,name]);};`;
const WEB = `${H}export const WebView=(p)=>{globalThis.__web=p;return h('iframe',null);};`;
const CONTROLS = `${H}export const EXERCISE_VIDEO_RATES=[0.25,0.5,1,1.25];export const ExerciseVideoControls=(p)=>{globalThis.__ctl=p;return h('div',{'data-controls':'1','data-playing':String(p.playing)},p.status?h('span',null,p.status):null);};`;
const VIS = `export const useExerciseVideoLifecycle=(fn)=>{(globalThis.__leaves??=[]).push(fn);};export const useExerciseVideoNavigationGuard=()=>{};export const useOffscreenPause=()=>{};export const visibleFraction=()=>1;`;
const STUBS = {
  'react-native': RN,
  'react-native-safe-area-context': `const R=globalThis.__R;export const useSafeAreaInsets=()=>({top:59,bottom:34,left:0,right:0});export const SafeAreaProvider=({children})=>children;`,
  'react-native-gesture-handler': `export const GestureHandlerRootView=({children})=>children;export const GestureDetector=({children})=>children;export const usePanGesture=()=>({});`,
  'react-native-webview': WEB,
  'expo-video': VIDEO,
  expo: EXPO,
  'expo-symbols': `export const SymbolView=()=>null;`,
  'expo-web-browser': `export const openBrowserAsync=async()=>{};`,
  'expo-screen-orientation': `export const getOrientationLockAsync=async()=>0;export const unlockAsync=async()=>{};export const lockAsync=async()=>{};export const OrientationLock={};`,
  '~/shell/entry-card': ENTRY,
  '~/lib/ui': UI,
  '~/shell/action-button': BUTTON,
  './guide-clip': CLIP,
  '~/shell/press': PRESS,
  '~/shell/icon': `export const Icon=()=>null;`,
  '~/lib/rpc': `export const rpc=async()=>{throw new Error('no rpc');};`,
  '~/pitch/api': `export const call=(...a)=>globalThis.__call(...a);export const loadMe=async()=>({isAdmin:false});`,
  '../../modules/local-video': `export const LocalVideo={libraryLoad:()=>Promise.reject(new Error('none')),libraryFetch:()=>Promise.reject(new Error('none'))};`,
  '~/community/draft-guard': `export const useDraftGuard=()=>{};`,
  '~/library/sync': `export const rememberNote=()=>{};`,
  '~/training/favorites': `export const useFavs=()=>({has:()=>false,toggle(){}});`,
  '~/lib/site': `export const SITE_URL='https://example.test';`,
  './exercise-video-controls': CONTROLS,
  './exercise-video-visibility': VIS,
  '../exercise-video-visibility': VIS,
};
registerHooks({
  resolve(s, c, next) {
    if (Object.prototype.hasOwnProperty.call(URLS, s)) return { url: URLS[s], shortCircuit: true };
    if (Object.prototype.hasOwnProperty.call(STUBS, s)) return data(STUBS[s]);
    if (s.startsWith('react-native-webview/')) return data('export {};');
    const parent = c.parentURL?.startsWith('file:') ? fileURLToPath(c.parentURL) : '';
    if ((s.startsWith('./') || s.startsWith('../')) && (!parent.startsWith(REPO) || parent.includes(`${path.sep}node_modules${path.sep}`))) return next(s, c);
    let file = null;
    if (s.startsWith('@/')) file = find(path.join(REPO, s.slice(2)));
    else if (s.startsWith('~/')) file = find(path.join(REPO, 'native/src', s.slice(2)));
    else if (s.startsWith('./') || s.startsWith('../')) file = parent ? find(path.resolve(path.dirname(parent), s)) : null;
    if (file) {
      const pureLib = file.startsWith(path.join(REPO, 'lib') + path.sep) && !file.endsWith('.tsx') && !file.includes(`${path.sep}lib${path.sep}prisma`);
      const harness = file.startsWith(path.join(REPO, 'scripts', 'guide-card-render') + path.sep);
      if (REAL.has(file) || pureLib || harness || file.endsWith('.json')) return next(pathToFileURL(file).href, c);
      throw new Error(`guide-player-render: 가짜가 없는 모듈 ${path.relative(REPO, file)} (${parent && path.relative(REPO, parent)})`);
    }
    return next(s, c);
  },
  load(u, c, next) {
    if (u.startsWith('file:') && (u.endsWith('.tsx') || (u.endsWith('.ts') && u.includes('/native/src/'))))
      return {
        format: 'module',
        shortCircuit: true,
        source: ts.transpileModule(readFileSync(fileURLToPath(u), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: false } }).outputText,
      };
    return next(u, c);
  },
});
