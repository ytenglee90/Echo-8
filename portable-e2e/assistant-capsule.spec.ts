import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { assistantCapsuleScenario } from '../e2e/helpers/assistant-capsule-scenario.ts';
assistantCapsuleScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
