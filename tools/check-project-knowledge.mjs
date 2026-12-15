import { fileURLToPath } from 'node:url';
import { checkProjectKnowledge } from './lib/project-knowledge.mjs';

const result = checkProjectKnowledge(fileURLToPath(new URL('../', import.meta.url)));
console.log('Project knowledge:', result.documents.length, 'documents,', result.records.size,
  'indexed ADRs,', result.skills.length, 'reviewed project skills.');
