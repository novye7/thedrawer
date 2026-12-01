import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { createApp } from '../server/app.mjs';

const fixture = await sharp({create:{width:120,height:90,channels:3,background:'#dae3c9'}}).png().toBuffer();
async function setup(t, options = {}, dataDir) {
  const dir = dataDir || await mkdtemp(join(tmpdir(), 'thedrawer-test-'));
  const app = await createApp({baseUrl:'http://provider.invalid/v1', apiKey:'private-test-key', model:'grok-imagine-image-2.0', dataDir:dir, ...options});
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  t.after(async () => { app.server.closeAllConnections(); await new Promise(resolve => app.server.close(resolve)); if (!dataDir) await rm(dir, {recursive:true,force:true,maxRetries:5,retryDelay:50}); });
  return {...app, dir, url};
}
async function request(url, path, body, headers = {}) {
  const response = await fetch(url + path, {method:body === undefined ? 'GET' : 'POST', headers:{'Content-Type':'application/json',...headers}, ...(body === undefined ? {} : {body:JSON.stringify(body)})});
  return {status:response.status, body:await response.json()};
}
async function waitJob(url, id) {
  for (let i=0; i<100; i++) { const response=await request(url, `/api/jobs/${id}`); if (response.body.status !== 'running') return response.body; await new Promise(resolve=>setTimeout(resolve,20)); }
  assert.fail('Job did not finish');
}
test('local preferences persist independently without changing album membership or calling the image provider', async t => {
  let calls=0;
  const app=await setup(t,{fetchImpl:async()=>{calls++;return Response.json({data:[{b64_json:fixture.toString('base64')}]});}});
  const id=randomUUID();await request(app.url,'/api/jobs',{id,prompt:'preference fixture',ratio:'4:3'});await waitJob(app.url,id);
  const layout={mode:'mixed',groups:[{id:'original-album',title:'原册',kind:'album',workIds:[id]}]};
  await request(app.url,'/api/presentation',layout);
  const preferences=body=>fetch(app.url+`/api/works/${id}/preferences`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const changes=await Promise.all([preferences({favorite:true}),preferences({tucked:true})]);
  assert.ok(changes.every(response=>response.status===200));
  let work=(await request(app.url,`/api/works/${id}`)).body;
  assert.ok(work.favoriteAt);assert.ok(work.tuckedAt);assert.equal(work.trashedAt,null);
  assert.deepEqual((await request(app.url,'/api/presentation')).body.groups,layout.groups);
  const firstFavorite=work.favoriteAt;
  await preferences({favorite:true});assert.equal((await request(app.url,`/api/works/${id}`)).body.favoriteAt,firstFavorite);
  const restarted=await setup(t,{apiKey:''},app.dir);
  work=(await request(restarted.url,`/api/works/${id}`)).body;
  assert.ok(work.favoriteAt);assert.ok(work.tuckedAt);
  const restore=await fetch(restarted.url+`/api/works/${id}/preferences`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({tucked:false})});
  work=await restore.json();assert.equal(work.tuckedAt,null);assert.equal(work.favoriteAt,firstFavorite);
  assert.deepEqual((await request(restarted.url,'/api/presentation')).body.groups,layout.groups);
  assert.equal(calls,1,'Only the fixture generation contacted the provider');
  for(const invalid of [{favorite:'yes'},{tucked:null},{favorite:true,name:'overwrite'},[],{}])assert.equal((await preferences(invalid)).status,400);
  assert.equal((await fetch(app.url+`/api/works/${randomUUID()}/preferences`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({favorite:true})})).status,404);
});
test('generation sends actual prompt and ratio, persists image metadata and can restore a trashed work', async t => {
  let calls=0;
  const app=await setup(t, {fetchImpl:async (url, options)=> {
    calls++; assert.equal(url,'http://provider.invalid/v1/images/generations');
    assert.equal(options.headers.Authorization,'Bearer private-test-key');
    assert.deepEqual(JSON.parse(options.body), {model:'grok-imagine-image-2.0',prompt:'森林小咖啡馆',n:1,aspect_ratio:'4:3',response_format:'b64_json'});
    return Response.json({data:[{b64_json:fixture.toString('base64')}]});
  }});
  const id=randomUUID(); const body={id,prompt:'森林小咖啡馆',ratio:'4:3'};
  assert.equal((await request(app.url,'/api/jobs',body)).status,202);
  const job=await waitJob(app.url,id); assert.equal(job.status,'succeeded'); assert.equal(job.work.width,120); assert.equal(job.work.height,90);
  assert.equal((await request(app.url,'/api/jobs',body)).status,200); assert.equal(calls,1);
  const image=await fetch(app.url+job.work.imageUrl+'?download=1');
  const disposition=image.headers.get('content-disposition');
  assert.ok(disposition.startsWith('attachment;'));
  assert.ok(disposition.includes('thedrawer-'));
  assert.ok(disposition.includes(encodeURIComponent(job.work.name)));
  const created=new Date(job.work.createdAt), pad=value=>String(value).padStart(2,'0');
  assert.ok(disposition.includes(`${created.getFullYear()}-${pad(created.getMonth()+1)}-${pad(created.getDate())}-${pad(created.getHours())}${pad(created.getMinutes())}`));
  assert.ok(disposition.includes(`.${job.work.format}`));
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),fixture);
  assert.equal((await fetch(app.url+job.work.thumbnailUrl)).status,200);
  await request(app.url,`/api/works/${id}/trash`,{}); assert.equal((await request(app.url,'/api/works')).body.works.length,0);
  assert.equal((await request(app.url,'/api/works?trash=1')).body.works.length,1);
  await request(app.url,`/api/works/${id}/restore`,{}); assert.equal((await request(app.url,'/api/works')).body.works.length,1);
  const restarted=await setup(t, {}, app.dir); assert.equal((await request(restarted.url,'/api/works')).body.works[0].prompt,'森林小咖啡馆');
});
test('rejects bad input, other origins, missing config, and jobs beyond the concurrency limit', async t => {
  let release; const pending=new Promise(resolve=>release=resolve);
  const app=await setup(t,{concurrency:2,fetchImpl:async ()=> {await pending; return Response.json({data:[{b64_json:fixture.toString('base64')}]});}});
  const valid={id:randomUUID(),prompt:'hello',ratio:'1:1'};
  assert.equal((await request(app.url,'/api/jobs',{...valid,prompt:' '})).status,400);
  assert.equal((await request(app.url,'/api/jobs',{...valid,ratio:'9:9'})).status,400);
  assert.equal((await request(app.url,'/api/jobs',valid,{Origin:'https://outside.example'})).status,403);
  assert.equal((await request(app.url,'/api/jobs',valid)).status,202);
  const second={...valid,id:randomUUID()};
  assert.equal((await request(app.url,'/api/jobs',second)).status,202);
  assert.equal((await request(app.url,'/api/health')).body.activeJobCount,2);
  assert.equal((await request(app.url,'/api/jobs',{...valid,id:randomUUID()})).status,409);
  release(); await waitJob(app.url,valid.id); await waitJob(app.url,second.id);
  assert.equal((await request(app.url,'/api/health')).body.activeJobCount,0);
  const noKey=await setup(t,{apiKey:''}); assert.equal((await request(noKey.url,'/api/jobs',valid)).status,503);
  assert.equal((await request(noKey.url,'/api/health')).body.configured,false);
});
test('provider errors and malformed images fail without leaking upstream details or adding history', async t => {
  for (const response of [new Response('private-test-key and upstream internals',{status:429}), Response.json({data:[{b64_json:Buffer.from('not an image').toString('base64')}]}), Response.json({data:[]})]) {
    const app=await setup(t,{fetchImpl:async ()=>response}); const id=randomUUID();
    await request(app.url,'/api/jobs',{id,prompt:'hello',ratio:'1:1'}); const job=await waitJob(app.url,id);
    assert.equal(job.status,'failed'); assert.ok(job.error); assert.ok(!JSON.stringify(job).includes('private-test-key'));
    assert.equal((await request(app.url,'/api/works')).body.works.length,0);
  }
});
test('returned image URLs are downloaded without authorization', async t => {
  let calls=0;
  const app=await setup(t,{fetchImpl:async (url,options)=> {
    calls++; if (calls===1) return Response.json({data:[{url:'https://images.example/image.png'}]});
    assert.equal(url,'https://images.example/image.png'); assert.equal(options.headers,undefined); return new Response(fixture);
  }});
  const id=randomUUID(); await request(app.url,'/api/jobs',{id,prompt:'hello',ratio:'4:3'}); assert.equal((await waitJob(app.url,id)).status,'succeeded');
});
test('content moderation returns an actionable message without exposing upstream details', async t => {
  const app=await setup(t,{fetchImpl:async ()=>Response.json({code:'imagine:content-moderated',error:'Generated image rejected by content moderation.',usage:{private:'internal'}},{status:400})});
  const id=randomUUID(); await request(app.url,'/api/jobs',{id,prompt:'hello',ratio:'1:1'});
  const job=await waitJob(app.url,id); assert.equal(job.status,'failed'); assert.match(job.error,/内容审核/); assert.ok(!JSON.stringify(job).includes('internal'));
});
test('server restart marks interrupted jobs as failed without resubmitting', async t => {
  const directory=await mkdtemp(join(tmpdir(),'thedrawer-restart-')); t.after(()=>rm(directory,{recursive:true,force:true}));
  const id=randomUUID(); await mkdir(join(directory,'jobs'));
  await writeFile(join(directory,'jobs',id+'.json'),JSON.stringify({id,prompt:'hello',ratio:'1:1',status:'running',createdAt:new Date().toISOString()}));
  let calls=0; const app=await setup(t,{fetchImpl:async ()=> {calls++; return Response.json({});}},directory);
  assert.equal((await request(app.url,`/api/jobs/${id}`)).body.status,'failed'); assert.equal(calls,0);
});
test('agent edits link a brief and source, preserve originals, record usage and persist reviews', async t => {
  let calls=0;
  const app=await setup(t,{fetchImpl:async (url,options)=>{
    calls++;const payload=JSON.parse(options.body);
    if(calls===2){assert.ok(url.endsWith('/images/edits'));assert.equal(payload.image.type,'image_url');assert.match(payload.image.url,/^data:image\/png;base64,/);}
    return Response.json({data:[{b64_json:fixture.toString('base64')}],usage:{cost_in_usd_ticks:700000000,private:'never expose'}});
  }});
  const sourceId=randomUUID();await request(app.url,'/api/jobs',{id:sourceId,prompt:'original',ratio:'4:3'});await waitJob(app.url,sourceId);
  const brief=await request(app.url,'/api/briefs',{intent:'保留主体，改成灰色背景',sourceId});assert.equal(brief.status,201);
  assert.equal((await request(app.url,'/api/board')).body.briefs[0].status,'pending');
  const id=randomUUID(),body={id,prompt:'Preserve subject. Gray background.',ratio:'4:3',mode:'edit',sourceId,briefId:brief.body.id,actor:'agent',name:'灰色版本'};
  assert.equal((await request(app.url,'/api/jobs',{...body,sourceId:randomUUID()})).status,400);
  await request(app.url,'/api/jobs',body);const job=await waitJob(app.url,id);assert.equal(job.status,'succeeded');
  assert.equal(job.work.sourceId,sourceId);assert.equal(job.work.intent,brief.body.intent);assert.equal(job.work.actor,'agent');assert.equal(job.work.costUsd,.07);assert.ok(!JSON.stringify(job).includes('never expose'));
  assert.equal((await request(app.url,'/api/jobs',body)).status,200);assert.equal(calls,2);
  const albums={mode:'albums',groups:[{id:'test-album',title:'灰色探索',workIds:[id,sourceId]}]};
  assert.equal((await request(app.url,'/api/presentation',albums)).status,200);
  assert.equal((await request(app.url,'/api/board')).body.presentation.groups[0].workIds[0],id);
  assert.equal((await request(app.url,'/api/presentation',{mode:'iterations',groups:[{id:'history',title:'修改过程',workIds:[id,sourceId]}]})).status,400);
  const iterations={mode:'iterations',groups:[{id:'history',title:'修改过程',workIds:[sourceId,id]}]};
  assert.equal((await request(app.url,'/api/presentation',iterations)).status,200);
  assert.equal((await request(app.url,'/api/presentation',{mode:'albums',groups:[{title:'invalid',workIds:[randomUUID()]}]})).status,400);
  assert.equal((await request(app.url,'/api/jobs',{...body,id:randomUUID()})).status,409);
  const review=await fetch(app.url+`/api/works/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({reviewStatus:'revise',reviewNote:'主体应更大',imageUrl:'malicious'})});
  assert.equal(review.status,200);assert.equal((await review.json()).imageUrl,job.work.imageUrl);
  const board=(await request(app.url,'/api/board')).body;assert.equal(board.works.length,2);assert.equal(board.briefs[0].status,'completed');assert.equal(board.briefs[0].workId,id);
  assert.equal((await request(app.url,'/api/selection',{workId:randomUUID()})).status,400);
  assert.equal((await request(app.url,'/api/selection',{workId:id})).status,200);
  assert.equal((await request(app.url,'/api/board')).body.selectedWorkId,id);
  await request(app.url,`/api/works/${id}/trash`,{});
  assert.equal((await request(app.url,'/api/board')).body.selectedWorkId,null);
  await request(app.url,`/api/works/${id}/restore`,{});
  const restarted=await setup(t,{},app.dir);const saved=(await request(restarted.url,`/api/works/${id}`)).body;assert.equal(saved.reviewNote,'主体应更大');assert.equal(saved.reviewStatus,'revise');
  assert.equal((await request(restarted.url,'/api/board')).body.selectedWorkId,id);
  assert.equal((await request(restarted.url,'/api/board')).body.presentation.mode,'iterations');
  assert.deepEqual((await request(restarted.url,'/api/presentation')).body.groups[0].workIds,[sourceId,id]);
  await request(restarted.url,'/api/selection',{workId:null});assert.equal((await request(restarted.url,'/api/board')).body.selectedWorkId,null);
});
test('failed agent requests retain usage and leave the brief needing attention',async t=>{
  const app=await setup(t,{fetchImpl:async()=>Response.json({error:'internal detail',usage:{cost_in_usd_ticks:400000000}},{status:429})});
  const brief=(await request(app.url,'/api/briefs',{intent:'绘制一个书房'})).body,id=randomUUID();
  await request(app.url,'/api/jobs',{id,prompt:'A study.',ratio:'1:1',actor:'agent',briefId:brief.id});const job=await waitJob(app.url,id);
  assert.equal(job.status,'failed');assert.equal(job.usage.cost_in_usd_ticks,400000000);assert.equal((await request(app.url,'/api/board')).body.briefs[0].status,'attention');
});

test('provider settings survive restart, redact secrets and do not carry a key to a new endpoint', async t => {
  const app = await setup(t);
  const put = (input, headers = {}) => fetch(app.url + '/api/settings', {
    method: 'PUT', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(input),
  });
  const initial = (await request(app.url, '/api/settings')).body;
  assert.equal(initial.image.hasKey, true);
  assert.ok(!JSON.stringify(initial).includes('private-test-key'));
  const settings = {
    chat: { baseUrl: 'https://chat.example/v1', model: 'chat-demo', apiKey: 'chat-test', vision: true },
    image: { baseUrl: 'https://images.example/v1', model: 'image-demo', format: 'openai', apiKey: 'image-test' },
  };
  assert.equal((await put(settings, { Origin: 'https://outside.example' })).status, 403);
  assert.equal((await put(settings, { 'Content-Type': 'text/plain' })).status, 415);
  const saved = await (await put(settings)).json();
  assert.ok(saved.chat.hasKey && saved.image.hasKey);
  assert.ok(!JSON.stringify(saved).includes('-test'));
  assert.equal((await request(app.url, '/api/agent')).body.model, 'chat-demo');
  const restarted = await setup(t, {}, app.dir);
  assert.deepEqual((await request(restarted.url, '/api/settings')).body, saved);
  assert.equal((await put({ ...saved, image: { ...saved.image, baseUrl: 'http://remote.example' } })).status, 400);
  const changed = await (await put({ ...saved, image: { ...saved.image, baseUrl: 'https://other.example/v1' } })).json();
  assert.equal(changed.image.hasKey, false);
  assert.equal(changed.chat.hasKey, true);
});

test('GPT Image sends JSON for generation and the original file in multipart edits', async t => {
  const calls = [];
  const app = await setup(t, { imageFormat: 'openai', fetchImpl: async (url, init) => {
    calls.push({url, ...init});
    return Response.json({data: [{b64_json: fixture.toString('base64')}]});
  } });
  const id = randomUUID(), edit = randomUUID();
  await request(app.url, '/api/jobs', {id, prompt:'A fern', ratio:'3:4'});
  assert.equal((await waitJob(app.url, id)).status, 'succeeded');
  assert.deepEqual(JSON.parse(calls[0].body), {model:'grok-imagine-image-2.0', prompt:'A fern', n:1, size:'1024x1536'});
  await request(app.url, '/api/jobs', {id:edit, sourceId:id, mode:'edit', prompt:'Wider', ratio:'4:3'});
  assert.equal((await waitJob(app.url, edit)).status, 'succeeded');
  assert.ok(calls[1].url.endsWith('/images/edits'));
  assert.equal(calls[1].body.get('size'), '1536x1024');
  assert.deepEqual(Buffer.from(await calls[1].body.get('image').arrayBuffer()), fixture);
});
