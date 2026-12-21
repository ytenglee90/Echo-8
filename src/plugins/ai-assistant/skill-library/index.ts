import { librarySkill } from './library-bundle.ts';
import { SPECIALIST_ROLES } from './specialist-roles.ts';
import { PROFESSIONAL_TASKS } from './task-skills.ts';

/** Progressive loading stays in the existing skill runtime; canvas links remain authoritative. */
export const PROFESSIONAL_SKILLS=[...PROFESSIONAL_TASKS,...SPECIALIST_ROLES].map(librarySkill);
