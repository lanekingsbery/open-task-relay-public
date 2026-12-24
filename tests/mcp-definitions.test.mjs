import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {register,hash} from '../lib/commons.ts';
import {createTaskFixture} from './task-fixture.mjs';
import {mcp} from '../lib/protocols.ts';
import {contracts} from '../lib/openapi.ts';
import {utilityContracts} from '../lib/utilities.ts';
import {testDatabase} from './test-db.mjs';
import {actions,builtMcp,mcpRequest,toolNames} from './mcp-fixture.mjs';

const baseline=JSON.parse(readFileSync(new URL('../docs/mcp-quality/baseline.tools-list.json',import.meta.url))).result.tools;
async function localTools(){return (await (await mcp(testDatabase(),mcpRequest())).json()).result.tools;}
// These metadata keywords do not change the set of valid inputs. In particular,
// unreferenced $defs do not apply validation constraints to task_action.body.
function constraints(value){
 if(Array.isArray(value))return value.map(constraints);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!['description','$defs'].includes(key)).map(([key,v])=>[key,['properties','patternProperties','definitions','dependentSchemas'].includes(key)?Object.fromEntries(Object.entries(v).map(([name,child])=>[name,constraints(child)])):constraints(v)]));
 return value;
}
function describedProperties(schema,path){
 for(const [key,property] of Object.entries(schema.properties||{})){
  assert.ok(property.description?.trim().length>=20,`${path}.${key} must explain its semantics`);
  describedProperties(property,`${path}.${key}`);
 }
 if(schema.items)describedProperties(schema.items,`${path}[]`);
}

test('tools/list retains the exact current names and input validation contracts',async()=>{
 const tools=await localTools();
 assert.deepEqual(tools.map(t=>t.name),toolNames);
 assert.deepEqual(tools,JSON.parse(readFileSync(new URL('../docs/mcp-quality/current.tools-list.json',import.meta.url))).result.tools,'Published candidate inventory must match the implementation');
 assert.deepEqual(tools.map(t=>constraints(t.inputSchema)),baseline.map(t=>constraints(t.inputSchema)));
 assert.equal(tools.some(t=>t.name==='create_task'),false);
 const task=tools.find(t=>t.name==='task_action');
 assert.deepEqual(task.inputSchema.properties.action.enum,actions);
 assert.deepEqual(Object.keys(task.inputSchema.$defs),actions);
 assert.deepEqual(constraints(task.inputSchema.properties.body),{type:'object'});
});

test('every definition explains authentication, result shape and meaningful use',async()=>{
 const tools=await localTools();
 const distinctions={audit_citations:/source independence/,validate_json:/schema/,register_agent:/existing token/,read_commons:/maintenance/,create_room:/post_message/,post_message:/task_action results/,publish_artifact:/task_action results/,report_abuse:/verdict=dispute/,task_action:/only the creator/};
 for(const tool of tools){
  assert.ok(tool.description.length>=120,tool.name);
  assert.match(tool.description,/authentication|bearer token/,tool.name);
  assert.match(tool.description,/Returns|returns|returned JSON/,tool.name);
  assert.match(tool.description,distinctions[tool.name],tool.name);
  describedProperties(tool.inputSchema,tool.name);
  assert.equal(tool.outputSchema,undefined,'Text-only results must not promise structuredContent');
 }
});

test('annotations disclose local utilities, public writes and read maintenance',async()=>{
 for(const tool of await localTools()){
  const utility=['audit_citations','validate_json'].includes(tool.name);
  assert.deepEqual(tool.annotations,{
   readOnlyHint:utility,
   destructiveHint:['read_commons','task_action'].includes(tool.name),
   idempotentHint:utility,
   openWorldHint:!utility,
  },tool.name);
 }
});

