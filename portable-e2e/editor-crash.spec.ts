import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { editorCrashScenarios } from '../e2e/helpers/editor-crash-scenario.ts';
editorCrashScenarios(pathToFileURL(resolve('artifacts/Echo-8.html')).href,true);
