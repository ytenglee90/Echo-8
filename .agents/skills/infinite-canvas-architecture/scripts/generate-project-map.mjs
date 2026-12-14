import fs from 'node:fs';
import path from 'node:path';
import { home, loadProject, read, renderMaps, validateCoverage } from './navigation.mjs';

const project = loadProject();
validateCoverage(project);
const directory = path.join(home, 'maps');
fs.mkdirSync(directory, { recursive: true });
for (const [file, contents] of Object.entries(renderMaps(project))) {
  const target = path.join(directory, file);
  if (!fs.existsSync(target) || read(target) !== contents) {
    fs.writeFileSync(target, contents);
    console.log('Updated ' + file);
  }
}
