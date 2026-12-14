import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverPlugins } from '../../../../scripts/lib/discover-plugins.mjs';
import { defaults, modes, topics } from './catalog.mjs';

export const home = fileURLToPath(new URL('../', import.meta.url));
export const root = path.resolve(home, '../../..');
export const read = file => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const unique = values => [...new Set(values)];
const reference = name => 'references/' + name + '.md';
const readOnly = new Set(['consult', 'review']);

export function decisions(index, files) {
  const records = new Map();
  for (const line of index.split('\n')) {
    if (!line.startsWith('| [')) continue;
    const match = line.match(/^\| \[(\d{4})\]\((ADR-\d{4}-.+?\.md)\) \| (.+?) \| (.+?) \|\s*$/u);
    if (!match) throw Error('Malformed ADR row: ' + line);
    const [, id, file, label, status] = match;
    if (records.has(id)) throw Error('Duplicate ADR: ' + id);
    if (!file.startsWith('ADR-' + id + '-') || !files.includes(file)) throw Error('ADR path mismatch: ' + file);
    const retired = /^(历史|已[由被]\s*\d{4}\s*(?:替代|取代|取消))/u.test(status.replaceAll('**', ''));
    if (!retired && !/^(?:有效|部分)/u.test(status.replaceAll('**', ''))) throw Error('Unknown ADR status: ' + id);
    records.set(id, { id, file: 'docs/' + file, label, status, retired });
  }
  for (const file of files) {
    if (/^ADR-\d{4}-/u.test(file) && records.get(file.slice(4, 8))?.file !== 'docs/' + file) {
      throw Error('Unindexed ADR: ' + file);
    }
  }
  return records;
}

export function loadProject() {
  const pkg = JSON.parse(read(path.join(root, 'package.json')));
  if (pkg.name !== 'echo-8-infinite-canvas') throw Error('Expected Echo-8 checkout');
  return {
    plugins: discoverPlugins(root),
    records: decisions(read(path.join(root, 'docs/ADR-INDEX.md')), fs.readdirSync(path.join(root, 'docs'))),
    commands: pkg.scripts, topics,
  };
}

export function validateCoverage(project) {
  const covered = new Set();
  const owned = new Set();
  const exists = (base, file) => {
    if (!fs.existsSync(path.join(base, file))) throw Error('Missing path: ' + file);
  };
  for (const [key, item] of Object.entries(project.topics)) {
    exists(home, reference(item.reference));
    for (const owner of item.owners) {
      if (!project.plugins.has(owner)) throw Error('Unknown owner: ' + owner);
      owned.add(owner);
    }
    for (const source of item.sources) exists(root, source);
    for (const test of item.tests) {
      if (test.includes('/')) exists(root, test);
      else if (!Object.hasOwn(project.commands, test)) throw Error('Unknown pnpm script: ' + test);
    }
    if (!item.primary.length || !item.tests.length) throw Error('Incomplete topic: ' + key);
    for (const id of [...item.primary, ...item.related]) {
      const record = project.records.get(id);
      if (!record) throw Error('Unknown ADR: ' + id);
      if (record.retired && item.primary.includes(id)) throw Error('Retired primary ADR: ' + id);
      covered.add(id);
    }
  }
  for (const id of project.plugins.keys()) if (!owned.has(id)) throw Error('Unmapped plugin: ' + id);
  for (const id of project.records.keys()) if (!covered.has(id)) throw Error('Unmapped ADR: ' + id);
}

