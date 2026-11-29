import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,access} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import sharp from 'sharp';
import {createApp} from '../server/app.mjs';
import {createClient} from '../.agents/skills/thedrawer/scripts/client.mjs';

const fixture=await sharp({create:{width:48,height:48,channels:3,background:'#cde'}}).png().toBuffer();

async function setup(t){
  const dir=await mkdtemp(join(tmpdir(),'drawer-human-batch-'));
  const app=await createApp({baseUrl:'http://fake.invalid',apiKey:'test',model:'test-model',dataDir:join(dir,'data'),fetchImpl:async()=>Response.json({data:[{b64_json:fixture.toString('base64')}],usage:{cost_in_usd_ticks:400000000}})});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await new Promise(resolve=>{app.server.closeAllConnections();app.server.close(resolve);});await rm(dir,{recursive:true,force:true});});
  return {dir,client:createClient(`http://127.0.0.1:${app.server.address().port}`)};
}

async function waitFor(client,id,timeoutMs=30000){
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline){
    const state=await client(`/api/batches/${id}`);
    if(['completed','attention'].includes(state.status))return state;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error('Batch did not finish in time.');
}

test('prompt-brief returns the copy instruction',async t=>{
  const {client}=await setup(t);
  const {prompt}=await client('/api/prompt-brief');
  assert.ok(typeof prompt==='string'&&prompt.includes('title')&&prompt.includes('ratio')&&prompt.includes('requests'));
});

test('a pasted batch generates serially, archives to the active data dir and becomes an album',async t=>{
  const {dir,client}=await setup(t);
  const submitted=await client('/api/batches',{title:'梦核·续',requests:[
    {name:'空泳池',prompt:'A quiet indoor pool, soft fog, film grain, no people.',ratio:'4:3'},
    {name:'无尽走廊',prompt:'An endless hotel corridor at dusk, single point perspective.',ratio:'1:1'},
  ]});
  assert.equal(submitted.count,2);
  // One batch at a time.
  await assert.rejects(client('/api/batches',{title:'另一个',requests:[{name:'x',prompt:'A cat.',ratio:'4:3'}]}),error=>error.status===409);
  const state=await waitFor(client,submitted.batchId);
  assert.equal(state.status,'completed');
  assert.equal(state.items.length,2);
  assert.equal(state.knownCostUsd,0.08);
  // Everything lands under the injected data dir, never ./data.
  const request=JSON.parse(await readFile(join(dir,'data','prompts',state.items[0].workId,'request.json'),'utf8'));
  assert.equal(request.actor,'user');
  assert.equal(request.mode,'generate');
  await access(join(dir,'data','batches',submitted.batchId,'manifest.json'));
  await access(join(dir,'data','batches',submitted.batchId,'run.json'));
  // The batch is presented as an album whose id is the batch id.
  const board=await client('/api/board');
  const album=board.presentation.groups.find(group=>group.id===submitted.batchId);
  assert.ok(album,'expected an album group for the batch');
  assert.equal(album.title,'梦核·续');
  assert.equal(album.kind,'album');
  assert.equal(album.workIds.length,2);
  assert.equal(album.workIds[0],state.items[0].workId);
});

test('batches that share an album title merge into one album',async t=>{
  const {client}=await setup(t);
  const first=await client('/api/batches',{title:'同名册',requests:[{name:'a',prompt:'A cat on a fence.',ratio:'4:3'}]});
  assert.equal((await waitFor(client,first.batchId)).status,'completed');
  const second=await client('/api/batches',{title:'同名册',requests:[{name:'b',prompt:'A fox in the snow.',ratio:'4:3'}]});
  assert.equal((await waitFor(client,second.batchId)).status,'completed');
  const board=await client('/api/board');
  const albums=board.presentation.groups.filter(group=>group.title==='同名册');
  assert.equal(albums.length,1,'expected one merged album, not twins');
  assert.equal(albums[0].id,first.batchId);
  assert.equal(albums[0].kind,'album');
  assert.equal(albums[0].workIds.length,2);
});

test('enforces the 50-item ceiling and accepts a body larger than the default limit',async t=>{
  const {client}=await setup(t);
  const many=Array.from({length:51},(_,i)=>({name:`n${i}`,prompt:'A cat. '.repeat(40),ratio:'4:3'}));
  await assert.rejects(client('/api/batches',{title:'太多',requests:many}),error=>error.status===400);
  // ~120KB body: parses fine (not 413) and then fails the title check.
  const big='长'.repeat(4000), padded=Array.from({length:10},(_,i)=>({name:`n${i}`,prompt:big,ratio:'4:3'}));
  await assert.rejects(client('/api/batches',{title:'',requests:padded}),error=>error.status===400);
});

test('an unknown batch id is a 404',async t=>{
  const {client}=await setup(t);
  await assert.rejects(client('/api/batches/00000000-0000-4000-8000-000000000000'),error=>error.status===404);
});
