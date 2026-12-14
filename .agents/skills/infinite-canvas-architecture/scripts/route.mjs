import { loadProject, route, validateCoverage } from './navigation.mjs';
import { modes, topics } from './catalog.mjs';

const [mode, ...keys] = process.argv.slice(2);
if (!mode || mode === '--help') {
  console.log('route.mjs <mode> [topic ...]\n' + Object.keys(modes).join(' ') + '\n' + Object.keys(topics).join(' '));
} else {
  try {
    const project = loadProject();
    validateCoverage(project);
    console.log(JSON.stringify(route(project, mode, keys), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
