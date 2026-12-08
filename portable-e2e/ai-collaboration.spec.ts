import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { collaborationScenarios } from '../e2e/helpers/collaboration-scenario.ts';
collaborationScenarios(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
