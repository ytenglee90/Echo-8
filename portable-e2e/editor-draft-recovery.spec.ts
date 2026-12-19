import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { editorDraftRecoveryScenarios } from '../e2e/helpers/editor-draft-recovery-scenario.ts';
editorDraftRecoveryScenarios(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
