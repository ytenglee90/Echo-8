import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** Load real plugin views in headless audits without requiring a browser or JSX stubs. */
export function load(url, context, next) {
  if (url.startsWith('file:') && url.endsWith('.tsx')) return {
    format: 'module', shortCircuit: true,
    source: ts.transpileModule(fs.readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  };
  return next(url, context);
}
