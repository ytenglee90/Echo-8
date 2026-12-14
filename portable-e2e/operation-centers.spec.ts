import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerOperationCenterScenarios } from '../e2e/helpers/operation-centers-scenario.ts';

registerOperationCenterScenarios(pathToFileURL(fileURLToPath(new URL('../artifacts/Echo-8.html', import.meta.url))).href);
