import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import http from 'node:http';
import sharp from 'sharp';
import {createApp} from '../server/app.mjs';
import {createClient} from '../.agents/skills/thedrawer/scripts/client.mjs';
import {importImages} from '../.agents/skills/thedrawer/scripts/imports.mjs';
import {importBatch} from '../.agents/skills/thedrawer/scripts/batches.mjs';

const fixture=await sharp({create:{width:120,height:90,channels:3,background:'#7294af'}}).jpeg().withMetadata({orientation:6}).toBuffer();
const request=()=>({id:randomUUID(),name:'桌面照片',origin:{kind:'file',path:'/example/photo.jpg'},b64_json:fixture.toString('base64')});
async function setup(t,options={},directory){
  const dir=directory||await mkdtemp(join(tmpdir(),'drawer-import-'));
  const app=await createApp({baseUrl:'http://provider.invalid',apiKey:'',model:'test-model',dataDir:dir,fetchImpl:()=>assert.fail('Import must not call an image provider'),...options});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const url=`http://127.0.0.1:${app.server.address().port}`;
  t.after(async()=>{app.server.closeAllConnections();await new Promise(resolve=>app.server.close(resolve));if(!directory)await rm(dir,{recursive:true,force:true});});
  return {...app,dir,url,client:createClient(url)};
}

test('keyless imports preserve original bytes, orient thumbnails and survive restart without generation records',async t=>{
  const app=await setup(t),body=request();
  const results=await Promise.all([app.client('/api/imports',body),app.client('/api/imports',body)]);
  assert.deepEqual(results.map(result=>result.created),[true,false]);
  const {work}=results[0];
  assert.equal(work.mode,'import');assert.equal(work.prompt,null);assert.equal(work.model,null);assert.equal(work.usage,null);assert.equal(work.costUsd,null);
  assert.equal(work.width,90);assert.equal(work.height,120);assert.equal(work.createdAt,work.importedAt);
  assert.deepEqual(work.origin,body.origin);
  const original=await fetch(app.url+work.imageUrl+'?download=1');
  assert.deepEqual(Buffer.from(await original.arrayBuffer()),fixture);
  const thumb=await sharp(Buffer.from(await (await fetch(app.url+work.thumbnailUrl)).arrayBuffer())).metadata();
  assert.equal(thumb.width,90);assert.equal(thumb.height,120);
  assert.deepEqual(await readdir(join(app.dir,'jobs')),[]);
  assert.equal((await readdir(app.dir)).includes('prompts'),false);
  assert.deepEqual((await app.client('/api/board')).jobs,[]);
  assert.deepEqual((await app.client('/api/board')).presentation.groups,[]);
  const restarted=await setup(t,{},app.dir);
  assert.deepEqual(await restarted.client(`/api/works/${work.id}`),work);
  assert.equal((await restarted.client('/api/imports',body)).created,false);
});

