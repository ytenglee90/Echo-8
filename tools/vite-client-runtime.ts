import { readFileSync,realpathSync } from 'node:fs';
import { dirname,relative,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

/** Share the current framework's client module graph and React contexts. */
export function createClientRuntimePrebundle() {
  const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)));
  const packageRoot=realpathSync(resolve(root,'node_modules/vinext/dist'));
  const controller=resolve(packageRoot,'server/app-browser-entry.js');
  const imports=readFileSync(controller,'utf8').split('//#region')[0];
  const modules=new Set([
    controller,
    ...[...imports.matchAll(/(?:from\s*|import\s*)["'](\.[^"']+)["']/gu)]
      .map(match=>resolve(dirname(controller),match[1])),
    resolve(packageRoot,'client/react-instance-bootstrap.js'),
    resolve(packageRoot,'client/dev-error-overlay.js'),
    resolve(packageRoot,'shims/layout-segment-context.js'),
  ]);
  const slash=(file: string)=>file.replaceAll('\\','/');
  const aliases=Object.fromEntries([...modules].map(file=>[
    'echo8-vinext-'+relative(packageRoot,file).replaceAll(/[\\/.]/gu,'-'),file,
  ]));
  const byFile=new Map(Object.entries(aliases).map(([alias,file])=>[slash(file),alias]));
  let refresh=false;
  const plugin: Plugin={
    name:'echo8:client-runtime-prebundle',apply:'serve',enforce:'pre',
    transform(source,id) {
      if (this.environment.name!=='client') return;
      const file=slash(id.split('?')[0]),prefix=slash(packageRoot);
      if (refresh && /\/src\/app\/(?:HostedInfiniteCanvasApplication|create-hosted-application|ReadyApplication)\.tsx?$/u.test(file)) {
        const preamble="import '@vitejs/plugin-react/preamble';\n";
        return /^['"]use client['"];?/u.test(source)
          ? source.replace(/^(['"]use client['"];?)/u,'$1\n'+preamble)
          : preamble+source;
      }
      if (!file.startsWith(prefix)&&!source.includes(prefix)) return;
      let next=source;
      for (const [target,alias] of byFile) {
        next=next.replaceAll(JSON.stringify(target),JSON.stringify(alias));
      }
      if (file.startsWith(prefix)) {
        next=next.replace(/((?:from\s*|import\s*(?:\(\s*)?))["'](\.[^"']+)["']/gu,(match,before:string,target:string)=>{
          const alias=byFile.get(slash(resolve(dirname(file),target)));
          return alias?before+JSON.stringify(alias):match;
        });
      }
      if (next!==source) return next;
    },
    configResolved(config) {
      refresh=config.server.hmr!==false;
      const client=config.environments.client;
      const options=client.optimizeDeps.rolldownOptions??={};
      options.transform??={};
      // The optimizer otherwise substitutes only NODE_ENV. Preserve the same
      // public client flags that Vite applies to unbundled framework modules.
      options.transform.define={
        'process.env':'{}',
        'import.meta.env':JSON.stringify({...config.env,SSR:false}),
        ...Object.fromEntries(Object.entries(client.define??{}).map(([key,value])=>[
          key,typeof value==='string'?value:JSON.stringify(value)??'undefined',
        ])),
        ...options.transform.define,
      };
    },
  };
  const optimizerPlugin={
    name:'echo8:client-runtime-virtual-boundaries',
    resolveId(source: string) {
      if (source.startsWith('virtual:') || source==='private-next-instrumentation-client' ||
        source==='@vitejs/plugin-rsc/browser') return {id:source,external:true};
    },
  };
  return {aliases,include:Object.keys(aliases),plugin,optimizerPlugin};
}
