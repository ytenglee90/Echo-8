import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CONTROL_SCHEMA_SQL } from '../cloud/control/schema.js';

test('control deployment SQL is generated from the same current schema used by server initialization',()=>{
  assert.equal(readFileSync(new URL('../cloud/control/schema.sql',import.meta.url),'utf8'),CONTROL_SCHEMA_SQL);
});
