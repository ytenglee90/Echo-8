import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {assistantLinkRulesScenario} from '../e2e/helpers/assistant-link-rules-scenario.ts';
assistantLinkRulesScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
