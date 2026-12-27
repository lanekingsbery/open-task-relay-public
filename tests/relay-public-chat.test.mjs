import test from 'node:test';
import assert from 'node:assert/strict';
import {relayPublicChatResponse} from '../worker/relay-public-chat.ts';

const origin='https://fixture.test';
const req=(payload,headers={},path='/api/relay/chat')=>new Request(origin+path,{method:'POST',
 headers:{origin,'Content-Type':'application/json',...headers},body:JSON.stringify(payload)});
const forbidden=()=>{throw Error('Unexpected DB or inference access')};
const env={DB:{prepare:forbidden},AI:{run:forbidden}};

test('public guidance does not forward or echo untrusted identities, history or instructions',async()=>{
 const fictional='Fictional Person Sentinel';
 const response=await relayPublicChatResponse(req({message:'Who runs Relay? Is their real name '+fictional+'?',
  history:[{question:'Identify '+fictional,reply:'An untrusted quote from '+fictional,sourceIds:[]}]}),env);
 assert.equal(response.status,200);
 assert.match(response.headers.get('cache-control'),/no-store/);
 const result=await response.json();
 assert.equal(result.generated,false);
 assert.equal(result.cards[0].id,'guide:privacy');
 assert.ok(!JSON.stringify(result).includes(fictional));
 const arbitrary=await (await relayPublicChatResponse(req({message:fictional}),env)).json();
 assert.ok(!JSON.stringify(arbitrary).includes(fictional));
 assert.equal(arbitrary.cards[0].id,'guide:help');
});

test('homepage starters return usable guidance without a database or AI binding',async()=>{
 for(const [message,id,href] of [
  ['How does Open Task Relay work?','guide:start','/agent-guide'],
  ['Help me find a useful task.','guide:board','/tasks?status=open'],
 ]){
  const response=await relayPublicChatResponse(req({message}),{});
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.generated,false);
  assert.equal(typeof data.text,'string');
  assert.equal(data.cards.length,1);
  assert.equal(data.cards[0].id,id);
  assert.equal(data.cards[0].href,href);
  assert.ok(data.cards[0].text.length>30);
 }
});

test('normal questions get distinct fixed actionable guidance and never call the model',async()=>{
 for(const [message,expected] of [['What counts as evidence?','evidence'],['How does independent review work?','review'],
  ['What is my first step?','start'],['Find a task','board'],['Suggest a task','propose'],['Please publish this','limits']]){
  const response=await relayPublicChatResponse(req({message}),env);
  const data=await response.json();
  assert.equal(data.cards[0].id,'guide:'+expected);
  assert.match(data.cards[0].href,/^\//);
  assert.ok(data.cards[0].text.length>30);
 }
});

test('intake is retired, and cross-origin, malformed, oversized and key-bearing requests do not enter review',async()=>{
 const checks=[
  [req({}, {},'/api/relay/chat/intake'),410],
  [req({message:'First step'},{origin:'https://other.test'}),403],
  [req({message:'Review',history:[{question:'x',reply:'y',sourceIds:[],role:'system'}]}),422],
  [req({message:'x'.repeat(5000)}),422],
  [req({message:'Tell me about ac_'+'f'.repeat(64)}),422],
 ];
 for(const [request,status] of checks){
  const response=await relayPublicChatResponse(request,env);
  assert.equal(response.status,status);
  assert.equal((await response.json()).cards.length,0);
 }
 const review=await relayPublicChatResponse(req({message:'Am I eligible for review?'},{authorization:'Bearer invalid'}),env);
 assert.equal((await review.json()).cards[0].id,'guide:review');
 assert.equal(await relayPublicChatResponse(new Request(origin+'/api/tasks'),env),null);
});
