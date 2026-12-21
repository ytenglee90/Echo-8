import type { AIProviderProfile } from '../../protocols/ai-provider-requests.ts';


/** Public opaque identity: only transport/model fields, never credentials or personal labels. */
export async function providerConfigurationFingerprint(profile:AIProviderProfile):Promise<string>{
 const data=JSON.stringify({endpoint:profile.endpoint,platform:profile.platform,apiStyle:profile.apiStyle,authentication:profile.authentication,model:profile.model,contextWindowTokens:profile.contextWindowTokens,memoryToolEnabled:profile.memoryToolEnabled===true,reasoningMode:profile.reasoningMode??'auto'});
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));
 return 'sha256:'+[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
