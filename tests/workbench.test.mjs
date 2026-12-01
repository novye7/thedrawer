import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import sharp from 'sharp';
import {createApp} from '../server/app.mjs';
import {createClient,ClientError} from '../.agents/skills/thedrawer/scripts/client.mjs';
import {createBatch,runBatch,batchStatus,importBatch} from '../.agents/skills/thedrawer/scripts/batches.mjs';

const fixture=await sharp({create:{width:64,height:64,channels:3,background:'#ddd'}}).png().toBuffer();
const cli=new URL('../.agents/skills/thedrawer/scripts/drawer.mjs',import.meta.url).pathname;
async function isolated(operation){
  const previous=process.cwd(),directory=await mkdtemp(join(tmpdir(),'drawer-workbench-'));
  try{process.chdir(directory);return await operation(directory);}finally{process.chdir(previous);await rm(directory,{recursive:true,force:true});}
}
async function server(directory,fetchImpl){
  const app=await createApp({baseUrl:'http://fake.invalid',apiKey:'test',model:'test-model',dataDir:join(directory,'data'),fetchImpl});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  return {client:createClient(`http://127.0.0.1:${app.server.address().port}`),close:()=>new Promise(r=>{app.server.closeAllConnections();app.server.close(r);})};
}
const draft={title:'Style exploration',requests:[{name:'first',prompt:'A cat.',ratio:'1:1'},{name:'second',prompt:'A fox.',ratio:'4:3'}]};
test('batch preparation, concurrent execution, resume and reported cost use actual manifest IDs',async()=>isolated(async dir=>{
  let calls=0,peak=0,active=0;
  const app=await server(dir,async()=>{calls++;peak=Math.max(peak,++active);await new Promise(r=>setTimeout(r,5));active--;return Response.json({data:[{b64_json:fixture.toString('base64')}],usage:{cost_in_usd_ticks:400000000}});});
  try{
    await writeFile('draft.json',JSON.stringify(draft));const prepared=await createBatch('draft.json');assert.equal(calls,0);
    assert.equal((await createBatch('draft.json')).batchId,prepared.batchId);
    const completed=await runBatch(prepared.manifestPath,app.client,{pollMs:2});assert.equal(completed.status,'completed');assert.equal(calls,2);assert.equal(completed.knownCostUsd,.08);
    assert.equal(peak,2,'the two requests generate at the same time');
    assert.equal(completed.items[0].jobId,JSON.parse(await readFile(prepared.manifestPath)).items[0].jobId,'items stay in manifest order');
    const again=await runBatch(prepared.manifestPath,app.client,{pollMs:2});assert.equal(calls,2);assert.deepEqual(again.items,completed.items);
    const status=await batchStatus(prepared.manifestPath,app.client);assert.equal(status.unknownCostCount,0);assert.equal(status.items.length,2);
    const serial=await runBatch(prepared.manifestPath,app.client,{pollMs:2,concurrency:1});
    assert.equal(serial.status,'completed');
  }finally{await app.close();}
}));
test('failed requests stop a batch and count failure cost without paid replacement on resume',async()=>isolated(async dir=>{
  let calls=0;const app=await server(dir,async()=>{calls++;return Response.json({error:'rejected',usage:{cost_in_usd_ticks:400000000}},{status:400});});
  try{
    await writeFile('draft.json',JSON.stringify(draft));const prepared=await createBatch('draft.json');
    // One worker at a time so the first failure stops the batch exactly like the old serial runner.
    const state=await runBatch(prepared.manifestPath,app.client,{pollMs:2,concurrency:1});assert.equal(state.status,'attention');assert.equal(state.knownCostUsd,.04);assert.equal(calls,1);
    await runBatch(prepared.manifestPath,app.client,{pollMs:2,concurrency:1});assert.equal(calls,1);
    assert.equal((await batchStatus(prepared.manifestPath,app.client)).items[1].status,'not-submitted');
  }finally{await app.close();}
}));
test('connection errors are not treated as absence; historical import never submits or invents cost',async()=>isolated(async()=>{
  await writeFile('draft.json',JSON.stringify(draft));const prepared=await createBatch('draft.json');let posts=0;
  await assert.rejects(runBatch(prepared.manifestPath,async(path,body)=>{if(body)posts++;throw new ClientError('offline');}),/offline/);assert.equal(posts,0);
  const work={id:randomUUID(),prompt:'An old image.',ratio:'1:1',name:'Old image'};
  const client=async(path,body)=>{if(body){posts++;throw new Error('Unexpected write');}if(path===`/api/works/${work.id}`)return work;throw new ClientError('missing',404);};
  await writeFile('import.json',JSON.stringify({title:'History',workIds:[work.id]}));const imported=await importBatch('import.json',client);
  const request=JSON.parse(await readFile(`data/prompts/${work.id}/request.json`));assert.equal(request.intent,undefined);
  const provenance=JSON.parse(await readFile(`data/prompts/${work.id}/provenance.json`));assert.equal(provenance.kind,'recovered');assert.ok(provenance.missingFields.includes('intent'));
  const state=await runBatch(imported.manifestPath,client);assert.equal(state.status,'completed');assert.equal(state.unknownCostCount,1);assert.equal(posts,0);
  assert.equal((await importBatch('import.json',client)).batchId,imported.batchId);
}));
test('CLI prepare produces one parseable JSON value and archives without a backend',async()=>isolated(async dir=>{
  await writeFile('request.json',JSON.stringify({prompt:'A cat.',ratio:'1:1'}));
  const {stdout}=await promisify(execFile)(process.execPath,[cli,'prepare','request.json'],{cwd:dir,env:{...process.env,DATA_DIR:join(dir,'data')}});const output=JSON.parse(stdout);
  assert.ok(output.jobId);assert.equal(JSON.parse(await readFile(output.requestPath)).id,output.jobId);
  const second=JSON.parse((await promisify(execFile)(process.execPath,[cli,'prepare','request.json'],{cwd:dir,env:{...process.env,DATA_DIR:join(dir,'data')}})).stdout);assert.equal(second.jobId,output.jobId);
}));
test('running timeout resumes the same ID; a non-busy conflict stops without blind retries',async()=>isolated(async()=>{
  await writeFile('draft.json',JSON.stringify({...draft,requests:[draft.requests[0]]}));const prepared=await createBatch('draft.json');
  const manifest=JSON.parse(await readFile(prepared.manifestPath)),id=manifest.items[0].jobId;let complete=false,posts=0;
  const client=async()=>({id,status:complete?'succeeded':'running',usage:complete?{cost_in_usd_ticks:400000000}:undefined});
  const waiting=await runBatch(prepared.manifestPath,client,{timeoutMs:0});assert.equal(waiting.status,'waiting');
  complete=true;const resumed=await runBatch(prepared.manifestPath,client);assert.equal(resumed.status,'completed');assert.equal(resumed.items[0].jobId,id);
  const conflict=async(path,body)=>{
    if(body){posts++;throw new ClientError('Conflict',409);}
    if(path==='/api/health')return {activeJobId:null};throw new ClientError('missing',404);
  };
  await assert.rejects(runBatch(prepared.manifestPath,conflict,{pollMs:1}),/Conflict/);assert.equal(posts,1);
}));
