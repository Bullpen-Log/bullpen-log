/**
 * Run from the repo root:
 *   node --import ./scripts/mechanics-rec-render/hooks.mjs scripts/mechanics-rec-render/web.mts
 *   node --import ./scripts/mechanics-rec-render/hooks.mjs scripts/mechanics-rec-render/native.mts
 * Isolated SSR render hooks for MECHANICS-REC-CHRISTMAS r2 checks. Only the target screen file and pure '@/lib' code run for real.
 * Every other UI module, server action and native API is replaced by an inert stub generated from its export names.
 * Nothing here touches the DB, network, simulator or Metro.
 */
import { registerHooks, createRequire } from 'node:module';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = process.env.REPO ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
process.env.REPO = REPO;
const req = createRequire(REPO + '/package.json');
const ts = req('typescript');
const React = req('react');
globalThis.__R = React;
globalThis.__presses = [];
globalThis.__opened = [];
const reactUrl = pathToFileURL(req.resolve('react')).href;
const jsxUrl = pathToFileURL(req.resolve('react/jsx-runtime')).href;
/* Real (not stubbed) screen files — both normal entry points */
const TARGETS = (process.env.TARGETS ?? 'app/(app)/training/mechanics-program.tsx,native/src/training/mechanics-home.tsx').split(',').filter(Boolean).map((p) => path.join(REPO, p));
const data = (src) => ({ url: 'data:text/javascript,' + encodeURIComponent(src), shortCircuit: true });
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
const find = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(isFile);
/* Universal inert stub: renders children, any property is itself, numbers coerce to 0. */
const STUB_PRELUDE = `const h=globalThis.__R.createElement;
const mk=(name)=>{const f=(p)=>h('div',{'data-stub':name},p&&p.children);return new Proxy(f,{get(t,k){if(k===Symbol.toPrimitive)return()=>0;if(k==='then'||['prototype','$$typeof','contextType','contextTypes','childContextTypes','getDerivedStateFromProps','getDerivedStateFromError','defaultProps','propTypes','_context','render','compare','type','_payload','_init'].includes(k))return undefined;if(k==='displayName')return name;if(typeof k==='symbol')return undefined;return mk(name+'.'+String(k));}});};`;
function stubFor(file, label) {
  const src = readFileSync(file, 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) for (const part of m[1].split(',')) { const n = part.split(/\s+as\s+/).pop()?.trim(); if (n && !n.startsWith('type ')) names.add(n); }
  const hasDefault = /export\s+default\s/.test(src);
  return data(STUB_PRELUDE + [...names].map((n) => `export const ${n}=mk(${JSON.stringify(label + ':' + n)});`).join('') + (hasDefault ? `export default mk(${JSON.stringify(label + ':default')});` : ''));
}
const NATIVE_RN = `const h=globalThis.__R.createElement;
export const View=({children,accessibilityLabel})=>h('div',accessibilityLabel?{'aria-label':accessibilityLabel}:null,children);
export const Text=({children,accessibilityRole})=>h('span',accessibilityRole?{role:accessibilityRole}:null,children);
export const StyleSheet={create:(x)=>x,hairlineWidth:1,absoluteFill:{},absoluteFillObject:{},flatten:(x)=>x};
export const Alert={alert:(...a)=>globalThis.__opened.push(['alert',...a])};
export const Linking={openURL:(u)=>{globalThis.__opened.push(['url',u]);return Promise.resolve();}};
export const Platform={OS:'ios',select:(o)=>o.ios??o.default};
export const ScrollView=View;export const Pressable=View;export const Image=()=>null;export const ActivityIndicator=()=>null;`;
registerHooks({
  resolve(s, c, next) {
    if (s === 'react') return { url: reactUrl, shortCircuit: true };
    if (s === 'react/jsx-runtime') return { url: jsxUrl, shortCircuit: true };
    if (s === 'server-only') return data('');
    if (s === 'react-native') return data(NATIVE_RN);
    if (s === 'next/link') return data(`export default function Link({href,children,className}){return globalThis.__R.createElement('a',{href,className},children);}`);
    if (s === 'next/navigation') return data('export const useRouter=()=>({refresh(){},push(){}});export const redirect=()=>{};export const usePathname=()=>"/";export const useSearchParams=()=>new URLSearchParams();export const unstable_rethrow=()=>{};export const notFound=()=>{};');
    if (s === '~/shell/press')
      return data(`export const Press=(p)=>{globalThis.__presses.push(p);return globalThis.__R.createElement('button',{'data-hint':p.accessibilityHint,role:p.accessibilityRole,disabled:p.disabled},p.children);};`);
    if (s === '@/lib/quiet-refresh') return data('export const quietRefresh=()=>{};');
    if (s === '@/lib/action-offline') return data('export const OFFLINE_MESSAGE="offline";export const orOffline=async(p)=>p;');
    if (s === '~/shell/action-button') return data(`export const ActionButton=(p)=>{globalThis.__presses.push({...p,kind:'action'});return globalThis.__R.createElement('button',{'data-action':p.label},p.label);};`);
    if (s === '~/shell/web-nav') return data('export const fromApp=(h)=>h;export const leaveTo=(h)=>globalThis.__opened.push(["leave",h]);');
    if (s === 'expo-router') return data('export const router={push:(h)=>globalThis.__opened.push(["push",h]),back(){}};export const Stack={Screen:()=>null};');
    if (s === 'expo-haptics') return data('export const impactAsync=async()=>{};export const ImpactFeedbackStyle={};export const notificationAsync=async()=>{};export const NotificationFeedbackType={};export const selectionAsync=async()=>{};');
    if (s === 'expo-symbols') return data(`export const SymbolView=({name})=>globalThis.__R.createElement('i',{'data-sym':name});`);
    if (s === 'react-native-reanimated') return data(`const AV=({children})=>globalThis.__R.createElement('div',null,children);export default {View:AV};export const useSharedValue=(v)=>({value:v});export const useAnimatedStyle=()=>({});export const useReducedMotion=()=>true;export const withDelay=(d,v)=>v;export const withSequence=(...v)=>v[0];export const withTiming=(v)=>v;`);
    const parent = c.parentURL?.startsWith('file:') ? fileURLToPath(c.parentURL) : '';
    if ((s.startsWith('./') || s.startsWith('../')) && (!parent.startsWith(REPO) || parent.includes(`${path.sep}node_modules${path.sep}`))) return next(s, c);
    const fromTarget = TARGETS.includes(parent);
    let file = null;
    if (s.startsWith('@/')) file = find(path.join(REPO, s.slice(2)));
    else if (s.startsWith('~/')) file = find(path.join(REPO, 'native/src', s.slice(2)));
    else if (s.startsWith('./') || s.startsWith('../')) file = parent ? find(path.resolve(path.dirname(parent), s)) : null;
    if (file) {
      const pure = file.startsWith(path.join(REPO, 'lib') + path.sep) && !file.endsWith('.tsx');
      if (TARGETS.includes(file) || (pure && !file.includes(`${path.sep}lib${path.sep}prisma`))) return next(pathToFileURL(file).href, c);
      if (fromTarget || s.startsWith('~/') || s.startsWith('@/components') || s.startsWith('@/app/')) return stubFor(file, path.relative(REPO, file));
      return next(pathToFileURL(file).href, c);
    }
    return next(s, c);
  },
  load(url, c, next) {
    if (url.startsWith('file:') && url.endsWith('.tsx'))
      return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText };
    return next(url, c);
  },
});
