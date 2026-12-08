import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// Independent source-surface scan. Reading a declaration does not execute it.
const root = fileURLToPath(new URL('../', import.meta.url));
const stamp = '2026-11-28';
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'docs', `FEATURE-CATALOG-${stamp}.json`), 'utf8'));
const slash = text => text.replaceAll('\\', '/');
const relative = file => slash(path.relative(root, file));
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const target = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(target) : [target];
  }).sort();
}
const sourceFiles = ['src', 'app', 'cloud'].flatMap(dir => walk(path.join(root, dir)))
  .filter(file => /\.(?:tsx?|jsx?|mjs|css|sql)$/u.test(file));
const inventory = [], controls = [], registrations = [];
const literalNames = { command: new Set(), query: new Set(), capability: new Set() };
const declared = {
  command: new Set([...catalog.plugins.flatMap(plugin => plugin.commands), ...catalog.core.commands.map(item => item.type)]),
  query: new Set([...catalog.plugins.flatMap(plugin => plugin.queries), ...catalog.core.queries.map(item => item.type)]),
  capability: new Set(catalog.plugins.flatMap(plugin => plugin.providesCapabilities)),
};
function location(node, unit) {
  return { file: relative(unit.fileName), line: unit.getLineAndCharacterOfPosition(node.getStart()).line + 1 };
}
function attrText(attr, unit) {
  if (!attr.initializer) return 'true';
  return ts.isStringLiteralLike(attr.initializer) ? attr.initializer.text : attr.initializer.getText(unit);
}
function visibleText(node) {
  const pieces = [];
  function visit(item) {
    if (ts.isJsxText(item)) pieces.push(item.text);
    else if (ts.isJsxExpression(item)) {
      if (item.expression && ts.isStringLiteralLike(item.expression)) pieces.push(item.expression.text);
    } else ts.forEachChild(item, visit);
  }
  visit(node);
  return pieces.join(' ').replace(/\s+/gu, ' ').trim().slice(0, 240);
}
for (const file of sourceFiles) {
  const text = fs.readFileSync(file, 'utf8');
  inventory.push({ file: relative(file), bytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex') });
  if (!/\.(?:tsx?|jsx?|mjs)$/u.test(file)) continue;
  const unit = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const attributes = node.attributes.properties.filter(ts.isJsxAttribute);
      const spreads = node.attributes.properties.filter(ts.isJsxSpreadAttribute).map(attr => attr.expression.getText(unit));
      const handlers = attributes.filter(attr => /^on[A-Z]/u.test(attr.name.getText(unit)));
      const tag = node.tagName.getText(unit);
      const nativeControl = ['button', 'input', 'textarea', 'select', 'summary', 'a'].includes(tag);
      const named = attributes.filter(attr => ['label', 'title', 'aria-label', 'placeholder', 'ariaLabel', 'closeLabel'].includes(attr.name.getText(unit)));
      if (nativeControl || handlers.length || spreads.length) {
        const parent = ts.isJsxElement(node.parent) ? node.parent : node;
        const fields = Object.fromEntries(attributes.filter(attr => ['disabled', 'hidden', 'readOnly', 'type', 'role', 'min', 'max', 'step', 'maxLength', 'accept', 'multiple', 'tabIndex'].includes(attr.name.getText(unit))).map(attr => [attr.name.getText(unit), attrText(attr, unit)]));
        controls.push({ ...location(node, unit), tag, labels: named.map(attr => ({ field: attr.name.getText(unit), value: attrText(attr, unit) })), visibleText: visibleText(parent), fields, spreadAttributes: spreads, handlers: handlers.map(attr => ({ name: attr.name.getText(unit), expression: attr.initializer?.getText(unit) ?? 'true' })) });
      }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const receiver = node.expression.expression.getText(unit), method = node.expression.name.text;
      let kind, argument;
      if (receiver.endsWith('.commands') && method === 'register') { kind = 'command'; argument = node.arguments[0]; }
      if (receiver.endsWith('.queries') && method === 'register') { kind = 'query'; argument = node.arguments[0]; }
      if (receiver.endsWith('.capabilities') && method === 'provide') { kind = 'capability'; argument = node.arguments[0]; }
      if (receiver.endsWith('.router') && ['registerCommand', 'registerQuery'].includes(method)) { kind = method === 'registerCommand' ? 'command' : 'query'; argument = node.arguments[1]; }
      if (kind) {
        const property = argument && ts.isObjectLiteralExpression(argument) ? argument.properties.find(prop => ts.isPropertyAssignment(prop) && prop.name.getText(unit) === (kind === 'capability' ? 'key' : 'type')) : undefined;
        const initializer = property?.initializer;
        const name = initializer && ts.isStringLiteralLike(initializer) ? initializer.text : undefined;
        registrations.push({ ...location(node, unit), kind, name, expression: name ? undefined : initializer?.getText(unit) ?? argument?.getText(unit) ?? '(missing)', declared: name ? declared[kind].has(name) : undefined });
        if (name) literalNames[kind].add(name);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(unit);
}
const compositionFile = path.join(root, 'src/plugins/composition.ts');
const composition = ts.createSourceFile(compositionFile, fs.readFileSync(compositionFile, 'utf8'), ts.ScriptTarget.Latest, true);
let compositionEntries = [];
function compositionVisit(node) {
  if (ts.isReturnStatement(node) && node.expression && ts.isArrayLiteralExpression(node.expression)) compositionEntries = node.expression.elements.map(item => item.getText(composition));
  ts.forEachChild(node, compositionVisit);
}
compositionVisit(composition);
const registryReview = Object.fromEntries(Object.keys(declared).map(kind => [kind, {
  manifestOrCoreNames: declared[kind].size,
  literalNames: literalNames[kind].size,
  literalNamesOutsideCatalog: [...literalNames[kind]].filter(name => !declared[kind].has(name)),
  namesNotProvenByLiteralSites: [...declared[kind]].filter(name => !literalNames[kind].has(name)),
  dynamicSites: registrations.filter(item => item.kind === kind && !item.name).length,
}]));
const digest = createHash('sha256').update(inventory.map(item => item.file + ':' + item.sha256).join('\n')).digest('hex');
const snapshot = {
  schemaVersion: 1, date: stamp,
  scope: 'Static source-surface inventory, not a semantic completeness proof or runtime acceptance result.',
  sourceDigest: digest, sourceFiles: inventory, compositionEntries,
  counts: { sourceFiles: inventory.length, compositionEntries: compositionEntries.length, interactiveJsxSites: controls.length, registrationSites: registrations.length },
  registryReview, controls, registrations,
};
fs.writeFileSync(path.join(root, 'docs', `FEATURE-COVERAGE-${stamp}.json`), JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
const cell = value => String(value ?? '—').replaceAll('|', '\\|').replace(/\s+/gu, ' ');
const sourceLink = item => `[${item.file}:${item.line}](../${item.file}#L${item.line})`;
const out = [
  '# Echo-8 功能目录覆盖审计', '',
  '本轮复核确认：初版的 423 项编号操作不是所有细节的证明。插件和动作注册目录覆盖较完整，但一些条件入口、键盘行为、恢复模式和设置字段未在中文总册中单独展开。补充说明已写入总册，下面保留独立源码扫描的边界与入口。', '',
  '本审计覆盖 src、app、cloud 中的 TypeScript、TSX、JavaScript、CSS 与 SQL 文件，排除依赖、构建输出、用户书籍和本机私有数据。脚本、测试、历史 ADR 不是运行功能的第二份实现，因此不据其数量增加功能数。', '',
  '这是静态扫描报告；后续独立 [深度复核](FEATURE-DEEP-2026-11-28.zh-CN.md) 已实际启动全量与托管插件，确认下表未由字面量直接证明的名称都存在于运行注册表。静态差集继续保留，用来区分两种方法的证据，而非当前仍缺失注册的结论。', '',
  '| 检查项 | 数量或结论 |', '| --- | --- |',
  `| 产品源码文件 | ${inventory.length} |`, `| 唯一装配列表项 | ${compositionEntries.length} |`,
  `| 原生控件、带回调或展开属性的 JSX 位置 | ${controls.length}；这是候选源码位置数，不是唯一功能数 |`,
  `| 命令、查询与能力注册调用位置 | ${registrations.length}；循环和辅助注册函数会扩展为多个运行项 |`,
  '| 文档操作规则 | 总册逐项解释；源码入口附后，不能据自动扫描声称全部行为已人工核验 |',
  '| 运行验证 | 本静态扫描本身不启动应用、不调用模型；独立运行与测试结果见深度复核，静态扫描不等于全部功能验收 |', '',
  '## 注册目录与实现交叉核对', '',
  '下面按静态字面量注册点独立对照 manifest 和核心目录。动态循环、变量和辅助函数注册不能仅靠字面量匹配证明，须保留明确的未证明集合。能力的目录数量只包含插件提供能力，内核能力另列为目录外来源；它们不能被自动判成产品缺陷。', '',
  '| 类型 | 目录唯一名称 | 注册点字面量唯一名称 | 动态注册位置 | 目录外字面量 | 未由字面量直接证明的目录名称 |', '| --- | ---: | ---: | ---: | ---: | ---: |',
];
for (const [kind, group] of Object.entries(registryReview)) out.push(`| ${{ command: '命令', query: '查询', capability: '能力' }[kind]} | ${group.manifestOrCoreNames} | ${group.literalNames} | ${group.dynamicSites} | ${group.literalNamesOutsideCatalog.length} | ${group.namesNotProvenByLiteralSites.length} |`);
out.push('', '完整差集和每个动态表达式见 [审计 JSON](FEATURE-COVERAGE-2026-11-28.json) 的 registryReview 与 registrations，不将未证明项静默算作通过。', '',
  '## 本轮补齐的操作类别', '',
  '中文总册的“遗漏审计补充”按以下类别补齐：小地图键盘、重叠连线与标签按键、颜色选择器、搜索结果列表和多行输入、AI 窗口与滚动条、写回模式、记忆冲突、技能草稿与删除、模型高级设置、远程语义字段、个人用语与学习、协作预算和运行记录、启动恢复与安全模式。', '',
  '## 交互源码入口', '',
  '按文件列出原生控件、具有 onClick、onKeyDown、onPointer 等回调，以及使用属性展开的 JSX 位置。展开对象可能包含转发的事件，保留其表达式供核对，不假定静态扫描已把它完全求值。动态标签与条件字段保留源码，不猜测当前界面一定显示。空标签可由共享组件或父级 label 提供。多个位置可能属于同一个操作。完整回调、字段约束与源码哈希在 JSON 中。', '',
);
for (const file of [...new Set(controls.map(item => item.file))]) {
  out.push(`### ${file}`, '', '| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |', '| --- | --- | --- | --- | --- |');
  for (const item of controls.filter(item => item.file === file)) {
    const labels = item.labels.map(label => `${label.field}=${label.value}`).join('；');
    out.push(`| ${sourceLink(item)} | ${cell(item.tag)} | ${cell(labels || item.visibleText || '由父级或调用方提供')} | ${[...item.handlers.map(handler => cell(handler.name)), ...item.spreadAttributes.map(expression => '展开：' + cell(expression))].join('、') || '原生控件'} | ${cell(Object.entries(item.fields).map(([key, value]) => key + '=' + value).join('；'))} |`);
  }
  out.push('');
}
out.push('## 审计结论的适用范围', '',
  '可以确认注册目录的提取范围、源码位置覆盖和本轮发现的具体补漏；不能将这些统计解释为“所有分支和异常路径均已人工解释并实际测试”。要对全部行为给出验收结论，还需按浏览器、插件状态、数据规模和权限组合执行测试矩阵。后续源码变化也会使当前快照过期。', '',
  `本轮产品源码内容摘要：${digest}。该摘要只用于识别快照，不是发布版本或线上一致性的证明。`, '');
fs.writeFileSync(path.join(root, 'docs', `FEATURE-COVERAGE-${stamp}.zh-CN.md`), out.join('\n'), 'utf8');
console.log(JSON.stringify({ ...snapshot.counts, registryReview: Object.fromEntries(Object.entries(registryReview).map(([kind, review]) => [kind, {
  declaredNames: review.manifestOrCoreNames, literalNames: review.literalNames, dynamicSites: review.dynamicSites,
  literalNamesOutsideCatalog: review.literalNamesOutsideCatalog.length,
  namesNotProvenByLiteralSites: review.namesNotProvenByLiteralSites.length,
}])) }, null, 2));
