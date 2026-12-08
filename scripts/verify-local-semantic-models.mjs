import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';

// Uses the exact pinned resources downloaded to the existing ignored benchmark directory.
const directory = 'local-data/bge-comparison';
const browser = await chromium.launch();
const results = [];
try {
  for (const modelId of process.argv.slice(2).length ? process.argv.slice(2) : ['small-en', 'large']) {
    const page = await browser.newPage();
    await page.route('**/raw-ort/**', route => readFile(`${directory}/${new URL(route.request().url()).pathname.split('/').at(-1)}`)
      .then(body => route.fulfill({ body, contentType: 'application/octet-stream' })));
    await page.goto('http://localhost:3000/@vite/client', { waitUntil: 'commit' });
    const result = await page.evaluate(async ({ modelId, directory }) => {
      const jobs = await import('/src/plugins/local-semantic-provider/worker-jobs.ts');
      const { LOCAL_SEMANTIC_MODELS } = await import('/src/protocols/local-semantic.ts');
      const get = async (name, binary = false) => { const r = await fetch(`/${directory}/${name}`); if (!r.ok) throw Error(name); return binary ? r.arrayBuffer() : r.text(); };
      const [model, tokenizer, tokenizerConfig, runtimeModule, runtimeBackend, runtimeWasm] = await Promise.all([
        get(`${modelId}-model_quantized.onnx`, true), get(`${modelId}-tokenizer.json`), get(`${modelId}-tokenizer_config.json`),
        fetch('/raw-ort/ort.wasm.min.mjs').then(r => r.text()), fetch('/raw-ort/ort-wasm-simd-threaded.mjs').then(r => r.text()),
        get('ort-wasm-simd-threaded.wasm', true),
      ]);
      const started = performance.now();
      await jobs.loadLocalSemanticModel({ modelId, model, tokenizer, tokenizerConfig, runtimeModule, runtimeBackend, runtimeWasm });
      const english = modelId === 'small-en';
      const texts = english ? ['How can I recover accidentally deleted writing?', 'Daily snapshots and version history allow restoring an accidentally deleted manuscript.',
        'The bridge across the river is closed this weekend.', 'The cafe serves cold drinks after sunset.'] :
        ['渡口封航后怎样过江？', '渡轮已经停航，旅客需要绕行上游两公里处的公路桥。', '咖啡店周六开始举办摄影比赛。', '文档每日保存快照，可恢复误删内容。'];
      const { vectors, dimensions } = await jobs.embedLocalSemanticTexts({ texts });
      if (dimensions !== LOCAL_SEMANTIC_MODELS[modelId].dimensions) throw Error('Wrong dimensions');
      const similarity = vectors.slice(1).map(vector => vector.reduce((sum, value, i) => sum + value * vectors[0][i], 0));
      if (similarity[0] <= Math.max(...similarity.slice(1))) throw Error('Semantic retrieval ranked an unrelated original first');
      if (vectors.some(vector => Math.abs(Math.hypot(...vector) - 1) > 0.0001)) throw Error('Unnormalized vector');
      await jobs.disposeLocalSemanticModel();
      return { modelId, modelBytes: model.byteLength, dimensions, similarity, elapsedMs: Math.round(performance.now() - started) };
    }, { modelId, directory });
    results.push(result);
    console.log(JSON.stringify(result));
    await page.close();
  }
  await writeFile('local-data/memory-chain-model-verification.json', JSON.stringify(results, null, 2));
} finally { await browser.close(); }
