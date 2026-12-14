import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerAssistantControlScenarios } from '../e2e/helpers/assistant-controls-scenario.ts';
registerAssistantControlScenarios(pathToFileURL(fileURLToPath(new URL('../artifacts/Echo-8.html', import.meta.url))).href);
