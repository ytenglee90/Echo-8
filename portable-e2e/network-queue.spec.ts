import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {networkQueueScenario} from '../e2e/helpers/network-queue-scenario.ts';
networkQueueScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
