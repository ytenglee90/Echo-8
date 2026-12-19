import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { moduleSourceOwners, validateModuleMatrix } from '../tools/lib/module-acceptance.mjs';

const matrix = JSON.parse(readFileSync('docs/project/module-acceptance.json', 'utf8'));
const owners = moduleSourceOwners(matrix);

for (const module of matrix.modules as Array<{ id: string; sources: string[]; kind: string }>) {
  test(`${module.id}: runtime source has one accountable owner and a complete ten-goal decision`, () => {
    const files = [...owners].filter(([, owner]) => owner === module.id).map(([file]) => file);
    assert.ok(files.length > 0);
    assert.equal(Object.keys(matrix.modules.find((item: { id: string }) => item.id === module.id).goals).length, 10);
    for (const file of files) {
      assert.ok(readFileSync(file).length > 0, `${module.id}: empty runtime source ${file}`);
      if (module.kind === 'kernel' && /\.[cm]?[jt]sx?$/u.test(file)) {
        assert.doesNotMatch(readFileSync(file, 'utf8'), /from\s+['"][^'"]*\/plugins\/|import\(['"][^'"]*\/plugins\//u, file);
      }
    }
  });
}

test('module decisions cover every catalog entry and all current runtime source files', () => {
  validateModuleMatrix(matrix);
});
