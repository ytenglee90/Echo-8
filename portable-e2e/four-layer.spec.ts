import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {fourLayerScenarios} from '../e2e/helpers/four-layer-scenario.ts';
fourLayerScenarios(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
