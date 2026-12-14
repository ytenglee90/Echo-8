import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {geminiToolFormatScenarios} from '../e2e/helpers/gemini-tool-format-scenario.ts';
geminiToolFormatScenarios(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
