import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { sourceFingerprint } from './architecture-evidence.mjs';
import { validateModuleMatrix } from './lib/module-acceptance.mjs';
import { createArchitectureImpact, moduleDependencies, readArchitectureChanges } from './lib/architecture-impact.mjs';

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--base')) throw new Error('Usage: architecture:impact [--base <commit>]');
const matrix = JSON.parse(readFileSync('docs/project/module-acceptance.json', 'utf8'));
const owners = validateModuleMatrix(matrix);
const { base, files, previous, deletedFiles } = readArchitectureChanges(process.cwd(), args[1] ?? process.env.ARCHITECTURE_BASE ?? 'HEAD');
const report = { version: 1, fingerprint: sourceFingerprint(), base, previousMatrixAvailable: Boolean(previous),
  ...createArchitectureImpact(matrix, files, moduleDependencies(owners), previous, deletedFiles) };
mkdirSync('test-results/architecture', { recursive: true });
writeFileSync('test-results/architecture/impact.json', JSON.stringify(report, null, 2));
const lines = ['# 本次变更的架构影响', '', `Git基线：${base}`, '',
  '此清单用于定位所属模块及命名用例，不证明业务已通过；正式验收仍执行完整门禁。动态能力协作同时受显式矩阵和全量契约测试保护。', '',
  `基线无矩阵且无法追溯归属的历史删除路径：${report.historicalDeletionsWithoutMatrix.length}；详见JSON。当前新增源码没有归属仍直接失败。`, '',
  '| 模块 | 影响来源 | 职责 |', '|---|---|---|', ...report.modules.map(module => `| ${module.id} | ${module.reason} | ${module.responsibility} |`)];
for (const module of report.modules) for (const goal of module.goals) if (goal.evidence) lines.push('', `${module.id}.${goal.id}: ${goal.criterion}`, ...goal.evidence.map(e => `- ${e.profile}: ${e.file} — ${e.tests.join(' / ')}`));
writeFileSync('test-results/architecture/impact.md', lines.join('\n') + '\n');
console.log(`Architecture impact: ${files.length} changed paths, ${report.modules.length} affected modules; base ${base}; prior matrix ${previous ? 'available' : 'not present at this baseline'}.`);
