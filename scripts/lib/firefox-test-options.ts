import type {LaunchOptions} from '@playwright/test';
/** Opt-in only for restricted Windows test hosts that cannot create Firefox content sandboxes. */
export function firefoxTestOptions():LaunchOptions {
 if(process.env.ECHO8_TEST_FIREFOX_REQUIRE_DEFAULT==='1'){
  if(process.env.ECHO8_TEST_FIREFOX_RESTRICTED_HOST==='1'||Object.entries(process.env).some(([key,value])=>/^MOZ_.*(?:DISABLE.*SANDBOX|SANDBOX.*DISABLE)/u.test(key)&&!!value))throw Error('Default Firefox sandbox verification refuses sandbox-disabling overrides');
  return {};
 }
 if(process.env.ECHO8_TEST_FIREFOX_RESTRICTED_HOST!=='1')return {};
 return {firefoxUserPrefs:{'security.sandbox.content.level':0},env:{...Object.fromEntries(Object.entries(process.env).filter((entry):entry is [string,string]=>typeof entry[1]==='string')),MOZ_DISABLE_CONTENT_SANDBOX:'1'}};
}
