import type { FullConfig, FullResult, Reporter, Suite } from '@playwright/test/reporter';
import { relativeFile, sourceFingerprint, writeEvidence } from './architecture-evidence.mjs';

/** Final test outcomes, including retries/skips, tied to the exact tested source tree. */
export default class ArchitectureReporter implements Reporter {
  private readonly profile: string;
  private fingerprint = '';
  private suite?: Suite;
  private shard: FullConfig['shard'] = null;
  constructor(options: { profile: string }) { this.profile = options.profile; }
  onBegin(config: FullConfig, suite: Suite) {
    this.fingerprint = sourceFingerprint(); this.suite = suite;
    this.shard = process.env.CI_SHARD ? JSON.parse(process.env.CI_SHARD) : config.shard;
  }
  onEnd(result: FullResult) {
    const tests = this.suite?.allTests().map(test => ({
      id: test.id, file: relativeFile(test.location.file), name: test.title, duration: test.results.at(-1)?.duration,
      status: test.outcome() === 'expected' && test.results.at(-1)?.status === 'passed' ? 'passed' :
        test.outcome() === 'skipped' ? 'skipped' : 'failed',
    })) ?? [];
    writeEvidence(this.profile, this.fingerprint, tests, result.status === 'passed' ? 'passed' : 'failed', { shard: this.shard });
  }
}
