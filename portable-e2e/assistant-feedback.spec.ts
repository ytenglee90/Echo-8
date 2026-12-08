import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {assistantFeedbackScenario} from '../e2e/helpers/assistant-feedback-scenario.ts';
assistantFeedbackScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
