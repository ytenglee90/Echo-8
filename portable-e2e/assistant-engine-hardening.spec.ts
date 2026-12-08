import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {assistantEngineHardeningScenarios} from '../e2e/helpers/assistant-engine-hardening-scenario.ts';
assistantEngineHardeningScenarios(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
