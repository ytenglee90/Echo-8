import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Keep the registration audit and developer navigation on the same source of truth.
export function discoverPlugins(root) {
  const plugins = new Map();
  const directory = path.join(root, 'src/plugins');
  for (const relative of fs.readdirSync(directory, { recursive: true }).sort()) {
    if (!/\.tsx?$/u.test(relative)) continue;
    const file = path.join(directory, relative);
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function visit(node) {
      if (ts.isCallExpression(node) && node.expression.getText(source) === 'defineManifest') {
        const [id, name] = node.arguments;
        if (!id || !ts.isStringLiteral(id)) throw new Error('Expected literal plugin id in ' + file);
        if (plugins.has(id.text)) throw new Error('Duplicate manifest: ' + id.text);
        plugins.set(id.text, {
          name: name && ts.isStringLiteral(name) ? name.text : id.text,
          file: path.relative(root, file).split(path.sep).join('/'),
        });
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return plugins;
}
