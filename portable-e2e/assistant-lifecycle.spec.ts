import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {assistantLifecycleScenario} from '../e2e/helpers/assistant-lifecycle-scenario.ts';
assistantLifecycleScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
