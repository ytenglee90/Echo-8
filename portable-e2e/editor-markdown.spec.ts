import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { markdownEditorScenarios } from '../e2e/helpers/markdown-editor-scenario.ts';

markdownEditorScenarios(pathToFileURL(resolve(process.cwd(), 'artifacts/Echo-8.html')).href);
