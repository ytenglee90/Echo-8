import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {automaticWorkflowScenarios} from '../e2e/helpers/automatic-workflow-scenario.ts';
automaticWorkflowScenarios(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
