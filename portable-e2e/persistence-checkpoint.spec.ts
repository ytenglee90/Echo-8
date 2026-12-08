import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {persistenceCheckpointScenario} from '../e2e/helpers/persistence-checkpoint-scenario.ts';
persistenceCheckpointScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
