import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

// Persist the job ID before contacting the API; archived requests are immutable.
export function normalizeRequest(value,mode,{actor='agent'}={}){
  const body=structuredClone(value);
  if(!body||typeof body!=='object'||Array.isArray(body))throw new Error('Request must be a JSON object.');
  if(!['generate','edit'].includes(mode))throw new Error('Invalid request mode.');
  body.id ||= randomUUID();body.actor=actor;body.mode=mode;
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(body.id))throw new Error('Invalid job UUID.');
  if(typeof body.prompt!=='string'||!body.prompt.trim()||body.prompt.length>1200||!['1:1','4:3','3:4'].includes(body.ratio))throw new Error('Provide a prompt (1–1200 characters) and ratio (1:1, 4:3, 3:4).');
  body.prompt=body.prompt.trim();
  if(mode==='edit'&&!body.sourceId)throw new Error('An edit requires sourceId.');
  if(body.sourceId&&!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(body.sourceId))throw new Error('Invalid reference UUID.');
  if(body.name!==undefined&&(typeof body.name!=='string'||!body.name.trim()||body.name.length>100))throw new Error('Name must contain 1–100 characters.');
  if(body.intent!==undefined&&(typeof body.intent!=='string'||body.intent.length>4000))throw new Error('Intent must be text of at most 4000 characters.');
  if(mode==='generate'&&body.sourceId)throw new Error('Use edit mode with a reference image.');
  return body;
}
export async function archiveRequest(body,storage=resolve('data')){
  const directory=join(storage,'prompts',body.id);await mkdir(directory,{recursive:true,mode:0o700});
  const archive=join(directory,'request.json');
  try{await writeFile(archive,JSON.stringify(body,null,2)+'\n',{flag:'wx',mode:0o600});}
  catch(error){
    if(error.code!=='EEXIST')throw error;
    const stored=JSON.parse(await readFile(archive,'utf8'));
    if(!isDeepStrictEqual({...stored,prompt:typeof stored.prompt==='string'?stored.prompt.trim():stored.prompt,actor:stored.actor??'agent',mode:stored.mode??body.mode},body))throw new Error('This job ID already has a different archived request. Use a new UUID for a new version.');
    if(stored.actor===undefined||stored.mode===undefined||stored.prompt!==body.prompt)await writeFile(archive,JSON.stringify(body,null,2)+'\n',{mode:0o600});
  }
  return archive;
}
export async function prepareRequest(inputPath,mode,storage){
  if(!inputPath)throw new Error('Provide a request JSON file.');
  const source=resolve(inputPath),input=JSON.parse(await readFile(source,'utf8'));
  const body=normalizeRequest(input,mode);
  if(!input.id)await writeFile(source,JSON.stringify(body,null,2)+'\n',{mode:0o600});
  return {body,archive:await archiveRequest(body,storage)};
}
