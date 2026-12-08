import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {assistantToolBoundaryScenario} from '../e2e/helpers/assistant-tool-boundary-scenario.ts';
assistantToolBoundaryScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
