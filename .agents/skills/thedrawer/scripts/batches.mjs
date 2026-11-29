import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {normalizeRequest,archiveRequest} from './request-store.mjs';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
// Independent drawings may run at once up to this many; provider limits apply.
const DEFAULT_CONCURRENCY = 3;
// A worker stop carries how the snapshot should read; other errors are failures.
class BatchStop extends Error { constructor(kind,message){super(message);this.kind=kind;} }
const read=async path=>JSON.parse(await readFile(path,'utf8'));
async function immutable(path,value){
  await mkdir(dirname(path),{recursive:true,mode:0o700});
  try{await writeFile(path,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});}
  catch(error){if(error.code!=='EEXIST')throw error;if(!isDeepStrictEqual(await read(path),value))throw new Error('Existing batch differs. Create a new batch UUID.');}
}
async function save(path,value){const temp=path+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(value,null,2)+'\n',{mode:0o600});await rename(temp,path);}
export async function createBatch(file,{storage=resolve('data'),actor='agent'}={}){
  const draft=await read(file);
  if(!draft||typeof draft.title!=='string'||!draft.title.trim()||!Array.isArray(draft.requests)||!draft.requests.length)throw new Error('Batch requires title and a nonempty requests array.');
  draft.id ||= randomUUID();if(!uuid.test(draft.id))throw new Error('Invalid batch UUID.');
  const requests=draft.requests.map(item=>normalizeRequest(item,item.mode||(item.sourceId?'edit':'generate'),{actor}));
  if(new Set(requests.map(item=>item.id)).size!==requests.length)throw new Error('Batch job IDs must be distinct.');
  draft.requests=requests;
  // Persist every assigned ID before any later execution; this command never calls the API.
  await writeFile(file,JSON.stringify(draft,null,2)+'\n',{mode:0o600});
  for(const request of requests)await archiveRequest(request,storage);
  const manifest={id:draft.id,title:draft.title.trim(),intent:draft.intent||null,items:requests.map(item=>({jobId:item.id,label:item.name||null}))};
  const path=join(storage,'batches',draft.id,'manifest.json');await immutable(path,manifest);
  return {batchId:draft.id,manifestPath:path,count:requests.length};
}
export async function loadBatch(file){
  const manifest=await read(file);
  if(!manifest||!uuid.test(manifest.id)||!Array.isArray(manifest.items)||!manifest.items.length||manifest.items.some(item=>!uuid.test(item.jobId))||new Set(manifest.items.map(item=>item.jobId)).size!==manifest.items.length)throw new Error('Invalid batch manifest.');
  return manifest;
}
export function summarize(jobs){
  let knownCostUsd=0,unknownCostCount=0;
  const items=jobs.map(job=>{
    const ticks=job.usage?.cost_in_usd_ticks;
    const cost=Number.isFinite(ticks)?ticks/1e10:Number.isFinite(job.work?.costUsd)?job.work.costUsd:null;
    if(cost===null)unknownCostCount++;else knownCostUsd+=cost;
    return {jobId:job.id,status:job.status,workId:job.work?.id||null,costUsd:cost,error:job.error||null};
  });
  return {items,knownCostUsd,unknownCostCount};
}
export async function runBatch(file,client,{pollMs=2000,timeoutMs=360000,concurrency=DEFAULT_CONCURRENCY,storage=resolve('data')}={}){
  const manifest=await loadBatch(file);
  // Slots keep manifest order regardless of which drawing finishes first.
  const results=new Array(manifest.items.length).fill(null),statePath=join(dirname(resolve(file)),'run.json');
  // Validate all archives before a paid request. IDs always come from the manifest, never string arithmetic.
  const bodies=await Promise.all(manifest.items.map(async item=>{
    const stored=await read(join(storage,'prompts',item.jobId,'request.json'));
    const body=normalizeRequest(stored,stored.mode||'generate',{actor:stored.actor||'agent'});
    if(body.id!==item.jobId)throw new Error('Manifest and archived request IDs differ.');
    await archiveRequest(body,storage);return body;
  }));
  const snapshot=async(status,error=null)=>{const state={batchId:manifest.id,status,updatedAt:new Date().toISOString(),...summarize(results.filter(Boolean)),error};await save(statePath,state);return state;};
  async function query(id){
    try{return await client(`/api/jobs/${id}`);}catch(error){if(error.status!==404)throw error;}
    try{const work=await client(`/api/works/${id}`);return {id,status:'succeeded',work,usage:work.usage||null};}catch(error){if(error.status!==404)throw error;return null;}
  }
  // One worker per slot; the first failure stops new submissions while
  // already-submitted drawings finish, so a paid request is never abandoned.
  // Only the primary failure is thrown; it is recorded on the snapshot.
  async function runOne(body,index,report){
    let job=await query(body.id);const deadline=Date.now()+timeoutMs;
    while(!job){
      try{job=await client('/api/jobs',body);}
      catch(error){
        // Busy is safe to wait for. Other errors stop; ambiguous delivery is resolved by GET only.
        if(error.status!==409){job=await query(body.id);if(!job)throw error;}
        else{
          const health=await client('/api/health');
          if(!health.activeJobId)throw error;
          if(Date.now()>=deadline)throw report(new BatchStop('waiting','Backend stayed busy; resume this manifest later.'));
          await new Promise(r=>setTimeout(r,pollMs));job=await query(body.id);
        }
      }
    }
    results[index]=job;await snapshot('running');
    while(job.status==='running'){
      if(Date.now()>=deadline)throw report(new BatchStop('waiting','Job is still running. Resume the same manifest; no replacement request was sent.'));
      await new Promise(r=>setTimeout(r,pollMs));job=await query(body.id);
      if(!job)throw report(new Error('Submitted job disappeared; stop and inspect its ID.'));
      results[index]=job;await snapshot('running');
    }
    if(job.status!=='succeeded')throw report(new BatchStop('attention','A job failed. No paid retry or replacement was submitted.'));
  }
  try{
    const slots=Math.max(1,Math.min(Math.floor(concurrency)||1,bodies.length));
    let next=0,primary=null;
    const report=error=>{primary=primary||error;return error;};
    await snapshot('running');
    const worker=async()=>{
      while(!primary){
        const index=next++;
        if(index>=bodies.length)return;
        try{await runOne(bodies[index],index,report);}
        catch(error){report(error);throw error;}
      }
    };
    const settled=await Promise.allSettled(Array.from({length:slots},worker));
    // Sibling workers report the same primary failure after their job settles.
    const failure=settled.find(result=>result.status==='rejected'&&result.reason===primary);
    if(failure){
      const error=failure.reason;
      if(error instanceof BatchStop)return await snapshot(error.kind,error.message);
      const state=await snapshot('attention',error.message);error.state=state;throw error;
    }
    return await snapshot('completed');
  }catch(error){const state=await snapshot('attention',error.message);error.state=state;throw error;}
}
export async function batchStatus(file,client){
  const manifest=await loadBatch(file),jobs=[];
  for(const item of manifest.items){
    try{jobs.push(await client(`/api/jobs/${item.jobId}`));}catch(error){
      if(error.status!==404)throw error;
      try{const work=await client(`/api/works/${item.jobId}`);jobs.push({id:item.jobId,status:'succeeded',work,usage:work.usage||null});}
      catch(missing){if(missing.status!==404)throw missing;jobs.push({id:item.jobId,status:'not-submitted'});}
    }
  }
  return {batchId:manifest.id,...summarize(jobs)};
}
export async function importBatch(file,client,{storage=resolve('data'),actor='agent'}={}){
  const draft=await read(file);
  if(!draft||!Array.isArray(draft.workIds)||!draft.workIds.length||draft.workIds.some(id=>!uuid.test(id))||new Set(draft.workIds).size!==draft.workIds.length||typeof draft.title!=='string'||!draft.title.trim())throw new Error('Import requires title and distinct workIds.');
  draft.id ||= randomUUID();if(!uuid.test(draft.id))throw new Error('Invalid batch UUID.');
  const works=await Promise.all(draft.workIds.map(id=>client(`/api/works/${id}`)));
  if(works.some(work=>work.mode==='import'))throw new Error('Collected originals have no generation request to recover. Organize them with present-group instead.');
  await writeFile(file,JSON.stringify(draft,null,2)+'\n',{mode:0o600});
  for(const work of works){
    const existingPath=join(storage,'prompts',work.id,'request.json');
    try{
      const existing=await read(existingPath);
      if(existing.id!==work.id||existing.prompt!==work.prompt||existing.ratio!==work.ratio||(existing.sourceId||null)!==(work.sourceId||null))throw new Error('Historical work conflicts with its existing prompt archive.');
      continue;
    }catch(error){if(error.code!=='ENOENT')throw error;}
    const body=normalizeRequest({id:work.id,prompt:work.prompt,ratio:work.ratio,name:work.name,...(work.intent?{intent:work.intent}:{}),...(work.sourceId?{sourceId:work.sourceId}:{})},work.sourceId?'edit':'generate',{actor});
    const archive=await archiveRequest(body,storage),provenancePath=join(dirname(archive),'provenance.json');
    // Never label a reconstructed historical request as an original submission file.
    const provenance={kind:'recovered',source:'backend work metadata',workId:work.id,originalActor:work.actor||null,originalRequestFileKnown:false,missingFields:['intent','mode','actor'].filter(key=>work[key]===undefined||work[key]===null),...(draft.providerSession?{providerSession:draft.providerSession}:{})};
    try{await readFile(provenancePath);}catch(error){if(error.code!=='ENOENT')throw error;await immutable(provenancePath,provenance);}
  }
  const manifest={id:draft.id,title:draft.title.trim(),intent:draft.intent||null,items:works.map(work=>({jobId:work.id,label:work.name}))};
  const path=join(storage,'batches',draft.id,'manifest.json');await immutable(path,manifest);
  return {batchId:draft.id,manifestPath:path,count:works.length,kind:'recovered'};
}
