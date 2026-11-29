import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {prepareRequest} from '../.agents/skills/thedrawer/scripts/request-store.mjs';

test('request archive preserves IDs across retries and rejects overwriting an earlier request',async()=>{
  const original=process.cwd(),dir=await mkdtemp(join(tmpdir(),'drawer-prompts-'));
  try{
    process.chdir(dir);
    await writeFile('draft.json',JSON.stringify({prompt:'  A small cat.\n',ratio:'1:1'}));
    const first=await prepareRequest('draft.json','generate'),second=await prepareRequest('draft.json','generate');
    assert.equal(first.body.id,second.body.id);assert.equal(JSON.parse(await readFile('draft.json','utf8')).id,first.body.id);
    assert.deepEqual(JSON.parse(await readFile(first.archive,'utf8')),first.body);
    assert.equal(first.body.prompt,'A small cat.');
    await writeFile('other.json',JSON.stringify({...first.body,prompt:'A different cat.'}));
    await assert.rejects(prepareRequest('other.json','generate'),/different archived request/);
    assert.equal(JSON.parse(await readFile(first.archive,'utf8')).prompt,'A small cat.');
    const id=randomUUID(),folder=join('data/prompts',id);await mkdir(folder,{recursive:true});
    const canonical=join(folder,'request.json');await writeFile(canonical,JSON.stringify({id,prompt:'A coffee shop.',ratio:'4:3'}));
    const prepared=await prepareRequest(canonical,'generate');assert.equal(prepared.body.id,id);assert.equal(JSON.parse(await readFile(canonical,'utf8')).mode,'generate');
    await assert.rejects(prepareRequest(canonical,'edit'),/requires sourceId/);
  }finally{process.chdir(original);await rm(dir,{recursive:true,force:true});}
});