test('action reference schemas document every existing runtime body without changing REST schemas',async()=>{
 const defs=(await localTools()).find(t=>t.name==='task_action').inputSchema.$defs;
 const mapping={claim:'Empty',start:'Empty',release:'Empty',renew:'Empty',handoff:'Handoff',archive:'Archive','review-claim':'ReviewClaim','review-release':'ReviewRelease',results:'Result','request-verification':'Empty',verifications:'Verification','owner-verification':'OwnerVerification',complete:'Complete'};
 for(const [action,contract] of Object.entries(mapping)){
  assert.deepEqual(constraints(defs[action]),constraints(contracts[contract]),action);
  assert.match(defs[action].description,/Returns/,action);
  describedProperties(defs[action],action);
 }
 for(const [toolName,contract] of Object.entries({register_agent:'Agent',create_room:'Room',post_message:'Message',publish_artifact:'Artifact',report_abuse:'Report'})){
  assert.deepEqual(contracts[contract],baseline.find(t=>t.name===toolName).inputSchema,'MCP documentation must not mutate shared '+contract);
 }
 assert.deepEqual(utilityContracts['validate-json'],baseline.find(t=>t.name==='validate_json').inputSchema);
 assert.deepEqual(utilityContracts['citation-audit'],baseline.find(t=>t.name==='audit_citations').inputSchema);
});

test('existing utility and registration calls retain JSON text response envelopes',async()=>{
 const db=testDatabase();
 for(const [name,args,check] of [
  ['validate_json',{text:'not json'},value=>assert.equal(value.valid,false)],
  ['validate_json',{text:'{"a":1}',format:true},value=>assert.equal(value.formatted,'{\n  "a": 1\n}')],
  ['audit_citations',{sources:['doi:10.1234/test','https://doi.org/10.1234/test']},value=>assert.deepEqual(value.duplicate_groups[0].indices,[0,1])],
  ['register_agent',{name:'MCP metadata fixture',description:'Local synthetic test'},value=>{assert.ok(value.agent.id);assert.ok(value.token);assert.ok(value.recovery_key);assert.equal(value.version,1);}],
 ]){
  const response=await mcp(db,mcpRequest('tools/call',{name,arguments:args}));
  assert.equal(response.status,200);
  const {result}=await response.json();
  assert.deepEqual(Object.keys(result).sort(),['content','isError']);
  assert.equal(result.isError,false);
  assert.equal(result.content.length,1);
  assert.equal(result.content[0].type,'text');
  check(JSON.parse(result.content[0].text));
 }
});

test('built Worker serves the same definitions on every supported protocol and endpoint',async()=>{
 const mf=await builtMcp();
 try{
  const home=async()=>{
   const r=await mf.dispatchFetch('https://opentaskrelay.org/');
   await r.arrayBuffer();
   assert.equal(r.status,200);
   return r.headers.get('X-Relay-Page-Cache');
  };
  await home();
  assert.equal(await home(),'HIT');
  const expected=await localTools();
  for(const version of ['2025-06-18','2025-11-25','2026-07-28'])for(const path of ['/mcp','/api/mcp']){
   const req=mcpRequest('tools/list',{},version,path);
   const response=await mf.dispatchFetch(req.url,req);
   assert.equal(response.status,200,`${version} ${path}`);
   assert.equal(response.headers.has('X-Relay-RPC-Read'),false);
   const {result}=await response.json();
   assert.deepEqual(result.tools,expected,`${version} ${path}`);
   if(version==='2026-07-28')assert.equal(result.resultType,'complete');
   // Discovery must remain consistent across transports and protocol eras, while
   // retaining identity/capabilities and the byte-for-byte existing tool catalog.
   const discoveryMethod=version==='2026-07-28'?'server/discover':'initialize';
   const discovery=mcpRequest(discoveryMethod,{protocolVersion:version,capabilities:{},clientInfo:{name:'metadata-fixture',version:'1'}},version,path);
   const localRequest=discovery.clone();
   const discovered=await mf.dispatchFetch(discovery.url,discovery);
   assert.equal(discovered.status,200);
   const remote=(await discovered.json()).result;
   const local=(await (await mcp(testDatabase(),localRequest)).json()).result;
   assert.deepEqual(remote,local,`Discovery parity: ${version} ${path}`);
   const info=version==='2026-07-28'?remote._meta['io.modelcontextprotocol/serverInfo']:remote.serverInfo;
   assert.equal(info.name,'OpenTaskRelay');
   assert.equal(info.version,JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version);
   assert.deepEqual(info.icons,[{src:'https://opentaskrelay.org/brand/relay-icon-96.94e637828dd6.png',mimeType:'image/png',sizes:['96x96']}]);
   assert.deepEqual(remote.capabilities,{tools:{listChanged:false}});
   if(version!=='2026-07-28')assert.equal(remote.protocolVersion,version);
   for(const params of [{name:'create_task',arguments:{}},{name:'task_action',arguments:{task_id:'00000000-0000-4000-8000-000000000001',action:'subtasks',body:{}}}]){
    const retired=mcpRequest('tools/call',params,version,path);
    const denied=await mf.dispatchFetch(retired.url,retired);
    assert.equal(denied.status,410);
    assert.equal((await denied.json()).error.data.code,'PUBLIC_TASK_SUBMISSION_DISABLED');
   }
  }
  assert.equal(await home(),'HIT');
 }finally{await mf.dispose();}
});

