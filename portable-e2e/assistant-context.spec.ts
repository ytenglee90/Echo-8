import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {assistantContextScenarios} from '../e2e/helpers/assistant-context-scenario.ts';
assistantContextScenarios(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
