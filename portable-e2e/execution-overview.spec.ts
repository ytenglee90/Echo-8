import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {executionOverviewScenarios} from '../e2e/helpers/execution-overview-scenario.ts';
executionOverviewScenarios(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
