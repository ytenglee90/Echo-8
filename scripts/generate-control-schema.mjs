import { writeFileSync } from 'node:fs';
import { CONTROL_SCHEMA_SQL } from '../cloud/control/schema.js';
writeFileSync(new URL('../cloud/control/schema.sql',import.meta.url),CONTROL_SCHEMA_SQL);
