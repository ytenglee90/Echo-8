import { cloudflare } from '@cloudflare/vite-plugin';
import { sites } from '@openai/sites-vite-plugin';
import tailwindcss from '@tailwindcss/postcss';
import vinext from 'vinext';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { createClientRuntimePrebundle } from './tools/vite-client-runtime.ts';

const workerSafeDynamicImport: Plugin = {
  name: 'echo8:worker-safe-dynamic-import',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const referrer = request.headers.referer ?? '';
      if (request.url?.split('?')[0] !== '/@vite/client' ||
        !referrer.includes('/src/plugins/local-semantic-provider/worker-jobs.ts')) {
        next();
        return;
      }
      // Vite 8 injects its whole page HMR client solely to obtain injectQuery
      // for a Blob-module import. That client is invalid in WorkerGlobalScope.
      response.statusCode = 200;
      response.setHeader('Content-Type', 'text/javascript');
      response.setHeader('Cache-Control', 'no-store');
      response.end('export function injectQuery(url) { return url; }');
    });
  },
};

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === 'seatbelt';
const isPlaywrightServer = process.env.PLAYWRIGHT_TEST === 'true';
const developmentComposition: Plugin = {
  name: 'echo8:development-composition',
  apply: 'serve',
  enforce: 'pre',
  configureServer(server) {
    const sourceRoot = fileURLToPath(new URL('./src/', import.meta.url)).replaceAll('\\', '/');
    let restart: ReturnType<typeof setTimeout> | undefined;
    const invalidate = (file: string) => {
      if (!file.replaceAll('\\', '/').startsWith(sourceRoot)) return;
      if (restart) clearTimeout(restart);
      restart = setTimeout(() => { void server.restart(true); }, 100);
    };
    server.watcher.add(sourceRoot);
    server.watcher.on('change', invalidate);
    server.watcher.on('add', invalidate);
    server.watcher.on('unlink', invalidate);
    server.httpServer?.once('close', () => {
      if (restart) clearTimeout(restart);
      server.watcher.off('change', invalidate);
      server.watcher.off('add', invalidate);
      server.watcher.off('unlink', invalidate);
    });
  },
  transform(source, id) {
    if (this.environment.name !== 'client') return;
    const file = id.replaceAll('\\', '/');
    if (file.endsWith('/src/plugins/hosted-lazy.ts')) return source.replace("from './composition.ts'", "from 'echo8-composition'");
    if (file.endsWith('/src/app/create-hosted-application.ts')) return source.replace("from '../core/kernel.ts'", "from 'echo8-kernel'");
    if (file.endsWith('/src/app/ReadyApplication.tsx')) return source
      .replace("from '../shell/ApplicationShellHost.tsx'", "from 'echo8-shell-host'")
      .replace("from '../shell/InfiniteCanvasShell.tsx'", "from 'echo8-shell'");
  },
};
const architectureFixtureServer: Plugin = {
  name: 'echo8:architecture-fixture',
  apply: 'serve',
  configureServer(server) {
    if (!isPlaywrightServer) return;
    server.middlewares.use((request, response, next) => {
      if (request.url?.split('?')[0] !== '/__echo8_contracts__/') { next(); return; }
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end('<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script type="module" src="/tests/browser/architecture-fixture.tsx"></script></body></html>');
    });
  },
};
const ignoredWatchPaths = ['**/.pnpm-store/**', '**/local-data/**', '**/artifacts/**', '**/test-results/**'];

// The hosted editor starts every built-in plugin, but large feature families do
// not need to live in one cache-invalidating entry module. Keep their execution
// order unchanged while giving browsers independently cacheable, parallel-fetch
// chunks. The portable build deliberately remains single-file in its own config.
const hostedClientChunking = {
  name: 'echo8:hosted-client-chunking',
  enforce: 'post' as const,
  config() {
    return {
      environments: {
        client: {
          build: {
            rolldownOptions: {
              output: {
                codeSplitting: {
                  minSize: 10_000,
                  groups: [
                    {
                      name: 'ai-workspace',
                      test: /[\\/]src[\\/]plugins[\\/](ai-assistant|ai-provider|local-semantic-provider)[\\/]/,
                    },
                    {
                      name: 'writing-workspace',
                      test: /[\\/]src[\\/]plugins[\\/](text-assist|text-node|editor)[\\/]/,
                    },
                    {
                      name: 'workspace-tools',
                      test: /[\\/]src[\\/]plugins[\\/](annotations|command-palette|diagnostic-center|import-export|palette|search-replace|shortcut-center|smart-layout|statistics)[\\/]/,
                    },
                  ],
                },
              },
            },
          },
        },
      },
    };
  },
};

export default defineConfig(async ({command}) => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= 'false';
  process.env.WRANGLER_LOG_PATH ??= '.wrangler/logs';
  process.env.MINIFLARE_REGISTRY_PATH ??= '.wrangler/registry';
  const clientRuntime=command==='serve'?createClientRuntimePrebundle():undefined;

  return {
    css: { postcss: { plugins: [tailwindcss()] } },
    resolve: { alias: {
      ...clientRuntime?.aliases,
      'echo8-composition': fileURLToPath(new URL('./src/plugins/composition.ts', import.meta.url)),
      'echo8-kernel': fileURLToPath(new URL('./src/core/kernel.ts', import.meta.url)),
      'echo8-shell': fileURLToPath(new URL('./src/shell/InfiniteCanvasShell.tsx', import.meta.url)),
      'echo8-shell-host': fileURLToPath(new URL('./src/shell/ApplicationShellHost.tsx', import.meta.url)),
    } },
    environments: { client: { optimizeDeps: {
      include: [...(clientRuntime?.include??[]), 'echo8-composition', 'echo8-kernel', 'echo8-shell', 'echo8-shell-host', '@huggingface/tokenizers'],
      extensions: ['.tsx'],
      force: true,
      rolldownOptions: {
        // Retain source maps and diagnostic names while reducing the shared
        // dependency payload every isolated browser session has to parse.
        output: { minify: true, keepNames: true, codeSplitting: { groups: [{
          // The external WindowHost uses the same React instance. Keep React
          // outside the application chunk to avoid a circular initialization.
          name: 'echo8-react', test: /[\\/]node_modules[\\/](react(?:-dom|-server-dom-webpack)?|scheduler)[\\/]/, priority: 10,
        }, {
          name: 'echo8-client-runtime', test: /[\\/]node_modules[\\/]vinext[\\/]dist[\\/]/, tags: ['$initial' as const], priority: 5,
        }, {
          name: 'echo8-startup', test: /[\\/]src[\\/]/, tags: ['$initial' as const],
        }] } },
        plugins: [...(clientRuntime?[clientRuntime.optimizerPlugin]:[]),{
          name: 'echo8:shared-window-host',
          resolveId(source: string) {
            if (/(?:^|\/)window-host\.ts$/u.test(source)) return { id: '/src/ui/window-host.ts', external: 'absolute' as const };
          },
        }],
      },
    } } },
    // Tests need a stable page, not hot-reload behavior. In particular, a
    // Vite HMR update is not meaningful inside the managed Web Worker.
    server: {
      ...(isPlaywrightServer && { hmr: false }),
      watch: {
        ignored: ignoredWatchPaths,
        ...(isCodexSeatbeltSandbox && !isPlaywrightServer && { useFsEvents: false, usePolling: true }),
      },
    },
    plugins: [
      architectureFixtureServer,
      ...(clientRuntime?[clientRuntime.plugin]:[]),
      developmentComposition,
      workerSafeDynamicImport,
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] },
      }),
      hostedClientChunking,
    ],
  };
});
