import { relativeFile, sourceFingerprint, writeEvidence } from './architecture-evidence.mjs';

export default async function* architectureUnitReporter(events) {
  const fingerprint = sourceFingerprint();
  const tests = [];
  let summary;
  const diagnostics = new Map();
  for await (const event of events) {
    if (event.type === 'test:stderr') {
      const value = event.data;
      diagnostics.set(value.file, ((diagnostics.get(value.file) ?? '') + value.message).slice(-4096));
    }
    if (event.type === 'test:pass' || event.type === 'test:fail') {
      const value = event.data;
      const status = value.skip || value.todo ? 'skipped' : event.type === 'test:pass' ? 'passed' : 'failed';
      tests.push({ file: value.file ? relativeFile(value.file) : '', name: value.name, status });
      if (status === 'failed') yield `FAIL ${value.file}:${value.line} ${value.name}\n${String(value.details?.error?.stack ?? value.details?.error ?? '')}\n${diagnostics.get(value.file) ?? ''}\n`;
    }
    if (event.type === 'test:summary' && event.data.topLevel) summary = event.data;
  }
  const outcome = tests.length > 0 && tests.every(test => test.status === 'passed') ? 'passed' : 'failed';
  writeEvidence('unit', fingerprint, tests, outcome);
  yield `${tests.filter(test => test.status === 'passed').length}/${tests.length} unit cases passed` +
    (summary ? ` (${Math.round(summary.duration_ms)} ms)` : '') + '\n';
}
