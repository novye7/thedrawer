import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/work-info.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {workFacts,workTime,originalFilename}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('generated details distinguish reported zero values from missing metadata',()=>{
  const work={width:1024,height:768,ratio:'4:3',model:'example-model',elapsedSeconds:0,costUsd:0};
  assert.deepEqual(workFacts(work),[
    {label:'模型',value:'example-model'},{label:'画幅',value:'4:3'},
    {label:'分辨率',value:'1024 × 768'},{label:'耗时',value:'0 秒'},{label:'费用',value:'$0.0000'},
  ]);
  const unknown=workFacts({...work,model:null,elapsedSeconds:null,costUsd:undefined});
  assert.equal(unknown.find(item=>item.label==='耗时').value,'未记录');
  assert.equal(unknown.find(item=>item.label==='费用').value,'未记录');
  assert.equal(workFacts({...work,costUsd:NaN}).at(-1).value,'未记录');
});

test('imported details contain source filename and resolution without generation fields',()=>{
  const work={mode:'import',width:3024,height:4032,origin:{kind:'file',path:'/Users/example/Desktop/original.jpg'}};
  assert.deepEqual(workFacts(work),[{label:'分辨率',value:'3024 × 4032'},{label:'原始文件名',value:'original.jpg'}]);
  assert.equal(originalFilename({...work,origin:{kind:'url',url:'https://example.com/%E6%B5%B7%E8%BE%B9.png?width=600',pageUrl:'https://example.com/article'}}),'海边.png');
  assert.equal(originalFilename({...work,origin:{kind:'url',url:'https://example.com/%invalid.jpg'}}),'%invalid.jpg');
  assert.equal(originalFilename({}),'未记录');
});

test('missing or invalid timestamps stay unknown',()=>{
  assert.equal(workTime(undefined),'未记录');
  assert.equal(workTime('not-a-date'),'未记录');
  assert.match(workTime('2026-10-05T04:30:00Z'),/2026/);
});
