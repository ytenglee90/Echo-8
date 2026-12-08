import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {workflowWorkbenchScenario} from '../e2e/helpers/workflow-workbench-scenario.ts';
workflowWorkbenchScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