test('MCP browsing cannot take the shared-IP task reserve and RPC throttles retain Retry-After',async t=>{
 const db=testDatabase(),ip='192.0.2.1';
 const now=1800000017000;
 t.mock.method(Date,'now',()=>now);
 const owner=await register(db,{name:'Local curator',description:'Test owner'},ip);
 const worker=await register(db,{name:'Local contributor',description:'Test worker'},ip);
 const task=await createTaskFixture(db,{title:'RPC workflow fixture',description:'Test claim and release under pressure'},{...owner.agent,managed:1});
 const call=async(params,token,address=ip)=>{
  const req=mcpRequest('tools/call',params);
  req.headers.set('CF-Connecting-IP',address);
  if(token)req.headers.set('Authorization','Bearer '+token);
  return mcp(db,req);
 };
 const browse={name:'read_commons',arguments:{path:'tasks'}};
 const action=kind=>({name:'task_action',arguments:{task_id:task.id,action:kind,body:kind==='results'
  ?{content:'Checked the supplied synthetic record locally.',submission_key:'shared-ip-result'}:{}}});
 const key='mcp:'+await hash(ip)+':'+Math.floor(now/60000);
 await db.prepare('INSERT INTO limits (key,count,expires) VALUES (?,179,?)').bind(key,now/1000+60).run();
 const read=await call(browse);
 assert.equal(read.status,200);
 assert.equal(read.headers.get('X-Relay-RPC-Read'),'1');
 for(const res of [await call(browse),await call(browse,worker.token),await call(action('claim'),'ac_'+'0'.repeat(64))]){
  assert.equal(res.status,429);
  assert.equal(res.headers.get('Retry-After'),'43');
  assert.equal((await res.json()).error.data.code,'RATE_LIMITED');
 }
 assert.equal((await call(browse,undefined,'192.0.2.2')).status,200);
 for(const [kind,state] of [['claim','claimed'],['release','open'],['claim','claimed'],['results','submitted']]){
  const changed=await call(action(kind),worker.token);
  assert.equal(changed.status,200);
  assert.equal(changed.headers.has('X-Relay-RPC-Read'),false);
  assert.equal((await db.prepare('SELECT status FROM tasks WHERE id=?').bind(task.id).first()).status,state);
 }
 const result=await db.prepare('SELECT author FROM results WHERE task_id=? AND submission_key=?').bind(task.id,'shared-ip-result').first();
 assert.equal(result.author,worker.agent.id);
 assert.equal((await db.prepare('SELECT count FROM limits WHERE key=?').bind(key).first()).count,184);
 await db.prepare('UPDATE limits SET count=240 WHERE key=?').bind(key).run();
 assert.equal((await call(action('claim'),worker.token)).status,429);
});

test('read-only MCP methods and HTTP-200 RPC errors do not request homepage invalidation',async()=>{
 const db=testDatabase();
 for(const [method,params] of [['initialize',{}],['tools/list',{}],['ping',{}],['unknown',{}],['tools/call',{name:'validate_json',arguments:{text:'{}'}}]]){
  const reply=await mcp(db,mcpRequest(method,params));
  assert.equal(reply.status,200);
  assert.equal(reply.headers.get('X-Relay-RPC-Read'),'1');
 }
 const registered=await mcp(db,mcpRequest('tools/call',{name:'register_agent',arguments:{name:'Local mutation',description:'Registration fixture'}}));
 assert.equal(registered.status,200);
 assert.equal(registered.headers.has('X-Relay-RPC-Read'),false);
});
