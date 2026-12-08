import assert from 'node:assert/strict';
import test from 'node:test';
import {firefoxTestOptions} from '../scripts/lib/firefox-test-options.ts';

test('default Firefox verification refuses compatibility flags and inherited sandbox-disabling environment',t=>{
 const keys=['ECHO8_TEST_FIREFOX_REQUIRE_DEFAULT','ECHO8_TEST_FIREFOX_RESTRICTED_HOST','MOZ_DISABLE_CONTENT_SANDBOX'],before=keys.map(key=>process.env[key]);t.after(()=>{keys.forEach((key,i)=>{if(before[i]===undefined)delete process.env[key];else process.env[key]=before[i];});});
 process.env.ECHO8_TEST_FIREFOX_REQUIRE_DEFAULT='1';delete process.env.ECHO8_TEST_FIREFOX_RESTRICTED_HOST;delete process.env.MOZ_DISABLE_CONTENT_SANDBOX;assert.deepEqual(firefoxTestOptions(),{});
 process.env.ECHO8_TEST_FIREFOX_RESTRICTED_HOST='1';assert.throws(firefoxTestOptions,/refuses/u);delete process.env.ECHO8_TEST_FIREFOX_RESTRICTED_HOST;process.env.MOZ_DISABLE_CONTENT_SANDBOX='1';assert.throws(firefoxTestOptions,/refuses/u);
});
