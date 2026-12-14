import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { emptyCanvasScenarios } from '../e2e/helpers/empty-canvas-scenario.ts';

emptyCanvasScenarios(pathToFileURL(resolve(process.cwd(), 'artifacts/Echo-8.html')).href);
