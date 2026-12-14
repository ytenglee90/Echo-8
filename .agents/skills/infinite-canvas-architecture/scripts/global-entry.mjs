import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, read } from './navigation.mjs';

export function entryText() {
  const source = read(path.join(home, 'SKILL.md'));
  const end = source.indexOf('\n---\n', 4);
  if (end < 0) throw Error('Missing repository frontmatter');
  return source.slice(0, end + 5) + [
    '', '# Echo-8 仓库入口', '',
    '这是发现入口。全部规则、参考和脚本只在所选工作区的仓库中维护。',
    '',
    '1. 从当前项目或用户指定目录向上查找包名为 `echo-8-infinite-canvas` 的 package.json。工作区容器也检查其 `Canvas-App/infinite-canvas/`，Canvas-App 内检查 `infinite-canvas/`。只使用与当前任务相符的 checkout。',
    '2. 遵守工作区、Canvas-App 和项目内适用的 AGENTS.md，完整读取该项目的 `.agents/skills/infinite-canvas-architecture/SKILL.md`，以仓库版本为准。所有相对路径基于仓库技能目录，命令从项目根执行。不要递归调用同名全局入口。',
    '3. 未找到、缺少仓库技能或多个候选无法区分时，说明缺失并定位目标仓库，不能借用另一个工作区的规则。仅咨询时只读。',
    '',
  ].join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(entryText());
}
