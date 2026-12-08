import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { AI_MEMORY_DIRECTIVE_COMMANDS } from '../src/plugins/ai-assistant/memory-protocol.ts';
import { NATURAL_COLORS } from '../src/services/natural-canvas-rules.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const stamp = '2026-11-28';
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? files(file) : [file];
  }).sort();
}
const relative = file => path.relative(root, file).replaceAll('\\', '/');
const types = [], tests = [], listeners = [], routes = [], tables = [], cloudRouteGuards = [];
const naturalKindSources = new Map();
for (const file of ['src', 'app', 'cloud', 'tests', 'e2e', 'portable-e2e'].flatMap(dir => files(path.join(root, dir)))) {
  const filename = relative(file);
  if (file.endsWith('.sql') && filename.startsWith('cloud/')) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/CREATE\s+(UNIQUE\s+)?(TABLE|VIEW|TRIGGER|INDEX)\s+(?:IF\s+NOT\s+EXISTS\s+)?([\w]+)[\s\S]*?;/giu)) tables.push({ file: filename, line: text.slice(0, match.index).split('\n').length, kind: match[2].toLowerCase(), unique: Boolean(match[1]), name: match[3], definition: match[0] });
  }
  if (!/\.(?:tsx?|jsx?|mjs)$/u.test(file)) continue;
  const unit = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const location = node => ({ file: filename, line: unit.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
  function visit(node) {
    if (['src/services/ai-task-route.ts', 'src/services/natural-canvas-rules.ts'].includes(filename) && ts.isTypeAliasDeclaration(node) && ['NaturalCanvasOperation', 'ExtendedCanvasOperation'].includes(node.name.text)) {
      const scan = item => {
        if (ts.isPropertySignature(item) && item.name.getText(unit) === 'kind' && item.type) for (const member of ts.isUnionTypeNode(item.type) ? item.type.types : [item.type]) if (ts.isLiteralTypeNode(member) && ts.isStringLiteral(member.literal)) naturalKindSources.set(member.literal.text, location(item));
        ts.forEachChild(item, scan);
      };
      scan(node);
    }
    if (filename.startsWith('cloud/data-worker/') && ts.isIfStatement(node) && /url\.pathname|request\.method|action ===/u.test(node.expression.getText(unit))) cloudRouteGuards.push({ ...location(node), condition: node.expression.getText(unit) });
    if (filename.startsWith('cloud/data-worker/') && ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'exec' && node.arguments.some(argument => argument.getText(unit) === 'url.pathname')) cloudRouteGuards.push({ ...location(node), condition: node.getText(unit) });
    if (filename.startsWith('src/') && (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node))) {
      const kind = ts.isInterfaceDeclaration(node) ? 'interface' : ts.isEnumDeclaration(node) ? 'enum' : 'type';
      const members = ts.isTypeAliasDeclaration(node) ? undefined : node.members.map(member => ({ name: member.name?.getText(unit), optional: Boolean(member.questionToken), type: member.type?.getText(unit), source: member.getText(unit) }));
      types.push({ ...location(node), name: node.name.text, kind, exported: Boolean(node.modifiers?.some(item => item.kind === ts.SyntaxKind.ExportKeyword)),
        extends: ts.isInterfaceDeclaration(node) ? node.heritageClauses?.map(item => item.getText(unit)) : undefined,
        members, definition: node.getText(unit),
      });
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(unit), first = node.arguments[0];
      if ((filename.startsWith('tests/') || filename.startsWith('e2e/') || filename.startsWith('portable-e2e/')) && /^(?:test|it)(?:\.(?:skip|fixme|only))?$/u.test(callee) && first && (ts.isStringLiteralLike(first) || ts.isTemplateExpression(first))) tests.push({ ...location(node), callee, dynamic: ts.isTemplateExpression(first), title: ts.isStringLiteralLike(first) ? first.text : first.getText(unit) });
      if (filename.startsWith('src/') && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'addEventListener') listeners.push({ ...location(node), event: first && ts.isStringLiteralLike(first) ? first.text : first?.getText(unit), target: node.expression.expression.getText(unit), handler: node.arguments[1]?.getText(unit) });
    }
    ts.forEachChild(node, visit);
  }
  visit(unit);
  if (filename.startsWith('app/api/')) {
    const methods = unit.statements.filter(node => ts.isFunctionDeclaration(node) && node.name && ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(node.name.text));
    for (const method of methods) routes.push({ ...location(method), method: method.name.text, route: '/' + filename.slice(4).replace(/\/route\.ts$/u, '') });
  }
}
const runtime = JSON.parse(fs.readFileSync(path.join(root, 'docs', `FEATURE-RUNTIME-${stamp}.json`), 'utf8'));
const coverage = JSON.parse(fs.readFileSync(path.join(root, 'docs', `FEATURE-COVERAGE-${stamp}.json`), 'utf8'));
const validationFile = path.join(root, 'artifacts', `feature-deep-verification-${stamp}.json`);
const validation = fs.existsSync(validationFile) ? JSON.parse(fs.readFileSync(validationFile, 'utf8')) : undefined;
if (validation) assert.equal(validation.sourceDigest, coverage.sourceDigest, 'Validation belongs to a different source snapshot');
const naturalKindCoverage = {
  align: ['DEEP016'], append: ['CTRL10'], arrange: ['LAY08', 'LAY09', 'LAY10'], 'arrange-followup': ['DEEP054'],
  'audit-names': ['DEEP019'], background: ['COLOR06'], batch: ['CTRL13'], 'choose-color': ['COLOR02'], 'choose-theme': ['COLOR01'], color: ['COLOR02'],
  connect: ['EDGE03', 'DEEP024'], 'connect-many': ['DEEP055'], content: ['CHAT17'], create: ['NODE01', 'DEEP027'], filter: ['DEEP014'], find: ['CTRL06'],
  group: ['GROUP01'], 'group-add': ['GROUP09'], 'group-columns': ['DEEP022'], 'group-remove': ['GROUP10'], 'group-rename': ['GROUP05'],
  line: ['EDGE11'], 'line-update': ['DEEP056'], move: ['NAV06'], narrow: ['CTRL05'], 'place-relative': ['LAY14'], 'placement-gap': ['DEEP054'],
  presentation: ['NODE07', 'NODE08'], preset: ['COLOR03', 'COLOR04', 'COLOR05'], relations: ['DEEP018'], 'relative-color': ['DEEP023'],
  remove: ['SEL13'], rename: ['NODE02'], replace: ['FIND12', 'CTRL11'], search: ['FIND03'], select: ['SEL01', 'SEL02'], 'set-body': ['NODE03'],
  'shortest-path': ['DEEP017'], 'sync-text': ['DEEP020', 'DEEP021'], theme: ['COLOR03', 'COLOR04'], ungroup: ['GROUP04'],
};
assert.deepEqual(Object.keys(naturalKindCoverage).sort(), [...naturalKindSources.keys()].sort(), 'A natural operation kind has no manual mapping');
const manual = fs.readFileSync(path.join(root, 'docs', `FEATURE-MANUAL-${stamp}.zh-CN.md`), 'utf8');
const manualIds = new Set([...manual.matchAll(/^\| ([A-Z]+\d+) \|/gmu)].map(match => match[1]));
for (const refs of Object.values(naturalKindCoverage)) for (const ref of refs) assert.ok(manualIds.has(ref), 'Manual operation is missing: ' + ref);
const browserCases = [];
for (const profile of ['hosted', 'portable']) {
  const file = path.join(root, 'artifacts', `feature-deep-${profile}-test-list-${stamp}.log`);
  if (!fs.existsSync(file)) continue;
  for (const match of fs.readFileSync(file, 'utf8').matchAll(/^\s*\[([^\]]+)\]\s*›\s*(.+?\.ts):(\d+):(\d+)\s*›\s*(.+)$/gmu)) {
    const listed = match[2].replaceAll('\\', '/');
    const base = profile === 'portable' ? 'portable-e2e' : 'e2e';
    const target = relative(path.resolve(root, base, listed));
    assert.ok(fs.existsSync(path.join(root, target)), 'Discovered browser source is missing: ' + target);
    browserCases.push({ profile, project: match[1], file: target, line: Number(match[3]), column: Number(match[4]), title: match[5].trim() });
  }
}
const snapshot = { schemaVersion: 1, date: stamp, sourceDigest: coverage.sourceDigest, scope: 'Source type fields, test declarations and application entry points; declarations do not imply runtime coverage.', validation,
  counts: { typeDeclarations: types.length, protocolTypeDeclarations: types.filter(item => item.file.startsWith('src/protocols/')).length,
    unitTestDeclarations: tests.filter(item => item.file.startsWith('tests/')).length, browserTestDeclarations: tests.filter(item => item.file.startsWith('e2e/') || item.file.startsWith('portable-e2e/')).length,
    discoveredHostedCases: browserCases.filter(item => item.profile === 'hosted').length, discoveredPortableCases: browserCases.filter(item => item.profile === 'portable').length,
    naturalOperationKinds: naturalKindSources.size, mappedNaturalOperationKinds: Object.keys(naturalKindCoverage).length,
    directDomListenerSites: listeners.length, controlApiRoutes: routes.length, dataWorkerRouteGuards: cloudRouteGuards.length, sqlObjects: tables.length },
  types, testDeclarations: tests, discoveredBrowserCases: browserCases, directDomListeners: listeners, controlApiRoutes: routes, dataWorkerRouteGuards: cloudRouteGuards, sqlObjects: tables, memoryDirectives: AI_MEMORY_DIRECTIVE_COMMANDS, naturalColors: NATURAL_COLORS,
  naturalOperationCoverage: Object.entries(naturalKindCoverage).map(([kind, manualIds]) => ({ kind, manualIds, ...naturalKindSources.get(kind) })),
};
fs.writeFileSync(path.join(root, 'docs', `FEATURE-DEEP-${stamp}.json`), JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
const cell = text => String(text ?? '—').replaceAll('|', '\\|').replace(/\s+/gu, ' ');
const link = item => `[${item.file}:${item.line}](../${item.file}#L${item.line})`;
const out = ['# Echo-8 深度复核与对象字段索引', '',
  '本轮把源码声明与实际插件启动分开核对，并收录对象类型字段、自然语言指令、测试定义和应用边界入口。使用当前工作树，不读取真实书籍、不请求模型、不访问云端服务。', '',
  '## 运行时注册闭合', '',
  '实际导入唯一插件装配并启动未替换的插件实现。隔离环境使用 memory-only 持久化；通过测试专用资源提供者读取正式附带的纠错规则 TXT；TSX 仅作 JSX 编译，没有改写插件函数。没有挂载浏览器 DOM，也没有把注册检查当作手势或真实模型验收。', '',
  '| 形态 | 活动插件 | 命令 | 查询 | 插件能力种类 | 能力声明 | 动作 | 快捷键 | 实际独立 UI 贡献 | 设置页 |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
for (const [index, profile] of runtime.profiles.entries()) {
  const labels = ['全量装配', '托管默认懒加载', '托管启用远程语义后'];
  const count = profile.counts;
  out.push(`| ${labels[index]} | ${count.activePlugins} | ${count.commands} | ${count.queries} | ${count.pluginCapabilityNames} | ${count.pluginCapabilityDeclarations} | ${count.actions} | ${count.shortcuts} | ${count.ui} | ${count.settingsPages} |`);
}
out.push('', '全部活动插件的命令、查询、提供能力、动作和快捷键都与源码 manifest 逐所有者比对，缺失与额外注册均为零。上一轮静态扫描的 87 条命令、6 条查询和24 种能力“未由字面量直接证明”，在全量运行注册表中均已找到。网络请求为 0，启动诊断无 error；内存模式提示按预期保留。原始证据见 [运行时报告](FEATURE-RUNTIME-2026-11-28.json)。', '',
  'UI 贡献存在一项明确差异：manifest 保留 ai.collaboration.controls，但没有把它注册为独立插槽贡献。协作控制实际嵌入助手卡片与执行过程，不能把保留 ID 再算成第 61 个独立界面，也不能误称运行控制不存在。', '',
  ...(validation ? ['## 本轮实际检查', '', validation.scope, '', '| 检查 | 实际结果 | 日志或证据 |', '| --- | --- | --- |', ...validation.checks.map(item => `| ${item.label} | ${cell(item.result)} | [${item.log}](../${item.log}) |`), '', '这些是当前源码快照与本轮 Chromium 环境的结果；不扩大为线上服务、真实模型质量、其他浏览器或任意状态组合的验收。', ''] : []),
  '## 深查范围计数', '', '| 检查项 | 数量 |', '| --- | ---: |', ...Object.entries(snapshot.counts).map(([name, count]) => `| ${name} | ${count} |`), '',
  '类型包含公开协议与实现中的本地类型，UI Props 也是类型声明，并非全部都是画布对象。测试定义在循环中可扩展成多个用例，不能把静态定义数量和运行测试数量混用。Markdown 目录保留原始测试标题；中文产品规则在功能总册中解释。', '',
  '## 正式记忆指令', '', '| 指令 | 用途与格式 |', '| --- | --- |', ...AI_MEMORY_DIRECTIVE_COMMANDS.map(item => `| ${item.token} | ${cell(item.description)} |`), '',
  '## 自然画布操作逐类型覆盖', '', '从 NaturalCanvasOperation 与 ExtendedCanvasOperation 提取全部 kind，再与手册编号对照。脚本对额外或遗漏类型及不存在的编号直接报错；类型收录不等于任意自然语言变体都能解析。', '', '| 类型 | 功能总册编号 | 类型来源 |', '| --- | --- | --- |', ...snapshot.naturalOperationCoverage.map(item => `| ${item.kind} | ${item.manualIds.join('、')} | ${link(item)} |`), '',
  '## 本地颜色名称', '', '这些是当前本地解析字典的固定色值，可直接指定六位十六进制色值；它不等于任意颜色描述都能离线解释。', '', '| 名称 | 色值 |', '| --- | --- |', ...Object.entries(NATURAL_COLORS).map(([name, color]) => `| ${name} | ${color} |`), '',
  '## 应用控制 API', '', '| 方法 | 路径 | 来源 |', '| --- | --- | --- |', ...routes.map(item => `| ${item.method} | ${item.route} | ${link(item)} |`), '',
  '这些是应用连接账户和安装个人服务所使用的后端入口，不是用户可以在 AI 输入框中直接调用的自然语言命令。', '',
  '## 个人数据服务路由规则', '', '保留当前 Worker 的路径匹配、动作及 HTTP 方法判断；URL 模式不授权访问，身份认证、版本、租约与请求体校验仍在各所有者中执行。', '', '| 判断表达式 | 来源 |', '| --- | --- |', ...cloudRouteGuards.map(item => `| ${cell(item.condition)} | ${link(item)} |`), '',
  '## SQL 数据对象', '', '包含控制服务与个人数据服务的表、索引及其字段、主键、唯一约束与外键声明；这是数据库结构目录，不将每个索引重复计算成一个用户功能。控制服务运行时也会建立相同基础表，并为旧安装表补 worker_version 列，见 [运行时建表与迁移](../src/server/cloud/control-store.ts)。', '', '| 类型 | 名称 | 定义与约束 | 来源 |', '| --- | --- | --- | --- |', ...tables.map(item => `| ${item.unique ? 'unique ' : ''}${item.kind} | ${item.name} | ${cell(item.definition)} | ${link(item)} |`), '',
  '## 对象与协议字段', '',
  '按源码文件列出协议接口和核心消息类型。完整定义、继承、可选字段及实现私有类型见 [深查 JSON](FEATURE-DEEP-2026-11-28.json) 的 types；这些原始字段不作为新增产品功能计数。', '',
);
for (const file of [...new Set(types.filter(item => item.file.startsWith('src/protocols/')).map(item => item.file))]) {
  out.push(`### ${file}`, '', '| 名称 | 类型 | 字段及可选标记 | 来源 |', '| --- | --- | --- | --- |');
  for (const item of types.filter(item => item.file === file)) out.push(`| ${cell(item.name)} | ${item.kind} | ${cell(item.members?.map(member => member.name + (member.optional ? '?' : '') + (member.type ? ': ' + member.type : '')).join('；') ?? item.definition.replace(/^export\s+/u, ''))} | ${link(item)} |`);
  out.push('');
}
out.push('## 测试场景逐项索引', '', '这是可追溯的场景目录，是否本轮执行及结果以独立运行日志为准。动态模板保留表达式，不把未展开参数当作已运行。', '');
for (const file of [...new Set(tests.map(item => item.file))]) {
  out.push(`### ${file}`, '', '| 场景 | 标题是否动态 | 来源 |', '| --- | --- | --- |');
  for (const item of tests.filter(item => item.file === file)) out.push(`| ${cell(item.title)} | ${item.dynamic ? '是' : '否'} | ${link(item)} |`);
  out.push('');
}
out.push('## 直接 DOM 事件入口', '', '补充 JSX 回调扫描没有单独表示的直接 DOM 监听位置。共享钩子、委托监听和转发回调应结合源文件阅读，不把它们重复计为独立工具。', '', '| 事件 | 目标 | 来源 |', '| --- | --- | --- |', ...listeners.map(item => `| ${cell(item.event)} | ${cell(item.target)} | ${link(item)} |`), '');
out.push('## 实际发现的浏览器用例', '', '由本轮 Playwright --list 得到，含循环展开与实际注册的 helper 场景。发现用例不表示执行通过；托管与单 HTML 是不同项目，名称相同也分别保留。', '', '| 形态 | 场景 | 来源 |', '| --- | --- | --- |', ...browserCases.map(item => `| ${item.profile} | ${cell(item.title)} | ${link(item)} |`), '');
fs.writeFileSync(path.join(root, 'docs', `FEATURE-DEEP-${stamp}.zh-CN.md`), out.join('\n'), 'utf8');
console.log(JSON.stringify(snapshot.counts, null, 2));
