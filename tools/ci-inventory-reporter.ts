import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FullConfig, Reporter, Suite } from '@playwright/test/reporter';
import { relativeFile, sourceFingerprint } from './architecture-evidence.mjs';
import { independentEntries } from './lib/verification-inputs.mjs';

/** List mode only: never manufacture test outcomes or launch a browser. */
export default class InventoryReporter implements Reporter {
  onBegin(config: FullConfig, suite: Suite) {
    if (!process.env.CI_INVENTORY || config.shard) throw new Error('Inventory requires an explicit output and the complete suite');
    mkdirSync(path.dirname(process.env.CI_INVENTORY), { recursive: true });
    const independent = independentEntries();
    const timing = JSON.parse(readFileSync('docs/project/verification-timings.json','utf8'));
    if (timing.version !== 1 || !Number.isFinite(timing.defaultSeconds) || timing.defaultSeconds <= 0 ||
      Object.values(timing.seconds).some(value=>!Number.isFinite(value) || Number(value)<=0)) throw new Error('Invalid scheduling weights');
    writeFileSync(process.env.CI_INVENTORY, JSON.stringify({ fingerprint: sourceFingerprint(), tests: suite.allTests().map(test => {
      let parent = test.parent;
      while (parent.type !== 'file' && parent.parent) parent = parent.parent;
      if (parent.type !== 'file' || !parent.location) throw new Error('Missing registration file');
      const entry = relativeFile(parent.location.file);
      const project = parent.project()?.name;
      if (!project) throw new Error('Missing browser project');
      const grepTitle=test.titlePath().filter(Boolean).join(' ');
      if (/\r|\n/u.test(grepTitle)) throw new Error('Test selector contains a line break');
      return { id: test.id, file: relativeFile(test.location.file), name: test.title, entry, grepTitle, independent: independent.has(entry), weight: timing.seconds[test.id] ?? timing.defaultSeconds };
    }) }, null, 2));
  }
}
