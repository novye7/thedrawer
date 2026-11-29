import {mkdir,writeFile,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import sharp from 'sharp';

export const MAX_IMPORT_BYTES=30*1024*1024;
export class ImportError extends Error {constructor(message,status=400){super(message);this.status=status;}}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
function webUrl(value){
  if(typeof value!=='string')return false;
  try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password;}catch{return false;}
}
function metadata(body){
  if(!body||!uuid.test(body.id||'')||typeof body.name!=='string'||!body.name.trim()||body.name.length>100)throw new ImportError('请提供图片 UUID 与 1–100 字名称。');
  const origin=body.origin;
  if(!origin||!['file','url'].includes(origin.kind)||Object.keys(origin).some(key=>!['kind','path','url','pageUrl','note'].includes(key)))throw new ImportError('请提供有效图片来源。');
  if(origin.kind==='file'&&(typeof origin.path!=='string'||!origin.path.startsWith('/')||origin.path.length>4096||origin.url!==undefined))throw new ImportError('本地图片需要绝对来源路径。');
  if(origin.kind==='url'&&(!webUrl(origin.url)||origin.url.length>8192||origin.path!==undefined))throw new ImportError('网络图片需要 HTTP(S) 直链。');
  if(origin.pageUrl!==undefined&&(!webUrl(origin.pageUrl)||origin.pageUrl.length>8192))throw new ImportError('来源页面地址不正确。');
  if(origin.note!==undefined&&(typeof origin.note!=='string'||origin.note.length>4000))throw new ImportError('来源备注最多 4000 字。');
  return {name:body.name.trim(),origin};
}

// Imports share work storage and viewing APIs, but never create generation jobs.
export function createImporter({worksDir,works,jobExists}){
  let queue=Promise.resolve();
  const pending=new Map();
  async function save(body,request){
    if(jobExists(body.id))throw new ImportError('此编号已用于生成任务，请使用新 UUID。',409);
    const encoded=body.b64_json;
    if(typeof encoded!=='string'||!encoded.length||encoded.length>Math.ceil(MAX_IMPORT_BYTES/3)*4)throw new ImportError('图片不能为空且不能超过 30 MB。',413);
    if(encoded.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw new ImportError('图片 base64 数据不正确。');
    const raw=Buffer.from(encoded,'base64');
    if(raw.length>MAX_IMPORT_BYTES)throw new ImportError('图片不能超过 30 MB。',413);
    const contentHash=createHash('sha256').update(raw).digest('hex');
    const existing=works.get(body.id);
    if(existing){
      if(existing.mode!=='import'||existing.contentHash!==contentHash||!isDeepStrictEqual(existing.importRequest,request))throw new ImportError('此编号已用于其他图片或来源，请使用新 UUID。',409);
      return {work:existing,created:false};
    }
    let info,thumbnail;
    try{
      info=await sharp(raw,{limitInputPixels:40_000_000}).metadata();
      if(!['jpeg','png','webp'].includes(info.format)||!info.width||!info.height)throw new Error('format');
      thumbnail=await sharp(raw,{limitInputPixels:40_000_000}).autoOrient().resize({width:420,height:420,fit:'inside',withoutEnlargement:true}).jpeg({quality:80}).toBuffer();
    }catch{throw new ImportError('无法读取图片，请使用 JPEG、PNG 或 WebP（最多 4000 万像素）。');}
    const swap=[5,6,7,8].includes(info.orientation),width=swap?info.height:info.width,height=swap?info.width:info.height;
    const format=info.format==='jpeg'?'jpg':info.format,now=new Date().toISOString();
    const work={id:body.id,name:request.name,mode:'import',origin:request.origin,importRequest:request,contentHash,
      createdAt:now,importedAt:now,width,height,format,ratio:`${width}:${height}`,
      imageUrl:`/api/works/${body.id}/image`,thumbnailUrl:`/api/works/${body.id}/thumbnail`,
      prompt:null,model:null,sourceId:null,usage:null,costUsd:null,elapsedSeconds:null,trashedAt:null};
    const staging=join(worksDir,`.import-${randomUUID()}`);
    await mkdir(staging,{mode:0o700});
    try{
      await writeFile(join(staging,`image.${format}`),raw,{mode:0o600});
      await writeFile(join(staging,'thumbnail.jpg'),thumbnail,{mode:0o600});
      await writeFile(join(staging,'metadata.json'),JSON.stringify(work,null,2),{mode:0o600});
      await rename(staging,join(worksDir,body.id));
      works.set(work.id,work);
    }finally{await rm(staging,{recursive:true,force:true});}
    return {work,created:true};
  }
  return {pending,async import(body){
    const request=metadata(body);
    // Serialize writes and reserve IDs before awaiting disk IO, including against generation.
    const prior=queue;
    pending.set(body.id,(pending.get(body.id)||0)+1);
    const operation=prior.catch(()=>{}).then(()=>save(body,request));
    queue=operation;
    try{return await operation;}finally{const count=pending.get(body.id)-1;if(count)pending.set(body.id,count);else pending.delete(body.id);}
  }};
}
