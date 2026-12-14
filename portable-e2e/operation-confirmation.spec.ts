import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { operationConfirmationScenario } from '../e2e/helpers/operation-confirmation-scenario.ts';
operationConfirmationScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
