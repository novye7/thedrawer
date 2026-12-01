import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {parseEnv} from 'node:util';
import {fileURLToPath} from 'node:url';
import {prepareRequest} from './request-store.mjs';
import {createClient} from './client.mjs';
import {createBatch,runBatch,batchStatus,importBatch} from './batches.mjs';
import {presentBatch,presentIterations,presentGroup} from './presentation.mjs';
import {importImages} from './imports.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
let env={};
try { env=parseEnv(await readFile(join(root,'.env'),'utf8')); } catch(error) { if(error.code!=='ENOENT')throw error; }
const storage=resolve(root,process.env.DATA_DIR||env.DATA_DIR||'data');
const base=process.env.DRAWER_BACKEND_URL||'http://127.0.0.1:'+(process.env.PORT||env.PORT||8787);
const client=createClient(base),[command,arg,file]=process.argv.slice(2);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const input=async path=>{if(!path)throw new Error('Provide a JSON file.');return JSON.parse(await readFile(resolve(path),'utf8'));};
function id(){if(!uuid.test(arg||''))throw new Error('Provide a valid work/job UUID.');return arg;}
let context={};
try{
  let result;
  if(command==='board')result=await client('/api/board');
  else if(command==='job')result=await client(`/api/jobs/${id()}`);
  else if(command==='work')result=await client(`/api/works/${id()}`);
  else if(command==='brief')result=await client('/api/briefs',await input(arg));
  else if(command==='prepare'||command==='generate'||command==='edit'){
    const draft=await input(arg),mode=command==='edit'?'edit':command==='generate'?'generate':draft.mode||(draft.sourceId?'edit':'generate');
    const {body,archive}=await prepareRequest(arg,mode,storage);context={jobId:body.id,requestPath:archive};
    // An imported image may have no job record. Never generate over an existing work ID.
    if(command==='prepare')result={...context,request:body};
    else{
      let existing;
      try{existing=await client(`/api/jobs/${body.id}`);}catch(error){if(error.status!==404)throw error;}
      if(!existing){
        let work;try{work=await client(`/api/works/${body.id}`);}catch(error){if(error.status!==404)throw error;}
        if(work)throw new Error('This ID belongs to an existing image without a job. Use a new UUID for new generation.');
      }
      result={...context,job:await client('/api/jobs',body)};
    }
  }else if(command==='batch-create')result=await createBatch(arg,{storage});
  else if(command==='batch-run'){result=await runBatch(arg,client,{storage});if(result.status!=='completed')process.exitCode=1;}
  else if(command==='batch-status')result=await batchStatus(arg,client);
  else if(command==='batch-import')result=await importBatch(arg,client,{storage});
  else if(command==='import')result=await importImages(arg,client);
  else if(command==='presentation')result=await client('/api/presentation');
  else if(command==='present')result=await client('/api/presentation',await input(arg));
  else if(command==='present-group')result=await presentGroup(await input(arg),client);
  else if(command==='present-batch')result=await presentBatch(arg,client);
  else if(command==='present-iterations')result=await presentIterations(id(),client);
  else if(command==='review')result=await client(`/api/works/${id()}`,await input(file),'PATCH');
  else if(command==='trash'||command==='restore')result=await client(`/api/works/${id()}/${command}`,{});
  else if(command==='image'){
    const work=await client(`/api/works/${id()}`);
    if(!/^\/api\/works\/[a-f0-9-]+\/image$/.test(work.imageUrl))throw new Error('Unexpected image path.');
    const response=await fetch(base+work.imageUrl,{signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error('Image download failed.');
    const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[response.headers.get('content-type')];if(!ext)throw new Error('Unsupported image type.');
    const dir=join(storage,'agent-cache');await mkdir(dir,{recursive:true,mode:0o700});
    const path=join(dir,`${work.id}.${ext}`);await writeFile(path,Buffer.from(await response.arrayBuffer()),{mode:0o600});
    result={path,workId:work.id,prompt:work.prompt};
  }else throw new Error('Commands: board | prepare JSON | generate JSON | edit JSON | job ID | work ID | image ID | import JSON | batch-create JSON | batch-run MANIFEST | batch-status MANIFEST | batch-import JSON | presentation | present JSON | present-group JSON | present-batch MANIFEST | present-iterations ID | review ID JSON | trash ID | restore ID | brief JSON');
  // Exactly one JSON value on stdout. No progress chatter for other agents to parse.
  console.log(JSON.stringify(result,null,2));
}catch(error){console.log(JSON.stringify({...context,error:error.message,httpStatus:error.status||null,...(error.state?{state:error.state}:{})},null,2));process.exitCode=1;}
