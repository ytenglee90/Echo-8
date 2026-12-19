import assert from 'node:assert/strict';
import test from 'node:test';
import { isAssistantEnginePlan } from '../src/protocols/assistant-card-engine.ts';
import { assertSkillContractsCompatible } from '../src/protocols/skill-contract-intersection.ts';
import { assertOutputContract,isSkillOutputContract,type SkillOutputContract } from '../src/protocols/skill-output-contract.ts';

const contract:SkillOutputContract={version:1,kind:'json',schema:{type:'object',properties:{title:{type:'string',minLength:1},items:{type:'array',minItems:1,items:{type:'object',properties:{id:{type:'integer',minimum:0},accepted:{type:'boolean'}},required:['id','accepted'],additionalProperties:false}}},required:['title','items'],additionalProperties:false}};

test('v3 text constraints measure supplied Unicode, reject unmeasured direct text and conflict before generation',()=>{
 const exact:SkillOutputContract={version:3,kind:'text',textRules:[{metric:'hanCodePoints',minimum:2,maximum:2}]};
 assert(isSkillOutputContract(exact));assertOutputContract('甲𠮷，😀 A\n',exact);
 assert.throws(()=>assertOutputContract('甲，声称两字',exact),/实测 5.*减少 3/u);
 assert.throws(()=>assertOutputContract('甲',exact),/增加 1/u);
 assert.throws(()=>assertSkillContractsCompatible([{id:'a',contract:exact},{id:'b',contract:{version:3,kind:'text',textRules:[{metric:'hanCodePoints',minimum:3}]}}]),/范围冲突/u);
 for(const value of [{...exact,version:1},{...exact,version:2},{...exact,version:4},{...exact,kind:'json'},{...exact,textRules:[{metric:'words',minimum:2}]},{...exact,textRules:[{metric:'hanCodePoints',minimum:3,maximum:2}]},{...exact,textRules:[{metric:'hanCodePoints',minimum:2},{metric:'hanCodePoints',maximum:3}]}])assert.equal(isSkillOutputContract(value),false);
 assertOutputContract('旧文本未增加隐式字数要求',{version:1,kind:'text'});
});
test('skill-declared structural contracts accept generic data and reject missing or mistyped fields',()=>{
  assert.equal(isSkillOutputContract(contract),true);assertOutputContract(JSON.stringify({title:'整理结果',items:[{id:0,accepted:true}]}),contract);
  for(const value of [{items:[]},{title:'',items:[]},{title:'x',items:[{id:1,accepted:'true'}]},{title:'x',items:[{id:1,accepted:true,extra:1}]}])assert.throws(()=>assertOutputContract(JSON.stringify(value),contract));
  assert.throws(()=>assertOutputContract('```json\n{}\n```',contract),/JSON/u);
});
test('unsupported contracts and executable or unbounded schema definitions are rejected',()=>{
  assert.equal(isSkillOutputContract({...contract,version:99}),false);assert.equal(isSkillOutputContract({...contract,schema:{type:'string',pattern:'(a+)+'}}),false);
  assert.equal(isSkillOutputContract({...contract,schema:{type:'array',minItems:2,maxItems:1}}),false);
  let schema:unknown={type:'string'};for(let i=0;i<10;i++)schema={type:'array',items:schema};assert.equal(isSkillOutputContract({...contract,schema}),false);
});
test('prototype-like field names are treated as ordinary own data',()=>{
  const schema=JSON.parse('{"version":1,"kind":"json","schema":{"type":"object","properties":{"__proto__":{"type":"string"}},"required":["__proto__"],"additionalProperties":false}}') as SkillOutputContract;
  assertOutputContract('{"__proto__":"原文"}',schema);assert.throws(()=>assertOutputContract('{"constructor":"unexpected"}',schema));
});

test('frozen v3 contracts survive JSON round trip and cannot omit their declared acceptance or accept an unknown version',()=>{
 const acceptance={version:1,materials:[],checks:[]},card={cardId:'card',skills:[{id:'skill',revision:1}],sources:[],groups:[],outputIds:[],outputContracts:[{version:3,kind:'text',textRules:[{metric:'hanCodePoints',minimum:2,maximum:2}],acceptance}],acceptance:[{skillId:'skill',contract:acceptance}]};
 const plan={version:1,scopeId:'scope',storageMode:'session',graphRevision:1,cards:[card]};
 assert(isAssistantEnginePlan(JSON.parse(JSON.stringify(plan))));assert.equal(isAssistantEnginePlan({...plan,cards:[{...card,acceptance:[]}]}),false);assert.equal(isAssistantEnginePlan({...plan,cards:[{...card,outputContracts:[{version:4,kind:'text'}]}]}),false);
});
