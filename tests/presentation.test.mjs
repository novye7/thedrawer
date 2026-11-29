import {test} from 'node:test';
import assert from 'node:assert/strict';
import {iterationGroup,mergeGroup,presentIterations} from '../.agents/skills/thedrawer/scripts/presentation.mjs';
import {validatePresentation} from '../server/presentation.mjs';

const works=[
  {id:'root',name:'原图',createdAt:'2026-10-01',sourceId:null},
  {id:'branch-b',name:'分支二',createdAt:'2026-10-03',sourceId:'root'},
  {id:'branch-a',name:'分支一',createdAt:'2026-10-02',sourceId:'root'},
  {id:'child',name:'再改一版',createdAt:'2026-10-04',sourceId:'branch-a'},
  {id:'hidden',name:'移除',createdAt:'2026-10-05',sourceId:'root',trashedAt:'2026-10-06'},
];
test('iteration presentation walks real ancestry and branches in parent-first order',()=>{
  const group=iterationGroup('child',works);
  assert.deepEqual(group.workIds,['root','branch-a','child','branch-b']);
  const config=validatePresentation({mode:'iterations',groups:[group]},new Map(works.map(w=>[w.id,w])));
  assert.equal(config.groups[0].title,'原图');
  assert.throws(()=>validatePresentation({mode:'iterations',groups:[{title:'wrong',workIds:['branch-a','branch-b']}]},new Map(works.map(w=>[w.id,w]))),/真实修改关系/);
  assert.throws(()=>iterationGroup('root',[{...works[0],sourceId:'child'},...works.slice(1)]),/cycle/);
});
test('mixed presentation accepts single, album and iteration objects',()=>{
  const map=new Map(works.map(w=>[w.id,w]));
  const config=validatePresentation({mode:'mixed',groups:[
    {kind:'single',title:'',workIds:['root']},
    {kind:'album',title:'合集',workIds:['root','branch-a']},
    {kind:'iterations',title:'迭代',workIds:['root','branch-b','branch-a','child']}
  ]},map);
  assert.deepEqual(config.groups.map(group=>group.kind),['single','album','iterations']);
  assert.deepEqual(config.groups[0].workIds,['root']);
  assert.throws(()=>validatePresentation({mode:'mixed',groups:[{title:'缺类型',workIds:['root']}]},map),/single、album 或 iterations/);
  assert.throws(()=>validatePresentation({mode:'mixed',groups:[{kind:'single',title:'多张',workIds:['root','branch-b']}]},map),/单张/);
  assert.throws(()=>validatePresentation({mode:'mixed',groups:[{kind:'iterations',title:'乱序',workIds:['branch-a','root']}]},map),/真实修改关系/);
});
test('adding collections preserves other albums, absorbs standalone cards and leaves ungrouped images to 未分类',()=>{
  const initial={mode:'mixed',groups:[{id:'favorites',kind:'album',title:'保留',workIds:['root']},{id:'branch-a',kind:'single',title:'图',workIds:['branch-a']}]};
  const group={id:'exploration',kind:'album',title:'新图册',workIds:['branch-a','child']};
  const merged=mergeGroup(initial,works,group);
  assert.deepEqual(merged.groups.map(item=>item.id),['favorites','exploration']);
  assert.deepEqual(merged.groups[0],initial.groups[0]);
  assert.deepEqual(mergeGroup(merged,works,{...group,title:'改名'}).groups.map(item=>item.id),['favorites','exploration']);
  assert.equal(mergeGroup(merged,works,group).groups.some(item=>item.workIds.includes('branch-b')),false);
  assert.equal(mergeGroup({mode:'gallery',groups:[]},works,group).groups.some(item=>item.workIds.includes('hidden')),false);
});
test('iteration helper updates one family without replacing other board objects',async()=>{
  const initial={mode:'mixed',groups:[{id:'album',kind:'album',title:'保留',workIds:['root']},{id:'family',kind:'iterations',title:'旧',workIds:['root','branch-a']}]};
  let submitted;
  await presentIterations('child',async(path,body)=>{
    if(path==='/api/board')return {works,presentation:initial};
    submitted=body;return body;
  });
  assert.equal(submitted.groups.length,2);
  assert.deepEqual(submitted.groups[0],initial.groups[0]);
  assert.equal(submitted.groups[1].id,'family');
  assert.deepEqual(submitted.groups[1].workIds,['root','branch-a','child','branch-b']);
});
