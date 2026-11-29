import {readFile,writeFile,rename,stat} from 'node:fs/promises';
import {resolve,basename,extname,join} from 'node:path';
import {homedir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

const MAX_BYTES=30*1024*1024;
function webUrl(value){
  if(typeof value!=='string')throw new Error('Image and page URLs must be text.');
  const url=new URL(value);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Use an HTTP(S) image URL without embedded credentials.');
  return url.href;
}
function normalize(item){
  if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).some(key=>!['id','path','url','name','pageUrl','note'].includes(key)))throw new Error('Each import needs path or url, with optional id, name, pageUrl and note.');
  if((typeof item.path==='string')===(typeof item.url==='string'))throw new Error('Provide exactly one local path or image URL per item.');
  if(item.path!==undefined&&item.url!==undefined)throw new Error('Provide path or url, not both.');
  const entry={...item,id:item.id||randomUUID()};
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(entry.id))throw new Error('Invalid image UUID.');
  if(entry.path!==undefined){
    if(!entry.path.trim())throw new Error('Image path cannot be empty.');
    entry.path=resolve(entry.path.startsWith('~/')?join(homedir(),entry.path.slice(2)):entry.path);
  }else entry.url=webUrl(entry.url);
  let filename=entry.path?basename(entry.path):basename(new URL(entry.url).pathname);
  try{filename=decodeURIComponent(filename);}catch{/* Keep an undecodable filename as supplied. */}
  if(entry.name===undefined)entry.name=(filename.slice(0,filename.length-extname(filename).length)||'收藏图片').slice(0,100);
  if(typeof entry.name!=='string'||!entry.name.trim()||entry.name.length>100)throw new Error('Image name must contain 1–100 characters.');
  entry.name=entry.name.trim();
  if(entry.pageUrl!==undefined)entry.pageUrl=webUrl(entry.pageUrl);
  if(entry.note!==undefined&&(typeof entry.note!=='string'||entry.note.length>4000))throw new Error('Source note must be at most 4000 characters.');
  return entry;
}
async function readImage(entry,fetchImpl){
  if(entry.path){
    const info=await stat(entry.path);
    if(!info.isFile()||info.size>MAX_BYTES)throw new Error('Use a regular image file no larger than 30 MB.');
    return readFile(entry.path);
  }
  let url=entry.url;
  for(let hop=0;hop<=5;hop++){
    const response=await fetchImpl(url,{redirect:'manual',signal:AbortSignal.timeout(60000)});
    if([301,302,303,307,308].includes(response.status)){
      await response.body?.cancel();
      if(!response.headers.get('location'))throw new Error('Image redirect has no destination.');
      url=webUrl(new URL(response.headers.get('location'),url).href);continue;
    }
    if(!response.ok){await response.body?.cancel();throw new Error(`Image download failed (HTTP ${response.status}); use a downloaded file when the site needs browser access.`);}
    if(Number(response.headers.get('content-length'))>MAX_BYTES){await response.body?.cancel();throw new Error('Image is larger than 30 MB.');}
    const chunks=[];let size=0;
    for await(const chunk of response.body){size+=chunk.length;if(size>MAX_BYTES)throw new Error('Image is larger than 30 MB.');chunks.push(chunk);}
    return Buffer.concat(chunks);
  }
  throw new Error('Too many image redirects.');
}

// The saved draft is a resumable list of import IDs, not a generation batch.
export async function importImages(file,client,{fetchImpl=fetch}={}){
  if(!file)throw new Error('Provide an import JSON file.');
  const path=resolve(file),draft=JSON.parse(await readFile(path,'utf8'));
  const many=Array.isArray(draft?.items),entries=(many?draft.items:[draft]).map(normalize);
  if(!entries.length||entries.length>200||new Set(entries.map(item=>item.id)).size!==entries.length)throw new Error('Import 1–200 images with distinct IDs.');
  const temp=path+'.'+randomUUID()+'.tmp';
  await writeFile(temp,JSON.stringify(many?{...draft,items:entries}:entries[0],null,2)+'\n',{mode:0o600});
  await rename(temp,path);
  const items=[];
  for(const entry of entries){
    try{
      const origin={kind:entry.path?'file':'url',...(entry.path?{path:entry.path}:{url:entry.url}),...(entry.pageUrl?{pageUrl:entry.pageUrl}:{}),...(entry.note!==undefined?{note:entry.note}:{})};
      let work;
      try{work=await client(`/api/works/${entry.id}`);}catch(error){if(error.status!==404)throw error;}
      if(work){
        if(work.mode!=='import'||!isDeepStrictEqual(work.importRequest,{name:entry.name,origin}))throw new Error('This ID already has a different import. Use a new UUID for a different source.');
        items.push({workId:work.id,name:work.name,created:false,trashedAt:work.trashedAt,tuckedAt:work.tuckedAt||null});continue;
      }
      const raw=await readImage(entry,fetchImpl);
      if(!raw.length||raw.length>MAX_BYTES)throw new Error('Image must contain 1 byte to 30 MB.');
      const result=await client('/api/imports',{id:entry.id,name:entry.name,origin,b64_json:raw.toString('base64')});
      items.push({workId:result.work.id,name:result.work.name,created:result.created,trashedAt:result.work.trashedAt,tuckedAt:result.work.tuckedAt||null});
    }catch(error){error.state={status:'attention',draftPath:path,workId:entry.id,items};throw error;}
  }
  return {status:'completed',draftPath:path,albumId:'@library',items};
}
