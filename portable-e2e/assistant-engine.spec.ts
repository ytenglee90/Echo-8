import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {assistantEngineScenarios} from '../e2e/helpers/assistant-engine-scenario.ts';
assistantEngineScenarios(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
