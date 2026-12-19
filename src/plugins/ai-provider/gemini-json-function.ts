import { isRecord } from '../../core/contracts.ts';
import { inspectGeminiResponse } from './gemini-response-state.ts';

/** Transport normalization only; the consumer still validates the tool name, arguments and authority. */
export function normalizeGeminiJSONFunction(payload:unknown,enabled:boolean):unknown{
  if(!enabled||!isRecord(payload)||!Array.isArray(payload.candidates)||payload.candidates.length!==1)return payload;
  const state=inspectGeminiResponse(payload);
  if(state.blocked||state.finish&&state.finish!=='STOP'||state.functionParts!==1||state.textParts||state.otherParts)return payload;
  const candidate=payload.candidates[0];
  if(!isRecord(candidate)||!isRecord(candidate.content)||!Array.isArray(candidate.content.parts))return payload;
  const parts=candidate.content.parts;
  if(parts.some(part=>{
    if(!isRecord(part))return true;
    if(part.thought===true||Object.hasOwn(part,'functionCall'))return false;
    return Object.keys(part).some(key=>!['text','thought','thoughtSignature'].includes(key))||part.text!==undefined&&(typeof part.text!=='string'||Boolean(part.text.trim()))||part.thought!==undefined&&part.thought!==false||part.thoughtSignature!==undefined&&typeof part.thoughtSignature!=='string';
  }))return payload;
  const part=parts.find(part=>isRecord(part)&&Object.hasOwn(part,'functionCall'));
  if(!isRecord(part)||part.thought===true||!isRecord(part.functionCall))return payload;
  const call=part.functionCall;
  if(Object.keys(call).some(key=>!['name','args','id','willContinue','partialArgs'].includes(key))||typeof call.name!=='string'||!/^[_a-zA-Z][_a-zA-Z0-9.-]{0,99}$/u.test(call.name)||call.id!==undefined&&(typeof call.id!=='string'||call.id.length>200)||call.willContinue!==undefined&&call.willContinue!==false||call.partialArgs!==undefined&&(!Array.isArray(call.partialArgs)||call.partialArgs.length!==0))return payload;
  let args:unknown=call.args??{};
  if(typeof args==='string'){if(args.length>65536)return payload;try{args=JSON.parse(args);}catch{return payload;}}
  if(!isRecord(args)||call.args===null)return payload;
  const text=JSON.stringify({agent_tool:{name:call.name,arguments:args}});
  if(text.length>65536)return payload;
  return {...payload,candidates:[{...candidate,content:{...candidate.content,parts:[{text}]}}]};
}
