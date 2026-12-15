import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { editorWindowScenarios } from '../e2e/helpers/editor-window-scenario.ts';
editorWindowScenarios(pathToFileURL(resolve(process.cwd(), 'artifacts/Echo-8.html')).href);
