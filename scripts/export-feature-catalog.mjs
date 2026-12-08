import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { localActions } from '../src/plugins/workspace-actions/actions.ts';
import { AI_OPERATION_DEFINITIONS } from '../src/plugins/ai-assistant/operations.ts';
import { BUILTIN_SKILLS } from '../src/plugins/ai-assistant/builtin-skills.ts';
import { AUTOMATION_CHOICES } from '../src/plugins/ai-assistant/automation-capabilities.ts';
import { SKILL_SECTIONS } from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import { CANVAS_AGENT_TOOLS } from '../src/plugins/ai-assistant/canvas-agent-tools.ts';
import { ROLE_CANVAS_TOOLS } from '../src/plugins/ai-assistant/role-canvas-tools.ts';
import { COLLABORATION_TOOLS } from '../src/plugins/ai-assistant/collaboration-tools.ts';
import { LOAD_SKILL_TOOL, READ_SKILL_RESOURCE_TOOL } from '../src/plugins/ai-assistant/agent-skills.ts';
import { SEARCH_MEMORY_TOOL } from '../src/plugins/ai-assistant/memory-search-tool.ts';
import { AGENT_TASK_TOOLS } from '../src/plugins/ai-assistant/agent-task-tools.ts';

// Read-only source inventory. Does not start plugins, a browser, or network work.
const root = fileURLToPath(new URL('../', import.meta.url));
const stamp = '2026-11-28';
const cache = new Map();
const unresolved = [];
const slash = value => value.replaceAll('\\', '/');
const relative = file => slash(path.relative(root, file));
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const target = path.join(dir, entry.name);
    return entry.isDirectory() ? files(target) : /\.tsx?$/u.test(target) ? [target] : [];
  });
}
function source(file) {
  if (cache.has(file)) return cache.get(file);
  const ast = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const unit = { ast, variables: new Map(), imports: new Map() };
  cache.set(file, unit);
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) unit.variables.set(node.name.text, node.initializer);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  for (const node of ast.statements) {
    if (!ts.isImportDeclaration(node) || !node.importClause?.namedBindings || !ts.isNamedImports(node.importClause.namedBindings)) continue;
    if (!node.moduleSpecifier.text.startsWith('.')) continue;
    const target = path.resolve(path.dirname(file), node.moduleSpecifier.text);
    for (const binding of node.importClause.namedBindings.elements) unit.imports.set(binding.name.text, { file: target, name: binding.propertyName?.text ?? binding.name.text });
  }
  return unit;
}
function value(node, unit, seen = new Set()) {
  if (!node) return undefined;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) return value(node.expression, unit, seen);
  if (ts.isConditionalExpression(node)) {
    const yes = value(node.whenTrue, unit, seen), no = value(node.whenFalse, unit, seen);
    if (Array.isArray(yes) && Array.isArray(no)) return [...new Set([...yes, ...no])];
  }
  if (ts.isIdentifier(node)) {
    if (unit.bindings?.has(node.text)) return unit.bindings.get(node.text);
    if (node.text === 'localActions') return localActions;
    if (node.text === 'undefined') return undefined;
    const key = unit.ast.fileName + ':' + node.text;
    if (!seen.has(key)) {
      const next = new Set([...seen, key]);
      if (unit.variables.has(node.text)) return value(unit.variables.get(node.text), unit, next);
      const imp = unit.imports.get(node.text);
      if (imp && fs.existsSync(imp.file)) {
        const other = source(imp.file);
        if (other.variables.has(imp.name)) return value(other.variables.get(imp.name), other, next);
      }
    }
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap(item => {
    if (!ts.isSpreadElement(item)) return [value(item, unit, seen)];
    const spread = value(item.expression, unit, seen);
    return Array.isArray(spread) ? spread : [spread];
  });
  if (ts.isObjectLiteralExpression(node)) {
    const result = {};
    for (const prop of node.properties) {
      if (ts.isSpreadAssignment(prop)) Object.assign(result, value(prop.expression, unit, seen));
      else if (ts.isPropertyAssignment(prop)) {
        const key = ts.isComputedPropertyName(prop.name) ? value(prop.name.expression, unit, seen) : prop.name.text;
        result[typeof key === 'string' ? key : prop.name.getText()] = value(prop.initializer, unit, seen);
      }
      else if (ts.isShorthandPropertyAssignment(prop)) result[prop.name.text] = value(prop.name, unit, seen);
    }
    return result;
  }
  if (ts.isPropertyAccessExpression(node)) {
    const target = value(node.expression, unit, seen);
    if (target && typeof target === 'object' && node.name.text in target) return target[node.name.text];
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = value(node.left, unit, seen), right = value(node.right, unit, seen);
    if (['string', 'number'].includes(typeof left) && ['string', 'number'].includes(typeof right)) return left + right;
  }
  if (ts.isTemplateExpression(node)) {
    const parts = node.templateSpans.map(span => [value(span.expression, unit, seen), span.literal.text]);
    if (parts.every(([part]) => ['string', 'number'].includes(typeof part))) return node.head.text + parts.map(([part, tail]) => part + tail).join('');
  }
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText() === 'Object') {
    const target = value(node.arguments[0], unit, seen);
    if (target && !target.expression) {
      if (node.expression.name.text === 'values') return Object.values(target);
      if (node.expression.name.text === 'keys') return Object.keys(target);
    }
  }
  if (ts.isNewExpression(node) && node.expression.getText() === 'Set') {
    const items = value(node.arguments?.[0], unit, seen);
    if (Array.isArray(items)) return [...new Set(items)];
  }
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'flatMap') {
    const items = value(node.expression.expression, unit, seen), callback = node.arguments[0];
    if (Array.isArray(items) && callback && ts.isArrowFunction(callback) && ts.isPropertyAccessExpression(callback.body)) return items.flatMap(item => item[callback.body.name.text]);
  }
  return { expression: node.getText(unit.ast).slice(0, 200) };
}
function location(node, unit) {
  return { file: relative(unit.ast.fileName), line: unit.ast.getLineAndCharacterOfPosition(node.getStart()).line + 1 };
}
const plugins = [];
const ui = [];
const nativeTools = [];
const core = { commands: [], queries: [] };
const contracts = { commands: [], queries: [], capabilities: [] };
for (const file of [...files(path.join(root, 'src/plugins')), path.join(root, 'src/core/kernel.ts'), ...files(path.join(root, 'src/protocols'))]) {
  const unit = source(file);
  function visit(node, scope = unit) {
    if (relative(file).startsWith('src/plugins/ai-assistant/') && ts.isObjectLiteralExpression(node)) {
      const type = node.properties.find(prop => ts.isPropertyAssignment(prop) && prop.name.getText() === 'type');
      const definition = node.properties.find(prop => ts.isPropertyAssignment(prop) && prop.name.getText() === 'function');
      if (type && value(type.initializer, scope) === 'function' && definition) {
        const tool = value(definition.initializer, scope);
        if (typeof tool?.name === 'string') nativeTools.push({ ...tool, source: location(node, scope) });
      }
    }
    if (ts.isForOfStatement(node) && ts.isVariableDeclarationList(node.initializer)) {
      const declaration = node.initializer.declarations[0], collection = value(node.expression, scope);
      if (declaration && Array.isArray(collection) && ts.isArrayBindingPattern(declaration.name)) {
        for (const entry of collection) {
          const bindings = new Map(scope.bindings ?? []);
          declaration.name.elements.forEach((element, index) => { if (ts.isBindingElement(element) && ts.isIdentifier(element.name)) bindings.set(element.name.text, entry?.[index]); });
          visit(node.statement, { ...scope, bindings });
        }
        return;
      }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'defineManifest' && node.arguments.length >= 2) {
      const id = value(node.arguments[0], unit), name = value(node.arguments[1], unit);
      if (typeof id === 'string') plugins.push({ id, name, version: '0.1.0', apiVersion: '1', dataVersion: 1, category: 'feature', autoStart: true, ...value(node.arguments[2], unit), source: location(node, unit) });
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      const receiver = node.expression.expression.getText(unit.ast);
      if (['shortcut', 'action', 'contribute'].includes(method) && receiver.endsWith('.ui')) {
        const data = value(node.arguments[0], scope);
        ui.push({ kind: method, ...data, source: location(node, unit) });
      }
      if (relative(file) === 'src/core/kernel.ts' && ['registerCommand', 'registerQuery'].includes(method)) {
        const data = value(node.arguments[1], unit);
        core[method === 'registerCommand' ? 'commands' : 'queries'].push({ type: data?.type, owner: value(node.arguments[0], unit), source: location(node, unit) });
      }
    }
    if (ts.isInterfaceDeclaration(node)) {
      const group = { ApplicationCommandMap: 'commands', ApplicationQueryMap: 'queries', ApplicationCapabilityMap: 'capabilities' }[node.name.text];
      if (group) for (const member of node.members) {
        if (member.name && member.type) contracts[group].push({ type: member.name.text, contract: member.type.getText(unit.ast), source: location(member, unit) });
      }
    }
    ts.forEachChild(node, child => visit(child, scope));
  }
  visit(unit.ast);
}
plugins.sort((a, b) => a.id.localeCompare(b.id));
for (const plugin of plugins) {
  for (const key of ['commands', 'queries', 'events', 'signals', 'requiresCapabilities', 'optionalCapabilities', 'providesCapabilities', 'permissions', 'namespaces', 'ui', 'actions', 'shortcuts', 'dependencies']) {
    plugin[key] ??= [];
    if (!Array.isArray(plugin[key])) throw new Error('Unresolved manifest field: ' + JSON.stringify({ plugin: plugin.id, key, value: plugin[key] }));
    for (const item of plugin[key]) if (typeof item !== 'string') unresolved.push({ plugin: plugin.id, key, value: item });
  }
  plugin.shortcutsDetail = ui.filter(item => item.kind === 'shortcut' && plugin.shortcuts.includes(item.id));
  plugin.actionsDetail = ui.filter(item => item.kind === 'action' && plugin.actions.includes(item.id));
  plugin.uiDetail = ui.filter(item => item.kind === 'contribute' && plugin.ui.includes(item.id)).map(item => {
    const detail = { ...item };
    delete detail.component;
    return detail;
  });
}
const count = key => plugins.reduce((sum, plugin) => sum + plugin[key].length, 0);
const unique = key => new Set(plugins.flatMap(plugin => plugin[key])).size;
const actions = localActions.map(({ descriptor, commands, queries, capabilities }) => ({ ...descriptor, commands, queries, capabilities }));
const resolvedTools = [...CANVAS_AGENT_TOOLS, ...ROLE_CANVAS_TOOLS, ...COLLABORATION_TOOLS, LOAD_SKILL_TOOL, READ_SKILL_RESOURCE_TOOL, SEARCH_MEMORY_TOOL, ...AGENT_TASK_TOOLS];
for (const item of nativeTools) {
  const actual = resolvedTools.find(tool => tool.function.name === item.name);
  if (!actual) throw new Error('Tool definition has no resolved catalog entry: ' + item.name);
  Object.assign(item, actual.function);
}
if (nativeTools.length !== resolvedTools.length) throw new Error('Tool inventory coverage mismatch');
const snapshot = {
  schemaVersion: 1, date: stamp, scope: 'Current working-tree source declarations; not a deployed-runtime acceptance report.',
  counts: { plugins: plugins.length, pluginCommands: count('commands'), uniquePluginCommands: unique('commands'), coreCommands: core.commands.length, pluginQueries: count('queries'), coreQueries: core.queries.length, capabilityDeclarations: count('providesCapabilities'), uniqueCapabilities: unique('providesCapabilities'), uiActions: count('actions'), shortcutDeclarations: count('shortcuts'), localActions: actions.length, aiOperations: AI_OPERATION_DEFINITIONS.length, builtinSkills: BUILTIN_SKILLS.length },
  plugins, core, contracts, localActions: actions,
  aiOperations: AI_OPERATION_DEFINITIONS.map(({ naturalPatterns, ...operation }) => ({ ...operation, naturalPatterns: naturalPatterns?.map(String) })),
  builtinSkills: BUILTIN_SKILLS, skillSections: SKILL_SECTIONS, automationChoices: AUTOMATION_CHOICES,
  nativeTools, uiRegistrations: ui, unresolved,
};
if (plugins.length !== 30 || new Set(plugins.map(plugin => plugin.id)).size !== 30 || unresolved.length) throw new Error('Unexpected manifest inventory: ' + JSON.stringify({ count: plugins.length, unresolved }));
const jsonFile = path.join(root, 'docs', `FEATURE-CATALOG-${stamp}.json`);
fs.writeFileSync(jsonFile, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
const cell = v => String(v ?? '—').replaceAll('|', '\\|').replaceAll('\n', ' ');
const code = v => '`' + cell(v) + '`';
const link = item => `[${item.source.file}:${item.source.line}](../${item.source.file}#L${item.source.line})`;
const out = [
  '# Echo-8 指令与插件完整索引', '',
  `日期：${stamp}。按当前工作树源码声明整理。命令是底层协议，并非全部对应独立按钮；实际可用项受插件生命周期、选择范围、权限和环境影响。`, '',
  '中文操作与规则见 [功能规则总册](FEATURE-MANUAL-2026-11-28.zh-CN.md)。完整输入 Schema、结果模式、权限、依赖、命名空间、事件、信号与类型契约见 [JSON 数据](FEATURE-CATALOG-2026-11-28.json)。', '',
  '## 统计口径', '', '条件式 manifest 字段取源码分支并集。能力声明与实际运行可用能力不同；快捷键的空默认键表示可自定义。插件实现版本、文档数据版本、API 版本各自独立。', '', '| 项目 | 数量 |', '| --- | ---: |', ...Object.entries(snapshot.counts).map(([key, number]) => `| ${key} | ${number} |`), '',
  '## 全部插件及公开协议', '',
];
for (const plugin of plugins) {
  out.push(`### ${plugin.name} ${plugin.id}`, '', `分类：${plugin.category}；数据版本：${plugin.dataVersion}；默认自动启动声明：${plugin.autoStart}。来源：${link(plugin)}。`, '',
    '| 命令 | 关联操作入口 | 类型契约 |', '| --- | --- | --- |');
  for (const command of plugin.commands) {
    const labels = [...new Set([...ui.filter(item => item.command === command).map(item => item.label), ...actions.filter(action => action.commands.includes(command)).map(action => action.label)].filter(item => typeof item === 'string'))];
    const contract = contracts.commands.find(item => item.type === command);
    out.push(`| ${code(command)} | ${labels.map(cell).join('；') || '所有者协议入口；内部提交或兼容入口也计入声明'} | ${contract ? link(contract) : '运行时由所有者校验'} |`);
  }
  out.push('',
    '| 协议种类 | 完整名称 |', '| --- | --- |');
  for (const [key, label] of [['queries', '查询'], ['providesCapabilities', '提供能力'], ['requiresCapabilities', '必须能力'], ['optionalCapabilities', '可选能力'], ['permissions', '权限'], ['namespaces', '命名空间'], ['events', '事件声明'], ['signals', '临时信号声明']]) {
    if (plugin[key].length) out.push(`| ${label} | ${plugin[key].map(code).join('、')} |`);
  }
  out.push('');
}
out.push('## 本地工作区全部动作', '', '这层动作由自然语言或固定计划调用，最终仍由原功能所有者执行。表中的参数列包括可选字段；必填条件、枚举、范围和嵌套结构以 JSON 的 inputSchema 为准。', '');
for (const category of [...new Set(actions.map(action => action.category))]) {
  out.push(`### ${category}`, '', '| 动作 ID | 中文含义 | 所有者 | 效果 | 参数 | 底层入口 |', '| --- | --- | --- | --- | --- | --- |');
  for (const action of actions.filter(action => action.category === category)) out.push(`| ${code(action.id)} | ${cell(action.label)} | ${code(action.owner)} | ${{ query: '只读', document: '文档变更或提案', workspace: '工作区', file: '文件或外部操作' }[action.effect] ?? cell(action.effect)} | ${cell(Object.entries(action.parameters ?? {}).map(([key, detail]) => key + '：' + detail).join('；'))} | ${[...action.commands, ...action.queries, ...action.capabilities].map(code).join('、')} |`);
  out.push('');
}
out.push('## 核心命令和查询', '', '| 类型 | 名称 | 所有者 | 来源 |', '| --- | --- | --- | --- |');
for (const [key, label] of [['commands', '命令'], ['queries', '查询']]) for (const item of core[key]) out.push(`| ${label} | ${code(item.type)} | ${code(item.owner)} | ${link(item)} |`);
out.push('', '## 快捷键默认绑定', '', 'mod 在 Windows 表示 Ctrl，在 macOS 表示 Command。个人设置可覆盖默认绑定。下表保留直接可静态解析的注册项；动态生成项另列在后面。', '', '| ID | 中文名称 | 默认键 | 命令或模式 | 来源 |', '| --- | --- | --- | --- | --- |');
for (const item of ui.filter(item => item.kind === 'shortcut' && typeof item.id === 'string')) out.push(`| ${code(item.id)} | ${cell(item.label)} | ${item.chord ? code(item.chord) : '未预设，可自定义'} | ${code(item.command ?? item.mode)} | ${link(item)} |`);
const missingShortcuts = plugins.flatMap(plugin => plugin.shortcuts.filter(id => !plugin.shortcutsDetail.some(item => item.id === id)).map(id => ({ plugin: plugin.id, id })));
if (missingShortcuts.length) out.push('', '### 动态生成的快捷键声明', '', ...missingShortcuts.map(item => `- ${code(item.plugin)}：${code(item.id)}`));
out.push('', '## 命令面板动作', '', '| ID | 名称 | 类别 | 命令 | 来源 |', '| --- | --- | --- | --- | --- |');
for (const item of ui.filter(item => item.kind === 'action' && typeof item.id === 'string')) out.push(`| ${code(item.id)} | ${cell(item.label)} | ${cell(item.category)} | ${code(item.command)} | ${link(item)} |`);
out.push('', '## AI 内容操作', '', '| ID | 名称 | 类别 | 作用 |', '| --- | --- | --- | --- |');
for (const item of snapshot.aiOperations) out.push(`| ${code(item.operation)} | ${item.label} | ${item.category} | ${item.description} |`);
out.push('', '## 内置技能', '', '| ID | 名称 | 用途 |', '| --- | --- | --- |');
for (const item of BUILTIN_SKILLS) out.push(`| ${code(item.id)} | ${item.name} | ${item.description} |`);
out.push('', '## 助手工具定义', '', '以下是源码中固定工具定义的并集，并非每轮同时开放。control_canvas_history 是保留定义，当前流程角色拒绝调用；阶段提交工具另由执行器按任务动态生成。完整参数见 JSON 的 nativeTools。', '', '| 工具 | 用途和条件 | 来源 |', '| --- | --- | --- |');
for (const item of nativeTools) out.push(`| ${code(item.name)} | ${cell(item.description)} | ${link(item)} |`);
out.push('', '## 当前自主编排能力', '', '| ID | 分组 | 名称 | 作用 |', '| --- | --- | --- | --- |');
for (const item of AUTOMATION_CHOICES) out.push(`| ${code(item.id)} | ${item.group} | ${item.name} | ${cell(item.description)} |`);
out.push('', '## 源码类型契约', '', 'JSON 的 contracts 按命令、查询和能力记录类型名、输入输出契约与源码行号。它覆盖声明合并的 ApplicationCommandMap、ApplicationQueryMap、ApplicationCapabilityMap；运行时仍要校验，不代表任意调用都可用。', '');
fs.writeFileSync(path.join(root, 'docs', `FEATURE-REFERENCE-${stamp}.zh-CN.md`), out.join('\n'), 'utf8');
console.log(JSON.stringify({ ...snapshot.counts, json: relative(jsonFile), missingShortcutDetails: missingShortcuts, unresolved }, null, 2));
