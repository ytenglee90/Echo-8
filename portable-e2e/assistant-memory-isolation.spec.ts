import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { assistantMemoryIsolationScenario } from '../e2e/helpers/assistant-memory-isolation-scenario.ts';
assistantMemoryIsolationScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