export function route(project, mode, keys) {
  if (!Object.hasOwn(modes, mode)) throw Error('Unknown mode: ' + mode);
  const selected = unique([...keys, ...(defaults[mode] ?? [])]);
  if (!selected.length) throw Error('Select at least one topic');
  for (const key of selected) if (!Object.hasOwn(project.topics, key)) throw Error('Unknown topic: ' + key);
  const entries = selected.map(key => project.topics[key]);
  const collect = field => unique(entries.flatMap(entry => entry[field]));
  const primary = collect('primary');
  const related = collect('related').filter(id => !primary.includes(id));
  const engineering = modes[mode][1];
  const write = !readOnly.has(mode);
  const references = unique([
    ...(engineering ? ['engineering/' + engineering] : []),
    ...entries.map(entry => entry.reference),
    ...(write ? ['engineering/impact-analysis', 'engineering/testing'] : []),
  ]).map(reference);
  return {
    mode, intent: modes[mode][0], readOnly: !write, topics: selected,
    owners: collect('owners').map(id => ({ id, ...project.plugins.get(id) })),
    sources: collect('sources'), references,
    primary: primary.map(id => project.records.get(id)),
    related: related.filter(id => !project.records.get(id).retired),
    history: related.filter(id => project.records.get(id).retired),
    evidence: write ? [] : collect('tests').filter(file => file.includes('/')),
    suggestedChecks: write ? collect('tests') : [],
  };
}

export function renderMaps(project) {
  const rows = Object.entries(project.topics);
  const table = (title, note, headers, body) => [
    '# ' + title, '', note, '', '由 catalog.mjs 与项目登记生成。使用 pnpm run architecture:maps 更新。', '',
    ...[headers, headers.map(() => '---'), ...body].map(row => '| ' + row.join(' | ') + ' |'), '',
  ].join('\n');
  const ref = name => '[' + name + '](../' + reference(name) + ')';
  const source = file => '[' + file + '](../../../../' + file + ')';
  const link = (key, item) => [key, item.label, ref(item.reference)];
  const list = values => values.join('、') || '—';
  return {
    'task-routing.md': table('按任务选择模式和主题',
      '先选模式，再加主题。多主题合并去重。仅导航，不执行建议命令。无 Node 依赖时手动合并模式、默认主题与所选主题。改动另读[影响分析](../references/engineering/impact-analysis.md)与[验证](../references/engineering/testing.md)。',
      ['模式', '用途', '模式参考', '自动追加主题'], Object.entries(modes).map(([key, [label, name]]) =>
        [key, label, name ? ref('engineering/' + name) : '—', list(defaults[key] ?? [])])) +
      '\n| 主题 | 触及范围 | 必读参考 |\n| --- | --- | --- |\n' +
      rows.map(([key, item]) => '| ' + link(key, item).join(' | ') + ' |').join('\n') + '\n',
    'feature-ownership.md': table('从主题找到插件和系统入口',
      '按 manifest ID 找注册点。空插件列表示系统或工程入口。列出相关所有者，不授予跨插件调用权。',
      ['主题', '相关插件与声明', '实现、协议或系统入口'], rows.map(([key, item]) => [
        key, list(item.owners.map(id => {
          const plugin = project.plugins.get(id);
          return '[' + id + ' · ' + plugin.name + '](../../../../' + plugin.file + ')';
        })), list(item.sources.map(source)),
      ])),
    'adr-routing.md': table('按主题核对架构决策',
      '在[唯一决策索引](../../../../docs/ADR-INDEX.md)查编号与部分替代范围。首读条目以索引状态为准。相关编号按具体影响追加，历史条目不得指导新行为。',
      ['主题', '首读', '按影响追加', '历史追溯'], rows.map(([key, item]) => {
        const record = id => project.records.get(id);
        return [key, list(item.primary.map(id => '[' + id + '](../../../../' + record(id).file + ')')),
          list(item.related.filter(id => !record(id).retired)), list(item.related.filter(id => record(id).retired))];
      })),
    'test-routing.md': table('专项验证入口',
      '按风险选择，保留[仓库最低门禁](../../../../AGENTS.md)。带路径的是测试文件，其余为 pnpm run 脚本。长时、外部书籍或真实模型用例先确认前提、授权和成本。',
      ['主题', '可复用的验证'], rows.map(([key, item]) => [key, list(item.tests.map(test =>
        test.includes('/') ? source(test) : '`' + test + '`'))])),
  };
}