test('imports reject invalid images, origins and conflicting IDs without overwriting originals or calling a provider',async t=>{
  const app=await setup(t),body=request();await app.client('/api/imports',body);
  for(const changed of [{...body,name:'不同名称'},{...body,origin:{kind:'url',url:'https://example.com/image.jpg'}},{...body,b64_json:Buffer.from('changed bytes').toString('base64')}]){
    await assert.rejects(app.client('/api/imports',changed),error=>error.status===409);
  }
  for(const invalid of [
    {...request(),b64_json:Buffer.from('<html>not a photo</html>').toString('base64')},
    {...request(),b64_json:'%%%='},
    {...request(),origin:{kind:'url',url:'file:///etc/passwd'}},
    {...request(),origin:{kind:'file',path:'/photo.jpg',pageUrl:'javascript:alert(1)'}},
  ])await assert.rejects(app.client('/api/imports',invalid),error=>error.status===400);
  await assert.rejects(app.client('/api/jobs',{id:body.id,prompt:'Replace this',ratio:'4:3'}),error=>error.status===409);
  const foreign=await fetch(app.url+'/api/imports',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://other.example'},body:JSON.stringify(request())});
  assert.equal(foreign.status,403);
  assert.equal((await app.client('/api/board')).works.length,1);
  assert.deepEqual(Buffer.from(await (await fetch(app.url+`/api/works/${body.id}/image`)).arrayBuffer()),fixture);
});

test('collected images keep preferences and album membership; an AI edit creates a distinct child',async t=>{
  let calls=0;
  const app=await setup(t,{apiKey:'test',fetchImpl:async(url,options)=>{
    calls++;assert.equal(url,'http://provider.invalid/images/edits');
    assert.equal(JSON.parse(options.body).image.url,`data:image/jpeg;base64,${fixture.toString('base64')}`);
    return Response.json({data:[{b64_json:fixture.toString('base64')}],usage:{cost_in_usd_ticks:123}});
  }});
  const {work}=await app.client('/api/imports',request());
  const presentation={mode:'mixed',groups:[{id:'references',title:'旅行',kind:'album',workIds:[work.id]}]};
  await app.client('/api/presentation',presentation);
  await app.client(`/api/works/${work.id}/preferences`,{favorite:true,tucked:true},'PATCH');
  await app.client(`/api/works/${work.id}/preferences`,{tucked:false},'PATCH');
  await app.client('/api/selection',{workId:work.id});
  const id=randomUUID();await app.client('/api/jobs',{id,mode:'edit',sourceId:work.id,prompt:'Make it a painting.',ratio:'3:4'});
  let job;
  for(let i=0;i<100;i++){job=await app.client(`/api/jobs/${id}`);if(job.status!=='running')break;await new Promise(resolve=>setTimeout(resolve,20));}
  assert.equal(job.status,'succeeded');assert.equal(job.work.sourceId,work.id);assert.equal(job.work.mode,'edit');assert.equal(calls,1);
  await assert.rejects(app.client('/api/imports',{...request(),id}),error=>error.status===409);
  const board=await app.client('/api/board');
  assert.equal(board.selectedWorkId,work.id);assert.deepEqual(board.presentation.groups,presentation.groups);
  assert.equal(board.works.find(item=>item.id===work.id).mode,'import');
  assert.ok(board.works.find(item=>item.id===work.id).favoriteAt);
  await app.client(`/api/works/${work.id}/trash`,{});
  assert.equal((await app.client('/api/works')).works.some(item=>item.id===work.id),false);
  await app.client(`/api/works/${work.id}/restore`,{});
  assert.equal((await app.client('/api/works')).works.some(item=>item.id===work.id),true);
});

test('helper and CLI import files and redirected URLs, persist IDs and resume without re-reading successful sources',async t=>{
  const app=await setup(t),photo=join(app.dir,'带 空格.jpg'),draft=join(app.dir,'imports.json');
  await writeFile(photo,fixture);
  let downloads=0;
  const source=http.createServer((req,res)=>{
    assert.equal(req.headers.authorization,undefined);assert.equal(req.headers.cookie,undefined);
    if(req.url==='/redirect'){res.writeHead(302,{Location:'/image.jpg'}).end();return;}
    downloads++;res.writeHead(200,{'Content-Type':'image/jpeg'}).end(fixture);
  });
  await new Promise(resolve=>source.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>{source.closeAllConnections();source.close(resolve);}));
  const url=`http://127.0.0.1:${source.address().port}/redirect`;
  await writeFile(draft,JSON.stringify({items:[{path:photo},{url,name:'网络收藏',pageUrl:'https://example.com/photos/1',note:'用户指定的参考'}]}));
  const first=await importImages(draft,app.client);
  assert.equal(first.items.length,2);assert.equal(first.albumId,'@library');assert.equal(downloads,1);
  const saved=JSON.parse(await readFile(draft));assert.ok(saved.items.every(item=>item.id));
  await rm(photo);
  await app.client(`/api/works/${first.items[0].workId}`,{name:'改名以后'},'PATCH');
  const cli=new URL('../.agents/skills/thedrawer/scripts/drawer.mjs',import.meta.url).pathname;
  const {stdout}=await promisify(execFile)(process.execPath,[cli,'import',draft],{env:{...process.env,DRAWER_BACKEND_URL:app.url}});
  const resumed=JSON.parse(stdout);
  assert.equal(resumed.status,'completed');assert.ok(resumed.items.every(item=>!item.created));assert.equal(resumed.items[0].name,'改名以后');assert.equal(downloads,1);
  assert.equal((await app.client('/api/board')).works.length,2);
  saved.items[0].path='/different-file.jpg';await writeFile(draft,JSON.stringify(saved));
  await assert.rejects(importImages(draft,app.client),/different import/);
  const history=join(app.dir,'history.json');await writeFile(history,JSON.stringify({title:'原图',workIds:[first.items[0].workId]}));
  await assert.rejects(importBatch(history,app.client,{storage:app.dir}),/no generation request/);
  assert.equal((await readdir(app.dir)).includes('prompts'),false);
});

test('helper stops on failure and resumes remaining imports using the persisted IDs',async t=>{
  const app=await setup(t),first=join(app.dir,'first.jpg'),second=join(app.dir,'second.jpg'),draft=join(app.dir,'resume.json');
  await writeFile(first,fixture);await writeFile(draft,JSON.stringify({items:[{path:first},{path:second}]}));
  let state;
  await assert.rejects(importImages(draft,app.client),error=>{state=error.state;return error.code==='ENOENT';});
  assert.equal(state.items.length,1);assert.equal(state.status,'attention');
  const saved=JSON.parse(await readFile(draft));assert.equal(state.workId,saved.items[1].id);
  await writeFile(second,fixture);
  const resumed=await importImages(draft,app.client);
  assert.deepEqual(resumed.items.map(item=>item.created),[false,true]);
  assert.deepEqual(resumed.items.map(item=>item.workId),saved.items.map(item=>item.id));
});
