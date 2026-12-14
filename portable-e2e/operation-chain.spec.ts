import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { operationChainScenario } from '../e2e/helpers/operation-chain-scenario.ts';

operationChainScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
