import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {professionalSkillsScenario} from '../e2e/helpers/professional-skills-scenario.ts';
professionalSkillsScenario(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
