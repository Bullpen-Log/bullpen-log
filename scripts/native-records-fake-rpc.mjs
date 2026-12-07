/**
 * 기록 탭 시험 전용(RECORDS-CHRISTMAS R2) — '~/lib/rpc' 를 시험이 조종하는 가짜로 바꾼다. 서버 · DB 에 닿지 않는다.
 * 시험이 globalThis.__recordsRpc = { call(action, ...args): Promise, write: number } 를 두고 store 를 import 한다.
 * 쓰는 법: `node --import ./scripts/native-test-register.mjs --import ./scripts/native-records-fake-rpc.mjs <시험>`
 */
import { register } from 'node:module';

const FAKE = `
export class RpcError extends Error { constructor(message, code, to) { super(message); this.code = code; this.to = to; } }
export const rpc = (action, ...args) => globalThis.__recordsRpc.call(action, ...args);
export const lastWriteAt = () => globalThis.__recordsRpc.write;
export const markWrite = () => { globalThis.__recordsRpc.write = Date.now() + Math.random(); };
`;
/* store.ts 는 './model' 처럼 확장자 없이 서로를 부른다 — 같은 폴더의 .ts · .tsx 를 찾아 준다 */
const HOOKS = `
import { statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
export function resolve(specifier, context, next) {
  if (specifier === '~/lib/rpc') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(FAKE)}), shortCircuit: true };
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL && context.parentURL.startsWith('file:') && !/\\.[cm]?[jt]sx?$/.test(specifier)) {
    const base = fileURLToPath(new URL(specifier, context.parentURL));
    const found = [base + '.ts', base + '.tsx'].find(isFile);
    if (found) return next(pathToFileURL(found).href, context);
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(HOOKS)}`);
